import { SofaIcon, TicketIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { usePrefs } from '@/prefs/prefs-context'
import { Segmented } from '@/components/ui/segmented'

const KEY = 'films.hoy-mode'

function rememberHoyMode(mode: 'casa' | 'cine') {
  try {
    localStorage.setItem(KEY, mode)
  } catch {
    // sin almacenamiento: no se recuerda
  }
}

// Casa o cine, arriba de Hoy. Fuera de Portugal no hay cine NOS: no se muestra.
export function HoySwitch({ mode }: { mode: 'casa' | 'cine' }) {
  const { country } = usePrefs()
  const navigate = useNavigate()
  if (country !== 'PT') return null
  return (
    <Segmented
      label="Casa o cine"
      value={mode}
      onChange={(next) => {
        rememberHoyMode(next)
        navigate(next === 'cine' ? '/cinema' : '/')
      }}
      options={[
        { value: 'casa', label: 'Casa', icon: SofaIcon },
        { value: 'cine', label: 'Cine', icon: TicketIcon },
      ]}
    />
  )
}
