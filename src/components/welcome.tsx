import { BellIcon, BookmarkIcon, DicesIcon, StarIcon, UsersRoundIcon, type LucideIcon } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { GoogleSignIn } from '@/components/google-sign-in'
import { Logo } from '@/components/logo'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { opensOnMovie, rememberWelcome, wasWelcomed } from '@/lib/welcome'

// Los mismos textos que WelcomeSheet en la app de iOS.
const MISSING: { icon: LucideIcon; text: string }[] = [
  { icon: StarIcon, text: 'Tus vistas con nota y el recuento del año' },
  { icon: BookmarkIcon, text: 'Para ver y tus listas' },
  { icon: DicesIcon, text: 'Sugerencias y sorteo sin lo que ya viste' },
  { icon: UsersRoundIcon, text: 'Tu hogar: lo que vio y quiere ver cada uno' },
  { icon: BellIcon, text: 'Avisos cuando llega una que quieres ver' },
]

/** Al abrir Films por primera vez sin sesión: sugiere entrar, cuenta qué se pierde y deja seguir sin cuenta. */
export function Welcome({ started }: { started: boolean }) {
  const { user, ready, error } = useAuth()
  const location = useLocation()
  const [pending, setPending] = useState(() => !wasWelcomed() && !opensOnMovie(location.pathname))
  const signedIn = user != null && !user.demo

  useEffect(() => {
    if (signedIn) rememberWelcome()
  }, [signedIn])

  const close = () => {
    rememberWelcome()
    setPending(false)
  }

  return (
    <Dialog open={pending && started && ready && !user} onOpenChange={(open) => !open && close()}>
      <DialogContent
        showCloseButton={false}
        // Un toque fuera sin querer no cuenta como respuesta: no volvería a salir.
        onInteractOutside={(event) => event.preventDefault()}
        // El foco empieza en el diálogo y no en «Continuar sin sesión», que parecería la opción elegida.
        onOpenAutoFocus={(event) => {
          event.preventDefault()
          if (event.currentTarget instanceof HTMLElement) event.currentTarget.focus()
        }}
        className="flex max-h-[calc(100dvh-2rem)] flex-col gap-0 rounded-2xl p-0 sm:max-w-md"
      >
        <div className="min-h-0 flex-1 overflow-y-auto px-5 pt-5 sm:px-6 sm:pt-6">
          <Logo className="mx-auto size-14" />
          <DialogTitle className="mt-3 text-center font-serif text-2xl leading-tight font-semibold text-balance text-[var(--cream)] sm:text-[1.75rem]">
            Films es mejor con tu cuenta
          </DialogTitle>
          <DialogDescription className="mt-2 text-center text-[15px] text-pretty">
            Sin sesión tienes las sugerencias del día, el catálogo, la cartelera y el sorteo. Te pierdes:
          </DialogDescription>
          <ul className="mt-4 space-y-3">
            {MISSING.map(({ icon: Icon, text }) => (
              <li key={text} className="flex items-center gap-3 text-[15px] leading-snug text-pretty text-[var(--cream)]">
                <Icon className="size-5 shrink-0 text-[var(--accent)]" strokeWidth={1.75} aria-hidden="true" />
                {text}
              </li>
            ))}
          </ul>
        </div>
        {/* Las dos salidas quedan siempre a la vista; si no cabe todo, se desplaza el texto. */}
        <div className="shrink-0 px-5 pt-5 pb-4 sm:px-6">
          <GoogleSignIn label="Iniciar sesión con Google" />
          <Button type="button" variant="ghost" className="mt-2 h-11 w-full text-base" onClick={close}>
            Continuar sin sesión
          </Button>
          {error && (
            <p role="alert" className="mt-2 text-center text-sm text-[#f07167]">
              {error}
            </p>
          )}
          <p className="mt-1 text-center text-sm text-muted-foreground">Puedes entrar cuando quieras desde Perfil.</p>
        </div>
      </DialogContent>
    </Dialog>
  )
}
