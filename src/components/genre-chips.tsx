import { Link } from 'react-router-dom'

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
                ? 'inline-flex items-center rounded-full border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] px-1.5 py-0.5 text-[11px] leading-4 text-[var(--accent)]'
                : 'inline-flex min-h-7 items-center rounded-full border border-[color-mix(in_srgb,var(--accent)_40%,transparent)] bg-[color-mix(in_srgb,var(--accent)_12%,transparent)] px-2.5 text-xs text-[var(--accent)]'
            }
          >
            {genre}
          </Link>
        </li>
      ))}
    </ul>
  )
}
