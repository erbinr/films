import { genreLabel } from '@/lib/genres'
import { ChevronDownIcon, Dice5Icon, SlidersHorizontalIcon, XIcon } from 'lucide-react'
import { cn } from 'cn'
import { Segmented } from '@/components/ui/segmented'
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
import { catalogPool, filterMovies, isSortKey, moviesOnShelf, wantsHidden } from '@/lib/catalog'
import { providerLabel } from '@/lib/providers'
import { formatRuntimeShort, formatScore } from '@/lib/format'
import type { CatalogFilters, CinemaFilter, Shelf, SortKey } from '@/lib/types'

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
  const [filtersOpen, setFiltersOpen] = useState(false)
  const filters = readFilters(params)
  const shelf = readShelf(params.get('coleccion'))
  const pool = shelfSource(catalog, shelf, wantsHidden(filters))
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
  const active = activeFilters(filters, (provider) => providerLabel(provider, providerNames[provider]))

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
      <p className="sr-only" aria-live="polite">
        {visible.length === 1 ? '1 película' : `${visible.length} películas`}
      </p>
      <div className="flex items-center gap-2">
        <Segmented
          label="Colección"
          className="flex-1 md:max-w-sm"
          value={shelf}
          onChange={(id) => update({ coleccion: id === 'sala' ? '' : id })}
          options={[
            { value: 'sala', label: 'En sala' },
            { value: 'vistas', label: 'Vistas' },
            { value: 'ocultas', label: 'Ocultas' },
          ]}
        />
        <button
          type="button"
          onClick={() => setSorteoOpen(true)}
          className="inline-flex h-11 shrink-0 items-center gap-1.5 rounded-full bg-[var(--butaca)] px-3.5 text-[13px] font-medium text-[var(--cream)] hover:bg-[var(--palco)]"
        >
          <Dice5Icon className="size-4 text-[var(--gold)]" strokeWidth={1.75} />
          Sorteo
        </button>
      </div>
      <div className="mt-3 flex gap-2">
        <input
          value={filters.q}
          onChange={(event) => update({ q: event.target.value })}
          placeholder="Buscar título, director, actor…"
          className="h-12 min-w-0 flex-1 rounded-xl border border-border bg-card px-4 text-base outline-none focus:border-[var(--gold)]"
          aria-label="Buscar"
        />
        <button
          type="button"
          aria-expanded={filtersOpen}
          aria-controls="catalog-filters"
          onClick={() => setFiltersOpen((open) => !open)}
          className={cn(
            'inline-flex h-12 shrink-0 items-center gap-2 rounded-xl border px-3.5 text-sm transition-colors',
            filtersOpen || active.length > 0
              ? 'border-[var(--gold)] text-[var(--cream)]'
              : 'border-border bg-card text-muted-foreground hover:text-foreground',
          )}
        >
          <SlidersHorizontalIcon className="size-[18px]" strokeWidth={1.75} />
          <span>Filtros</span>
          {active.length > 0 && (
            <span className="grid size-5 place-items-center rounded-full bg-[var(--accent)] text-[11px] font-semibold text-[var(--primary-foreground)] tabular-nums">
              {active.length}
            </span>
          )}
          <ChevronDownIcon className={cn('size-4 transition-transform motion-reduce:transition-none', filtersOpen && 'rotate-180')} strokeWidth={1.75} />
        </button>
      </div>
      <div
        id="catalog-filters"
        className={cn(
          'grid transition-[grid-template-rows] duration-200 ease-out motion-reduce:transition-none',
          filtersOpen ? 'grid-rows-[1fr]' : 'grid-rows-[0fr]',
        )}
      >
        <div className="overflow-hidden" inert={!filtersOpen}>
          <div className="mt-3 rounded-2xl bg-[var(--butaca)] p-3">
            <p className="mb-2 text-xs text-muted-foreground">Ordenar por</p>
            <div className="flex flex-wrap gap-1.5" role="group" aria-label="Orden del catálogo">
              {sorts.map((sort) => {
                const on = filters.sort === sort.id
                return (
                  <button
                    key={sort.id}
                    type="button"
                    aria-pressed={on}
                    onClick={() => update({ orden: sort.id })}
                    className={cn(
                      'h-9 rounded-full px-3.5 text-[13px] transition-colors',
                      on ? 'bg-[var(--pantalla)] font-medium text-[var(--sala)]' : 'bg-[var(--palco)] text-muted-foreground',
                    )}
                  >
                    {sort.label}
                  </button>
                )
              })}
            </div>
            <div className="mt-4 grid grid-cols-2 gap-x-2 gap-y-3 md:grid-cols-4 lg:grid-cols-7">
              <FilterSelect label="Cine" value={filters.cinema} onChange={(value) => update({ cine: value })}>
                <option value="">Todas</option>
                <option value="now">Solo en cines</option>
                <option value="all">Pasaron por el cine</option>
              </FilterSelect>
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
                <option value="">Todos</option>
                <option value="subscription">Suscripción</option>
                <option value="rent">Alquiler</option>
                <option value="buy">Compra</option>
              </FilterSelect>
              <FilterSelect label="Duración" value={filters.maxRuntime?.toString() ?? ''} onChange={(value) => update({ dura: value })}>
                <option value="">Cualquiera</option>
                <option value="100">Hasta 1 h 40</option>
                <option value="120">Hasta 2 h</option>
                <option value="150">Hasta 2 h 30</option>
              </FilterSelect>
              <FilterSelect label="IMDb" value={filters.minImdb?.toString() ?? ''} onChange={(value) => update({ imdb: value })}>
                <option value="">Cualquiera</option>
                <option value="7">7+</option>
                <option value="7.5">7,5+</option>
                <option value="8">8+</option>
              </FilterSelect>
              <FilterSelect label="Rotten Tomatoes" value={filters.minRt?.toString() ?? ''} onChange={(value) => update({ rt: value })}>
                <option value="">Cualquiera</option>
                <option value="80">80+</option>
                <option value="90">90+</option>
                <option value="95">95+</option>
              </FilterSelect>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <button
                type="button"
                disabled={active.length === 0}
                onClick={() => update(Object.fromEntries(FILTER_KEYS.map((key) => [key, ''])))}
                className="h-10 text-sm text-[var(--gold)] disabled:text-muted-foreground disabled:opacity-60"
              >
                Quitar filtros
              </button>
              <button
                type="button"
                onClick={() => setFiltersOpen(false)}
                className="h-10 rounded-full bg-[var(--palco)] px-4 text-sm text-[var(--cream)]"
              >
                {visible.length === 1 ? 'Ver 1 película' : `Ver ${visible.length} películas`}
              </button>
            </div>
          </div>
        </div>
      </div>
      {!filtersOpen && active.length > 0 && (
        <ul className="-mx-3 mt-3 flex gap-1.5 overflow-x-auto px-3 [scrollbar-width:none] md:mx-0 md:flex-wrap md:px-0 [&::-webkit-scrollbar]:hidden" aria-label="Filtros activos">
          {active.map((item) => (
            <li key={item.key} className="shrink-0">
              <button
                type="button"
                onClick={() => update({ [item.key]: '' })}
                aria-label={`Quitar ${item.label}`}
                className="inline-flex h-9 items-center gap-1 rounded-full bg-[var(--butaca)] pr-2 pl-3.5 text-[13px] text-[var(--cream)]"
              >
                {item.label}
                <XIcon className="size-3.5 text-muted-foreground" strokeWidth={2} />
              </button>
            </li>
          ))}
        </ul>
      )}
      {people.length > 0 && (
        <section aria-label="Personas" className="mt-3">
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
        <div className="mt-5 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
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
    <label className="flex min-w-0 flex-col gap-1 text-xs text-muted-foreground">
      {label}
      <select
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="h-11 w-full min-w-0 rounded-lg border border-border bg-card px-3 text-sm text-foreground normal-case"
      >
        {children}
      </select>
    </label>
  )
}

