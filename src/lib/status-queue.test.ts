import { describe, expect, it } from 'vitest'
import { enqueueStatus, isNetworkFailure, overlayPending, type PendingStatus } from '@/lib/status-queue'
import type { UserStatus } from '@/lib/types'

const op = (movieId: string, desired: PendingStatus['desired'], userId = 'u1'): PendingStatus => ({
  userId,
  movieId,
  desired,
  queuedAt: '2026-12-12T10:00:00Z',
})

const server: UserStatus = {
  id: 's1',
  user_id: 'u1',
  movie_id: 'm1',
  status: 'watchlist',
  rating: null,
  watched_at: null,
  created_at: '2026-12-01T00:00:00Z',
}

describe('cola de estados sin conexión', () => {
  it('se queda solo con la última intención por película y usuario', () => {
    let queue: PendingStatus[] = []
    queue = enqueueStatus(queue, op('m1', { status: 'watchlist', rating: null, watchedAt: null }))
    queue = enqueueStatus(queue, op('m1', { status: 'watched', rating: 8, watchedAt: '2026-12-12T10:00:00Z' }))
    queue = enqueueStatus(queue, op('m1', null, 'u2'))
    expect(queue).toHaveLength(2)
    expect(queue.find((item) => item.userId === 'u1')?.desired?.status).toBe('watched')
  })

  it('aplica lo pendiente encima de lo que viene del servidor', () => {
    const queue = [op('m1', { status: 'watched', rating: 9, watchedAt: '2026-12-12T10:00:00Z' }), op('m2', null)]
    const statuses = overlayPending([server, { ...server, id: 's2', movie_id: 'm2' }], queue, 'u1')
    expect(statuses).toHaveLength(1)
    expect(statuses[0]).toMatchObject({ id: 's1', movie_id: 'm1', status: 'watched', rating: 9, created_at: server.created_at })
  })

  it('no toca nada de otra cuenta', () => {
    expect(overlayPending([server], [op('m1', null, 'u2')], 'u1')).toEqual([server])
  })
})

describe('isNetworkFailure', () => {
  it('reconoce los fallos de red de fetch y no los del servidor', () => {
    expect(isNetworkFailure({ message: 'No se ha podido completar', detail: 'TypeError: Failed to fetch' }, true)).toBe(true)
    expect(isNetworkFailure({ message: 'Load failed' }, true)).toBe(true)
    expect(isNetworkFailure({ message: 'new row violates row-level security policy' }, true)).toBe(false)
    expect(isNetworkFailure(new Error('lo que sea'), false)).toBe(true)
  })
})
