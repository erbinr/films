import { useEffect } from 'react'
import { Link, Navigate, useSearchParams } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { GoogleSignIn } from '@/components/google-sign-in'
import { Logo } from '@/components/logo'
import { TmdbNotice } from '@/components/tmdb-notice'
import { Button } from '@/components/ui/button'
import { rememberWelcome } from '@/lib/welcome'

export function LoginPage() {
  const { user, ready, enterDemo, error } = useAuth()
  const [params] = useSearchParams()
  const next = params.get('next')
  // Aquí ya se ofrece entrar o seguir sin cuenta: la bienvenida no lo repite.
  useEffect(rememberWelcome, [])
  if (!ready) return <Splash />
  if (user && !user.demo) {
    const target = next && next.startsWith('/') && !next.startsWith('//') ? next : '/'
    return <Navigate to={target} replace />
  }

  return (
    <div className="relative min-h-dvh">
      <div className="pointer-events-none absolute inset-0 bg-[radial-gradient(ellipse_at_top,color-mix(in_srgb,var(--accent)_22%,transparent),transparent_52%),var(--sala)]" />
      <main className="relative mx-auto flex min-h-dvh max-w-lg flex-col justify-center px-6 py-16">
        <Link to="/" className="inline-flex items-center gap-3">
          <Logo className="size-12" />
          <span className="font-serif text-5xl text-[var(--cream)]">Films</span>
        </Link>
        <p className="mt-4 text-lg text-balance text-muted-foreground">
          Entra con Google para guardar lo que ves. El catálogo se puede mirar sin cuenta.
        </p>
        <div className="mt-8 space-y-3">
          <GoogleSignIn />
          {import.meta.env.DEV && (
            <Button type="button" variant="outline" className="h-12 w-full" onClick={enterDemo}>
              Probar con el catálogo de ejemplo
            </Button>
          )}
          <Button asChild variant="ghost" className="h-11 w-full">
            <Link to="/">Seguir sin cuenta</Link>
          </Button>
        </div>
        {error && (
          <p role="alert" className="mt-4 text-sm text-[#f07167]">
            {error}
          </p>
        )}
      </main>
      <div className="relative">
        <TmdbNotice />
      </div>
    </div>
  )
}

export function Splash() {
  return (
    <div className="grid min-h-dvh place-items-center bg-[var(--sala)]">
      <div className="flex flex-col items-center gap-3">
        <Logo className="size-14" />
        <p className="font-serif text-4xl text-[var(--cream)]">Films</p>
      </div>
    </div>
  )
}
