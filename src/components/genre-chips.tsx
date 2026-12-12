import { Link } from 'react-router-dom'
import { genreLabel } from '@/lib/genres'

export function GenreChips({ genres, dense = false }: { genres: string[]; dense?: boolean }) {
  if (genres.length === 0) return null
  return (
    <ul className={dense ? 'flex flex-wrap gap-1' : 'flex flex-wrap gap-1.5'}>
      {genres.map((genre) => (
        <li key={genre}>
          <Link
            to={`/catalogo?genre=${encodeURIComponent(genre)}`}
            className={
              dense
                ? 'inline-flex items-center rounded-full bg-[var(--butaca)] px-2 py-0.5 text-[11px] leading-4 text-muted-foreground hover:text-foreground'
                : 'inline-flex min-h-8 items-center rounded-full bg-[var(--butaca)] px-3 text-xs text-muted-foreground hover:text-foreground'
            }
          >
            {genreLabel(genre)}
          </Link>
        </li>
      ))}
    </ul>
  )
}
