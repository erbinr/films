import { useMemo, useState } from 'react'
import { FilmIcon, ImageDownIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { useWrapped } from '@/catalog/use-wrapped'
import { ListasTabs } from '@/components/listas-tabs'
import { MovieCard } from '@/components/movie-card'
import { primaryTitle } from '@/components/movie-titles'
import { RecuentoStories } from '@/components/recuento-stories'
import { Button } from '@/components/ui/button'
import { Segmented } from '@/components/ui/segmented'
import { usePrefs } from '@/prefs/prefs-context'
import { formatRating, todayInLisbon } from '@/lib/format'
import { bothLoved, bothWatchlists } from '@/lib/household'
import { buildRecuento, recuentoPeriods } from '@/lib/recuento'
import { buildStories, type StoryPoster, type SummaryStory } from '@/lib/stories'
import { recordStories, renderSummaryPhoto, shareOrDownload, videoSupported } from '@/lib/stories-video'
import { enrichWrappedRatings } from '@/lib/wrapped'

export function RecuentoPage() {
  const { user } = useAuth()
  const catalog = useCatalog()
  const { household } = usePrefs()
  const year = Number(todayInLisbon().slice(0, 4))
  const [scope, setScope] = useState<'household' | 'me'>('household')
  const shared = household != null && scope === 'household'
  const { wrapped, loading, error } = useWrapped(year, shared ? 'household' : 'me')
  const [exporting, setExporting] = useState<number | null>(null)
  const [savingPhoto, setSavingPhoto] = useState(false)
  const period = recuentoPeriods().find((item) => item.half === 'year')
  const mine = useMemo(() => (period ? buildRecuento(catalog.movies, catalog.statuses, period) : null), [catalog.movies, catalog.statuses, period])
  const sharedList = household ? bothWatchlists(catalog.browseMovies, catalog.statuses, catalog.partnerStatuses) : []
  const sharedLoved = household ? bothLoved(catalog.movies, catalog.statuses, catalog.partnerStatuses) : []

  const scopeStatuses = useMemo(
    () => [...catalog.statuses, ...(shared ? catalog.partnerStatuses : [])],
    [catalog.partnerStatuses, catalog.statuses, shared],
  )
  const enriched = useMemo(
    () => (wrapped ? enrichWrappedRatings(wrapped, catalog.movies, scopeStatuses) : null),
    [catalog.movies, scopeStatuses, wrapped],
  )

  const lookup = (movieId: string): StoryPoster | null => {
    const movie = catalog.movieFor(movieId)
    return movie ? { title: primaryTitle(movie), poster: movie.poster_url } : null
  }
  const watchedIds = new Set(scopeStatuses.filter((row) => row.status === 'watched').map((row) => row.movie_id))
  const directorPosters = (director: string): StoryPoster[] =>
    catalog.movies
      .filter((movie) => watchedIds.has(movie.id) && movie.director?.split(',').some((name) => name.trim() === director || director.includes(name.trim())))
      .map((movie) => ({ title: primaryTitle(movie), poster: movie.poster_url }))

  const stories = enriched && enriched.movies > 0 ? buildStories(enriched, shared, lookup, directorPosters) : []
  const summaryStory = stories.find((story): story is SummaryStory => story.kind === 'summary') ?? null

  async function exportVideo() {
    if (!enriched) return
    setExporting(0)
    try {
      // Semilla fresca al exportar para que las equivalencias de horas varíen entre personas y exportaciones.
      const seed = Math.floor(Math.random() * 1_000_000)
      const exportDeck = buildStories(enriched, shared, lookup, directorPosters, { seed })
      const file = await recordStories(exportDeck, (share) => setExporting(share))
      const result = await shareOrDownload(file)
      if (result === 'downloaded') toast('Video descargado')
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'No se pudo armar el video.')
    } finally {
      setExporting(null)
    }
  }

  async function saveSummaryPhoto(summary: SummaryStory) {
    setSavingPhoto(true)
    try {
      const file = await renderSummaryPhoto(summary)
      const result = await shareOrDownload(file)
      if (result === 'downloaded') toast('Foto guardada')
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'No se pudo guardar la foto.')
    } finally {
      setSavingPhoto(false)
    }
  }

  return (
    <div className="px-3 py-4 md:px-10 md:py-6">
      <h1 className="sr-only">Recuento {year}</h1>
      <ListasTabs />
      {!user ? (
        <p className="mt-5 max-w-lg text-muted-foreground">Inicia sesión para ver tu recuento del año.</p>
      ) : (
        <>
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
            {household ? (
              <Segmented
                label="De quién"
                value={scope}
                onChange={setScope}
                className="w-56"
                options={[
                  { value: 'household', label: 'Los dos' },
                  { value: 'me', label: 'Solo yo' },
                ]}
              />
            ) : (
              <span />
            )}
            <div className="flex flex-wrap items-center gap-2">
              {summaryStory && (
                <Button
                  type="button"
                  variant="secondary"
                  className="h-10"
                  disabled={savingPhoto}
                  onClick={() => void saveSummaryPhoto(summaryStory)}
                >
                  <ImageDownIcon />
                  {savingPhoto ? 'Guardando…' : 'Guardar foto'}
                </Button>
              )}
              {stories.length > 1 && videoSupported() && (
                <Button type="button" variant="secondary" className="h-10" disabled={exporting != null} onClick={() => void exportVideo()}>
                  <FilmIcon />
                  {exporting != null ? `Grabando ${Math.round(exporting * 100)} %` : 'Exportar video'}
                </Button>
              )}
            </div>
          </div>
          {loading ? (
            <div className="mt-4 flex gap-3 overflow-hidden" aria-busy="true">
              {[0, 1].map((item) => (
                <div key={item} className="skeleton aspect-[9/16] w-[78vw] max-w-[300px] shrink-0 rounded-3xl" />
              ))}
            </div>
          ) : error ? (
            <p className="mt-5 text-muted-foreground">{error}</p>
          ) : stories.length > 0 ? (
            <RecuentoStories stories={stories} onSavePhoto={(summary) => void saveSummaryPhoto(summary)} savingPhoto={savingPhoto} />
          ) : (
            <p className="mt-5 max-w-lg text-muted-foreground">
              Todavía no hay visionados en {year}. Cuentan los que marcan con «La vi» o «La vi en el cine».
            </p>
          )}
          {stories.length > 0 && (
            <p className="mt-1 max-w-lg text-xs text-muted-foreground">Cuenta los visionados apuntados con «La vi» o «La vi en el cine».</p>
          )}
        </>
      )}
      {mine && mine.top.length > 0 && (
        <section className="mt-10">
          <h2 className="font-serif text-2xl">Tus mejores notas de {year}</h2>
          <div className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
            {mine.top.map((row) => (
              <MovieCard key={row.movie.id} movie={row.movie} reason={`Tu nota ${formatRating(row.rating)}`} />
            ))}
          </div>
        </section>
      )}
      {household && (
        <section className="mt-10">
          <h2 className="font-serif text-2xl">Para los dos</h2>
          {sharedList.length === 0 && sharedLoved.length === 0 ? (
            <p className="mt-3 max-w-lg text-muted-foreground">
              Cuando los dos la tengan en Para ver, o la hayan calificado con 8 o más, aparecerá aquí.
            </p>
          ) : (
            <>
              {sharedList.length > 0 && (
                <div className="mt-6">
                  <h3 className="text-sm font-medium text-muted-foreground">En las dos listas</h3>
                  <div className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {sharedList.map((movie) => (
                      <MovieCard key={movie.id} movie={movie} />
                    ))}
                  </div>
                </div>
              )}
              {sharedLoved.length > 0 && (
                <div className="mt-8">
                  <h3 className="text-sm font-medium text-muted-foreground">Les gustó a los dos</h3>
                  <div className="mt-4 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
                    {sharedLoved.map((movie) => (
                      <MovieCard key={movie.id} movie={movie} />
                    ))}
                  </div>
                </div>
              )}
            </>
          )}
        </section>
      )}
    </div>
  )
}
