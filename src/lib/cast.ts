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