// Parámetros de la URL que cuentan como filtro (el orden y la búsqueda no).
const FILTER_KEYS = ['cine', 'provider', 'genre', 'tipo', 'dura', 'imdb', 'rt'] as const

const TYPE_LABELS: Record<string, string> = { subscription: 'Suscripción', rent: 'Alquiler', buy: 'Compra' }

const CINEMA_LABELS: Record<CinemaFilter, string> = { now: 'Solo en cines', all: 'Pasaron por el cine' }

function activeFilters(
  filters: CatalogFilters,
  providerName: (provider: string) => string,
): { key: (typeof FILTER_KEYS)[number]; label: string }[] {
  const items: { key: (typeof FILTER_KEYS)[number]; label: string }[] = []
  if (filters.cinema) items.push({ key: 'cine', label: CINEMA_LABELS[filters.cinema] })
  if (filters.provider) items.push({ key: 'provider', label: providerName(filters.provider) })
  if (filters.genre) items.push({ key: 'genre', label: genreLabel(filters.genre) })
  if (filters.type) items.push({ key: 'tipo', label: TYPE_LABELS[filters.type] ?? filters.type })
  if (filters.maxRuntime != null) items.push({ key: 'dura', label: `Hasta ${formatRuntimeShort(filters.maxRuntime)}` })
  if (filters.minImdb != null) items.push({ key: 'imdb', label: `IMDb ${formatScore(filters.minImdb)}+` })
  if (filters.minRt != null) items.push({ key: 'rt', label: `RT ${filters.minRt}+` })
  return items
}

function readFilters(params: URLSearchParams): CatalogFilters {
  const sort = params.get('orden')
  const type = params.get('tipo')
  const cinema = params.get('cine')
  return {
    q: params.get('q') ?? '',
    provider: params.get('provider') ?? '',
    genre: params.get('genre') ?? '',
    minImdb: numberParam(params.get('imdb')),
    minRt: numberParam(params.get('rt')),
    maxRuntime: numberParam(params.get('dura')),
    type: type === 'subscription' || type === 'rent' || type === 'buy' ? type : '',
    cinema: cinema === 'now' || cinema === 'all' ? cinema : '',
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


// Vistas enseña todo lo visto, también lo que ya salió de cartelera. En las demás, las fichas ocultas
// solo aparecen al buscar por nombre o con el filtro «Pasaron por el cine».
function shelfSource(catalog: ReturnType<typeof useCatalog>, shelf: Shelf, includeHidden: boolean) {
  if (shelf === 'vistas') return catalog.movies
  return catalogPool(catalog.shelfMovies, catalog.movies, includeHidden)
}
