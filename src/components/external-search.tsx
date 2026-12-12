import { useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Poster } from '@/components/poster'
import { authHeaders } from '@/lib/session'

type Hit = {
  tmdb_id: number
  title: string
  original_title: string | null
  year: number | null
  overview: string | null
  poster_url: string | null
  tmdb_vote_average: number | null
  in_catalog: boolean
  movie_id: string | null
}

export function ExternalSearch({
  open,
  onOpenChange,
  query,
  onAdded,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  query: string
  onAdded: () => void
}) {
  const navigate = useNavigate()
  const [q, setQ] = useState(query)
  const [hits, setHits] = useState<Hit[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [adding, setAdding] = useState<number | null>(null)

  useEffect(() => {
    if (open) setQ(query)
  }, [open, query])

  async function search(next = q) {
    const trimmed = next.trim()
    if (trimmed.length < 2) {
      setError('Escribe al menos dos letras.')
      return
    }
    setLoading(true)
    setError(null)
    try {
      const response = await fetch(`/api/search?q=${encodeURIComponent(trimmed)}`, { headers: await authHeaders() })
      const body = (await response.json()) as { results?: Hit[]; error?: string }
      if (!response.ok) throw new Error(body.error || 'No se pudo buscar.')
      setHits(body.results ?? [])
    } catch (caught) {
      setHits([])
      setError(caught instanceof Error ? caught.message : 'No se pudo buscar.')
    } finally {
      setLoading(false)
    }
  }

  async function add(hit: Hit) {
    if (hit.in_catalog && hit.movie_id) {
      onOpenChange(false)
      navigate(`/pelicula/${hit.movie_id}`)
      return
    }
    setAdding(hit.tmdb_id)
    setError(null)
    try {
      const response = await fetch('/api/movies', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
        body: JSON.stringify({ tmdb_id: hit.tmdb_id }),
      })
      const body = (await response.json()) as { movie?: { id: string }; error?: string }
      if (!response.ok || !body.movie?.id) throw new Error(body.error || 'No se pudo agregar.')
      onAdded()
      onOpenChange(false)
      navigate(`/pelicula/${body.movie.id}`)
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : 'No se pudo agregar.')
    } finally {
      setAdding(null)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle className="font-serif text-2xl">Buscar fuera</DialogTitle>
          <DialogDescription>La búsqueda va al Worker y a TMDB. Puedes agregar la ficha completa a Films.</DialogDescription>
        </DialogHeader>
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault()
            void search()
          }}
        >
          <input
            value={q}
            onChange={(event) => setQ(event.target.value)}
            className="h-11 flex-1 rounded-lg border border-border bg-card px-3"
            placeholder="Título"
            aria-label="Buscar en TMDB"
          />
          <Button type="submit" className="h-11" disabled={loading}>
            {loading ? 'Buscando…' : 'Buscar'}
          </Button>
        </form>
        {error && <p className="text-sm text-destructive">{error}</p>}
        <ul className="space-y-4">
          {hits.map((hit) => (
            <li key={hit.tmdb_id} className="flex gap-3">
              <div className="h-24 w-16 overflow-hidden rounded-md bg-card">
                <Poster src={hit.poster_url} title={hit.title} size="thumb" />
              </div>
              <div className="min-w-0 flex-1">
                <p className="font-medium">
                  {hit.title}
                  {hit.year ? ` (${hit.year})` : ''}
                </p>
                {hit.tmdb_vote_average != null && (
                  <p className="text-xs text-muted-foreground">TMDB {hit.tmdb_vote_average}</p>
                )}
                {hit.overview && <p className="mt-1 line-clamp-2 text-sm text-muted-foreground">{hit.overview}</p>}
                <Button
                  type="button"
                  variant={hit.in_catalog ? 'outline' : 'default'}
                  className="mt-2 h-10"
                  disabled={adding === hit.tmdb_id}
                  onClick={() => void add(hit)}
                >
                  {hit.in_catalog ? 'Ya está en Films' : adding === hit.tmdb_id ? 'Agregando…' : 'Agregar a Films'}
                </Button>
              </div>
            </li>
          ))}
        </ul>
      </DialogContent>
    </Dialog>
  )
}
