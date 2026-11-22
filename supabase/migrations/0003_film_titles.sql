-- Títulos localizados. El título grande de la interfaz es original_title.
-- title_es, title_pt y title_en son las traducciones de TMDB (es-ES / pt-PT / en-US,
-- con es-MX y pt-BR de reserva). original_language decide cuáles se muestran.
-- Las filas ya cargadas tienen original_language a null; POST /api/admin/refresh
-- las vuelve a pedir a TMDB aunque updated_at sea reciente.

alter table public.films_movies
  add column if not exists original_language text,
  add column if not exists title_es text,
  add column if not exists title_en text;

alter table public.films_movies
  drop constraint if exists films_movies_original_language_check;

alter table public.films_movies
  add constraint films_movies_original_language_check
  check (original_language is null or original_language ~ '^[a-z]{2}$');

comment on column public.films_movies.original_language is
  'Código ISO 639-1 de TMDB (en, es, pt, ko…).';
comment on column public.films_movies.title_es is
  'Título en español (es-ES, o es-MX si no hay).';
comment on column public.films_movies.title_en is
  'Título en inglés (en-US).';
