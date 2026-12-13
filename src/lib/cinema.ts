// Funciones de NOS: cómo se muestran y cuál es la próxima. Sin dependencias de React para poder probarlas.

// El único cine que sigue Films (el mismo nombre que guarda el Worker en el cartel).
export const CINEMA_NAME = 'Cinemas NOS Forum Madeira'

export type CinemaSession = {
  date: string
  time: string
  version: string | null
  format: string | null
  room: string | null
}

// NOS marca VO (original subtitulada) y VP (versión portuguesa, doblada). Algunas fichas usan «Dob».
export function versionLabel(version: string | null): { text: string; original: boolean } | null {
  const value = version?.trim()
  if (!value) return null
  if (/^vo$/i.test(value)) return { text: 'VO', original: true }
  if (/^(vp|dob|dobrad[oa])$/i.test(value)) return { text: 'Doblada', original: false }
  return { text: value, original: false }
}

// «Sala 3 · 2D». La sala llega como «Sala 3» o solo «3».
export function roomLine(session: Pick<CinemaSession, 'room' | 'format'>): string {
  const room = session.room?.trim()
  const named = room ? (/^\d+$/.test(room) ? `Sala ${room}` : room) : null
  return [named, session.format?.trim() || null].filter(Boolean).join(' · ')
}

// Días con funciones, en orden, y dentro de cada día las funciones por hora.
export function sessionDays(sessions: CinemaSession[]): Array<[string, CinemaSession[]]> {
  const groups = new Map<string, CinemaSession[]>()
  for (const session of sessions) {
    const list = groups.get(session.date) ?? []
    list.push(session)
    groups.set(session.date, list)
  }
  return [...groups.entries()]
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, list]) => [date, [...list].sort((a, b) => a.time.localeCompare(b.time))])
}

// Próxima función desde ahora (hora de Lisboa). Las de hoy que ya empezaron no cuentan.
export function nextSession(sessions: CinemaSession[], today: string, nowTime: string): CinemaSession | null {
  let best: CinemaSession | null = null
  for (const session of sessions) {
    if (session.date < today) continue
    if (session.date === today && session.time < nowTime) continue
    if (!best || `${session.date}${session.time}` < `${best.date}${best.time}`) best = session
  }
  return best
}

export function lisbonTime(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
}

// Etiqueta corta para los chips de día: «Hoy», «Mañana», «dom 14».
export function dayChipLabel(date: string, today: string): string {
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day) return date
  const at = Date.UTC(year, month - 1, day, 12)
  const [ty, tm, td] = today.split('-').map(Number)
  const diff = Math.round((at - Date.UTC(ty, tm - 1, td, 12)) / 86_400_000)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Mañana'
  const weekday = new Intl.DateTimeFormat('es-MX', { weekday: 'short', timeZone: 'UTC' }).format(new Date(at)).replace('.', '')
  return `${weekday} ${day}`
}
