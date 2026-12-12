import type { Availability } from '@/lib/types'
export const PROVIDERS: Record<string, { label: string; className: string }> = {
  netflix: { label: 'Netflix', className: 'bg-[#e50914] text-white' },
  prime: { label: 'Prime Video', className: 'bg-[#1a98ff] text-white' },
  appletv_plus: { label: 'Apple TV+', className: 'bg-white text-black' },
  appletv_store: { label: 'Apple TV', className: 'bg-[#2a2a2e] text-white ring-1 ring-white/25' },
}

export const TYPE_LABEL: Record<string, string> = {
  subscription: 'Suscripción',
  rent: 'Alquiler',
  buy: 'Compra',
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
