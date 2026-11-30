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
