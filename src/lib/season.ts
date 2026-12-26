// Decoración de temporada. Las fechas son días de Lisboa (AAAA-MM-DD), como el resto de la app.

/** Nieve que cae y se acumula sobre el menú inferior: del 24 de noviembre al 5 de enero. */
export function isSnowSeason(day: string): boolean {
  const md = day.slice(5)
  return md >= '11-24' || md <= '01-05'
}

/** Lo que lleva el logo: gorro de Santa del 1 al 25 de diciembre y fuegos artificiales detrás del 26 al 31. */
export function logoLook(day: string): 'hat' | 'fireworks' | null {
  const md = day.slice(5)
  if (md >= '12-01' && md <= '12-25') return 'hat'
  return md >= '12-26' && md <= '12-31' ? 'fireworks' : null
}

/** Lo que pasa por la pantalla de vez en cuando: Santa con la nieve y, del 26 al 31 de diciembre, fuegos artificiales. */
export function seasonShow(day: string): 'santa' | 'fireworks' | null {
  const md = day.slice(5)
  if (md >= '12-26' && md <= '12-31') return 'fireworks'
  return isSnowSeason(day) ? 'santa' : null
}
