-- Films 0020: sorteo con IA (solo Erbin y Vane).
-- Solo films_*. Añade una columna y dos tablas; no borra datos.
--
-- - films_profiles.ai_provider: proveedor elegido en Perfil (gemini | claude). Lo escribe cada uno en su fila,
--   con la política de films_profiles que ya existe.
-- - films_ai_sessions: conversación del sorteo y su JSON de contexto (el que va en caché). Solo el Worker
--   (service_role) la lee y la escribe; el Worker filtra por user_id, así que cada conversación es de su dueño.
-- - films_ai_usage: una fila por llamada a la IA (tokens y coste). Solo el Worker la escribe y la lee; el
--   navegador no tiene ningún permiso. El total compartido lo sirve el Worker solo a Erbin y Vane.
-- Sin políticas para anon ni authenticated: con RLS activado, el navegador no puede leer ni escribir.

alter table public.films_profiles
  add column if not exists ai_provider text;

alter table public.films_profiles
  drop constraint if exists films_profiles_ai_provider_check;
alter table public.films_profiles
  add constraint films_profiles_ai_provider_check check (ai_provider is null or ai_provider in ('gemini', 'claude'));

comment on column public.films_profiles.ai_provider is
  'Proveedor del sorteo con IA elegido en Perfil (gemini | claude). Si no tiene clave en el Worker, se usa el otro.';

create table if not exists public.films_ai_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  options jsonb not null,
  country text not null,
  candidate_ids uuid[] not null,
  context text not null,
  context_hash text not null,
  messages jsonb not null default '[]'::jsonb,
  turns jsonb not null default '[]'::jsonb,
  recommended uuid[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

comment on table public.films_ai_sessions is
  'Conversaciones del sorteo con IA. context = JSON de candidatas que se manda a la IA; candidate_ids[i] es la referencia p{i+1}.';

create index if not exists films_ai_sessions_user_created_idx on public.films_ai_sessions (user_id, created_at desc);
create index if not exists films_ai_sessions_user_hash_idx on public.films_ai_sessions (user_id, context_hash);

alter table public.films_ai_sessions enable row level security;
revoke all on table public.films_ai_sessions from public;
revoke all on table public.films_ai_sessions from anon;
revoke all on table public.films_ai_sessions from authenticated;
grant select, insert, update, delete on table public.films_ai_sessions to service_role;

create table if not exists public.films_ai_usage (
  id bigint generated always as identity primary key,
  user_id uuid references auth.users (id) on delete set null,
  session_id uuid references public.films_ai_sessions (id) on delete set null,
  provider text not null,
  model text not null,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cached_tokens integer not null default 0,
  cache_write_tokens integer not null default 0,
  cost_usd numeric(12, 6),
  created_at timestamptz not null default now(),
  constraint films_ai_usage_provider_check check (provider in ('gemini', 'claude')),
  constraint films_ai_usage_tokens_check check (
    input_tokens >= 0 and output_tokens >= 0 and cached_tokens >= 0 and cache_write_tokens >= 0
  )
);

comment on table public.films_ai_usage is
  'Gasto del sorteo con IA: una fila por llamada. input_tokens = entrada sin caché; cached_tokens = leída de caché; cache_write_tokens = escrita en caché. cost_usd null = modelo sin precio en el Worker.';

create index if not exists films_ai_usage_user_id_idx on public.films_ai_usage (user_id);
create index if not exists films_ai_usage_session_id_idx on public.films_ai_usage (session_id);
create index if not exists films_ai_usage_created_at_idx on public.films_ai_usage (created_at);

alter table public.films_ai_usage enable row level security;
revoke all on table public.films_ai_usage from public;
revoke all on table public.films_ai_usage from anon;
revoke all on table public.films_ai_usage from authenticated;
grant select, insert on table public.films_ai_usage to service_role;

notify pgrst, 'reload schema';
