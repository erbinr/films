import { genreLabel } from '@/lib/genres'
import { Dice5Icon } from 'lucide-react'
import { useMemo, useState, type ReactNode } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { usePrefs } from '@/prefs/prefs-context'
import { MovieCard } from '@/components/movie-card'
import { Portrait } from '@/components/movie-cast'
import { matchPeople } from '@/lib/cast'
import { ExternalSearch } from '@/components/external-search'
import { SorteoDialog } from '@/components/sorteo-dialog'
import { PageState } from '@/components/page-state'
import { PosterGridSkeleton } from '@/components/skeletons'
import { filterMovies, isSortKey, moviesOnShelf } from '@/lib/catalog'
import { providerLabel } from '@/lib/providers'
import type { CatalogFilters, Shelf, SortKey } from '@/lib/types'

const SORT_STORAGE_KEY = 'films.catalog.orden'

const sorts: { id: SortKey; label: string }[] = [
  { id: 'added', label: 'Recientes' },
  { id: 'title', label: 'A–Z' },
  { id: 'imdb', label: 'IMDb' },
  { id: 'rt', label: 'Rotten Tomatoes' },
  { id: 'year', label: 'Año' },
  { id: 'runtime', label: 'Duración' },
]

export function CatalogPage() {
  const catalog = useCatalog()
  const { user } = useAuth()
  const { country, countryName, providerNames, regionStatus } = usePrefs()
  const [params, setParams] = useSearchParams()
  const [sorteoOpen, setSorteoOpen] = useState(false)
  const [outsideOpen, setOutsideOpen] = useState(false)
  const filters = readFilters(params)
  const shelf = readShelf(params.get('coleccion'))
  const pool = shelfSource(catalog, shelf)
  const genres = useMemo(
    () => [...new Set(pool.flatMap((movie) => movie.genres))].sort((a, b) => a.localeCompare(b, 'es')),
    [pool],
  )
  const providers = useMemo(
    () => [...new Set(pool.flatMap((movie) => catalog.offersFor(movie).map((row) => row.provider)))],
    [catalog, pool],
  )
  const shelved = moviesOnShelf(pool, catalog.statuses, shelf)
  const visible = filterMovies(shelved, filters)
  const people = matchPeople(catalog.movies, filters.q)

  function update(patch: Record<string, string>) {
    const next = new URLSearchParams(params)
    for (const [key, value] of Object.entries(patch)) {
      if (!value) next.delete(key)
      else next.set(key, value)
    }
    if ('orden' in patch) storeSort(patch.orden)
    setParams(next, { replace: true })
  }

  if (catalog.loading && catalog.movies.length === 0) return <PosterGridSkeleton label="Abriendo el catálogo" />
  if (catalog.error && catalog.movies.length === 0) {
    return <PageState title={catalog.error} detail={catalog.detail} onRetry={() => void catalog.refresh()} />
  }

  return (
    <div className="w-full px-3 py-4 md:px-10 md:py-6">
      <h1 className="sr-only">Catálogo</h1>
      <div className="flex items-center justify-between gap-3">
        <p className="text-sm text-muted-foreground" aria-live="polite">
          {visible.length === 1 ? '1 película' : `${visible.length} películas`}
          {shelf === 'sala' ? ` en ${countryName}` : ''}
        </p>
        <button
          type="button"
          onClick={() => setSorteoOpen(true)}
          className="inline-flex h-11 items-center gap-2 rounded-[14px] bg-[var(--accent)] px-4 text-sm font-semibold text-[var(--primary-foreground)]"
        >
          <Dice5Icon className="size-[18px]" strokeWidth={1.75} />
          Sorteo
        </button>
      </div>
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
      <div className="mt-4 flex gap-2" role="group" aria-label="Orden del catálogo">
        <button
          type="button"
          aria-pressed={filters.sort === 'added'}
          onClick={() => update({ orden: 'added' })}
          className={`h-10 rounded-full px-4 text-sm ${filters.sort === 'added' ? 'bg-[var(--accent)] text-[#1a140c]' : 'bg-card text-muted-foreground'}`}
        >
          Recientes
        </button>
        <button
          type="button"
          aria-pressed={filters.sort === 'title'}
          onClick={() => update({ orden: 'title' })}
          className={`h-10 rounded-full px-4 text-sm ${filters.sort === 'title' ? 'bg-[var(--accent)] text-[#1a140c]' : 'bg-card text-muted-foreground'}`}
        >
          A–Z
        </button>
      </div>
      <div className="mt-6 flex flex-col gap-3">
        <input
          value={filters.q}
          onChange={(event) => update({ q: event.target.value })}
          placeholder="Buscar título, director, actor…"
          className="h-12 w-full rounded-xl border border-border bg-card px-4 text-base outline-none focus:border-[var(--gold)]"
          aria-label="Buscar"
        />
        {people.length > 0 && (
          <section aria-label="Personas">
            <ul className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&::-webkit-scrollbar]:hidden">
              {people.map((person) => (
                <li key={person.tmdb_id} className="shrink-0">
                  <Link
                    to={`/persona/${person.tmdb_id}`}
                    viewTransition
                    className="flex h-12 items-center gap-2.5 rounded-full bg-[var(--butaca)] pr-4 pl-1.5 text-sm hover:bg-[var(--palco)]"
                  >
                    <span className="size-9 overflow-hidden rounded-full">
                      <Portrait person={{ tmdb_id: person.tmdb_id, name: person.name, character: null, profile_url: person.profile_url, order: 0 }} compact />
                    </span>
                    <span className="text-[var(--cream)]">{person.name}</span>
                    <span className="text-xs text-muted-foreground tabular-nums">{person.count}</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        )}
        <div className="flex gap-2 overflow-x-auto pb-1">
          <FilterSelect label="Dónde" value={filters.provider} onChange={(value) => update({ provider: value })}>
            <option value="">Todas</option>
            {providers.map((provider) => (
              <option key={provider} value={provider}>
                {providerLabel(provider, providerNames[provider])}
              </option>
            ))}
          </FilterSelect>
          <FilterSelect label="Género" value={filters.genre} onChange={(value) => update({ genre: value })}>
            <option value="">Todos</option>
            {genres.map((genre) => (
              <option key={genre} value={genre}>
                {genreLabel(genre)}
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
          <FilterSelect label="Duración" value={filters.maxRuntime?.toString() ?? ''} onChange={(value) => update({ dura: value })}>
            <option value="">Cualquiera</option>
            <option value="100">Hasta 1 h 40</option>
            <option value="120">Hasta 2 h</option>
            <option value="150">Hasta 2 h 30</option>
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
      {regionStatus?.status === 'pending' && country !== 'PT' && (
        <p className="mt-6 text-sm text-muted-foreground">
          Estamos cargando la disponibilidad en {countryName}. Algunas fichas pueden faltar todavía.
        </p>
      )}
      {visible.length === 0 ? (
        <div className="mt-10 space-y-4">
          <p className="text-muted-foreground">Ninguna película pasa ese filtro en {countryName}.</p>
          {filters.q.trim() && user && !user.demo && (
            <button type="button" className="text-[var(--gold)]" onClick={() => setOutsideOpen(true)}>
              Buscar «{filters.q.trim()}» fuera del catálogo
            </button>
          )}
        </div>
      ) : (
        <div className="mt-8 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
          {visible.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      )}
      {filters.q.trim() && visible.length > 0 && user && !user.demo && (
        <p className="mt-8">
          <button type="button" className="text-sm text-[var(--gold)]" onClick={() => setOutsideOpen(true)}>
            Buscar fuera del catálogo
          </button>
        </p>
      )}
      <SorteoDialog
        open={sorteoOpen}
        onOpenChange={setSorteoOpen}
        movies={catalog.browseMovies}
        statuses={catalog.statuses}
        partnerStatuses={catalog.partnerStatuses}
      />
      <ExternalSearch
        open={outsideOpen}
        onOpenChange={setOutsideOpen}
        query={filters.q}
        onAdded={() => void catalog.refresh()}
      />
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
    <label className="flex shrink-0 flex-col gap-1 text-xs text-muted-foreground">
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
    maxRuntime: numberParam(params.get('dura')),
    type: type === 'subscription' || type === 'rent' || type === 'buy' ? type : '',
    sort: isSortKey(sort) ? sort : (readStoredSort() ?? 'added'),
  }
}

function readStoredSort(): SortKey | null {
  try {
    const stored = localStorage.getItem(SORT_STORAGE_KEY)
    return isSortKey(stored) ? stored : null
  } catch {
    return null
  }
}

function storeSort(value: string) {
  try {
    if (isSortKey(value)) localStorage.setItem(SORT_STORAGE_KEY, value)
    else localStorage.removeItem(SORT_STORAGE_KEY)
  } catch {
    // private mode or disabled storage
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


function shelfSource(catalog: ReturnType<typeof useCatalog>, shelf: Shelf) {
  if (shelf === 'vistas') return catalog.movies
  return catalog.browseMovies
}
