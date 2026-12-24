-- Paid/manual promotion of listings: "top" (pinned block, rotating) and "highlight" (coloured card).
create table if not exists promotions (
  id bigserial primary key,
  listing_id bigint not null references listings(id) on delete cascade,
  kind text not null check (kind in ('top','highlight')),
  scope text not null default 'all' check (scope in ('all','area','area_cat')),
  emirate text,
  area text,
  category text,
  starts_at timestamptz not null default now(),
  ends_at timestamptz not null,
  created_by bigint,
  created_at timestamptz not null default now()
);
create index if not exists promotions_active_idx on promotions (kind, ends_at);
create index if not exists promotions_listing_idx on promotions (listing_id);
alter table promotions enable row level security;
notify pgrst, 'reload schema';
