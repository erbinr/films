# Films

Films — [films.erbinr.com](https://films.erbinr.com). Cloudflare Worker `films` (estáticos + API + crons) y tablas `films_*` en el proyecto Supabase `dfqftitrqwylvuidkefz`.

Sala pequeña para ver cine en casa. Sugerencias del día, catálogo, dónde verlas en Portugal, vistas, para ver y listas. La interfaz está en español (es-ES). El catálogo se puede mirar sin cuenta. Google solo hace falta para guardar.

El navegador habla con Supabase (Auth de Google y las tablas `films_*`). El Worker de Cloudflare no pinta la web: sirve el estático y, en `/api/admin/*`, pide a TMDB la ficha, el tráiler en inglés y la disponibilidad en PT, y la guarda con la service role. Quien ingesta solo manda título y año, o un id, más las notas de IMDb y Rotten Tomatoes si las tiene. Esas dos notas no están en TMDB.

No es un producto comercial. El pie de página lleva el aviso de TMDB.

## Arrancar en local

```bash
npm install
npm run dev -- --host 127.0.0.1 --port 43127
```

Abre http://127.0.0.1:43127. Sin la migración y sin Google verás el login. `?demo=1` entra con seis películas de ejemplo que viven solo en ese navegador. No llama a Supabase ni a TMDB.

```bash
npm test
npm run build
```

## Base de datos

Proyecto Supabase compartido con Bucky: `https://dfqftitrqwylvuidkefz.supabase.co`.

No toques las tablas de Bucky (`public.user`, `session`, `account`, `verification`, `profiles`, `accounts`, `categories`, `payment_methods`, `recurring_rules`, `transactions`, `fx_rates`, `crypto_holdings`, `invite_codes`, `invite_redemptions`, `ingest_tokens`, `_migrations`). Esta app solo crea tablas `films_` en `public`, con RLS.

En el SQL editor del proyecto, en este orden:

1. `supabase/migrations/0001_films.sql`
2. `supabase/migrations/0002_films_profiles.sql`
3. `supabase/migrations/0003_film_titles.sql`
4. `supabase/migrations/0004_user_signals.sql`
5. `supabase/migrations/films_0005_cinema.sql`
6. `supabase/migrations/films_0006_cinema_batches.sql`
7. Opcional: `supabase/seed_films.sql`

El seed solo inserta identidad (tmdb id, imdb id, título en inglés, año) y las notas IMDb/RT que no salen de TMDB, más un texto corto de sugerencia para el día en que lo ejecutes. Deja `updated_at` en 2000-01-01 a propósito, para que el primer refresh del Worker rellene póster, sinopsis, tráiler y dónde verlas. No inventa disponibilidad.

`0003_film_titles.sql` añade `original_language`, `title_es` y `title_en` (`title_pt` ya estaba). Después de desplegar, un `POST /api/admin/refresh` rellena esas columnas en las películas que aún no tienen `original_language`, aunque se hayan tocado hace poco. El título grande es el original; debajo van las otras dos lenguas entre ES, PT y EN.

La vía normal de cargar películas es `POST /api/admin/ingest`, no el seed.

Catálogo, disponibilidad y sugerencias: los lee cualquiera (también `anon`). Los escribe el service role, que salta RLS. Vistas, para ver y listas: cada cuenta solo lee y escribe sus filas. Una película está en vistas o en para ver, no en las dos.

## Google

El login normal es Google Identity Services en `films.erbinr.com`: el botón pide un ID token (con nonce) y el cliente llama a `supabase.auth.signInWithIdToken({ provider: 'google', token, nonce })`. El id de cliente es público y está en `wrangler.jsonc` como `GOOGLE_CLIENT_ID`. El navegador lo lee en `GET /api/config`. Si el script de Google no carga, el botón vuelve a `signInWithOAuth`.

En Google Cloud, en el cliente OAuth de tipo aplicación web (`865751711590-jkel1rcteaddsu5dcjm5ote3aoofmshv.apps.googleusercontent.com`):

- Authorized JavaScript origins: `https://films.erbinr.com`. Para probar en local, añade también `http://127.0.0.1:43127`.
- Authorized redirect URI, solo por el respaldo OAuth: `https://dfqftitrqwylvuidkefz.supabase.co/auth/v1/callback`.

En Supabase, Authentication → Providers → Google:

- Activa el proveedor y pega el client id y el client secret.
- En Authorized Client IDs tiene que estar ese mismo client id.
- Skip nonce check se queda apagado.

Authentication → URL configuration (hace falta para el respaldo OAuth):

- Site URL: `https://films.erbinr.com`
- Redirect URLs: `https://films.erbinr.com` y `https://films.erbinr.com/**`. Para local, `http://127.0.0.1:43127` y `http://127.0.0.1:43127/**`.

Apple se añade en `src/lib/auth-providers.ts` cuando el proveedor esté activo en Supabase.

La clave publicable del cliente ya está en `src/lib/supabase.ts`. No pongas ahí la service role.

## Secretos del Worker

Hacen falta tres, y no van en el repo ni en `wrangler.jsonc`. El primer `wrangler deploy` no los exige, para poder publicar solo con `CLOUDFLARE_API_TOKEN`. Después:

```bash
npx wrangler secret put TMDB_READ_TOKEN
npx wrangler secret put SUPABASE_SERVICE_ROLE_KEY
npx wrangler secret put INGEST_TOKEN
npx wrangler secret put OMDB_API_KEY
```

`OMDB_API_KEY` es opcional. El deploy funciona sin ella.

Cada `secret put` crea una versión y la publica.

| Secreto | Qué es |
| --- | --- |
| `TMDB_READ_TOKEN` | Read access token v4 de TMDB (https://www.themoviedb.org/settings/api). El Worker lo manda como `Authorization: Bearer`. |
| `SUPABASE_SERVICE_ROLE_KEY` | Service role del proyecto. Solo en el Worker. Escribe `films_movies`, `films_availability` y `films_daily_suggestions`. |
| `INGEST_TOKEN` | Un secreto largo que eliges tú. Protege `POST /api/admin/ingest` y `POST /api/admin/refresh`. |
| `OMDB_API_KEY` | Opcional. Clave de https://www.omdbapi.com/apikey.aspx. El cine la usa para IMDb y Rotten Tomatoes. Sin ella, solo salen si la película ya está en el catálogo. |

Para `wrangler dev`, copia `.dev.vars.example` a `.dev.vars` y rellena los tres. `.dev.vars` no se commitea.

`SUPABASE_URL` sí va en `wrangler.jsonc` porque es pública.

## Desplegar

La cuenta `908f89f96911353b8a509a6597ed2040` ya está en `wrangler.jsonc`. El único secreto de Cloudflare que hace falta en el entorno es el token de API. La zona `erbinr.com` tiene que estar en esa cuenta. El deploy crea el custom domain `films.erbinr.com` (DNS y certificado los pone Cloudflare). Si ese hostname ya tiene un CNAME, hay que quitarlo antes: un custom domain no se crea encima de un CNAME existente.

```bash
npm install
npm run build
export CLOUDFLARE_API_TOKEN=...
# opcional; si lo exportas, que coincida con wrangler.jsonc:
# export CLOUDFLARE_ACCOUNT_ID=908f89f96911353b8a509a6597ed2040
npx wrangler deploy
```

Eso publica el Worker `films` con los estáticos de `dist/`, fallback de SPA (`assets.not_found_handling = single-page-application`) y las rutas `/api/*` entrando primero al Worker. Hay un único cron, cada 10 minutos, y un despachador interno (`worker/dispatch.ts`) que decide qué toca: cartel de Forum Madeira, notificaciones diarias, refresco semanal de fichas TMDB y purga mensual del registro `films_job_runs`. Ver «Despachador de tareas» más abajo.

`npm run deploy` hace el build y luego `wrangler deploy`.

## Ingestar y refrescar

El cuerpo de ingest es título y año, o `tmdb_id` / `imdb_id`. Opcionales: `suggestion_date`, `reason`, `imdb_rating`, `rt_score`. `mark_as_suggestion_for` aplica a las que no traigan fecha propia. Hay un ejemplo en `supabase/ingest_sample.json`. Cambia la fecha al día que quieras en portada.

Por cada película el Worker, con como mucho 3 peticiones a TMDB en paralelo:

1. Resuelve el id (búsqueda por título y año si no viene).
2. Ficha en `language=es-ES`: título, sinopsis, géneros, duración, director, póster, backdrop, voto medio de TMDB, ids externos e título en portugués si TMDB lo tiene.
3. Vídeos en `language=en-US`: tráiler de YouTube en inglés.
4. `watch/providers` de Portugal, que es el dato de JustWatch, mapeado a `netflix`, `prime`, `appletv_plus` y `appletv_store` (`flatrate` → suscripción, `rent` → alquiler, `buy` → compra). El enlace es la página de JustWatch. TMDB no trae precio en euros.

Si TMDB responde 429, reintenta con espera. IMDb y RT solo se escriben cuando vienen en el JSON; un refresh no los borra. La nota de TMDB se enseña en la ficha únicamente si faltan las otras dos.

```bash
curl -sS -X POST https://films.erbinr.com/api/admin/ingest \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  --data @supabase/ingest_sample.json
```

Refresh de lo que lleve más de N días sin tocarse. N por defecto es 7. El máximo es 180, para que la caché de TMDB no pase de seis meses.

```bash
curl -sS -X POST https://films.erbinr.com/api/admin/refresh \
  -H "Authorization: Bearer $INGEST_TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"older_than_days":7}'
```

Señales de las cuentas (vistas con nota, para ver, no me interesa y listas), solo con el token de ingestión:

```bash
curl -sS https://films.erbinr.com/api/admin/user-signals \
  -H "Authorization: Bearer $INGEST_TOKEN"
```

## Cinema (Forum Madeira)

La página `/cinema` no pide cuenta. El Worker lee el cartel en JSON, no el HTML:

- Películas del cine: `GET https://www.cinemas.nos.pt/graphql/execute.json/cinemas/getMoviesbyTheaterID;theaterID=d895b009-af87-4393-b9e7-c334e231a903`
- Sesiones (el mismo agregador que «Ver sessões»): `GET https://www.cinemas.nos.pt/bin/cinemas/render/getMovieSessions.getMovieSessionsAggregator.json?aggregateMovieId=<id>`

El slug de la sala es `cinemas-nos-forum-madeira` (el nombre en minúsculas, espacios por guiones). La ficha para comprar lleva `?cinema=ForumMadeira`.

Las sesiones se guardan primero. TMDB llega en tandas posteriores y se cachea en `films_cinema_bill.tmdb_cache`. Al cerrar el cartel, las películas con ficha TMDB se vuelcan al catálogo permanente (ver «Catálogo permanente de la cartelera»). El país sale de `production_countries` / `origin_country` en la misma ficha de TMDB. IMDb y Rotten Tomatoes se reutilizan de `films_movies` si la película ya está en el catálogo; si no, y existe `OMDB_API_KEY`, una petición a OMDb por película, también en tandas y cacheada. No hace falta migración nueva.

Cada invocación gasta como mucho 36 subrequests (el plan Free corta a los 50). Un cartel de unas 20 películas sale en unas 5 invocaciones la primera vez, y en 2 cuando la caché de TMDB ya existe. El cron de cada 10 minutos sigue solo; `POST /api/admin/cinema/refresh` avanza una tanda y responde `done` / `pending`. `GET /api/cinema` devuelve lo que haya guardado y, como mucho, arranca una tanda en segundo plano.

```bash
curl -sS https://films.erbinr.com/api/admin/cinema \
  -H "Authorization: Bearer $INGEST_TOKEN"

curl -sS -X POST https://films.erbinr.com/api/admin/cinema/refresh \
  -H "Authorization: Bearer $INGEST_TOKEN"
```

El despachador ejecuta ese refresh a partir del lunes 06:00 UTC, una vez por semana ISO y por tandas de 3 fichas (fichas con más de 6 días). `POST /api/admin/refresh` sigue disponible a mano, con hasta 200 películas. El cartel del cine va en cada tick del cron de 10 minutos.

La respuesta es un resumen por película: `status` (`upserted` o `error`), `tmdb_id`, `movie_id`, título, disponibilidad y, si aplica, la sugerencia.

## Qué queda por hacer a mano

- Aplicar las migraciones, incluida `supabase/migrations/films_0006_cinema_batches.sql`, y repetir `POST /api/admin/cinema/refresh` hasta que `pending` sea 0.
- Crear el cliente OAuth de Google y activarlo en Supabase, con la Site URL y las redirect URLs de arriba.
- Sacar el read token de TMDB y la service role de Supabase.
- `npx wrangler deploy` con `CLOUDFLARE_API_TOKEN`, y después los tres `wrangler secret put`.
- Elegir un `INGEST_TOKEN` y lanzar el `curl` de ingest (ajusta `mark_as_suggestion_for`).

## Migraciones

La base es el proyecto Supabase compartido «bucky». Reglas para cada migración nueva:

- Un archivo por migración en `supabase/migrations/`, con nombre `<YYYYMMDDHHMMSS>_films_00NN_descripcion.sql` (sin el timestamp, la CLI de Supabase no la reconoce).
- Sin `begin;` / `commit;`: cada migración ya va en su propia transacción.
- Para cada función nueva en `public`: `revoke all ... from public;`, `revoke execute ... from anon;` (Supabase da EXECUTE a `anon` por defecto) y `grant execute ... to authenticated;` solo si hace falta. Mejor con `set search_path = ''` y nombres totalmente calificados.
- Si se reemplazan políticas RLS, `drop policy if exists` de todas las que sustituye.
- Tocar solo objetos `films_*`.
- Terminar siempre con `notify pgrst, 'reload schema';`.
- No se aplica desde el PR: se aplica en Supabase antes de fusionar el PR que la necesita.
- Las migraciones antiguas sin timestamp (`0001` a `films_0010`) se quedan con su nombre; en la base están registradas con su propia versión.

## Hogar

- `20261212162558_films_0011_household_status_select.sql`: los miembros del hogar leen los estados de los demás (función `films_household_members`, security definer, para no chocar con la RLS de `films_profiles`).
- `20261212162603_films_0012_household_profiles_together.sql`: nombre y foto de cada miembro (`display_name`, `avatar_url`, que el cliente copia de Google), el permiso `household_can_mark` y `films_mark_watched_together` para «la vimos juntos».
- Sin la 0012 la app sigue funcionando: los demás aparecen como «la otra persona» y no se ofrece «la vimos juntos».

## Diario de visionados (wrapped)

- `20261212184148_films_0013_watch_log.sql`: tabla `films_watch_events` (un visionado = quién, qué película, qué día, casa o cine, y `session_id` compartido si la vieron juntos), `films_log_watch_together` y `films_wrapped(año, 'me' | 'household')`.
- `films_user_status` sigue siendo el estado actual. Solo se apunta un visionado si al marcar «Vista» queda activa la casilla «La vi hoy» (u otro día). Cambiar la nota no cuenta. Desde Cine, «La vi en el cine» apunta una ida al cine y añade la película al catálogo si aún no está.
- En `films_wrapped` el hogar es la unión sin duplicados: misma película y mismo día cuentan una vez, también en minutos. Una ida al cine es un día y un cine distintos.
- `20261212203000_films_0014_rating_half_points.sql`: la nota personal pasa de entero a `numeric(3,1)` en pasos de 0,5 (1 a 10). Las notas existentes no cambian. Hay que aplicarla antes de publicar la 0.14.0: con la columna entera, guardar un 7,5 falla.
- `20261212211500_films_0015_country_metascore.sql`: añade a `films_movies` el país de producción (`country_code`, ISO alfa-2) y el Metascore (`metascore`, 0-100). El Worker los rellena al ingestar y en el refresco semanal, así que las fichas antiguas se completan solas en unos días. Hay que aplicarla antes de publicar la 0.17.0: la app y el Worker ya piden esas columnas y sin ellas el catálogo no carga.
- Sin conexión, los visionados se guardan en su propia cola (`watch-queue`) con un id generado en el cliente, así reenviarlos no los duplica.

## Catálogo permanente de la cartelera

Desde la 0.20.0 (migraciones `20261212220000_films_0016_cinema_catalog.sql` y `20261213071000_films_0017_cinema_catalog_sync_v2.sql`, que corrige la función), toda película del cartel de NOS Forum Madeira con ficha TMDB entra en `films_movies` y no se borra nunca.

- Columnas nuevas en `films_movies`: `catalog_visible` (el flag), `catalog_source` (`catalog` o `cinema`), `in_cinema` (está en el cartel actual) y `cinema_left_at` (cuándo salió por última vez). En `films_cinema_bill`, `catalog_synced_for` guarda qué cartel ya se volcó.
- Al cerrar cada cartel (fase `ready`), el Worker llama una vez a `films_cinema_catalog_sync` (solo service role): inserta las que faltan sin pisar fichas existentes, marca `in_cinema`, completa notas que falten y oculta las de origen `cinema` que ya no están en el cartel y no tienen ninguna oferta en `films_availability`. Si falla, el siguiente tick lo reintenta. Gasta 2 subrequests (RPC y guardar la marca) del presupuesto del cinema (36).
- Un trigger en `films_availability` vuelve visible la ficha en cuanto llega una oferta (streaming, alquiler o compra, en cualquier país). No hay duplicados: la ingesta, «Buscar fuera» y el refresco semanal hacen upsert por `tmdb_id`, así que caen en la misma ficha.
- La app: la lista principal del catálogo enseña lo que se ve en casa en el país elegido más lo que está en cartelera («En cines»). Las ocultas salen al buscar por nombre, su ficha se abre y se pueden marcar como vistas (y entonces salen en Vistas). El sorteo sigue usando solo lo que se puede ver en casa.
- Añadir a mano una película oculta desde «Buscar fuera» la pasa a `catalog`: ya no se vuelve a ocultar sola.
- Los valores solo cambian en las transiciones (entra o sale del cartel, llega una oferta), así que `updated_at` no se toca en cada cartel y el refresco semanal sigue su orden.

## PWA y sin conexión

- `public/sw.js` es la plantilla. En el build, `vite.config.ts` (plugin `films-sw-precache`) le mete el id del build y la lista de ficheros a precachear, así que cada despliegue instala un service worker nuevo.
- `/assets/*` (con hash) va cache-first y con `Cache-Control: immutable`. La navegación va a la red y, sin red, al `index.html` guardado.
- El último catálogo se guarda en IndexedDB (`src/lib/offline-store.ts`) y se pinta al arrancar mientras llega el nuevo. Lo que se marca sin conexión (vista, para ver, nota, fecha) queda en una cola y se envía al volver la red, una intención por película.
- Los pósters de TMDB no se guardan en el service worker: llegan sin CORS y TMDB ya los sirve con un año de caché HTTP.

## Despachador de tareas

Un solo cron `*/10 * * * *`. En cada tick, `worker/dispatch.ts` decide qué toca con la lógica pura de `worker/scheduler.ts` y lo anota en `films_job_runs` (migración `films_0010_job_runs.sql`, solo `service_role`).

| Trabajo | Cuándo toca | Periodo (`period_key`) |
| --- | --- | --- |
| `cinema` | cada tick, con su propia lógica de frescura; solo se anota si hizo trabajo o falló | minuto UTC |
| `daily` (notificaciones + relleno de reparto) | desde las 18:00 UTC; solo recupera dentro del mismo día | `2026-12-08` |
| `weekly_refresh` | desde el lunes 06:00 UTC; se recupera hasta el domingo | `2026-W50` |
| `purge` | día 1 a partir de las 03:00 UTC; borra registros de más de 3 meses | `2026-12` |

- Un trabajo se da por hecho cuando existe una fila `ok` de su periodo (índice único parcial: solo una por trabajo y periodo).
- Cerrojo: una fila `running` por trabajo (índice único parcial). Caduca a los 15 minutos y cuenta como intento fallido.
- Reintentos: espera de 20 minutos tras un error y máximo 3 intentos por periodo.
- Como mucho un trabajo pesado por tick; si toca uno, el cinema espera al siguiente tick (el plan Free corta a 50 subrequests por invocación).
- El refresco semanal va por tandas: cada tanda queda `partial`, separadas al menos 15 minutos, hasta que no quede nada caducado y entonces `ok`.
- Domingo (cartel NOS), viernes y sábado (sugerencias) se deciden por el día del periodo, no por la hora a la que corra el tick.
- `GET /api/admin/jobs?limit=50` (con `Authorization: Bearer INGEST_TOKEN`) devuelve las últimas ejecuciones.
