import type { CastMember } from '@/lib/types'

export function asMainCast(value: unknown): CastMember[] | null {
  if (!Array.isArray(value)) return null
  const rows: CastMember[] = []
  for (const item of value) {
    if (!item || typeof item !== 'object') continue
    const row = item as Record<string, unknown>
    const name = typeof row.name === 'string' ? row.name.trim() : ''
    if (!name) continue
    rows.push({
      tmdb_id: typeof row.tmdb_id === 'number' ? row.tmdb_id : 0,
      name,
      character: typeof row.character === 'string' && row.character.trim() ? row.character.trim() : null,
      profile_url: typeof row.profile_url === 'string' && row.profile_url.trim() ? row.profile_url.trim() : null,
      order: typeof row.order === 'number' ? row.order : rows.length,
    })
  }
  return rows
}

// Comparación sin mayúsculas ni tildes: «penelope» encuentra a «Penélope».
export function fold(value: string): string {
  return value.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase('es')
}

type WithCast = { id: string; year: number | null; main_cast: CastMember[] | null }

export type PersonRole<M> = { movie: M; member: CastMember }

// Películas del catálogo en las que actúa una persona (por su id de TMDB), de la más reciente a la más antigua.
export function moviesWithPerson<M extends WithCast>(movies: M[], tmdbId: number): PersonRole<M>[] {
  if (!tmdbId) return []
  const roles: PersonRole<M>[] = []
  for (const movie of movies) {
    const member = movie.main_cast?.find((item) => item.tmdb_id === tmdbId)
    if (member) roles.push({ movie, member })
  }
  return roles.sort((a, b) => (b.movie.year ?? 0) - (a.movie.year ?? 0) || a.movie.id.localeCompare(b.movie.id))
}

export type PersonMatch = { tmdb_id: number; name: string; profile_url: string | null; count: number }

// Personas del reparto cuyo nombre coincide con la búsqueda, con cuántas películas tienen en el catálogo.
export function matchPeople(movies: WithCast[], query: string, limit = 6): PersonMatch[] {
  const needle = fold(query.trim())
  if (needle.length < 3) return []
  const people = new Map<number, PersonMatch>()
  for (const movie of movies) {
    for (const member of movie.main_cast ?? []) {
      if (!member.tmdb_id || !fold(member.name).includes(needle)) continue
      const known = people.get(member.tmdb_id)
      if (known) {
        known.count += 1
        known.profile_url = known.profile_url ?? member.profile_url
      } else {
        people.set(member.tmdb_id, { tmdb_id: member.tmdb_id, name: member.name, profile_url: member.profile_url, count: 1 })
      }
    }
  }
  return [...people.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, 'es')).slice(0, limit)
}
