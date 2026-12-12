import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { PlayIcon } from 'lucide-react'
import { TrailerDialog } from '@/components/trailer-dialog'
import { Button } from '@/components/ui/button'
import { cn } from 'cn'

// Película elegida en Hoy: póster a la izquierda (con el mismo toque que en Catálogo) y la línea de datos al lado.
export function HoyFeature({ poster, children, label }: { poster: ReactNode; children: ReactNode; label: string }) {
  return (
    <section role="tabpanel" aria-label={label} className="mt-4 grid grid-cols-[minmax(0,9.5rem)_minmax(0,1fr)] items-start gap-3.5 md:grid-cols-[13rem_minmax(0,1fr)] md:gap-6">
      <div className="min-w-0">{poster}</div>
      <div className="flex min-w-0 flex-col gap-1.5">{children}</div>
    </section>
  )
}

// El botón grande de Hoy es «Ver tráiler». Sin tráiler, lleva a la ficha.
export function TrailerCta({ url, title, href, className }: { url: string | null | undefined; title: string; href: string | null; className?: string }) {
  const [open, setOpen] = useState(false)
  if (!url) {
    if (!href) return null
    return (
      <Button asChild className={cn('mt-4 h-12 w-full text-base md:w-auto md:px-8', className)}>
        <Link to={href} viewTransition>
          Ver ficha
        </Link>
      </Button>
    )
  }
  return (
    <>
      <Button type="button" className={cn('mt-4 h-12 w-full text-base md:w-auto md:px-8', className)} onClick={() => setOpen(true)}>
        <PlayIcon className="fill-current" />
        Ver tráiler
      </Button>
      <TrailerDialog url={url} title={title} open={open} onOpenChange={setOpen} />
    </>
  )
}
