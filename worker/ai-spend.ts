import type { AiSpend, AiSpendBucket } from '../src/lib/ai-sorteo'
import type { SpendRow } from './ai-pricing'

// Gasto compartido: suma todas las llamadas de Erbin y Vane (sin filtrar por usuario),
// así los dos ven las mismas cifras. «Mes» = mes en curso en hora de Lisboa.

const empty = (): AiSpendBucket => ({ gemini: 0, claude: 0, total: 0 })

export function lisbonMonth(date: Date): string {
  const parts = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon', year: 'numeric', month: '2-digit' }).formatToParts(date)
  const year = parts.find((part) => part.type === 'year')?.value ?? '0000'
  const month = parts.find((part) => part.type === 'month')?.value ?? '00'
  return `${year}-${month}`
}

export function summarizeSpend(rows: SpendRow[], now: Date = new Date()): AiSpend {
  const total = empty()
  const month = empty()
  const current = lisbonMonth(now)
  for (const row of rows) {
    const cost = Number(row.cost_usd ?? 0)
    if (!Number.isFinite(cost) || (row.provider !== 'gemini' && row.provider !== 'claude')) continue
    total[row.provider] += cost
    total.total += cost
    if (lisbonMonth(new Date(row.created_at)) === current) {
      month[row.provider] += cost
      month.total += cost
    }
  }
  return { total: round(total), month: round(month), calls: rows.length }
}

function round(bucket: AiSpendBucket): AiSpendBucket {
  const r = (value: number) => Math.round(value * 1_000_000) / 1_000_000
  return { gemini: r(bucket.gemini), claude: r(bucket.claude), total: r(bucket.total) }
}
