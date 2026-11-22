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

export function providerLabel(slug: string): string {
  return PROVIDERS[slug]?.label ?? slug
}
