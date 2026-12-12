import { NavLink } from 'react-router-dom'
import { cn } from 'cn'

const tabs = [
  { to: '/para-ver', label: 'Para ver' },
  { to: '/vistas', label: 'Vistas' },
  { to: '/listas', label: 'Mis listas' },
  { to: '/recuento', label: 'Recuento' },
]

// Fichas de la pestaña Listas. Sustituyen al título grande de cada página.
export function ListasTabs() {
  return (
    <nav aria-label="Listas" className="-mx-3 flex gap-2 overflow-x-auto px-3 pb-1 md:mx-0 md:px-0">
      {tabs.map((tab) => (
        <NavLink
          key={tab.to}
          to={tab.to}
          className={({ isActive }) =>
            cn(
              'inline-flex h-9 shrink-0 items-center rounded-full px-4 text-sm',
              isActive ? 'bg-[var(--cream)] font-medium text-[var(--primary-foreground)]' : 'bg-[var(--butaca)] text-muted-foreground hover:text-foreground',
            )
          }
        >
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
