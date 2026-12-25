-- Avisos nativos de la app de iOS: un identificador de Apple por dispositivo.

create table if not exists public.films_apns_devices (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  token text not null unique,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint films_apns_devices_token_check check (token ~ '^[0-9a-f]{64,200}$')
);

create index if not exists films_apns_devices_user_id_idx on public.films_apns_devices (user_id);

alter table public.films_apns_devices enable row level security;

drop policy if exists films_apns_devices_select on public.films_apns_devices;
create policy films_apns_devices_select
on public.films_apns_devices for select to authenticated
using ((select auth.uid()) = user_id);

drop policy if exists films_apns_devices_delete on public.films_apns_devices;
create policy films_apns_devices_delete
on public.films_apns_devices for delete to authenticated
using ((select auth.uid()) = user_id);

revoke all on table public.films_apns_devices from public;
revoke all on table public.films_apns_devices from anon;
revoke all on table public.films_apns_devices from authenticated;
grant select, delete on table public.films_apns_devices to authenticated;
grant select, delete on table public.films_apns_devices to service_role;

-- Alta por función: si otra persona entra en el mismo iPhone, el dispositivo pasa a su cuenta y deja de recibir los avisos de la anterior.
create or replace function public.films_register_apns_device(p_token text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null then
    raise exception 'Hay que iniciar sesión.';
  end if;
  insert into public.films_apns_devices as d (user_id, token)
  values ((select auth.uid()), lower(p_token))
  on conflict (token) do update set user_id = excluded.user_id, updated_at = now();
end;
$$;

revoke all on function public.films_register_apns_device(text) from public;
revoke execute on function public.films_register_apns_device(text) from anon;
grant execute on function public.films_register_apns_device(text) to authenticated;

notify pgrst, 'reload schema';
