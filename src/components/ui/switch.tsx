import { cn } from 'cn'

// Interruptor del lenguaje Sala: ámbar encendido, butaca apagado.
export function Switch({ checked, onChange, label }: { checked: boolean; onChange: (value: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      onClick={() => onChange(!checked)}
      className={cn(
        'relative h-7 w-12 shrink-0 rounded-full transition-colors motion-reduce:transition-none',
        checked ? 'bg-[var(--accent)]' : 'bg-[var(--palco)]',
      )}
    >
      <span
        className={cn(
          'absolute top-1 size-5 rounded-full transition-[left] motion-reduce:transition-none',
          checked ? 'left-6 bg-[var(--primary-foreground)]' : 'left-1 bg-[var(--acomodador)]',
        )}
      />
    </button>
  )
}
