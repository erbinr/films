import { Poster } from '@/components/poster'
import type { Story, StoryPoster } from '@/lib/stories'
import { cn } from 'cn'

const TONES = [
  'bg-[radial-gradient(120%_70%_at_20%_0%,#5a4322,var(--sala)_70%)]',
  'bg-[radial-gradient(120%_70%_at_80%_0%,#3d2b2a,var(--sala)_70%)]',
  'bg-[radial-gradient(120%_70%_at_50%_100%,#2f3a30,var(--sala)_72%)]',
  'bg-[radial-gradient(120%_70%_at_0%_100%,#2c3242,var(--sala)_72%)]',
]

// Tarjetas verticales que se deslizan como historias.
export function RecuentoStories({ stories }: { stories: Story[] }) {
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
          <StoryBody story={story} />
        </article>
      ))}
    </div>
  )
}

function StoryBody({ story }: { story: Story }) {
  switch (story.kind) {
    case 'total':
    case 'together':
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <div className="mt-auto">
            <p className="font-serif text-[88px] leading-[0.9] font-semibold text-[var(--accent)] tabular-nums">{story.big}</p>
            <p className="font-serif text-[26px] leading-tight font-semibold">{story.unit}</p>
            {story.note && <p className="mt-2.5 text-sm text-muted-foreground">{story.note}</p>}
          </div>
        </>
      )
    case 'rank': {
      const max = Math.max(1, ...story.rows.map((row) => row.value))
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <p className="mt-2 font-serif text-[28px] leading-[1.05] font-semibold">{story.headline}</p>
          <ol className="mt-auto flex flex-col gap-2.5">
            {story.rows.map((row, index) => (
              <li key={row.label} className="grid grid-cols-[1.25rem_minmax(0,1fr)_auto] items-center gap-x-2 text-sm">
                <span className="font-serif text-[var(--accent)]">{index + 1}</span>
                <span className="truncate">{row.label}</span>
                <span className="font-serif text-[var(--accent)] tabular-nums">{row.value}</span>
                <span className="col-start-2 col-end-4 h-1 rounded-full bg-[var(--butaca)]">
                  <span className="block h-full rounded-full bg-[var(--accent)]" style={{ width: `${(row.value / max) * 100}%` }} />
                </span>
              </li>
            ))}
          </ol>
        </>
      )
    }
    case 'directors':
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <p className="mt-2 font-serif text-[28px] leading-[1.05] font-semibold">{story.headline}</p>
          <ul className="mt-auto flex flex-col gap-3.5">
            {story.rows.map((row) => (
              <li key={row.name} className="grid grid-cols-[minmax(0,1fr)_auto] items-end gap-x-2 gap-y-1.5">
                <span className="truncate font-serif text-[17px] font-semibold">{row.name}</span>
                <span className="font-serif text-xl text-[var(--accent)] tabular-nums">{row.value}</span>
                {row.posters.length > 0 && (
                  <span className="col-span-2 flex gap-1.5">
                    {row.posters.map((poster, index) => (
                      <Thumb key={index} poster={poster} className="w-10 rounded" />
                    ))}
                  </span>
                )}
              </li>
            ))}
          </ul>
        </>
      )
    case 'months': {
      const max = Math.max(1, ...story.months.map((month) => month.value))
      return (
        <>
          <p className="text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <p className="mt-2 font-serif text-[28px] leading-[1.05] font-semibold">{story.headline}</p>
          <div className="mt-auto flex h-40 items-end gap-1" aria-hidden="true">
            {story.months.map((month, index) => (
              <div key={index} className="flex h-full flex-1 flex-col items-center justify-end gap-1.5">
                <i className={cn('block w-full rounded-t bg-[var(--accent)]', month.top ? 'opacity-100' : 'opacity-60')} style={{ height: `${(month.value / max) * 100}%` }} />
                <span className="text-[10px] text-muted-foreground">{month.label}</span>
              </div>
            ))}
          </div>
        </>
      )
    }
    case 'ends':
      return (
        <>
          <p className="relative z-10 text-[13px] text-muted-foreground">{story.eyebrow}</p>
          <div className="-mx-5 -mb-5 mt-3 flex flex-1 flex-col">
            <EndHalf poster={story.first} />
            {story.last && <EndHalf poster={story.last} />}
          </div>
        </>
      )
  }
}

function EndHalf({ poster }: { poster: StoryPoster & { date: string } }) {
  return (
    <div className="relative min-h-0 flex-1 overflow-hidden">
      <Poster src={poster.poster} title={poster.title} className="object-cover object-top" />
      <div className="absolute inset-0 bg-gradient-to-t from-[var(--sala)] via-[var(--sala)]/30 to-transparent" />
      <p className="absolute inset-x-5 bottom-3">
        <span className="block text-xs text-muted-foreground">{poster.date}</span>
        <span className="block font-serif text-lg leading-tight font-semibold">{poster.title}</span>
      </p>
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
