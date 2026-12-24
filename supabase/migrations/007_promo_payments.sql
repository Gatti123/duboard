-- Payments for promotions made with Telegram Stars (XTR). One row per successful payment.
create table if not exists promo_payments (
  id bigserial primary key,
  charge_id text not null unique,          -- telegram_payment_charge_id, needed for refunds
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
notify pgrst, 'reload schema';
