import { useState } from 'react'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { MovieCard } from '@/components/movie-card'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { Button } from '@/components/ui/button'
import { PageState } from '@/pages/home'
import type { WatchStatus } from '@/lib/types'

export function LibraryPage({ status }: { status: WatchStatus }) {
  const { user } = useAuth()
  const catalog = useCatalog()
  const [needLogin, setNeedLogin] = useState(false)
  const title = status === 'watched' ? 'Vistas' : 'Para ver'
  if (!user) {
    return (
      <div className="px-3 py-4 md:px-10 md:py-6">
        <h1 className="font-serif text-4xl">{title}</h1>
        <p className="mt-3 max-w-md text-muted-foreground">Inicia sesión para guardar lo que ves y lo que quieres ver.</p>
        <Button type="button" className="mt-6 h-11" onClick={() => setNeedLogin(true)}>
          Inicia sesión para guardar
        </Button>
        <SignInPrompt open={needLogin} onOpenChange={setNeedLogin} />
      </div>
    )
  }
  if (catalog.loading && catalog.movies.length === 0) return <PageState title="Cargando tu lista…" />
  const rows = catalog.statuses
    .filter((row) => row.status === status)
    .sort((a, b) => (b.watched_at ?? b.created_at).localeCompare(a.watched_at ?? a.created_at))
  const movies = rows
    .map((row) => catalog.movies.find((movie) => movie.id === row.movie_id))
    .filter((movie) => movie != null)

  return (
    <div className="px-3 py-4 md:px-10 md:py-6">
      <h1 className="font-serif text-4xl">{title}</h1>
      {movies.length === 0 ? (
        <p className="mt-4 max-w-md text-muted-foreground">
          {status === 'watched'
            ? 'Todavía no has marcado ninguna como vista.'
            : 'La lista de espera está vacía. Desde el catálogo, pulsa Para ver.'}
        </p>
      ) : (
        <div className="mt-8 grid grid-cols-2 gap-x-3 gap-y-8 sm:grid-cols-3 lg:grid-cols-4">
          {movies.map((movie) => (
            <MovieCard key={movie.id} movie={movie} />
          ))}
        </div>
      )}
    </div>
  )
}
