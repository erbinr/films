import type { LucideIcon } from 'lucide-react'
import { cn } from 'cn'

// Conmutador de dos o tres opciones (Lenguaje Sala): pastilla de fondo butaca, la elegida en palco.
export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
  className,
}: {
  label: string
  value: T
  options: { value: T; label: string; icon?: LucideIcon; disabled?: boolean }[]
  onChange: (value: T) => void
  className?: string
}) {
  return (
    <div
      role="group"
      aria-label={label}
      className={cn('grid gap-1 rounded-full bg-[var(--butaca)] p-1', className)}
      style={{ gridTemplateColumns: `repeat(${options.length}, minmax(0, 1fr))` }}
    >
      {options.map((option) => {
        const on = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            aria-pressed={on}
            disabled={option.disabled}
            onClick={() => onChange(option.value)}
            className={cn(
              'flex h-9 items-center justify-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-40',
              on ? 'bg-[var(--palco)] text-[var(--cream)] shadow-[inset_0_1px_0_rgba(255,255,255,0.07)]' : 'text-muted-foreground hover:text-foreground',
            )}
          >
            {option.icon && <option.icon className="size-4" strokeWidth={1.75} />}
            {option.label}
          </button>
        )
      })}
    </div>
  )
}
