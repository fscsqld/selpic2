-- First-touch UTM / referrer fields for Admin Traffic sources.
-- Apply in Supabase SQL Editor. Service role is used by Next APIs.

alter table public.site_pageviews
  add column if not exists utm_source text,
  add column if not exists utm_medium text,
  add column if not exists utm_campaign text,
  add column if not exists utm_content text,
  add column if not exists utm_term text,
  add column if not exists landing_path text;

create index if not exists site_pageviews_day_utm_source_idx
  on public.site_pageviews (day, utm_source);
