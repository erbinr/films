import { useState } from 'react'
import { Link } from 'react-router-dom'
import type { CastMember } from '@/lib/types'

export function MovieCast({ members }: { members: CastMember[] }) {
  if (members.length === 0) return null
  return (
    <section className="mt-8">
      <h2 className="font-serif text-2xl">Reparto</h2>
      <ul className="-mx-3 mt-4 flex snap-x snap-mandatory scroll-px-3 gap-3 overflow-x-auto px-3 pb-2 sm:mx-0 sm:grid sm:grid-cols-6 sm:gap-y-5 sm:overflow-visible sm:px-0">
        {members.map((person) => (
          <li key={`${person.tmdb_id}-${person.order}-${person.name}`} className="w-28 min-w-0 shrink-0 snap-start sm:w-auto">
            {person.tmdb_id ? (
              <Link to={`/persona/${person.tmdb_id}`} viewTransition className="group block">
                <CastFace person={person} />
              </Link>
            ) : (
              <CastFace person={person} />
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function CastFace({ person }: { person: CastMember }) {
  return (
    <>
      <Portrait person={person} />
      <p className="mt-2 truncate text-sm leading-tight font-medium text-[var(--cream)] group-hover:text-[var(--accent)]">{person.name}</p>
      {person.character && <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">{person.character}</p>}
    </>
  )
}

export function Portrait({ person, compact = false }: { person: CastMember; compact?: boolean }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={compact ? 'aspect-square overflow-hidden rounded-full bg-card' : 'aspect-square overflow-hidden rounded-xl bg-card shadow-[0_10px_24px_rgba(0,0,0,0.28)]'}>
      {person.profile_url && !failed ? (
        <img
          src={person.profile_url}
          alt={person.name}
          width={185}
          height={185}
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-top"
          onError={() => setFailed(true)}
        />
      ) : (
        <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_15%,rgba(228,192,122,0.35),transparent_42%),linear-gradient(165deg,var(--butaca),var(--sala))]">
          <span className={compact ? 'text-xs font-semibold text-[var(--cream)]' : 'font-serif text-2xl text-[var(--cream)]'}>{initials(person.name)}</span>
        </div>
      )}
    </div>
  )
}

function initials(name: string): string {
  const parts = name.split(/\s+/).filter(Boolean)
  const letters = (parts[0]?.[0] ?? '') + (parts.length > 1 ? (parts[parts.length - 1]?.[0] ?? '') : '')
  return letters.toLocaleUpperCase('es') || '?'
}
