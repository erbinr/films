import { Link } from 'react-router-dom'
import { ChevronRightIcon } from 'lucide-react'
import { useCatalog } from '@/catalog/catalog-context'
import { primaryTitle } from '@/components/movie-titles'
import { Poster } from '@/components/poster'
import { useMarkActions } from '@/components/use-mark-actions'
import { diaryByMonth, yearTotals } from '@/lib/diary'
import { formatRating, todayInLisbon } from '@/lib/format'
import type { MovieDetails, UserStatus } from '@/lib/types'
import { formatWatchDay } from '@/lib/watch-log'

// Vistas como diario: meses, y en cada fila el póster, el título, cuándo y tu nota grande.
export function WatchedDiary({ rows, nameOf, shared }: { rows: UserStatus[]; nameOf: (id: string) => string | null; shared: boolean }) {
  const catalog = useCatalog()
  const today = todayInLisbon()
  const year = today.slice(0, 4)
  const months = diaryByMonth(rows, today)
  const totals = yearTotals(
    months.flatMap((month) => month.rows.map((row) => ({ day: row.day, runtime: catalog.movieFor(row.movie_id)?.runtime ?? null }))),
    year,
  )

  return (
    <div className="mt-4 max-w-2xl">
      <Link to="/recuento" className="flex items-center justify-between gap-3 rounded-xl bg-[var(--butaca)] px-4 py-3 hover:bg-[var(--palco)]">
        <span>
          <span className="block font-serif text-lg font-semibold">{shared ? `Su ${year}` : `Tu ${year}`}</span>
          <span className="block text-xs text-muted-foreground">
            {totals.count === 1 ? '1 película' : `${totals.count} películas`}, {totals.hours === 1 ? '1 hora' : `${totals.hours} horas`}
          </span>
        </span>
        <span className="inline-flex items-center gap-0.5 text-sm text-[var(--accent)]">
          Recuento
          <ChevronRightIcon className="size-4" />
        </span>
      </Link>
      {months.map((month) => (
        <section key={month.month} aria-label={month.label}>
          <h2 className="mt-5 mb-0.5 text-[13px] text-muted-foreground">{month.label}</h2>
          <ul>
            {month.rows.map((row) => {
              const movie = catalog.movieFor(row.movie_id)
              if (!movie) return null
              const partner = catalog.partnerStatuses.find((item) => item.movie_id === row.movie_id && item.status === 'watched')
              return <DiaryRow key={row.movie_id} movie={movie} row={row} today={today} partner={partner ? (nameOf(partner.user_id) ?? 'la otra persona') : null} />
            })}
          </ul>
        </section>
      ))}
    </div>
  )
}

function DiaryRow({ movie, row, today, partner }: { movie: MovieDetails; row: UserStatus & { day: string }; today: string; partner: string | null }) {
  const catalog = useCatalog()
  const { openRate, elements } = useMarkActions(movie.id)
  const title = primaryTitle(movie)
  const when = formatWatchDay(row.day, today).replace(/^el /, '')
  return (
    <li className="grid grid-cols-[46px_minmax(0,1fr)_auto] items-center gap-3 border-b border-[var(--butaca)] py-2.5">
      <Link to={`/pelicula/${movie.id}`} viewTransition aria-hidden="true" tabIndex={-1} className="block aspect-[2/3] overflow-hidden rounded-[5px] bg-card">
        <Poster src={movie.poster_url} title={title} size="thumb" />
      </Link>
      <div className="min-w-0">
        <Link to={`/pelicula/${movie.id}`} viewTransition className="line-clamp-2 font-serif text-[15px] leading-tight font-semibold hover:text-[var(--accent)]">
          {title}
        </Link>
        <p className="mt-0.5 text-xs text-muted-foreground">
          <label className="relative inline-block cursor-pointer underline-offset-2 hover:underline">
            {when}
            <input
              type="date"
              aria-label={`Cambiar el día en que vieron ${title}`}
              value={row.day}
              max={today}
              onChange={(event) => {
                const day = event.target.value
                if (day) void catalog.setWatchedAt(movie.id, `${day}T12:00:00.000Z`)
              }}
              className="absolute inset-0 h-full w-full cursor-pointer opacity-0"
            />
          </label>
          {partner ? `, también ${partner}` : ''}
        </p>
      </div>
      <button
        type="button"
        onClick={openRate}
        aria-label={row.rating != null ? `Tu nota: ${formatRating(row.rating)}. Cambiarla` : 'Poner nota'}
        className="min-h-11 min-w-11 px-1 text-right font-serif text-xl font-semibold text-[var(--accent)] tabular-nums"
      >
        {row.rating != null ? formatRating(row.rating) : <span className="font-sans text-xs font-normal text-muted-foreground">Nota</span>}
      </button>
      {elements}
    </li>
  )
}
