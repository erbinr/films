import { formatUsd, type AiSpend } from '@/lib/ai-sorteo'
import { cn } from 'cn'

// Gasto del sorteo con IA, compartido por Erbin y Vane: los dos ven las mismas cifras.

export function AiSpendLine({ spend, className }: { spend: AiSpend | null; className?: string }) {
  if (!spend) return null
  return (
    <p className={cn('flex flex-wrap items-baseline gap-x-2.5 gap-y-0.5 text-[11px] text-muted-foreground tabular-nums', className)} aria-label="Gasto en IA">
      <span>Gasto IA</span>
      <span>
        Gemini <span className="text-[var(--cream)]">{formatUsd(spend.total.gemini)}</span>
      </span>
      <span>
        Claude <span className="text-[var(--cream)]">{formatUsd(spend.total.claude)}</span>
      </span>
      <span>
        Total <span className="font-semibold text-[var(--cream)]">{formatUsd(spend.total.total)}</span>
      </span>
    </p>
  )
}

export function AiSpendTable({ spend }: { spend: AiSpend | null }) {
  if (!spend) return <p className="py-2 text-sm text-muted-foreground">Cargando gasto…</p>
  const rows: Array<[string, number, number]> = [
    ['Gemini', spend.month.gemini, spend.total.gemini],
    ['Claude', spend.month.claude, spend.total.claude],
  ]
  return (
    <table className="w-full text-sm tabular-nums">
      <thead>
        <tr className="text-xs text-muted-foreground">
          <th className="py-1.5 text-left font-normal">Gasto (USD)</th>
          <th className="py-1.5 text-right font-normal">Este mes</th>
          <th className="py-1.5 text-right font-normal">Total</th>
        </tr>
      </thead>
      <tbody>
        {rows.map(([label, month, total]) => (
          <tr key={label} className="border-t border-border/60">
            <td className="py-2">{label}</td>
            <td className="py-2 text-right">{formatUsd(month)}</td>
            <td className="py-2 text-right">{formatUsd(total)}</td>
          </tr>
        ))}
        <tr className="border-t border-border/60 font-semibold text-[var(--cream)]">
          <td className="py-2">Total</td>
          <td className="py-2 text-right">{formatUsd(spend.month.total)}</td>
          <td className="py-2 text-right">{formatUsd(spend.total.total)}</td>
        </tr>
      </tbody>
    </table>
  )
}
