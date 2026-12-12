import { SofaIcon, TicketIcon } from 'lucide-react'
import { useNavigate } from 'react-router-dom'
import { usePrefs } from '@/prefs/prefs-context'
import { Segmented } from '@/components/ui/segmented'
import { rememberHoyMode, type HoyMode } from '@/lib/hoy-mode'

// Casa o cine, arriba de Hoy. Fuera de Portugal no hay cine NOS: no se muestra.
export function HoySwitch({ mode }: { mode: HoyMode }) {
  const { country } = usePrefs()
  const navigate = useNavigate()
  if (country !== 'PT') return null
  return (
    <Segmented
      label="Casa o cine"
      value={mode}
      onChange={(next) => {
        rememberHoyMode(next)
        void navigate(next === 'cine' ? '/cinema' : '/', { replace: true })
      }}
      options={[
        { value: 'casa', label: 'Casa', icon: SofaIcon },
        { value: 'cine', label: 'Cine', icon: TicketIcon },
      ]}
    />
  )
}
