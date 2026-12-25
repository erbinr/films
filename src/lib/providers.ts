import type { Availability } from '@/lib/types'
// Lenguaje Sala: sin colores de marca; el nombre de la plataforma basta.
export const PROVIDERS: Record<string, { label: string }> = {
  netflix: { label: 'Netflix' },
  prime: { label: 'Prime Video' },
  appletv_plus: { label: 'Apple TV+' },
  appletv_store: { label: 'Apple TV' },
}

export const TYPE_LABEL: Record<string, string> = {
  subscription: 'Suscripción',
  rent: 'Alquiler',
  buy: 'Compra',
}

/** Lo que se hace con cada oferta. */
export const TYPE_ACTION: Record<string, string> = {
  subscription: 'Ver',
  rent: 'Alquilar',
  buy: 'Comprar',
}

export type WatchMode = 'ver' | 'alquilar' | 'comprar'

/** «Ver» si está incluida en alguna suscripción; si no, «Alquilar»; y «Comprar» si solo se vende. */
export function watchMode(rows: Availability[]): WatchMode | null {
  if (rows.length === 0) return null
  if (rows.some((row) => row.type === 'subscription')) return 'ver'
  return rows.some((row) => row.type === 'rent') ? 'alquilar' : 'comprar'
}

export function providerLabel(slug: string, name?: string | null): string {
  if (PROVIDERS[slug]?.label) return PROVIDERS[slug].label
  if (name?.trim()) return name.trim()
  return slug.replace(/_/g, ' ').replace(/\b\w/g, (letter) => letter.toUpperCase())
}

// Primero lo incluido en una suscripción, luego alquiler y compra del más barato al más caro.
export function orderOffers(rows: Availability[]): Availability[] {
  const rank = { subscription: 0, rent: 1, buy: 2 } as Record<string, number>
  return [...rows].sort((a, b) => {
    const byType = (rank[a.type] ?? 3) - (rank[b.type] ?? 3)
    if (byType !== 0) return byType
    if (a.price_eur == null || b.price_eur == null) return a.price_eur == null ? (b.price_eur == null ? 0 : 1) : -1
    return a.price_eur - b.price_eur
  })
}
