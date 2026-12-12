import { ChevronLeftIcon } from 'lucide-react'
import { useNavigate, useParams } from 'react-router-dom'
import { useCatalog } from '@/catalog/catalog-context'
import { MovieCard } from '@/components/movie-card'
import { Portrait } from '@/components/movie-cast'
import { PageState } from '@/components/page-state'
import { PosterGridSkeleton } from '@/components/skeletons'
import { moviesWithPerson } from '@/lib/cast'

// Página de una persona del reparto: sus películas que están en Films, con la misma tarjeta que el catálogo.
export function PersonPage() {
  const { id } = useParams()
  const navigate = useNavigate()
  const catalog = useCatalog()
  if (catalog.loading && catalog.movies.length === 0) return <PosterGridSkeleton label="Buscando sus películas" />
  const roles = moviesWithPerson(catalog.movies, Number(id))
  const person = roles[0]?.member
  if (!person) return <PageState title="No hay películas de esa persona en Films." />
  const seen = roles.filter(({ movie }) => catalog.statusFor(movie.id)?.status === 'watched').length
  const back = () => (window.history.length > 1 ? navigate(-1) : navigate('/catalogo'))

  return (
    <div className="w-full px-3 pt-2 pb-10 md:px-10 md:pt-6">
      <button type="button" onClick={() => void back()} className="-ml-1.5 inline-flex h-11 items-center gap-0.5 pr-2 text-sm text-muted-foreground hover:text-foreground">
        <ChevronLeftIcon className="size-5" strokeWidth={1.75} />
        Volver
      </button>
      <header className="mt-2 flex flex-col items-center text-center">
        <div className="w-28 overflow-hidden rounded-full md:w-36">
          <Portrait person={person} />
        </div>
        <h1 className="mt-3 font-serif text-3xl font-semibold text-balance md:text-4xl">{person.name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {roles.length === 1 ? '1 película en Films' : `${roles.length} películas en Films`}
          {seen > 0 ? `, ${seen === 1 ? '1 vista' : `${seen} vistas`}` : ''}
        </p>
      </header>
      <div className="mt-8 grid grid-cols-3 gap-x-2.5 gap-y-6 sm:grid-cols-4 lg:grid-cols-5 xl:grid-cols-6">
        {roles.map(({ movie, member }) => (
          <MovieCard key={movie.id} movie={movie} reason={member.character ? `Como ${member.character}` : undefined} />
        ))}
      </div>
    </div>
  )
}
