import { Link } from 'react-router-dom'
import { formatLongDate } from '@/lib/format'
import type { Movie } from '@/lib/types'

// Estado de la ficha respecto a la cartelera de NOS: en cines ahora, o fuera de cartelera y oculta en el catálogo.
export function CinemaNote({ movie }: { movie: Pick<Movie, 'in_cinema' | 'catalog_visible' | 'cinema_left_at' | 'cinema_first_seen_at'> }) {
  if (movie.in_cinema) {
    return (
      <p className="mt-3 text-sm text-muted-foreground">
        En cartelera en NOS Forum Madeira.{' '}
        <Link to="/cinema" className="text-[var(--gold)] underline-offset-4 hover:underline">
          Ver sesiones
        </Link>
      </p>
    )
  }
  if (movie.catalog_visible) {
    if (movie.cinema_first_seen_at == null) return null
    return <p className="mt-3 text-sm text-muted-foreground">Pasó por la cartelera de NOS.</p>
  }
  const left = movie.cinema_left_at ? formatLongDate(movie.cinema_left_at.slice(0, 10)) : null
  return (
    <p className="mt-3 text-sm text-muted-foreground">
      {left ? `Salió de cartelera el ${left}.` : 'Ya no está en cartelera.'} No aparece en la lista del catálogo hasta que llegue a
      una plataforma; la encuentras buscándola.
    </p>
  )
}
