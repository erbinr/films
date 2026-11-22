export function lisbonToday(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Lisbon' }).format(now)
}

export function pickShowDays<T>(days: Array<[string, T]>, today: string): { primary: [string, T] | null; rest: Array<[string, T]> } {
  const ordered = [...days].sort((a, b) => a[0].localeCompare(b[0]))
  const index = ordered.findIndex(([date]) => date >= today)
  const chosen = index === -1 ? 0 : index
  const primary = ordered[chosen] ?? null
  return { primary, rest: primary ? ordered.filter((_, item) => item !== chosen) : [] }
}

export function sessionDayLabel(date: string, today: string): string {
  if (date === today) return 'Hoy'
  if (date === shiftDate(today, 1)) return 'Mañana'
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day) return date
  return new Intl.DateTimeFormat('es-ES', {
    weekday: 'long',
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(new Date(Date.UTC(year, month - 1, day, 12)))
}

function shiftDate(iso: string, days: number): string {
  const [year, month, day] = iso.split('-').map(Number)
  const date = new Date(Date.UTC(year, month - 1, day))
  date.setUTCDate(date.getUTCDate() + days)
  return date.toISOString().slice(0, 10)
}
