-- v24. Run in Supabase -> SQL Editor BEFORE deploying the code. Safe to run again, also over the first v24 script; the old version keeps working after it.

-- 1) Moving-out sales: one page, many listings.
create table if not exists sales (
  id bigserial primary key,
  owner_id bigint not null references users(tg_id) on delete cascade,
  note text check (note is null or char_length(note) <= 300),
  emirate text not null,
  area text not null,
  phone text,
  ended_at timestamptz,
  created_at timestamptz not null default now()
);
create unique index if not exists sales_one_active_idx on sales (owner_id) where ended_at is null;
alter table sales enable row level security;

-- 2) Car-rental partners: only they may post in the car_rental category.
create table if not exists partners (
  id bigserial primary key,
  owner_id bigint unique references users(tg_id) on delete cascade, -- null until the person first opens Duboard
  username text,                  -- who gets access when they open the app
  name text not null check (char_length(name) between 2 and 60),
  about text check (about is null or char_length(about) <= 500),
  logo text,
  phone text,
  whatsapp text,
  hours text check (hours is null or char_length(hours) <= 80),
  emirate text,
  area text,
  stopped_at timestamptz,         -- switched off by an admin
  reported_at timestamptz not null default now(),
  created_at timestamptz not null default now()
);
-- the first v24 script had a paid period and a mandatory place
alter table partners add column if not exists username text;
alter table partners alter column owner_id drop not null;
alter table partners alter column emirate drop not null;
alter table partners alter column area drop not null;
alter table partners drop column if exists paid_until;
alter table partners drop column if exists warned;
create unique index if not exists partners_waiting_idx on partners (lower(username)) where owner_id is null;
alter table partners enable row level security;

create table if not exists partner_requests (
  user_id bigint primary key references users(tg_id) on delete cascade,
  name text not null,
  phone text,
  cars int,
  created_at timestamptz not null default now()
);
alter table partner_requests enable row level security;

-- 3) Listings
alter table listings add column if not exists sale_id bigint references sales(id) on delete set null;
alter table listings add column if not exists reserved_at timestamptz;
alter table listings add column if not exists sold_at timestamptz;
alter table listings add column if not exists sold_via text;
alter table listings add column if not exists partner_paused boolean not null default false; -- hidden because the company is switched off
do $$ begin
  alter table listings add constraint listings_sold_via_check check (sold_via is null or sold_via in ('duboard', 'other'));
exception when duplicate_object then null; end $$;
create index if not exists listings_sale_idx on listings (sale_id) where sale_id is not null;

-- 4) Top: a category zone; planned bumps for the "Sell faster" set
alter table promotions drop constraint if exists promotions_scope_check;
alter table promotions add constraint promotions_scope_check check (scope in ('all', 'area', 'area_cat', 'cat'));
create table if not exists scheduled_bumps (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  charge_id text,
  run_at timestamptz not null,
  done_at timestamptz
);
create index if not exists scheduled_bumps_due_idx on scheduled_bumps (run_at) where done_at is null;
alter table scheduled_bumps enable row level security;

-- 5) Dates follow the status: when it was sold, and no old marks after it comes back
create or replace function listing_sold_sync() returns trigger
language plpgsql set search_path = public as $$
begin
  if new.status is distinct from old.status then
    if new.status = 'sold' then new.sold_at := now(); new.sold_via := null; end if;
    if new.status in ('sold', 'archived') then new.reserved_at := null; end if;
    if new.status = 'pending' and old.status in ('sold', 'archived') then new.sold_at := null; new.sold_via := null; end if;
  end if;
  return new;
end $$;
drop trigger if exists listing_sold_sync on listings;
create trigger listing_sold_sync before update on listings for each row execute function listing_sold_sync();

-- 6) Statistics: how much was sold, and how much of it through Duboard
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
    'sold', (select count(*) from listings, s where status = 'sold' and sold_at >= since),
    'sold_duboard', (select count(*) from listings, s where status = 'sold' and sold_at >= since and sold_via = 'duboard'),
    'sold_other', (select count(*) from listings, s where status = 'sold' and sold_at >= since and sold_via = 'other'),
    'sources', (select coalesce(jsonb_agg(x order by x.users desc, x.source), '[]'::jsonb) from (
      select coalesce(u.source, '') as source, count(*) as users,
        count(*) filter (where exists (select 1 from listings l where l.owner_id = u.tg_id)) as sellers,
        count(*) filter (where exists (select 1 from listing_contacts c where c.user_id = u.tg_id)) as buyers
      from users u, s where u.created_at >= s.since group by 1 order by 2 desc limit 50) x)
  );
$$;
revoke execute on function admin_stats(int) from public, anon, authenticated;
grant execute on function admin_stats(int) to service_role;

-- 7) Views and contacts of one owner's listings in a category since a date (partner report)
create or replace function owner_stats(p_owner bigint, p_category text, p_since timestamptz) returns jsonb
language sql stable set search_path = public as $$
  select jsonb_build_object(
    'live', (select count(*) from listings where owner_id = p_owner and category = p_category and status = 'approved'),
    'views', (select count(*) from listing_views v join listings l on l.id = v.listing_id where l.owner_id = p_owner and l.category = p_category and v.created_at >= p_since),
    'contacts', (select count(*) from listing_contacts c join listings l on l.id = c.listing_id where l.owner_id = p_owner and l.category = p_category and c.created_at >= p_since),
    'people', (select count(distinct c.user_id) from listing_contacts c join listings l on l.id = c.listing_id where l.owner_id = p_owner and l.category = p_category and c.created_at >= p_since)
  );
$$;
revoke execute on function owner_stats(bigint, text, timestamptz) from public, anon, authenticated;
grant execute on function owner_stats(bigint, text, timestamptz) to service_role;

grant all on sales, partners, partner_requests, scheduled_bumps to service_role;
grant usage, select on all sequences in schema public to service_role;
notify pgrst, 'reload schema';
