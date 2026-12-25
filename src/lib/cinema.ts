// Funciones del cine: cómo se muestran y cuál es la próxima. Sin dependencias de React para poder probarlas.
import { dayLabel } from './wrapped'

// El único cine que sigue Films (el mismo nombre que guarda el Worker en el cartel).
export const CINEMA_NAME = 'Cinemas NOS Forum Madeira'

export type CinemaSession = {
  date: string
  time: string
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

// Lo primero que se lee en Cine: qué hay hoy y, si no hay nada, cuándo vuelve a haber.
export function todayLine(films: CinemaSession[][], today: string): string {
  const count = films.filter((sessions) => sessions.some((session) => session.date === today)).length
  if (count > 0) return count === 1 ? 'Hoy se proyecta 1 película.' : `Hoy se proyectan ${count} películas.`
  const next = films.flat().map((session) => session.date).filter((date) => date > today).sort()[0]
  return next ? `Hoy no hay funciones. Próximo día: ${dayChipLabel(next, today).toLowerCase()}.` : 'Hoy no hay funciones.'
}

export function lisbonTime(now = new Date()): string {
  return new Intl.DateTimeFormat('en-GB', { timeZone: 'Europe/Lisbon', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(now)
}

// Etiqueta corta del día: «Hoy», «Mañana», «dom 14» y, desde una semana, con el mes: «6 de enero».
export function dayChipLabel(date: string, today: string): string {
  const [year, month, day] = date.split('-').map(Number)
  if (!year || !month || !day) return date
  const at = Date.UTC(year, month - 1, day, 12)
  const [ty, tm, td] = today.split('-').map(Number)
  const diff = Math.round((at - Date.UTC(ty, tm - 1, td, 12)) / 86_400_000)
  if (diff === 0) return 'Hoy'
  if (diff === 1) return 'Mañana'
  if (diff >= 7) return dayLabel(date)
  const weekday = new Intl.DateTimeFormat('es-MX', { weekday: 'short', timeZone: 'UTC' }).format(new Date(at)).replace('.', '')
  return `${weekday} ${day}`
}
