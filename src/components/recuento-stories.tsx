import { ClapperboardIcon, DownloadIcon, HomeIcon, SparklesIcon, StarIcon } from 'lucide-react'
import { Logo } from '@/components/logo'
import { Poster } from '@/components/poster'
import { Button } from '@/components/ui/button'
import { formatRating } from '@/lib/format'
import type { Story, StoryPoster, SummaryStory } from '@/lib/stories'
import { cn } from 'cn'

const TONES = [
  'bg-[radial-gradient(120%_70%_at_20%_0%,#5a4322,var(--sala)_70%)]',
  'bg-[radial-gradient(120%_70%_at_80%_0%,#3d2b2a,var(--sala)_70%)]',
  'bg-[radial-gradient(120%_70%_at_50%_0%,#3e3022,var(--sala)_72%)]',
  'bg-[radial-gradient(120%_70%_at_50%_100%,#2f3a30,var(--sala)_72%)]',
  'bg-[radial-gradient(120%_70%_at_0%_100%,#2c3242,var(--sala)_72%)]',
  'bg-[radial-gradient(120%_70%_at_85%_100%,#3e2934,var(--sala)_72%)]',
  'bg-[radial-gradient(130%_80%_at_50%_0%,#543d20,var(--sala)_74%)]',
]

function seeded(seed: number) {
  let value = seed
  return () => {
    value = (value * 16807) % 2147483647
    return (value - 1) / 2147483646
  }
}

const rand = seeded(20260719)
const POPCORN = Array.from({ length: 16 }, (_, index) => ({
  id: index,
  left: 4 + rand() * 88,
  size: 16 + Math.round(rand() * 14),
  duration: 5.5 + rand() * 5,
  delay: -rand() * 9,
  opacity: 0.14 + rand() * 0.2,
}))

// Tarjetas verticales que se deslizan como historias.
export function RecuentoStories({
  stories,
  onSavePhoto,
  savingPhoto = false,
}: {
  stories: Story[]
  onSavePhoto?: (summary: SummaryStory) => void
  savingPhoto?: boolean
}) {
  return (
    <div
      tabIndex={0}
      aria-label="Tarjetas del recuento"
      className="-mx-3 mt-4 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pt-1 pb-4 [scrollbar-width:none] md:mx-0 md:px-0 [&::-webkit-scrollbar]:hidden"
    >
      {stories.map((story, index) => (
        <article
          key={`${story.kind}-${index}`}
          className={cn(
            'relative flex aspect-[9/16] w-[78vw] max-w-[300px] shrink-0 snap-start flex-col overflow-hidden rounded-3xl border border-[#4a3d33] p-5',
            TONES[index % TONES.length],
          )}
        >
          {story.kind === 'total' && <PopcornBackground />}
          <div className="relative z-10 flex min-h-0 flex-1 flex-col">
            <StoryBody story={story} onSavePhoto={onSavePhoto} savingPhoto={savingPhoto} />
          </div>
        </article>
      ))}
    </div>
  )
}

function PopcornBackground() {
  return (
    <div className="popcorn-field" aria-hidden="true">
      {POPCORN.map((piece) => (
        <svg
          key={piece.id}
          viewBox="0 0 32 32"
          className="popcorn-piece"
          style={{
            left: `${piece.left}%`,
            width: piece.size,
            height: piece.size,
            opacity: piece.opacity,
            animationDuration: `${piece.duration}s`,
            animationDelay: `${piece.delay}s`,
          }}
        >
          <circle cx="11" cy="14" r="7" fill="#f7edd6" />
          <circle cx="20" cy="13" r="6.5" fill="#fff5df" />
          <circle cx="15" cy="9" r="6" fill="#f1e1bc" />
          <circle cx="16" cy="20" r="6.5" fill="#e9cf96" />
          <path d="M12 16c2 2 5 2 7 0" stroke="#c89d54" strokeWidth="1.6" strokeLinecap="round" fill="none" />
        </svg>
      ))}
    </div>
  )
}

