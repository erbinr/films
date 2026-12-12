import { useState } from 'react'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { useCompanions } from '@/catalog/use-companions'
import { RateSheet } from '@/components/rate-sheet'
import { SignInPrompt } from '@/components/sign-in-prompt'

// Para ver y Vista, con su hoja de nota y el aviso de iniciar sesión. Lo usan los botones de la ficha y el póster.
export function useMarkActions(movieId: string) {
  const { user } = useAuth()
  const catalog = useCatalog()
  const status = catalog.statusFor(movieId)
  const [rateOpen, setRateOpen] = useState(false)
  const [needLogin, setNeedLogin] = useState(false)
  const movie = catalog.movieFor(movieId) ?? null
  const companions = useCompanions(movieId)
  const together = status?.status !== 'watched' ? companions : null

  function requireUser(action: () => void) {
    if (!user) {
      setNeedLogin(true)
      return
    }
    action()
  }

  const elements = (
    <>
      <RateSheet
        open={rateOpen}
        onOpenChange={setRateOpen}
        movie={movie}
        initial={status?.rating ?? 7}
        alreadyWatched={status?.status === 'watched'}
        together={together}
        onSave={(rating, withIds, watchedOn) => {
          void catalog.markWatched(movieId, rating, { together: withIds, watch: watchedOn ? { watchedOn } : null })
          setRateOpen(false)
        }}
        onClear={() => {
          void catalog.setStatus(movieId, null)
          setRateOpen(false)
        }}
      />
      <SignInPrompt open={needLogin} onOpenChange={setNeedLogin} />
    </>
  )

  return {
    status,
    requireUser,
    toggleWatchlist: () => requireUser(() => void catalog.setStatus(movieId, status?.status === 'watchlist' ? null : 'watchlist')),
    openRate: () => requireUser(() => setRateOpen(true)),
    elements,
  }
}
