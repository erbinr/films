-- Esqueleto de las seis películas de ejemplo.
-- Solo identidad, año y las notas que no vienen de TMDB (IMDb y Rotten Tomatoes).
-- Sinopsis, póster, tráiler, géneros y dónde verlas las rellena el Worker
-- (POST /api/admin/ingest o POST /api/admin/refresh) consultando TMDB.
-- updated_at queda en 2000-01-01 para que el primer refresh las recoja.
-- Las sugerencias son texto editorial, no metadatos de TMDB.

insert into public.films_movies (
  tmdb_id,
  imdb_id,
  title,
  year,
  imdb_rating,
  rt_score,
  updated_at
)
values
  (687163, 'tt12042730', 'Project Hail Mary', 2026, 8.2, 95, '2000-01-01T00:00:00Z'),
  (693134, 'tt15239678', 'Dune: Part Two', 2024, 8.4, 92, '2000-01-01T00:00:00Z'),
  (1317149, 'tt31514146', 'I Swear', 2025, 8.3, 96, '2000-01-01T00:00:00Z'),
  (911430, 'tt16311594', 'F1', 2025, 7.6, 82, '2000-01-01T00:00:00Z'),
  (812583, 'tt14364480', 'Wake Up Dead Man: A Knives Out Mystery', 2025, 7.3, 92, '2000-01-01T00:00:00Z'),
  (1054867, 'tt30144839', 'One Battle After Another', 2025, 7.6, 94, '2000-01-01T00:00:00Z')
on conflict (tmdb_id) do update
set
  imdb_id = excluded.imdb_id,
  imdb_rating = excluded.imdb_rating,
  rt_score = excluded.rt_score;

insert into public.films_daily_suggestions (date, movie_id, position, reason)
select current_date, movie.id, seed.position, seed.reason
from (
  values
    (687163, 1, 'Un profesor, una nave y un problema que no cabe en la pizarra.'),
    (693134, 2, 'La segunda parte de Dune, para verla con calma y en pantalla grande.'),
    (1317149, 3, 'La historia real de John Davidson. Corta, y con una crítica altísima.'),
    (911430, 4, 'Kosinski, Brad Pitt y un equipo de Fórmula 1 al borde del colapso.'),
    (812583, 5, 'Benoit Blanc vuelve: un asesinato que no encaja en la parroquia.'),
    (1054867, 6, 'Paul Thomas Anderson: un padre, una hija y un pasado que regresa.')
) as seed (tmdb_id, position, reason)
join public.films_movies as movie on movie.tmdb_id = seed.tmdb_id
on conflict (date, movie_id) do update
set
  position = excluded.position,
  reason = excluded.reason;
