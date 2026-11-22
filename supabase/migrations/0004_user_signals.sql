-- Nota personal del 1 al 10 y estado «no me interesa».
-- Solo el dueño lee y escribe films_user_status (las políticas de 0001 no cambian).

alter table public.films_user_status
  drop constraint if exists films_user_status_status_check;

alter table public.films_user_status
  add constraint films_user_status_status_check
  check (status in ('watched', 'watchlist', 'not_interested'));

alter table public.films_user_status
  drop constraint if exists films_user_status_rating_check;

alter table public.films_user_status
  add constraint films_user_status_rating_check
  check (rating is null or rating between 1 and 10);

comment on column public.films_user_status.status is
  'watched, watchlist o not_interested. Una fila por persona y película.';
comment on column public.films_user_status.rating is
  'Nota personal del 1 al 10, solo tiene sentido en watched.';
