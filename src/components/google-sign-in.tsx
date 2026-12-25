import { useEffect, useRef, useState } from 'react'
import { useAuth } from '@/auth/auth-context'

type GoogleCredential = { credential: string }

type GoogleId = {
  initialize: (config: {
    client_id: string
    callback: (response: GoogleCredential) => void
    nonce: string
    use_fedcm_for_prompt?: boolean
    auto_select?: boolean
    itp_support?: boolean
  }) => void
  renderButton: (parent: HTMLElement, options: Record<string, string | number>) => void
  prompt: () => void
}

declare global {
  interface Window {
    google?: { accounts: { id: GoogleId } }
  }
}

type Mode = 'loading' | 'ready' | 'fallback'

export function GoogleSignIn({ label = 'Continuar con Google' }: { label?: string }) {
  const { signIn, signInWithGoogleIdToken } = useAuth()
  const measure = useRef<HTMLDivElement>(null)
  const host = useRef<HTMLDivElement>(null)
  const nonceRef = useRef('')
  const widthRef = useRef(0)
  const [mode, setMode] = useState<Mode>('loading')
  const [pending, setPending] = useState(false)
  const [width, setWidth] = useState<number | null>(null)

  useEffect(() => {
    const box = measure.current
    const target = host.current
    if (!box || !target) return
    let cancelled = false
    let gisReady = false

    const paint = () => {
      if (!gisReady || !window.google || !host.current || !measure.current) return
      const next = clampWidth(measure.current.getBoundingClientRect().width)
      if (next === widthRef.current && host.current.childElementCount > 0) return
      widthRef.current = next
      setWidth(next)
      host.current.replaceChildren()
      window.google.accounts.id.renderButton(host.current, {
        type: 'standard',
        theme: 'filled_black',
        size: 'large',
        text: 'continue_with',
        shape: 'pill',
        width: next,
        logo_alignment: 'left',
      })
      host.current.querySelectorAll('iframe').forEach((frame) => {
        frame.style.colorScheme = 'light'
        frame.style.backgroundColor = 'transparent'
        frame.style.width = '100%'
        frame.style.height = '100%'
        frame.style.border = '0'
      })
    }

    void (async () => {
      try {
        const clientId = await loadGoogleClientId()
        if (!clientId || cancelled) {
          setMode('fallback')
          return
        }
        await loadGis()
        if (cancelled || !window.google) {
          setMode('fallback')
          return
        }
        const nonce = randomNonce()
        nonceRef.current = nonce
        window.google.accounts.id.initialize({
          client_id: clientId,
          nonce: await sha256Hex(nonce),
          auto_select: false,
          itp_support: true,
          use_fedcm_for_prompt: true,
          callback: (response) => {
            void signInWithGoogleIdToken(response.credential, nonceRef.current)
          },
        })
        gisReady = true
        setMode('ready')
        paint()
      } catch {
        if (!cancelled) setMode('fallback')
      }
    })()

    const observer = new ResizeObserver(() => paint())
    observer.observe(box)
    return () => {
      cancelled = true
      observer.disconnect()
    }
  }, [signInWithGoogleIdToken])

  const gisOnTop = mode === 'ready'

  return (
    <div ref={measure} className="w-full">
      <div className="relative mx-auto h-12 w-full" style={width ? { width } : undefined}>
        <button
          type="button"
          className="flex h-12 w-full items-center justify-center gap-3 rounded-full bg-[#161513] px-4 text-base text-[var(--cream)] ring-offset-2 ring-offset-[var(--sala)] focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:outline-none disabled:opacity-60"
          disabled={mode === 'loading' || pending}
          onClick={() => {
            if (mode !== 'fallback') return
            setPending(true)
            void signIn('google').finally(() => setPending(false))
          }}
        >
          <GoogleMark />
          {pending ? 'Abriendo Google…' : label}
        </button>
        <div
          ref={host}
          className="gis-hit absolute inset-0 z-10 flex items-center justify-center"
          style={{
            opacity: gisOnTop ? 0.01 : 0,
            pointerEvents: gisOnTop ? 'auto' : 'none',
            colorScheme: 'light',
          }}
          aria-hidden="true"
        />
      </div>
    </div>
  )
}

function clampWidth(value: number): number {
  return Math.min(400, Math.max(240, Math.round(value)))
}

function GoogleMark() {
  return (
    <svg viewBox="0 0 18 18" className="size-5 shrink-0" aria-hidden="true">
      <path fill="#4285F4" d="M17.6 9.2c0-.6-.1-1.2-.2-1.8H9v3.4h4.8a4.1 4.1 0 0 1-1.8 2.7v2.2h2.9c1.7-1.6 2.7-3.9 2.7-6.5z" />
      <path fill="#34A853" d="M9 18c2.4 0 4.5-.8 6-2.2l-2.9-2.2c-.8.6-1.9.9-3.1.9-2.4 0-4.4-1.6-5.1-3.8H.9v2.3A9 9 0 0 0 9 18z" />
      <path fill="#FBBC05" d="M3.9 10.7A5.4 5.4 0 0 1 3.6 9c0-.6.1-1.2.3-1.7V5H.9a9 9 0 0 0 0 8l3-2.3z" />
      <path fill="#EA4335" d="M9 3.6c1.3 0 2.5.5 3.4 1.3L15 2.3A9 9 0 0 0 .9 5l3 2.3C4.6 5.2 6.6 3.6 9 3.6z" />
    </svg>
  )
}

async function loadGoogleClientId(): Promise<string> {
  try {
    const response = await fetch('/api/config')
    if (response.ok) {
      const body = (await response.json()) as { googleClientId?: string }
      if (body.googleClientId && !body.googleClientId.startsWith('REPLACE')) return body.googleClientId
    }
  } catch {
    // en local no hay Worker; el botón usa el respaldo de OAuth
  }
  return import.meta.env.VITE_GOOGLE_CLIENT_ID ?? ''
}

function loadGis(): Promise<void> {
  if (window.google?.accounts?.id) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const script = document.createElement('script')
    script.src = 'https://accounts.google.com/gsi/client'
    script.async = true
    script.onload = () => resolve()
    script.onerror = () => reject(new Error('gis'))
    document.head.appendChild(script)
  })
}

function randomNonce(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  let binary = ''
  for (const byte of bytes) binary += String.fromCharCode(byte)
  return btoa(binary)
}

async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value))
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
}
