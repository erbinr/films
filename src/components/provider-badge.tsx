import { cn } from 'cn'
import { formatEuro } from '@/lib/format'
import { nativeWatchUrl } from '@/lib/deep-links'
import { PROVIDERS, TYPE_LABEL, providerLabel } from '@/lib/providers'
import { usePrefs } from '@/prefs/prefs-context'
import { primaryTitle } from '@/components/movie-titles'
import type { Availability, MovieDetails } from '@/lib/types'

export function ProviderBadges({
  availability,
  movie,
  country,
}: {
  availability: Availability[]
  movie?: Pick<MovieDetails, 'title' | 'original_title' | 'original_language' | 'title_es' | 'title_pt' | 'title_en'>
  country?: string
}) {
  const prefs = usePrefs()
  const selected = country ?? prefs.country
  const names = prefs.providerNames
  const local = availability.filter((row) => row.country === selected)
  const rows = local
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Sin oferta en {prefs.countryName} todavía.
      </p>
    )
  }
  const title = movie ? primaryTitle(movie) : ''
  return (
    <div className="flex flex-wrap gap-1.5">
      {rows.map((row) => {
        const label = providerLabel(row.provider, names[row.provider])
        const href = title ? nativeWatchUrl(row, title) : row.url
        return href ? (
          <a
            key={row.id}
            href={href}
            target="_blank"
            rel="noreferrer noopener"
            className={cn(
              'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide',
              PROVIDERS[row.provider]?.className ?? 'bg-secondary text-secondary-foreground',
            )}
          >
            {label}
            {row.type !== 'subscription' ? ` · ${priceOrType(row)}` : ''}
            <span className="ml-1 font-medium opacity-90">Ver</span>
          </a>
        ) : (
          <span
            key={row.id}
            className={cn(
              'inline-flex items-center rounded-full px-2.5 py-1 text-[11px] font-semibold tracking-wide',
              PROVIDERS[row.provider]?.className ?? 'bg-secondary text-secondary-foreground',
            )}
          >
            {label}
            {row.type !== 'subscription' ? ` · ${priceOrType(row)}` : ''}
          </span>
        )
      })}
    </div>
  )
}

function priceOrType(row: Availability): string {
  if (row.price_eur != null) return formatEuro(row.price_eur)
  return TYPE_LABEL[row.type] ?? row.type
}
