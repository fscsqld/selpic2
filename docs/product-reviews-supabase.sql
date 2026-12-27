-- Same as supabase/migrations/20261227100000_product_reviews.sql (SQL Editor paste).
-- Customer product reviews: stars + short comment + short display name.

create table if not exists public.product_reviews (
  id uuid primary key default gen_random_uuid(),
  product_id text not null,
  order_id text not null,
  customer_email text not null,
  display_name text not null,
  rating smallint not null,
  comment text not null default '',
  status text not null default 'pending',
  created_at timestamptz not null default now(),
  published_at timestamptz,
  constraint product_reviews_rating_check check (rating >= 1 and rating <= 5),
  constraint product_reviews_status_check check (status in ('pending', 'published', 'hidden')),
  constraint product_reviews_email_product_unique unique (customer_email, product_id)
);

create index if not exists product_reviews_product_status_idx
  on public.product_reviews (product_id, status, created_at desc);

create index if not exists product_reviews_status_created_idx
  on public.product_reviews (status, created_at desc);

create index if not exists product_reviews_order_id_idx
  on public.product_reviews (order_id);

comment on table public.product_reviews is
  'Verified-purchase product reviews. One review per customer email per product. pending until admin publishes.';

alter table public.product_reviews enable row level security;

grant select, insert, update on table public.product_reviews to service_role;
