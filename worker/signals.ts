import type { FilmsEnv } from './db'

type MovieBits = {
  tmdb_id: number | null
  title: string | null
  original_title: string | null
  genres: string[] | null
  original_language: string | null
}

type StatusRow = {
  user_id: string
  status: string
  rating: number | null
  watched_at: string | null
  films_movies: MovieBits | MovieBits[] | null
}

type ListRow = {
  user_id: string
  name: string
  description: string | null
  films_list_items: Array<{
    position: number
    films_movies: MovieBits | MovieBits[] | null
  }> | null
}

export async function loadUserSignals(env: FilmsEnv) {
  const [statuses, lists] = await Promise.all([
    rest<StatusRow[]>(
      env,
      'films_user_status?select=user_id,status,rating,watched_at,films_movies(tmdb_id,title,original_title,genres,original_language)',
    ),
    rest<ListRow[]>(
      env,
      'films_lists?select=user_id,name,description,films_list_items(position,films_movies(tmdb_id,title,original_title,genres,original_language))',
    ),
  ])
  const users = new Map<string, UserBucket>()
  const bucket = (userId: string) => {
    const current = users.get(userId)
    if (current) return current
    const created: UserBucket = { user_id: userId, watched: [], watchlist: [], not_interested: [], lists: [] }
    users.set(userId, created)
    return created
  }
  for (const row of statuses) {
    const entry = { ...presentMovie(row.films_movies), rating: row.rating, watched_at: row.watched_at }
    const target = bucket(row.user_id)
    if (row.status === 'watched') target.watched.push(entry)
    else if (row.status === 'watchlist') target.watchlist.push(entry)
    else if (row.status === 'not_interested') target.not_interested.push(entry)
  }
  for (const list of lists) {
    const items = [...(list.films_list_items ?? [])].sort((a, b) => a.position - b.position)
    bucket(list.user_id).lists.push({
      name: list.name,
      description: list.description,
      movies: items.map((item) => presentMovie(item.films_movies)),
    })
  }
  return { users: [...users.values()] }
}

type UserBucket = {
  user_id: string
  watched: ReturnType<typeof signalMovie>[]
  watchlist: ReturnType<typeof signalMovie>[]
  not_interested: ReturnType<typeof signalMovie>[]
  lists: { name: string; description: string | null; movies: ReturnType<typeof signalMovie>[] }[]
}

function presentMovie(value: MovieBits | MovieBits[] | null) {
  return signalMovie(Array.isArray(value) ? value[0] : value)
}

function signalMovie(movie: MovieBits | null | undefined) {
  return {
    tmdb_id: movie?.tmdb_id ?? null,
    title: movie?.original_title || movie?.title || null,
    original_title: movie?.original_title ?? null,
    genres: movie?.genres ?? [],
    original_language: movie?.original_language ?? null,
  }
}

async function rest<T>(env: FilmsEnv, path: string): Promise<T> {
  const response = await fetch(`${env.SUPABASE_URL}/rest/v1/${path}`, {
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      Authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      Accept: 'application/json',
    },
  })
  if (!response.ok) {
    const detail = await response.text()
    throw new Error(`Supabase ${response.status}: ${detail.slice(0, 300)}`)
  }
  return (await response.json()) as T
}
