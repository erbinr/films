import { useState } from 'react'
import { cn } from 'cn'

// Sinopsis recortada; si es larga, «Más» la despliega.
export function Synopsis({ text, lines = 4, className }: { text: string; lines?: 3 | 4; className?: string }) {
  const [expanded, setExpanded] = useState(false)
  const long = text.length > (lines === 3 ? 190 : 260)
  return (
    <div className={className}>
      <p
        lang="es"
        className={cn(
          'text-[15px] leading-relaxed text-pretty text-[var(--pantalla)]/90',
          !expanded && long && (lines === 3 ? 'line-clamp-3' : 'line-clamp-4'),
        )}
      >
        {text}
      </p>
      {long && (
        <button type="button" aria-expanded={expanded} onClick={() => setExpanded((value) => !value)} className="mt-1 h-9 text-sm font-medium text-[var(--accent)]">
          {expanded ? 'Menos' : 'Más'}
        </button>
      )}
    </div>
  )
}
