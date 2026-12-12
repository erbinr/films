import { useState } from 'react'
import { TicketIcon } from 'lucide-react'
import { toast } from 'sonner'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { useCompanions } from '@/catalog/use-companions'
import { RateSheet } from '@/components/rate-sheet'
import { SignInPrompt } from '@/components/sign-in-prompt'
import { Button } from '@/components/ui/button'
import { authHeaders } from '@/lib/session'
import type { Movie } from '@/lib/types'

type CinemaTitles = Pick<Movie, 'title' | 'original_title' | 'original_language' | 'title_es' | 'title_pt' | 'title_en' | 'poster_url'>

// «La vi en el cine»: marca la película como vista y apunta una ida al cine para el wrapped.
// Si la película aún no está en el catálogo, la añade antes (mismo límite diario que «Buscar fuera»).
export function CinemaWatched({
  tmdbId,
  titles,
  cinemaName,
}: {
  tmdbId: number
  titles: CinemaTitles
  cinemaName: string
}) {
  const { user } = useAuth()
  const catalog = useCatalog()
  const known = catalog.movies.find((movie) => movie.tmdb_id === tmdbId) ?? null
  const status = known ? catalog.statusFor(known.id) : undefined
  const together = useCompanions(known?.id ?? null)
  const [open, setOpen] = useState(false)
  const [needLogin, setNeedLogin] = useState(false)
  const [saving, setSaving] = useState(false)

  async function resolveMovieId(): Promise<string> {
    if (known) return known.id
    const response = await fetch('/api/movies', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', ...(await authHeaders()) },
      body: JSON.stringify({ tmdb_id: tmdbId }),
    })
    const body = (await response.json().catch(() => ({}))) as { movie?: { id: string }; error?: string }
    if (!response.ok || !body.movie?.id) throw new Error(body.error || 'No se pudo agregar la película a Films.')
    return body.movie.id
  }

  async function save(rating: number, withIds: string[], watchedOn: string | null) {
    setOpen(false)
    setSaving(true)
    try {
      const movieId = await resolveMovieId()
      await catalog.markWatched(movieId, rating, {
        together: withIds,
        watch: watchedOn ? { watchedOn, venue: 'cinema', cinemaName } : null,
      })
      if (!known) void catalog.refresh()
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : 'No se pudo guardar.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <>
      <Button
        type="button"
        variant={status?.status === 'watched' ? 'secondary' : 'outline'}
        className="h-9 px-2 text-xs"
        disabled={saving}
        onClick={() => (user ? setOpen(true) : setNeedLogin(true))}
      >
        <TicketIcon className="size-3.5" />
        {status?.status === 'watched' ? 'Vista · apuntar otra vez' : 'La vi en el cine'}
      </Button>
      <RateSheet
        open={open}
        onOpenChange={setOpen}
        movie={titles}
        initial={status?.rating ?? 7}
        alreadyWatched={status?.status === 'watched'}
        together={status?.status === 'watched' ? null : together}
        venue="cinema"
        onSave={(rating, withIds, watchedOn) => void save(rating, withIds, watchedOn)}
      />
      <SignInPrompt open={needLogin} onOpenChange={setNeedLogin} />
    </>
  )
}
