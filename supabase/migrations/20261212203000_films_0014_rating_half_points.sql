-- Nota personal en medios puntos (1; 1,5; … 10). Antes era un entero del 1 al 10.
-- Las notas guardadas no cambian: 8 pasa a 8.0.

alter table public.films_user_status
  drop constraint if exists films_user_status_rating_check;

alter table public.films_user_status
  alter column rating type numeric(3, 1) using rating::numeric(3, 1);

alter table public.films_user_status
  add constraint films_user_status_rating_check
  check (rating is null or (rating between 1 and 10 and rating * 2 = trunc(rating * 2)));

comment on column public.films_user_status.rating is
  'Nota personal del 1 al 10 en pasos de 0,5. Solo tiene sentido en watched.';

notify pgrst, 'reload schema';
