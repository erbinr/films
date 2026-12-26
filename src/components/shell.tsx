import { useCallback, useState } from 'react'
import { HouseIcon, LayoutGridIcon, LibraryBigIcon, UserRoundIcon, type LucideIcon } from 'lucide-react'
import { Link, NavLink, Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '@/auth/auth-context'
import { useCatalog } from '@/catalog/catalog-context'
import { usePrefs } from '@/prefs/prefs-context'
import { Logo } from '@/components/logo'
import { OfflineNotice } from '@/components/offline-notice'
import { Fireworks } from '@/components/fireworks'
import { SantaSleigh } from '@/components/santa-sleigh'
import { Snowfall, SnowCap } from '@/components/season'
import { Splash } from '@/components/splash'
import { TmdbNotice } from '@/components/tmdb-notice'
import { Welcome } from '@/components/welcome'
import { useAnimations } from '@/lib/animations'
import { todayInLisbon } from '@/lib/format'
import { scrollViewToTop } from '@/lib/scroll'
import { isSnowSeason, seasonShow } from '@/lib/season'
import type { SessionUser } from '@/lib/types'
import { cn } from 'cn'

type Section = { to: string; label: string; icon: LucideIcon; match: string[] }

// Tres pestañas y el perfil. Cine vive dentro de Hoy; Vistas, Para ver, Mis listas y el Recuento, dentro de Listas.
const sections: Section[] = [
  { to: '/', label: 'Hoy', icon: HouseIcon, match: ['/', '/cinema'] },
  { to: '/catalogo', label: 'Catálogo', icon: LayoutGridIcon, match: ['/catalogo', '/pelicula', '/persona'] },
  { to: '/para-ver', label: 'Listas', icon: LibraryBigIcon, match: ['/para-ver', '/vistas', '/listas', '/recuento'] },
]

function isSectionActive(pathname: string, match: string[]): boolean {
  return match.some((path) => (path === '/' ? pathname === '/' : pathname === path || pathname.startsWith(`${path}/`)))
}

export function Shell() {
  const { user } = useAuth()
  const { regionStatus } = usePrefs()
  const catalog = useCatalog()
  const location = useLocation()
  const today = todayInLisbon()
  const snow = isSnowSeason(today)
  const show = seasonShow(today)
  const animations = useAnimations()
  const profileActive = location.pathname === '/ajustes'
  const [started, setStarted] = useState(false)
  const start = useCallback(() => setStarted(true), [])

  return (
    <div className="min-h-dvh">
      <Splash loading={catalog.loading} onGone={start} />
      <Welcome started={started} />
      <aside className="fixed inset-y-0 left-0 z-30 hidden w-60 flex-col border-r border-border/60 bg-[var(--sala)] px-4 py-6 md:flex">
        <Link to="/" className="flex items-center gap-3 px-2" aria-label="Films, ir a Hoy">
          <Logo className="size-11" />
          <span className="font-serif text-3xl leading-none font-semibold text-[var(--cream)]">Films</span>
        </Link>
        <nav className="mt-8 flex flex-1 flex-col gap-1" aria-label="Secciones">
          {sections.map((section) => (
            <SideItem key={section.to} section={section} pathname={location.pathname} />
          ))}
        </nav>
        <div className="space-y-3 border-t border-border/60 pt-4">
          {user?.demo && <p className="text-xs text-[var(--accent)]">Catálogo de ejemplo, solo en este navegador.</p>}
          {regionStatus?.status === 'pending' && (
            <p className="text-xs text-muted-foreground">
              Preparando disponibilidad ({regionStatus.movies_done}/{regionStatus.movies_total}).
            </p>
          )}
          <Link
            to="/ajustes"
            className={cn(
              'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm',
              profileActive ? 'bg-[var(--butaca)] text-[var(--cream)]' : 'text-muted-foreground hover:bg-white/5 hover:text-foreground',
            )}
          >
            <Avatar user={user} active={profileActive} />
            {user ? user.name : 'Perfil'}
          </Link>
        </div>
      </aside>
      <div className="w-full md:pl-60">
        {/* En el móvil no hay cabecera: solo una franja del alto de la barra de estado para que el contenido no pase por debajo. */}
        <div aria-hidden="true" className="sticky top-0 z-20 h-[env(safe-area-inset-top)] bg-[var(--sala)] md:hidden" />
        <OfflineNotice />
        <main>
          <Outlet />
        </main>
        <TmdbNotice />
      </div>
      {snow && <Snowfall />}
      {show === 'santa' && animations.santa && <SantaSleigh />}
      {show === 'fireworks' && animations.fireworks && <Fireworks />}
      <nav
        className="fixed inset-x-0 bottom-0 z-30 border-t border-border/60 bg-[#15110d]/95 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
        aria-label="Secciones"
      >
        {snow && <SnowCap />}
        <ul className="grid grid-cols-4">
          {sections.map((section) => {
            const active = isSectionActive(location.pathname, section.match)
            return (
              <li key={section.to}>
                <NavLink
                  to={section.to}
                  aria-current={active ? 'page' : undefined}
                  onClick={(event) => stayAndScroll(event, location.pathname, section.to)}
                  className={cn(
                    'flex min-h-[4.25rem] flex-col items-center justify-center gap-1 px-1 text-[11px]',
                    active ? 'text-[var(--cream)]' : 'text-muted-foreground',
                  )}
                >
                  <section.icon
                    className={cn('size-[22px]', active && 'text-[var(--accent)]')}
                    strokeWidth={1.75}
                    fill={active ? 'currentColor' : 'none'}
                    fillOpacity={active ? 0.25 : 0}
                  />
                  {section.label}
                </NavLink>
              </li>
            )
          })}
          <li>
            <NavLink
              to="/ajustes"
              aria-current={profileActive ? 'page' : undefined}
              className={cn(
                'flex min-h-[4.25rem] flex-col items-center justify-center gap-1 px-1 text-[11px]',
                profileActive ? 'text-[var(--cream)]' : 'text-muted-foreground',
              )}
            >
              <Avatar user={user} active={profileActive} />
              Perfil
            </NavLink>
          </li>
        </ul>
      </nav>
    </div>
  )
}

function Avatar({ user, active }: { user: SessionUser | null; active: boolean }) {
  const ring = active ? 'ring-2 ring-[var(--accent)] ring-offset-1 ring-offset-[var(--sala)]' : ''
  if (user?.avatarUrl) return <img src={user.avatarUrl} alt="" className={cn('size-6 rounded-full object-cover', ring)} />
  if (user) {
    return (
      <span className={cn('grid size-6 place-items-center rounded-full bg-[var(--palco)] text-[11px] font-semibold text-[var(--cream)]', ring)}>
        {user.name.slice(0, 1).toUpperCase()}
      </span>
    )
  }
  return <UserRoundIcon className={cn('size-[22px]', active && 'text-[var(--accent)]')} strokeWidth={1.75} />
}

function stayAndScroll(event: { preventDefault: () => void }, pathname: string, to: string) {
  if (pathname !== to) return
  event.preventDefault()
  scrollViewToTop()
}

function SideItem({ section, pathname }: { section: Section; pathname: string }) {
  const active = isSectionActive(pathname, section.match)
  return (
    <NavLink
      to={section.to}
      aria-current={active ? 'page' : undefined}
      onClick={(event) => stayAndScroll(event, pathname, section.to)}
      className={cn(
        'flex min-h-11 items-center gap-3 rounded-xl px-3 text-sm',
        active ? 'bg-[var(--butaca)] text-[var(--cream)]' : 'text-muted-foreground hover:bg-white/5 hover:text-foreground',
      )}
    >
      <section.icon className={cn('size-5', active && 'text-[var(--accent)]')} strokeWidth={1.75} />
      {section.label}
    </NavLink>
  )
}
