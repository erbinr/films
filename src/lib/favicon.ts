import { todayInLisbon } from '@/lib/format'
import { logoLook } from '@/lib/season'

const SUFFIX = { hat: '-gorro', fireworks: '-fuegos' }

/** El ícono de la pestaña del navegador sigue la temporada, como el logo. */
export function dressFavicon(day = todayInLisbon()) {
  const look = logoLook(day)
  if (!look) return
  for (const link of document.querySelectorAll<HTMLLinkElement>('link[rel="icon"][sizes]')) {
    link.href = link.href.replace(/(favicon-\d+)\.png$/, `$1${SUFFIX[look]}.png`)
  }
}
