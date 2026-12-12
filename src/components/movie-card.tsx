import { Link } from 'react-router-dom'
import { FactsLine, ScoresLine, WatchTag } from '@/components/data-line'
import { PosterReveal } from '@/components/poster-reveal'
import { primaryTitle } from '@/components/movie-titles'
import type { MovieDetails } from '@/lib/types'

// Tarjeta del lenguaje Sala: póster con revelado, título a dos líneas y la línea de datos.
// Todas las filas tienen altura fija para que la rejilla no se descuadre.
export function MovieCard({ movie, reason }: { movie: MovieDetails; reason?: string }) {
  return (
    <article className="flex min-w-0 flex-col">
      <PosterReveal movie={movie} />
      <Link
        to={`/pelicula/${movie.id}`}
        viewTransition
        className="mt-2 line-clamp-2 min-h-[2.3em] font-serif text-[15px] leading-[1.15] font-semibold text-[var(--cream)] hover:text-[var(--accent)]"
      >
        {primaryTitle(movie)}
      </Link>
      <FactsLine movie={movie} className="mt-1" />
      <div className="mt-1.5 flex min-h-5 flex-wrap items-center justify-between gap-x-2 gap-y-1">
        <ScoresLine movie={movie} short />
        <WatchTag movie={movie} />
      </div>
      {reason && <p className="mt-1.5 text-xs text-muted-foreground">{reason}</p>}
    </article>
  )
}
