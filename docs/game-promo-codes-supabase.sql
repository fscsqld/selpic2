-- Tetris / Name Match final-level promo code registrations (server log + signed-in wallet).
-- Run in Supabase SQL Editor (same project as newsletter / contact_messages).
-- Safe to re-run. APIs use the service role; RLS blocks anon/authenticated direct table access.

create table if not exists public.game_promo_registrations (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  source text not null default 'game_level_5',
  score int,
  level int,
  client_ip text,
  user_id uuid,
  created_at timestamptz not null default now()
);

alter table public.game_promo_registrations
  add column if not exists user_id uuid;

alter table public.game_promo_registrations
  add column if not exists revoked_at timestamptz;

create unique index if not exists game_promo_registrations_code_lower_unique
  on public.game_promo_registrations (lower(trim(code)));

-- Recreate so a revoked reward no longer blocks the same signed-in player from earning a new code.
drop index if exists game_promo_registrations_user_reward_unique;
create unique index game_promo_registrations_user_reward_unique
  on public.game_promo_registrations (user_id)
  where user_id is not null and source = 'game_level_5' and revoked_at is null;

create index if not exists game_promo_registrations_created_at_idx
  on public.game_promo_registrations (created_at desc);

create index if not exists game_promo_registrations_user_id_idx
  on public.game_promo_registrations (user_id)
  where user_id is not null;

create index if not exists game_promo_registrations_active_created_at_idx
  on public.game_promo_registrations (created_at desc)
  where revoked_at is null;

alter table public.game_promo_registrations enable row level security;

-- Quick checks:
-- select code, source, level, score, user_id, revoked_at, created_at from public.game_promo_registrations order by created_at desc limit 20;
