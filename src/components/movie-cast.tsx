import { useState } from 'react'
import type { CastMember } from '@/lib/types'

export function MovieCast({ members }: { members: CastMember[] }) {
  if (members.length === 0) return null
  return (
    <section className="mt-8">
      <h2 className="font-serif text-2xl">Reparto</h2>
      <ul className="mt-4 grid grid-cols-3 gap-x-3 gap-y-5 sm:grid-cols-6">
        {members.map((person) => (
          <li key={`${person.tmdb_id}-${person.order}-${person.name}`} className="min-w-0">
            <Portrait person={person} />
            <p className="mt-2 truncate text-sm leading-tight font-medium text-[var(--cream)]">{person.name}</p>
            {person.character && (
              <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-muted-foreground">{person.character}</p>
            )}
          </li>
        ))}
      </ul>
    </section>
  )
}

function Portrait({ person }: { person: CastMember }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className="aspect-square overflow-hidden rounded-xl bg-card shadow-[0_10px_24px_rgba(0,0,0,0.28)]">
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
        <div className="flex h-full w-full items-center justify-center bg-[radial-gradient(circle_at_30%_15%,rgba(228,192,122,0.35),transparent_42%),linear-gradient(165deg,#2a2118,#0c0b0a)]">
          <span className="font-serif text-2xl text-[var(--cream)]">{initials(person.name)}</span>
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
