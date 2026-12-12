export type ScrollPoint = { x: number; y: number }
export type NavigationKind = 'POP' | 'PUSH' | 'REPLACE'

// Reemplazar la URL sin cambiar de página (elegir un póster en Hoy, un filtro del catálogo) no mueve el scroll.
export function scrollActionFor(kind: NavigationKind, samePage = false): 'restore' | 'top' | 'keep' {
  if (kind === 'REPLACE' && samePage) return 'keep'
  return kind === 'POP' ? 'restore' : 'top'
}

export function readViewScroll(
  source: { scrollX: number; scrollY: number } = window,
): ScrollPoint {
  return { x: source.scrollX, y: source.scrollY }
}

export function rememberScroll(store: Map<string, ScrollPoint>, key: string, point: ScrollPoint): void {
  store.set(key, point)
}

export function recalledScroll(store: Map<string, ScrollPoint>, key: string): ScrollPoint | null {
  return store.get(key) ?? null
}

export function scrollViewToTop(behavior: ScrollBehavior = 'smooth'): void {
  applyViewScroll(0, 0, behavior)
}

export function applyViewScroll(x: number, y: number, behavior: ScrollBehavior = 'auto'): void {
  const options: ScrollToOptions = { top: y, left: x, behavior }
  window.scrollTo(options)
  document.documentElement.scrollTo(options)
  document.body.scrollTo(options)
  if (x !== 0 || y !== 0) return
  for (const node of document.querySelectorAll<HTMLElement>('body *')) {
    if (node.scrollTop <= 0 && node.scrollLeft <= 0) continue
    if (node.closest('[role="dialog"]')) continue
    const style = getComputedStyle(node)
    if (!/(auto|scroll)/.test(`${style.overflow} ${style.overflowX} ${style.overflowY}`)) continue
    node.scrollTo({ top: 0, left: 0, behavior })
  }
}

/** Reaplica el scroll por si iOS restaura la posición un instante después. */
type ScrollTimers = {
  frame: (cb: () => void) => number
  delay: (cb: () => void, ms: number) => number
  cancelFrame: (id: number) => void
  cancelDelay: (id: number) => void
}

const defaultTimers: ScrollTimers = {
  frame: (cb) => requestAnimationFrame(cb),
  delay: (cb, ms) => window.setTimeout(cb, ms),
  cancelFrame: (id) => cancelAnimationFrame(id),
  cancelDelay: (id) => clearTimeout(id),
}

export function scheduleViewScroll(
  x: number,
  y: number,
  apply: (x: number, y: number, behavior?: ScrollBehavior) => void = applyViewScroll,
  timers: ScrollTimers = defaultTimers,
): () => void {
  apply(x, y, 'auto')
  const frames: number[] = []
  const delays: number[] = []
  frames.push(
    timers.frame(() => {
      apply(x, y, 'auto')
      frames.push(timers.frame(() => apply(x, y, 'auto')))
    }),
  )
  delays.push(timers.delay(() => apply(x, y, 'auto'), 120))
  return () => {
    for (const id of frames) timers.cancelFrame(id)
    for (const id of delays) timers.cancelDelay(id)
  }
}

export function disableBrowserScrollRestoration(historyLike: { scrollRestoration?: string } = window.history): void {
  try {
    historyLike.scrollRestoration = 'manual'
  } catch {
    // Safari antiguo
  }
}
