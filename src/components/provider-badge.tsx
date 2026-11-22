import { cn } from 'cn'
import { formatEuro } from '@/lib/format'
import { PROVIDERS, TYPE_LABEL, providerLabel } from '@/lib/providers'
import type { Availability } from '@/lib/types'

export function ProviderBadges({ availability }: { availability: Availability[] }) {
  const local = availability.filter((row) => row.country === 'PT')
  const rows = local.length > 0 ? local : availability
  if (rows.length === 0) return <p className="text-sm text-muted-foreground">Sin datos de Portugal todavía.</p>
  return (
    <div className="flex flex-wrap gap-1.5">
      {rows.map((row) => (
        <span
          key={row.id}
          className={cn(
            'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide',
            PROVIDERS[row.provider]?.className ?? 'bg-secondary text-secondary-foreground',
          )}
        >
          {providerLabel(row.provider)}
          {row.type !== 'subscription' ? ` · ${priceOrType(row)}` : ''}
        </span>
      ))}
    </div>
  )
}

function priceOrType(row: Availability): string {
  if (row.price_eur != null) return formatEuro(row.price_eur)
  return TYPE_LABEL[row.type] ?? row.type
}
