import type { ReactNode } from 'react'
import { displayTitles } from '@/lib/titles'
import type { Movie } from '@/lib/types'
import { cn } from 'cn'

export function MovieTitles({
  movie,
  variant,
  title,
}: {
  movie: Pick<Movie, 'title' | 'original_title' | 'original_language' | 'title_es' | 'title_pt' | 'title_en'>
  variant: 'hero' | 'page' | 'ficha' | 'card' | 'dense' | 'cinema'
  title?: ReactNode
}) {
  const lines = displayTitles(movie)
  const Tag = variant === 'hero' || variant === 'page' || variant === 'ficha' ? 'h1' : variant === 'cinema' ? 'h2' : 'div'
  const heading =
    variant === 'hero'
      ? 'film-title font-serif text-5xl font-semibold leading-[0.95] text-balance text-[var(--cream)] md:text-7xl'
      : variant === 'page'
        ? 'film-title font-serif text-4xl font-semibold leading-tight text-balance md:text-6xl'
        : variant === 'ficha'
          ? 'film-title font-serif text-2xl leading-[1.1] font-semibold text-balance text-[var(--cream)] md:text-4xl'
          : variant === 'cinema'
            ? 'font-serif text-lg leading-tight font-semibold text-balance sm:text-xl'
            : variant === 'dense'
              ? 'font-serif text-base leading-snug text-balance'
              : 'font-serif text-xl leading-tight text-balance'
  return (
    <div>
      <Tag className={heading}>{title ?? lines.primary}</Tag>
      {lines.secondary.length > 0 &&
        (variant === 'cinema' || variant === 'ficha' ? (
          <div className="mt-0.5 text-xs leading-snug text-muted-foreground">
            {lines.secondary.map((line) => (
              <p key={line.label}>
                <span className="mr-1 text-[10px] tracking-[0.14em] uppercase">{line.label}</span>
                {line.text}
              </p>
            ))}
          </div>
        ) : (
          <p className={cn('text-muted-foreground', variant === 'dense' ? 'mt-0.5 text-xs' : variant === 'card' ? 'mt-1 text-sm' : 'mt-2 text-sm md:text-base')}>
            {lines.secondary.map((line) => (
              <span key={line.label} className={cn('inline-flex items-baseline', variant === 'dense' ? 'mr-2 gap-1' : 'mr-3 gap-1.5')}>
                <span className="text-[10px] tracking-[0.16em] text-muted-foreground/70 uppercase">{line.label}</span>
                <span>{line.text}</span>
              </span>
            ))}
          </p>
        ))}
    </div>
  )
}

export function primaryTitle(movie: Parameters<typeof displayTitles>[0]): string {
  return displayTitles(movie).primary
}
