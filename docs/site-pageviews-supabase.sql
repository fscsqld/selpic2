-- Storefront daily traffic (anonymous pageviews / unique visitors).
-- Run once in Supabase SQL Editor (same project as newsletter / contact_messages).
-- APIs use the service role; RLS blocks anon/authenticated direct table access.

create table if not exists public.site_pageviews (
  id uuid primary key default gen_random_uuid(),
  visitor_id text not null,
  day date not null,
  path text not null default '/',
  referrer text,
  created_at timestamptz not null default now()
);

create index if not exists site_pageviews_day_idx
  on public.site_pageviews (day desc);

create index if not exists site_pageviews_day_visitor_idx
  on public.site_pageviews (day, visitor_id);

create index if not exists site_pageviews_created_at_idx
  on public.site_pageviews (created_at desc);

alter table public.site_pageviews enable row level security;

grant select, insert, update, delete on table public.site_pageviews to service_role;

-- Marketing view: exclude operator / Cursor browsers from shop visitors.
alter table public.site_pageviews
  add column if not exists is_internal boolean not null default false;

create index if not exists site_pageviews_day_internal_idx
  on public.site_pageviews (day, is_internal);

-- First-touch UTM / landing path for Admin Traffic sources.
alter table public.site_pageviews
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists utm_content text,
  add column if not exists utm_term text,
  add column if not exists landing_path text;

create index if not exists site_pageviews_day_utm_source_idx
  on public.site_pageviews (day, utm_source);

create table if not exists public.traffic_internal_visitors (
  visitor_id text primary key,
  note text,
  created_at timestamptz not null default now(),
  created_by text
);

alter table public.traffic_internal_visitors enable row level security;

grant select, insert, update, delete on table public.traffic_internal_visitors to service_role;

-- Quick checks:
-- select day, count(*) as pageviews, count(distinct visitor_id) as unique_visitors
-- from public.site_pageviews
-- group by day
-- order by day desc
-- limit 14;
