import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { usePrefs } from '@/prefs/prefs-context'

// «La vimos juntos»: el resto del hogar que lo permite y que aún no la tiene vista.
// Devuelve null si no hay nadie a quien marcar.
export function useCompanions(movieId: string | null): { ids: string[]; label: string } | null {
  const { user } = useAuth()
  const catalog = useCatalog()
  const { household } = usePrefs()
  const companions = (household?.members ?? []).filter(
    (member) =>
      member.userId !== user?.id &&
      member.canMark &&
      !(movieId && catalog.partnerStatuses.some((row) => row.user_id === member.userId && row.movie_id === movieId && row.status === 'watched')),
  )
  if (companions.length === 0) return null
  return {
    ids: companions.map((member) => member.userId),
    label:
      companions.length === 1 && companions[0].name
        ? `La vimos juntos (márcala también para ${companions[0].name})`
        : 'La vimos juntos (márcala también para el resto del hogar)',
  }
}
