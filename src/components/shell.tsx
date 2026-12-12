import { BookmarkIcon, CheckIcon, ClapperboardIcon, ListIcon, SparklesIcon, TicketIcon } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { usePrefs } from '@/prefs/prefs-context'
import { AccountChip } from '@/components/account-chip'
import { AvailabilityAlerts } from '@/components/availability-alerts'
import { Logo } from '@/components/logo'
import { OfflineNotice } from '@/components/offline-notice'
import { TmdbNotice } from '@/components/tmdb-notice'
import { scrollViewToTop } from '@/lib/scroll'
import { cn } from 'cn'

const links = [
  { to: '/', label: 'Hoy', icon: SparklesIcon, end: true },
  { to: '/catalogo', label: 'Catálogo', icon: ClapperboardIcon, end: false },
  { to: '/cinema', label: 'Cinema', icon: TicketIcon, end: false },
  { to: '/vistas', label: 'Vistas', icon: CheckIcon, end: false },
  { to: '/para-ver', label: 'Para ver', icon: BookmarkIcon, end: false },
  { to: '/listas', label: 'Listas', icon: ListIcon, end: false },
]

export function Shell() {
  const { user } = useAuth()
  const { country, regionStatus } = usePrefs()
  const location = useLocation()
  const loginHref = `/login?next=${encodeURIComponent(`${location.pathname}${location.search}`)}`
  const nav = country === 'PT' ? links : links.filter((link) => link.to !== '/cinema')

  return (
    <div className="min-h-dvh">
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border/80 bg-[#100e0c]/90 px-4 py-6 backdrop-blur md:flex">
        <Wordmark />
        <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="Secciones">
          {nav.map((link) => (
            <NavItem key={link.to} {...link} />
          ))}
        </nav>
        <div className="space-y-3 border-t border-border/80 pt-4">
          {user?.demo && <p className="text-xs text-[var(--accent)]">Catálogo de ejemplo, solo en este navegador.</p>}
          <AvailabilityAlerts />
          {regionStatus?.status === 'pending' && (
            <p className="text-xs text-muted-foreground">
              Preparando disponibilidad ({regionStatus.movies_done}/{regionStatus.movies_total}).
            </p>
          )}
          {user ? (
            <AccountChip user={user} />
          ) : (
            <Link to={loginHref} className="inline-flex min-h-11 items-center text-sm text-[var(--accent)]">
              Iniciar sesión
            </Link>
          )}
        </div>
      </aside>
      <div className="w-full md:pl-60">
        <header className="sticky top-0 z-20 flex w-full items-center justify-between border-b border-border/60 bg-[#0c0b0a]/85 px-3 py-3 pt-[max(0.75rem,env(safe-area-inset-top))] backdrop-blur md:hidden">
          <Wordmark compact />
          <div className="flex items-center gap-2">
            <AvailabilityAlerts />
            {user ? (
              <AccountChip user={user} />
            ) : (
              <Link to={loginHref} className="text-sm text-[var(--accent)]">
                Iniciar sesión
              </Link>
            )}
          </div>
        </header>
        <OfflineNotice />
        <Outlet />
        <TmdbNotice />
      </div>
      <nav className="fixed inset-x-0 bottom-0 z-30 border-t border-border/80 bg-[#100e0c]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden" aria-label="Secciones">
        <ul className={`grid ${nav.length === 6 ? 'grid-cols-6' : 'grid-cols-5'}`}>
          {nav.map((link) => (
            <li key={link.to}>
              <NavLink
                to={link.to}
                end={link.end}
                onClick={(event) => stayAndScroll(event, location.pathname, link.to)}
                className={({ isActive }) =>
                  cn(
                    'flex min-h-[4.25rem] flex-col items-center justify-center gap-1 px-1 text-xs tracking-wide',
                    isActive ? 'text-[var(--accent)]' : 'text-muted-foreground',
                  )
                }
              >
                <link.icon className="size-5" />
                {link.label}
              </NavLink>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  )
}

function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <Link to="/" className={compact ? 'flex items-center gap-2' : 'flex items-center gap-3'}>
      <Logo className={compact ? 'size-8' : 'size-11'} />
      <span>
        <p className="font-serif text-3xl leading-none text-[var(--cream)]">Films</p>
        {!compact && <p className="mt-1 text-xs tracking-[0.22em] text-[var(--accent)] uppercase">Sala</p>}
      </span>
    </Link>
  )
}

function stayAndScroll(event: { preventDefault: () => void }, pathname: string, to: string) {
  if (pathname !== to) return
  event.preventDefault()
  scrollViewToTop()
}

function NavItem({ to, label, icon: Icon, end }: { to: string; label: string; icon: typeof SparklesIcon; end: boolean }) {
  const location = useLocation()
  return (
    <NavLink
      to={to}
      end={end}
      onClick={(event) => stayAndScroll(event, location.pathname, to)}
      className={({ isActive }) =>
        cn(
          'flex min-h-11 items-center gap-3 rounded-lg px-3 text-sm',
          isActive ? 'bg-[color-mix(in_srgb,var(--accent)_18%,transparent)] text-[var(--accent)]' : 'text-muted-foreground hover:bg-white/5 hover:text-foreground',
        )
      }
    >
      <Icon className="size-4" />
      {label}
    </NavLink>
  )
}
