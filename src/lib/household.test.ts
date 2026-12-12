import { describe, expect, it } from 'vitest'
import { householdNote, householdWatchlist, partnerStatusNote, readWatchlistMode } from '@/lib/household'
import type { UserStatus, WatchStatus } from '@/lib/types'

const ME = 'me'
const PARTNER = 'partner'

const row = (user: string, movie: string, status: WatchStatus, created = '2026-12-01T00:00:00Z'): UserStatus => ({
  id: `${user}-${movie}`,
  user_id: user,
  movie_id: movie,
  status,
  rating: null,
  watched_at: status === 'watched' ? created : null,
  created_at: created,
})

describe('householdWatchlist', () => {
  it('une las dos listas sin repetir', () => {
    const mine = [row(ME, 'a', 'watchlist'), row(ME, 'b', 'watchlist')]
    const partner = [row(PARTNER, 'b', 'watchlist'), row(PARTNER, 'c', 'watchlist')]
    const result = householdWatchlist(mine, partner, ME)
    expect(result.map((entry) => entry.movieId).sort()).toEqual(['a', 'b', 'c'])
    expect(result.find((entry) => entry.movieId === 'b')?.wantedBy.sort()).toEqual([ME, PARTNER])
  })

  it('quita las que ya ha visto todo el hogar y marca las que vio uno', () => {
    const mine = [row(ME, 'a', 'watchlist'), row(ME, 'b', 'watched')]
    const partner = [row(PARTNER, 'a', 'watched'), row(PARTNER, 'b', 'watchlist'), row(PARTNER, 'c', 'watchlist'), row(PARTNER, 'd', 'watched')]
    const result = householdWatchlist(mine, partner, ME)
    expect(result.map((entry) => entry.movieId).sort()).toEqual(['a', 'b', 'c'])
    expect(result.find((entry) => entry.movieId === 'a')?.watchedBy).toEqual([PARTNER])
    expect(result.find((entry) => entry.movieId === 'b')?.watchedBy).toEqual([ME])
  })

  it('no la oculta si a uno no le interesa, pero lo dice', () => {
    const result = householdWatchlist([row(ME, 'a', 'not_interested')], [row(PARTNER, 'a', 'watchlist')], ME)
    expect(result).toHaveLength(1)
    expect(result[0].notInterestedBy).toEqual([ME])
  })

  it('ordena por la primera vez que alguien la añadió, la más reciente arriba', () => {
    const mine = [row(ME, 'old', 'watchlist', '2026-01-01T00:00:00Z'), row(ME, 'new', 'watchlist', '2026-06-01T00:00:00Z')]
    const partner = [row(PARTNER, 'new', 'watchlist', '2026-03-01T00:00:00Z')]
    const result = householdWatchlist(mine, partner, ME)
    expect(result.map((entry) => entry.movieId)).toEqual(['new', 'old'])
    expect(result[0].addedAt).toBe('2026-03-01T00:00:00Z')
  })

  it('sin hogar es mi lista', () => {
    const result = householdWatchlist([row(ME, 'a', 'watchlist'), row(ME, 'b', 'watched')], [], ME)
    expect(result.map((entry) => entry.movieId)).toEqual(['a'])
  })
})

describe('readWatchlistMode', () => {
  it('por defecto es la del hogar', () => {
    expect(readWatchlistMode({ getItem: () => null })).toBe('ours')
    expect(readWatchlistMode({ getItem: () => 'mine' })).toBe('mine')
    expect(readWatchlistMode(null)).toBe('ours')
  })
})

describe('householdNote', () => {
  it('dice quién la quiere y quién la vio', () => {
    const [entry] = householdWatchlist([row(ME, 'a', 'watched')], [row(PARTNER, 'a', 'watchlist')], ME)
    expect(householdNote(entry, ME)).toBe('La quiere ver la otra persona, tú ya la viste')
    const [both] = householdWatchlist([row(ME, 'b', 'watchlist')], [row(PARTNER, 'b', 'watchlist')], ME)
    expect(householdNote(both, ME)).toBe('La queréis ver los dos')
  })
})

describe('partnerStatusNote', () => {
  it('prioriza la nota si la vio', () => {
    expect(partnerStatusNote([{ ...row(PARTNER, 'a', 'watched'), rating: 8 }])).toBe('La otra persona la vio y le puso un 8.')
    expect(partnerStatusNote([row(PARTNER, 'a', 'watchlist')])).toBe('La otra persona la tiene en Para ver.')
    expect(partnerStatusNote([])).toBeNull()
  })
})

describe('nombres del hogar', () => {
  const nameOf = (id: string) => (id === PARTNER ? 'Vane' : null)
  it('usa el nombre si lo hay', () => {
    const [entry] = householdWatchlist([row(ME, 'a', 'watched')], [row(PARTNER, 'a', 'watchlist')], ME)
    expect(householdNote(entry, ME, nameOf)).toBe('La quiere ver Vane, tú ya la viste')
    const [both] = householdWatchlist([row(ME, 'b', 'watchlist')], [row(PARTNER, 'b', 'watchlist')], ME)
    expect(householdNote(both, ME, nameOf)).toBe('La queréis ver tú y Vane')
    expect(partnerStatusNote([{ ...row(PARTNER, 'a', 'watched'), rating: 9 }], nameOf)).toBe('Vane la vio y le puso un 9.')
  })
})