function StoryBody({
  story,
  onSavePhoto,
  savingPhoto,
}: {
  story: Story
  onSavePhoto?: (summary: SummaryStory) => void
  savingPhoto: boolean
}) {
  switch (story.kind) {
    case 'total':
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <div className="mt-auto">
            <p className="font-serif text-[86px] leading-[0.88] font-semibold text-[var(--accent)] tabular-nums">{story.total}</p>
            <p className="mt-1 font-serif text-[25px] leading-tight font-semibold">{story.unit}</p>
            <div className="mt-5 grid grid-cols-2 gap-2.5">
              <div className="rounded-2xl border border-[#4a3d33]/80 bg-[var(--sala)]/70 px-3 py-2.5 backdrop-blur-xs">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <HomeIcon className="size-3.5 text-[var(--accent)]" />
                  <span>En casa</span>
                </div>
                <p className="mt-1 font-serif text-2xl leading-none font-semibold text-foreground tabular-nums">{story.homeMovies}</p>
              </div>
              <div className="rounded-2xl border border-[#4a3d33]/80 bg-[var(--sala)]/70 px-3 py-2.5 backdrop-blur-xs">
                <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                  <ClapperboardIcon className="size-3.5 text-[var(--accent)]" />
                  <span>En el cine</span>
                </div>
                <p className="mt-1 font-serif text-2xl leading-none font-semibold text-foreground tabular-nums">{story.cinemaMovies}</p>
              </div>
            </div>
          </div>
        </>
      )

    case 'hours':
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <div className="mt-auto">
            <p className="font-serif text-[84px] leading-[0.88] font-semibold text-[var(--accent)] tabular-nums">{story.hours}</p>
            <p className="mt-1 font-serif text-[26px] leading-tight font-semibold">{story.unit}</p>
            <p className="mt-1.5 text-xs text-muted-foreground">{story.daysNote}</p>
            <div className="mt-5 rounded-2xl border border-[#4a3d33]/80 bg-[var(--butaca)]/85 p-3.5">
              <div className="flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-[var(--accent)] uppercase">
                <SparklesIcon className="size-3.5" />
                <span>Equivalencia</span>
              </div>
              <p className="mt-1.5 text-sm leading-snug text-foreground">{story.equivalence}</p>
            </div>
          </div>
        </>
      )

    case 'top4':
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <p className="mt-1.5 font-serif text-[25px] leading-[1.08] font-semibold">{story.headline}</p>
          <div className="mt-3 grid min-h-0 flex-1 grid-cols-2 grid-rows-2 gap-2.5">
            {story.items.map((item, index) => (
              <div
                key={`${item.title}-${index}`}
                className={cn(
                  'story-pop relative min-h-0 overflow-hidden rounded-xl border bg-[var(--butaca)]',
                  index === 0 ? 'border-[var(--accent)]/80' : 'border-[#4a3d33]/80',
                )}
                style={{ animationDelay: `${index * 90}ms` }}
              >
                <Poster src={item.poster} title={item.title} size="thumb" className="object-cover" />
                <div className="absolute inset-0 bg-gradient-to-t from-[var(--sala)] via-[var(--sala)]/25 to-transparent" />
                <span
                  className={cn(
                    'absolute top-1.5 left-1.5 rounded-full px-1.5 py-0.5 font-serif text-[11px] leading-none font-semibold tabular-nums',
                    index === 0 ? 'bg-[var(--accent)] text-[var(--sala)]' : 'bg-[var(--sala)]/80 text-[var(--accent)]',
                  )}
                >
                  #{index + 1}
                </span>
                <span className="absolute top-1.5 right-1.5 flex items-center gap-0.5 rounded-full bg-[var(--sala)]/80 px-1.5 py-0.5 text-[10px] font-medium text-[var(--pantalla)] tabular-nums">
                  <StarIcon className="size-2.5 fill-[var(--accent)] text-[var(--accent)]" />
                  {formatRating(item.rating)}
                </span>
                <p className="absolute inset-x-2 bottom-1.5 line-clamp-2 font-serif text-xs leading-tight font-semibold text-[var(--pantalla)]">
                  {item.title}
                </p>
              </div>
            ))}
          </div>
        </>
      )

    case 'favorites':
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <div className="mt-auto flex flex-col gap-4">
            {story.genre && (
              <div className="story-pop rounded-2xl border border-[#4a3d33]/80 bg-[var(--sala)]/60 p-3.5">
                <p className="text-[11px] tracking-wide text-muted-foreground uppercase">Género favorito</p>
                <p className="mt-1 font-serif text-[26px] leading-tight font-semibold text-[var(--accent)]">{story.genre.name}</p>
                <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>{story.genre.movies === 1 ? '1 película' : `${story.genre.movies} películas`}</span>
                  {story.genre.avgRating != null && (
                    <span className="inline-flex items-center gap-0.5 font-medium text-[var(--pantalla)]">
                      <StarIcon className="size-3 fill-[var(--accent)] text-[var(--accent)]" />
                      {formatRating(story.genre.avgRating)} media
                    </span>
                  )}
                </p>
              </div>
            )}
            {story.director && (
              <div className="story-pop rounded-2xl border border-[#4a3d33]/80 bg-[var(--sala)]/60 p-3.5" style={{ animationDelay: '120ms' }}>
                <p className="text-[11px] tracking-wide text-muted-foreground uppercase">Director favorito</p>
                <p className="mt-1 font-serif text-[22px] leading-tight font-semibold text-[var(--pantalla)]">{story.director.name}</p>
                <p className="mt-1 flex items-center gap-2 text-xs text-muted-foreground tabular-nums">
                  <span>{story.director.movies === 1 ? '1 película' : `${story.director.movies} películas`}</span>
                  {story.director.avgRating != null && (
                    <span className="inline-flex items-center gap-0.5 font-medium text-[var(--accent)]">
                      <StarIcon className="size-3 fill-[var(--accent)] text-[var(--accent)]" />
                      {formatRating(story.director.avgRating)} media
                    </span>
                  )}
                </p>
                {story.director.posters.length > 0 && (
                  <div className="mt-2.5 flex gap-1.5">
                    {story.director.posters.map((poster, index) => (
                      <Thumb key={index} poster={poster} className="w-10 rounded-md" />
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>
        </>
      )

    case 'months': {
      const max = Math.max(1, ...story.months.map((month) => month.value))
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <p className="mt-2 font-serif text-[26px] leading-[1.06] font-semibold">{story.headline}</p>
          <p className="mt-1 text-xs text-muted-foreground tabular-nums">
            Total del año: {story.totalViews} {story.totalViews === 1 ? 'visionado' : 'visionados'}
          </p>
          <div className="mt-auto flex h-48 items-end gap-1 pt-5" aria-label="Visionados por mes">
            {story.months.map((month, index) => {
              const pct = month.value > 0 ? Math.max(8, Math.round((month.value / max) * 100)) : 0
              return (
                <div key={index} className="flex h-full flex-1 flex-col items-center justify-end gap-1">
                  <div className="flex min-h-0 w-full flex-1 flex-col items-center justify-end">
                    {month.value > 0 && (
                      <span
                        className={cn(
                          'mb-1 text-[10px] leading-none font-semibold tabular-nums',
                          month.top ? 'text-[var(--accent)]' : 'text-[var(--pantalla)]/80',
                        )}
                      >
                        {month.value}
                      </span>
                    )}
                    <i
                      className={cn('block w-full rounded-t bg-[var(--accent)]', month.top ? 'opacity-100' : 'opacity-60')}
                      style={{ height: `${pct}%` }}
                    />
                  </div>
                  <span className={cn('text-[10px]', month.top ? 'font-semibold text-[var(--accent)]' : 'text-muted-foreground')}>
                    {month.label}
                  </span>
                </div>
              )
            })}
          </div>
        </>
      )
    }

    case 'ends':
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <div className={cn('mt-3 grid min-h-0 flex-1 gap-2.5', story.last ? 'grid-rows-2' : 'grid-rows-1')}>
            <EndCard label="Primera" poster={story.first} align="left" />
            {story.last && <EndCard label="Última" poster={story.last} align="right" />}
          </div>
        </>
      )

    case 'summary':
      return (
        <div className="flex min-h-0 flex-1 flex-col">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <Logo className="size-6 shrink-0" />
              <span className="font-serif text-sm font-semibold text-[var(--pantalla)]">Films</span>
            </div>
            <span className="rounded-full border border-[#4a3d33] bg-[var(--sala)]/70 px-2 py-0.5 text-[11px] font-medium text-[var(--accent)] tabular-nums">
              {story.year}
            </span>
          </div>

          <div className="mt-3 grid grid-cols-3 gap-1.5">
            <div className="rounded-xl border border-[#4a3d33]/80 bg-[var(--sala)]/70 px-2 py-2 text-center">
              <p className="font-serif text-xl leading-none font-semibold text-[var(--accent)] tabular-nums">{story.movies}</p>
              <p className="mt-1 text-[10px] text-muted-foreground">películas</p>
              <p className="mt-0.5 text-[9px] text-muted-foreground/80 tabular-nums">
                {story.homeMovies} casa · {story.cinemaMovies} cine
              </p>
            </div>
            <div className="rounded-xl border border-[#4a3d33]/80 bg-[var(--sala)]/70 px-2 py-2 text-center">
              <p className="font-serif text-xl leading-none font-semibold text-[var(--pantalla)] tabular-nums">{story.hours} h</p>
              <p className="mt-1 text-[10px] text-muted-foreground">de cine</p>
            </div>
            <div className="rounded-xl border border-[#4a3d33]/80 bg-[var(--sala)]/70 px-2 py-2 text-center">
              <p className="truncate font-serif text-sm leading-tight font-semibold text-[var(--pantalla)]">
                {story.busiestMonth ? story.busiestMonth.name.slice(0, 3) : '—'}
              </p>
              <p className="mt-1 text-[10px] text-muted-foreground">mes top</p>
              {story.busiestMonth && <p className="mt-0.5 text-[9px] text-[var(--accent)] tabular-nums">{story.busiestMonth.views} vistas</p>}
            </div>
          </div>

          {story.top4.length > 0 && (
            <div className="mt-3">
              <p className="text-[10px] tracking-wide text-muted-foreground uppercase">Top {story.top4.length}</p>
              <div className="mt-1.5 grid grid-cols-4 gap-1.5">
                {story.top4.map((item, index) => (
                  <div key={`${item.title}-${index}`} className="relative aspect-[2/3] overflow-hidden rounded-lg border border-[#4a3d33]/80 bg-[var(--butaca)]">
                    <Poster src={item.poster} title={item.title} size="thumb" className="object-cover" />
                    <span className="absolute top-1 left-1 rounded bg-[var(--sala)]/85 px-1 text-[9px] font-semibold text-[var(--accent)] tabular-nums">
                      {index + 1}
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {(story.favoriteGenre || story.favoriteDirector) && (
            <div className="mt-3 grid grid-cols-2 gap-1.5">
              {story.favoriteGenre && (
                <div className="rounded-xl border border-[#4a3d33]/80 bg-[var(--sala)]/60 px-2.5 py-2">
                  <p className="text-[9px] tracking-wide text-muted-foreground uppercase">Género fav</p>
                  <p className="mt-0.5 truncate font-serif text-xs font-semibold text-[var(--accent)]">{story.favoriteGenre.name}</p>
                </div>
              )}
              {story.favoriteDirector && (
                <div className="rounded-xl border border-[#4a3d33]/80 bg-[var(--sala)]/60 px-2.5 py-2">
                  <p className="text-[9px] tracking-wide text-muted-foreground uppercase">Director fav</p>
                  <p className="mt-0.5 truncate font-serif text-xs font-semibold text-[var(--pantalla)]">{story.favoriteDirector.name}</p>
                </div>
              )}
            </div>
          )}

          {story.first && (
            <p className="mt-2.5 truncate text-[11px] text-muted-foreground">
              {story.last ? `De ${story.first.title} a ${story.last.title}` : `Empezó con ${story.first.title}`}
            </p>
          )}

          {onSavePhoto && (
            <Button
              type="button"
              variant="secondary"
              size="sm"
              disabled={savingPhoto}
              onClick={() => onSavePhoto(story)}
              className="mt-auto w-full gap-1.5 rounded-xl border border-[#4a3d33] bg-[var(--butaca)] text-xs font-medium hover:bg-[var(--palco)]"
            >
              <DownloadIcon className="size-3.5 text-[var(--accent)]" />
              {savingPhoto ? 'Guardando foto…' : 'Guardar foto'}
            </Button>
          )}
        </div>
      )
  }
}

function EndCard({
  label,
  poster,
  align,
}: {
  label: string
  poster: StoryPoster & { date: string }
  align: 'left' | 'right'
}) {
  return (
    <div
      className={cn(
        'relative flex min-h-0 items-center gap-3 overflow-hidden rounded-2xl border border-[#4a3d33]/80 bg-[var(--butaca)] p-2.5',
        align === 'left' ? 'story-slide-left flex-row' : 'story-slide-right flex-row-reverse text-right',
      )}
      style={{ animationDelay: align === 'right' ? '140ms' : '0ms' }}
    >
      <div className="pointer-events-none absolute inset-0 opacity-25 blur-xs" aria-hidden="true">
        <Poster src={poster.poster} title={poster.title} size="thumb" className="scale-110 object-cover" />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[var(--sala)]/90 via-[var(--sala)]/70 to-[var(--sala)]/85" aria-hidden="true" />
      <div className="relative z-10 h-full max-h-36 shrink-0 aspect-[2/3] overflow-hidden rounded-lg border border-[#4a3d33] bg-[var(--sala)] shadow-md">
        <Poster src={poster.poster} title={poster.title} size="thumb" className="object-cover" />
      </div>
      <div className="relative z-10 min-w-0 flex-1">
        <span className="inline-block rounded-full bg-[var(--accent)]/20 px-2 py-0.5 text-[10px] font-semibold tracking-wide text-[var(--accent)] uppercase">
          {label}
        </span>
        <p className="mt-1.5 line-clamp-2 font-serif text-base leading-tight font-semibold text-[var(--pantalla)]">{poster.title}</p>
        <p className="mt-1 text-xs text-muted-foreground">{poster.date}</p>
      </div>
    </div>
  )
}

function Thumb({ poster, className }: { poster: StoryPoster; className?: string }) {
  return (
    <span className={cn('block aspect-[2/3] overflow-hidden bg-card', className)}>
      <Poster src={poster.poster} title={poster.title} size="thumb" />
    </span>
  )
}
