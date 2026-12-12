// Diario de Vistas: filas agrupadas por mes del visionado, de lo más reciente a lo más antiguo.

const MONTHS = ['Enero', 'Febrero', 'Marzo', 'Abril', 'Mayo', 'Junio', 'Julio', 'Agosto', 'Septiembre', 'Octubre', 'Noviembre', 'Diciembre']

export function lisbonDay(iso: string): string {
  const date = new Date(iso)
  if (Number.isNaN(date.getTime())) return iso.slice(0, 10)
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(date)
}

export function monthLabel(month: string, today: string): string {
  const [year, number] = month.split('-').map(Number)
  const name = MONTHS[(number ?? 1) - 1] ?? month
  return String(year) === today.slice(0, 4) ? name : `${name} ${year}`
}

export type DiaryMonth<T> = { month: string; label: string; rows: Array<T & { day: string }> }

export function diaryByMonth<T extends { watched_at: string | null; created_at: string }>(rows: T[], today: string): DiaryMonth<T>[] {
  const dated = rows
    .map((row) => ({ ...row, day: lisbonDay(row.watched_at ?? row.created_at) }))
    .sort((a, b) => b.day.localeCompare(a.day) || (b.watched_at ?? b.created_at).localeCompare(a.watched_at ?? a.created_at))
  const months: DiaryMonth<T>[] = []
  for (const row of dated) {
    const month = row.day.slice(0, 7)
    let group = months.at(-1)
    if (!group || group.month !== month) {
      group = { month, label: monthLabel(month, today), rows: [] }
      months.push(group)
    }
    group.rows.push(row)
  }
  return months
}

// Resumen del año para la tarjeta de arriba: películas vistas y horas.
export function yearTotals(rows: Array<{ day: string; runtime: number | null }>, year: string): { count: number; hours: number } {
  const inYear = rows.filter((row) => row.day.startsWith(year))
  const minutes = inYear.reduce((sum, row) => sum + (row.runtime ?? 0), 0)
  return { count: inYear.length, hours: Math.round(minutes / 60) }
}
