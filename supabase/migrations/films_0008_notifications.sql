-- Preferencias de aviso, suscripciones Web Push, registro de envíos y límites de búsqueda.

alter table public.films_profiles
  add column if not exists notify_arrivals boolean not null default true,
  add column if not exists notify_departures boolean not null default true,
  add column if not exists notify_cinema_week boolean not null default true,
  add column if not exists notify_daily_picks boolean not null default true,
  add column if not exists notify_cinema_opt_in boolean not null default false;

create table if not exists public.films_push_subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  user_agent text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists films_push_subscriptions_user_id_idx
  on public.films_push_subscriptions (user_id);

create table if not exists public.films_notification_log (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  dedupe_key text not null,
  sent_at timestamptz not null default now(),
  constraint films_notification_log_kind_check check (kind in (
    'arrival', 'departure', 'cinema_week', 'daily_picks', 'test'
  )),
  constraint films_notification_log_unique unique (user_id, kind, dedupe_key)
);

create index if not exists films_notification_log_user_sent_idx
  on public.films_notification_log (user_id, sent_at desc);

create table if not exists public.films_user_api_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null,
  created_at timestamptz not null default now(),
  constraint films_user_api_events_kind_check check (kind in ('search', 'add'))
);

create index if not exists films_user_api_events_user_kind_created_idx
  on public.films_user_api_events (user_id, kind, created_at desc);

alter table public.films_push_subscriptions enable row level security;
alter table public.films_notification_log enable row level security;
alter table public.films_user_api_events enable row level security;

drop policy if exists films_push_subscriptions_select on public.films_push_subscriptions;
create policy films_push_subscriptions_select
on public.films_push_subscriptions for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists films_push_subscriptions_insert on public.films_push_subscriptions;
create policy films_push_subscriptions_insert
on public.films_push_subscriptions for insert to authenticated
with check ((select auth.uid()) = user_id);

drop policy if exists films_push_subscriptions_update on public.films_push_subscriptions;
create policy films_push_subscriptions_update
on public.films_push_subscriptions for update to authenticated
using ((select auth.uid()) = user_id)
with check ((select auth.uid()) = user_id);

drop policy if exists films_push_subscriptions_delete on public.films_push_subscriptions;
create policy films_push_subscriptions_delete
on public.films_push_subscriptions for delete to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists films_notification_log_select on public.films_notification_log;
create policy films_notification_log_select
on public.films_notification_log for select to authenticated
using ((select auth.uid()) = user_id);

grant select, insert, update, delete on table public.films_push_subscriptions to authenticated;
grant select on table public.films_notification_log to authenticated;

grant select, insert, update, delete on table public.films_push_subscriptions to service_role;
grant select, insert, update, delete on table public.films_notification_log to service_role;
grant select, insert, update, delete on table public.films_user_api_events to service_role;
