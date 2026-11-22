import { useMemo, type ReactNode } from 'react'
import { useSearchParams } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { MovieCard } from '@/components/movie-card'
import { PageState } from '@/pages/home'
import { filterMovies, moviesOnShelf } from '@/lib/catalog'
import { providerLabel } from '@/lib/providers'
import type { CatalogFilters, Shelf, SortKey } from '@/lib/types'

const sorts: { id: SortKey; label: string }[] = [
  { id: 'imdb', label: 'IMDb' },
  { id: 'rt', label: 'Rotten Tomatoes' },
  { id: 'year', label: 'Año' },
  { id: 'title', label: 'Título' },
  { id: 'runtime', label: 'Duración' },
]

export function CatalogPage() {
  const catalog = useCatalog()
  const [params, setParams] = useSearchParams()
  const filters = readFilters(params)
  const genres = useMemo(
    () => [...new Set(catalog.movies.flatMap((movie) => movie.genres))].sort((a, b) => a.localeCompare(b, 'es')),
    [catalog.movies],
  )
  const providers = useMemo(
    () => [...new Set(catalog.movies.flatMap((movie) => movie.availability.map((row) => row.provider)))],
    [catalog.movies],
  )
  const shelf = readShelf(params.get('coleccion'))
  const shelved = moviesOnShelf(catalog.movies, catalog.statuses, shelf)
  const visible = filterMovies(shelved, filters)

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key)
      else next.set(key, value)
    }
    setParams(next, { replace: true })
  }

  if (catalog.loading && catalog.movies.length === 0) return <PageState title="Abriendo el catálogo…" />
  if (catalog.error && catalog.movies.length === 0) {
    return <PageState title={catalog.error} detail={catalog.detail} onRetry={() => void catalog.refresh()} />
  }

  return (
    <div className="w-full px-3 py-4 md:px-10 md:py-6">
      <h1 className="font-serif text-4xl">Catálogo</h1>
      <p className="mt-2 text-muted-foreground">
        {shelf === 'sala' ? `${visible.length} en la sala` : `${visible.length} en esta vista`}
      </p>
      <div className="mt-4 flex gap-2">
        {(
          [
            ['sala', 'En sala'],
            ['vistas', 'Vistas'],
            ['ocultas', 'Ocultas'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            aria-pressed={shelf === id}
            onClick={() => update({ coleccion: id === 'sala' ? '' : id })}
            className={`h-10 rounded-full px-4 text-sm ${shelf === id ? 'bg-[var(--accent)] text-[#1a140c]' : 'bg-card text-muted-foreground'}`}
          >
            {label}
          </button>
        ))}
      </div>
      <div className="mt-6 flex flex-col gap-3">
        <input
          value={filters.q}
          onChange={(event) => update({ q: event.target.value })}
          placeholder="Buscar título, director…"
          className="h-12 w-full rounded-xl border border-border bg-card px-4 text-base outline-none focus:border-[var(--gold)]"
          aria-label="Buscar"
        />
        <div className="flex gap-2 overflow-x-auto pb-1">
          <FilterSelect label="Dónde" value={filters.provider} onChange={(value) => update({ provider: value })}>
            <option value="">Todas</option>
            {providers.map((provider) => (
              <option key={provider} value={provider}>
                {providerLabel(provider)}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Género" value={filters.genre} onChange={(value) => update({ genre: value })}>
            <option value="">Todos</option>
            {genres.map((genre) => (
              <option key={genre} value={genre}>
                {genre}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Tipo" value={filters.type} onChange={(value) => update({ tipo: value })}>
            <option value="">Suscripción y alquiler</option>
            <option value="subscription">Suscripción</option>
            <option value="rent">Alquiler</option>
            <option value="buy">Compra</option>
          </FilterSelect>
          <FilterSelect label="IMDb" value={filters.minImdb?.toString() ?? ''} onChange={(value) => update({ imdb: value })}>
            <option value="">Cualquiera</option>
            <option value="7">7+</option>
            <option value="7.5">7,5+</option>
            <option value="8">8+</option>
          </FilterSelect>
          <FilterSelect label="RT" value={filters.minRt?.toString() ?? ''} onChange={(value) => update({ rt: value })}>
            <option value="">Cualquiera</option>
            <option value="80">80+</option>
            <option value="90">90+</option>
            <option value="95">95+</option>
          </FilterSelect>
          <FilterSelect label="Orden" value={filters.sort} onChange={(value) => update({ orden: value })}>
            {sorts.map((sort) => (
              <option key={sort.id} value={sort.id}>
                {sort.label}
              </option>
            ))}
          </FilterSelect>
        </div>
      </div>
      {visible.length === 0 ? (
        <p className="mt-10 text-muted-foreground">Ninguna película pasa ese filtro.</p>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
          {visible.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      )}
    </div>
  )
}

function FilterSelect({
  label,
  value,
  onChange,
  children,
}: {
  label: string
  value: string
  onChange: (value: string) => void
  children: ReactNode
}) {
  return (
    <label className="flex shrink-0 flex-col gap-1 text-[11px] tracking-wide text-muted-foreground uppercase">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 rounded-lg border border-border bg-card px-3 text-sm text-foreground normal-case"
      >
        {children}
      </select>
    </label>
  )
}

function readFilters(params: URLSearchParams): CatalogFilters {
  const sort = params.get('orden')
  const type = params.get('tipo')
  return {
    q: params.get('q') ?? '',
    provider: params.get('provider') ?? '',
    genre: params.get('genre') ?? '',
    minImdb: numberParam(params.get('imdb')),
    minRt: numberParam(params.get('rt')),
    type: type === 'subscription' || type === 'rent' || type === 'buy' ? type : '',
    sort: sort === 'rt' || sort === 'year' || sort === 'title' || sort === 'runtime' ? sort : 'imdb',
  }
}

function readShelf(value: string | null): Shelf {
  if (value === 'vistas' || value === 'ocultas') return value
  return 'sala'
}

function numberParam(value: string | null): number | null {
  if (!value) return null
  const parsed = Number(value)
  return Number.isFinite(parsed) ? parsed : null
}
