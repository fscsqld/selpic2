-- Marketing traffic: internal/operator browser IDs + Cursor flag on pageviews.
-- Apply in Supabase SQL Editor. Service role is used by Next APIs.

alter table public.site_pageviews
  add column if not exists is_internal boolean not null default false;

create index if not exists site_pageviews_day_internal_idx
  on public.site_pageviews (day, is_internal);

create table if not exists public.traffic_internal_visitors (
  visitor_id text primary key,
  note text,
  created_at timestamptz not null default now(),
  created_by text
);

alter table public.traffic_internal_visitors enable row level security;

grant select, insert, update, delete on table public.traffic_internal_visitors to service_role;
