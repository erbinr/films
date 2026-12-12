import { useState } from 'react'
import { cn } from 'cn'
import { posterSizes, posterSrc, posterSrcSet, type PosterSize } from '@/lib/posters'

export function Poster({
  src,
  title,
  className,
  size = 'card',
  eager = false,
}: {
  src: string | null
  title: string
  className?: string
  size?: PosterSize
  eager?: boolean
}) {
  const [failed, setFailed] = useState(false)
  const image = posterSrc(src, size)
  if (!image || failed) {
    return (
      <div
        className={cn(
          'flex h-full w-full items-end bg-[radial-gradient(circle_at_30%_15%,rgba(228,192,122,0.35),transparent_42%),linear-gradient(165deg,var(--butaca),var(--sala))] p-3',
          className,
        )}
      >
        <span className="font-serif text-xl leading-tight text-balance text-[var(--cream)]">{title}</span>
      </div>
    )
  }
  return (
    <img
      src={image}
      srcSet={posterSrcSet(src, size)}
      sizes={posterSizes(size)}
      alt={title}
      loading={eager ? 'eager' : 'lazy'}
      decoding="async"
      className={cn('h-full w-full object-cover', className)}
      onError={() => setFailed(true)}
    />
  )
}
