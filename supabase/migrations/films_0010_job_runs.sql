-- Registro de ejecuciones del despachador de tareas del Worker (un solo cron cada 10 minutos).
-- Solo añade una tabla. No borra datos. Solo service_role (el Worker); anon y authenticated no ven nada.

create table if not exists public.films_job_runs (
  id uuid primary key default gen_random_uuid(),
  job text not null,
  period_key text not null,
  status text not null default 'running',
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  duration_ms integer,
  error text,
  details jsonb,
  constraint films_job_runs_job_check check (job in ('cinema', 'weekly_refresh', 'daily', 'purge')),
  constraint films_job_runs_status_check check (status in ('running', 'ok', 'error', 'partial')),
  constraint films_job_runs_period_key_check check (char_length(btrim(period_key)) > 0),
  constraint films_job_runs_duration_check check (duration_ms is null or duration_ms >= 0)
);

comment on table public.films_job_runs is
  'Una fila por intento del despachador. period_key: 2026-W50 (semanal), 2026-12-08 (diaria), 2026-12 (purga mensual), minuto UTC (cinema). status partial = tanda parcial de un trabajo por tandas.';

-- Como mucho una ejecución correcta por trabajo y periodo.
create unique index if not exists films_job_runs_one_ok_idx
  on public.films_job_runs (job, period_key)
  where status = 'ok';

-- Como mucho una ejecución en curso por trabajo (cerrojo atómico).
create unique index if not exists films_job_runs_one_running_idx
  on public.films_job_runs (job)
  where status = 'running';

create index if not exists films_job_runs_started_at_idx
  on public.films_job_runs (started_at desc);

create index if not exists films_job_runs_job_period_idx
  on public.films_job_runs (job, period_key, started_at desc);

alter table public.films_job_runs enable row level security;

revoke all on table public.films_job_runs from anon, authenticated;
grant select, insert, update, delete on table public.films_job_runs to service_role;
