-- v19. Run in Supabase -> SQL Editor BEFORE deploying the code. Safe to run twice; the old version keeps working after it.

create schema if not exists extensions;
create extension if not exists pg_trgm with schema extensions;

-- 1) Feed position is separate from the publication date: edits no longer move a listing up, a paid bump does.
alter table listings add column if not exists feed_at timestamptz;
update listings set feed_at = approved_at where feed_at is null and approved_at is not null;
create index if not exists listings_feed_at_idx on listings (status, feed_at desc);

-- 2) Promotions are paused while a listing waits for moderation.
alter table promotions add column if not exists paused_at timestamptz;
do $$ begin
  if not exists (select 1 from information_schema.columns where table_schema = 'public' and table_name = 'promotions' and column_name = 'end_notified_at') then
    alter table promotions add column end_notified_at timestamptz;
    update promotions set end_notified_at = now() where ends_at <= now(); -- do not message sellers about old ones
  end if;
end $$;

create or replace function listing_status_sync() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status = 'approved' and new.feed_at is null then new.feed_at := coalesce(new.approved_at, now()); end if;
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'pending' then
      update promotions set paused_at = now() where listing_id = new.id and paused_at is null and ends_at > now();
    elsif new.status = 'approved' then
      update promotions set ends_at = ends_at + (now() - paused_at), paused_at = null where listing_id = new.id and paused_at is not null;
    end if;
  end if;
  return new;
end $$;
drop trigger if exists listing_status_sync on listings;
create trigger listing_status_sync before insert or update on listings for each row execute function listing_status_sync();

-- 3) Reports are closed when a moderator approves the listing again.
alter table reports add column if not exists resolved_at timestamptz;

-- 4) Uploaded photos: daily limit and clean-up of files that never made it into a listing.
create table if not exists photo_uploads (
  path text primary key,
  user_id bigint not null,
  claimed_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists photo_uploads_user_idx on photo_uploads (user_id, created_at);
alter table photo_uploads enable row level security;

-- 5) Where a user came from (startapp=src_<name>).
alter table users add column if not exists source text;
create index if not exists users_source_idx on users (source);

create or replace function admin_stats(p_days int) returns jsonb
language sql stable set search_path = public as $$
  with s as (select now() - make_interval(days => p_days) as since)
  select jsonb_build_object(
    'users_total', (select count(*) from users),
    'live', (select count(*) from listings where status = 'approved'),
    'pending', (select count(*) from listings where status = 'pending'),
    'users', (select count(*) from users, s where created_at >= since),
    'listings', (select count(*) from listings, s where created_at >= since),
    'sellers', (select count(distinct owner_id) from listings, s where created_at >= since),
    'contacts', (select count(*) from listing_contacts, s where created_at >= since),
    'stars', (select coalesce(sum(stars), 0) from promo_payments, s where created_at >= since and refunded_at is null),
    'sources', (select coalesce(jsonb_agg(x order by x.users desc, x.source), '[]'::jsonb) from (
      select coalesce(u.source, '') as source, count(*) as users,
        count(*) filter (where exists (select 1 from listings l where l.owner_id = u.tg_id)) as sellers,
        count(*) filter (where exists (select 1 from listing_contacts c where c.user_id = u.tg_id)) as buyers
      from users u, s where u.created_at >= s.since group by 1 order by 2 desc limit 50) x)
  );
$$;
revoke execute on function admin_stats(int) from public, anon, authenticated;
grant execute on function admin_stats(int) to service_role;

-- 6) Search: every word must match one of its variants (synonyms come from the server);
--    if nothing matches exactly, fall back to similar spelling.
-- Variants: 'abc' = anywhere, '^abc' = a word starts with it, '^abc$' = whole word (plural -s allowed).
create or replace function search_hit(v text, hay text) returns boolean
language sql immutable as $$
  select case
    when left(v, 1) <> '^' then position(v in hay) > 0
    when right(v, 1) = '$' then hay ~ ('\m' || substr(v, 2, length(v) - 2) || 's?\M')
    else hay ~ ('\m' || substr(v, 2)) end;
$$;
create or replace function search_listings(p_groups jsonb) returns table (id bigint)
language plpgsql stable set search_path = public, extensions as $$
begin
  return query
    select l.id from listings l
    where l.status = 'approved' and not exists (
      select 1 from jsonb_array_elements(p_groups) g where not exists (
        select 1 from jsonb_array_elements_text(g) v
        where search_hit(v, lower(concat_ws(' ', l.title, l.description, l.brand, l.attrs->>'model')))))
    order by l.feed_at desc nulls last limit 500;
  if found then return; end if;
  return query
    select l.id from listings l
    where l.status = 'approved' and not exists (
      select 1 from jsonb_array_elements(p_groups) g where not exists (
        select 1 from jsonb_array_elements_text(g) v
        where search_hit(v, lower(concat_ws(' ', l.title, l.description, l.brand, l.attrs->>'model')))
           or (left(v, 1) <> '^' and char_length(v) >= 4 and word_similarity(v, lower(concat_ws(' ', l.title, l.brand, l.attrs->>'model'))) >= 0.5)))
    order by l.feed_at desc nulls last limit 500;
end $$;
revoke execute on function search_hit(text, text) from public, anon, authenticated;
grant execute on function search_hit(text, text) to service_role;
revoke execute on function search_listings(jsonb) from public, anon, authenticated;
grant execute on function search_listings(jsonb) to service_role;

notify pgrst, 'reload schema';
