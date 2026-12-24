-- Duboard schema. Run in Supabase SQL editor.
-- All access goes through the Node server with the service key; RLS is on with no policies (deny all for anon).

create table if not exists users (
  tg_id bigint primary key,
  username text,
  first_name text,
  lang text not null default 'ru' check (lang in ('ru','en')),
  is_banned boolean not null default false,
  accepted_terms_at timestamptz,
  created_at timestamptz not null default now()
);

create table if not exists listings (
  id bigserial primary key,
  owner_id bigint not null references users(tg_id) on delete cascade,
  title text not null check (char_length(title) between 3 and 100),
  description text not null check (char_length(description) <= 2000),
  price numeric(12,2),            -- AED, null = free / negotiable
  category text not null,
  lang text not null check (lang in ('ru','en')),
  subcategory text,
  condition text check (condition in ('new','used')),
  brand text,
  year int check (year between 1950 and 2100),
  mileage int check (mileage >= 0),
  photos text[] not null default '{}',
  status text not null default 'pending' check (status in ('pending','approved','rejected','sold','archived')),
  reject_reason text,
  attrs jsonb not null default '{}'::jsonb,  -- category-specific fields (cars: model, specs, transmission, fuel)
  emirate text,
  area text,
  renewed_at timestamptz,         -- last time the seller confirmed it is still relevant
  reminded_at timestamptz,        -- when the 'still relevant?' reminder was sent
  views int not null default 0,
  created_at timestamptz not null default now(),
  approved_at timestamptz
);
create index if not exists listings_feed_idx on listings (status, approved_at desc);
create index if not exists listings_cat_idx on listings (category, status);
create index if not exists listings_attrs_idx on listings using gin (attrs);
create index if not exists listings_owner_idx on listings (owner_id);
create index if not exists listings_loc_idx on listings (emirate, area, status);
create index if not exists listings_renew_idx on listings (status, renewed_at);
create index if not exists listings_search_idx on listings using gin (to_tsvector('simple', title || ' ' || description));

create table if not exists favorites (
  user_id bigint not null references users(tg_id) on delete cascade,
  listing_id bigint not null references listings(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, listing_id)
);

create table if not exists reports (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  reporter_id bigint not null references users(tg_id) on delete cascade,
  reason text,
  created_at timestamptz not null default now(),
  unique (listing_id, reporter_id)
);

create table if not exists saved_searches (
  id bigserial primary key,
  user_id bigint not null references users(tg_id) on delete cascade,
  params jsonb not null,
  sig text not null,
  created_at timestamptz not null default now(),
  unique (user_id, sig)
);

alter table saved_searches enable row level security;
alter table users enable row level security;
alter table listings enable row level security;
alter table favorites enable row level security;
alter table reports enable row level security;

-- Storage: create a PUBLIC bucket named "listings" in Supabase Storage (Dashboard -> Storage).
-- Unique-viewer counting: one view per user per listing, incremented atomically.
create table if not exists listing_views (
  listing_id bigint not null references listings(id) on delete cascade,
  user_id bigint not null references users(tg_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (listing_id, user_id)
);
alter table listing_views enable row level security;

create or replace function bump_view(p_listing bigint, p_user bigint) returns void
language plpgsql set search_path = public as $$
begin
  insert into listing_views (listing_id, user_id) values (p_listing, p_user) on conflict do nothing;
  if found then update listings set views = views + 1 where id = p_listing; end if;
end $$;
revoke execute on function bump_view(bigint, bigint) from public, anon, authenticated;


-- Promotions (migration 006): 'top' pinned/rotating block and 'highlight' coloured card
create table if not exists promotions (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  kind text not null check (kind in ('top','highlight')),
  scope text not null default 'all' check (scope in ('all','area','area_cat')),
  emirate text, area text, category text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_by bigint,
  created_at timestamptz not null default now()
);
create index if not exists promotions_active_idx on promotions (kind, ends_at);
create index if not exists promotions_listing_idx on promotions (listing_id);
alter table promotions enable row level security;

-- Promotion payments in Telegram Stars (migration 007)
create table if not exists promo_payments (
  id bigserial primary key,
  charge_id text not null unique,
  user_id bigint not null,
  listing_id bigint references listings(id) on delete set null,
  product text not null,
  days int not null,
  stars int not null,
  promo_ids bigint[] not null default '{}',
  refunded_at timestamptz,
  created_at timestamptz not null default now()
);
create index if not exists promo_payments_user_idx on promo_payments (user_id);
alter table promo_payments enable row level security;
