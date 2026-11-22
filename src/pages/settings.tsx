import { useNavigate } from 'react-router-dom'
import { ACCENTS } from '@/lib/accents'
import { APP_VERSION, BUILD_DATE, BUILD_ID } from '@/lib/version'
import { useAccent } from '@/accent/accent-context'
import { useAuth } from '@/auth/auth-context'
import { Button } from '@/components/ui/button'
import { cn } from 'cn'

export function SettingsPage() {
  const { id, setAccent } = useAccent()
  const { user, signOut, exitDemo } = useAuth()
  const navigate = useNavigate()

  async function leave() {
    if (user?.demo) exitDemo()
    else await signOut()
    navigate('/', { replace: true })
  }

  return (
    <div className="flex min-h-[70dvh] w-full flex-col px-3 py-4 md:px-10 md:py-6">
      <h1 className="font-serif text-4xl">Perfil</h1>
      <p className="mt-2 max-w-lg text-muted-foreground">
        {user && !user.demo
          ? 'El color se guarda en tu cuenta y también en este navegador.'
          : 'Sin cuenta, el color se queda solo en este navegador.'}
      </p>
      <ul className="mt-8 grid max-w-xl grid-cols-2 gap-3 sm:grid-cols-4">
        {ACCENTS.map((accent) => (
          <li key={accent.id}>
            <button
              type="button"
              aria-pressed={id === accent.id}
              onClick={() => void setAccent(accent.id)}
              className={cn(
                'flex min-h-16 w-full items-center gap-3 rounded-xl border px-3 text-left',
                id === accent.id ? 'border-[var(--accent)]' : 'border-border',
              )}
            >
              <span className="size-7 rounded-full" style={{ background: accent.value }} />
              <span className="text-sm">{accent.label}</span>
            </button>
          </li>
        ))}
      </ul>
      <div className="mt-auto flex flex-col gap-4 pt-16">
        {user && (
          <Button type="button" variant="outline" className="h-11 w-fit" onClick={() => void leave()}>
            Cerrar sesión
          </Button>
        )}
        <p className="text-xs text-muted-foreground">
          Films {APP_VERSION} · {BUILD_ID} · {BUILD_DATE}
        </p>
      </div>
    </div>
  )
}
