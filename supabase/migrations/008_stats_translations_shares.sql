-- v14: seller stats (unique "write to seller" taps), translation cache, report reasons.

-- Unique contacts: one per user per listing.
create table if not exists listing_contacts (
  listing_id bigint not null references listings(id) on delete cascade,
  user_id bigint not null references users(tg_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (listing_id, user_id)
);
alter table listing_contacts enable row level security;
create index if not exists listing_contacts_listing_idx on listing_contacts (listing_id);

-- Cached machine translations. src_hash changes when the listing text is edited, so stale rows are ignored.
create table if not exists listing_translations (
  listing_id bigint not null references listings(id) on delete cascade,
  to_lang text not null check (to_lang in ('ru','en')),
  src_hash text not null,
  title text not null,
  description text not null default '',
  created_at timestamptz not null default now(),
  primary key (listing_id, to_lang)
);
alter table listing_translations enable row level security;

notify pgrst, 'reload schema';
