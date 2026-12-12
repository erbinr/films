import { useState } from 'react'
import { cn } from 'cn'
import { formatEuro } from '@/lib/format'
import { nativeWatchUrl } from '@/lib/deep-links'
import { PROVIDERS, TYPE_LABEL, orderOffers, providerLabel } from '@/lib/providers'
import { usePrefs } from '@/prefs/prefs-context'
import { primaryTitle } from '@/components/movie-titles'
import type { Availability, MovieDetails } from '@/lib/types'

export function ProviderBadges({
  availability,
  movie,
  country,
  summary = false,
}: {
  availability: Availability[]
  movie?: Pick<MovieDetails, 'title' | 'original_title' | 'original_language' | 'title_es' | 'title_pt' | 'title_en'>
  country?: string
  /** Enseña solo la mejor opción y un botón para ver el resto. */
  summary?: boolean
}) {
  const prefs = usePrefs()
  const [expanded, setExpanded] = useState(false)
  const selected = country ?? prefs.country
  const names = prefs.providerNames
  const local = orderOffers(availability.filter((row) => row.country === selected))
  const collapsed = summary && !expanded && local.length > 1
  const rows = collapsed ? local.slice(0, 1) : local
  if (rows.length === 0) {
    return (
      <p className="text-sm text-muted-foreground">
        Sin oferta en {prefs.countryName} todavía.
      </p>
    )
  }
  const title = movie ? primaryTitle(movie) : ''
  return (
    <div className="flex flex-wrap items-center gap-1.5">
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
      {collapsed && (
        <button
          type="button"
          onClick={() => setExpanded(true)}
          className="inline-flex items-center rounded-full px-2 py-1 text-xs text-muted-foreground underline-offset-4 hover:text-foreground hover:underline"
        >
          {local.length - 1 === 1 ? 'y 1 opción más' : `y ${local.length - 1} opciones más`}
        </button>
      )}
    </div>
  )
}

function priceOrType(row: Availability): string {
  if (row.price_eur != null) return formatEuro(row.price_eur)
  return TYPE_LABEL[row.type] ?? row.type
}
