import { useLayoutEffect, useRef } from 'react'
import { useLocation, useNavigationType } from 'react-router-dom'
import {
  disableBrowserScrollRestoration,
  readViewScroll,
  recalledScroll,
  rememberScroll,
  scheduleViewScroll,
  scrollActionFor,
  type ScrollPoint,
} from '@/lib/scroll'

export function ScrollManager() {
  const location = useLocation()
  const navigationType = useNavigationType()
  const positions = useRef(new Map<string, ScrollPoint>())
  const lastPath = useRef<string | null>(null)

  useLayoutEffect(() => {
    disableBrowserScrollRestoration()
  }, [])

  useLayoutEffect(() => {
    const action = scrollActionFor(navigationType, lastPath.current === location.pathname)
    lastPath.current = location.pathname
    const saved = recalledScroll(positions.current, location.key)
    const point = action === 'restore' && saved ? saved : { x: 0, y: 0 }
    const cancel = action === 'keep' ? () => undefined : scheduleViewScroll(point.x, point.y)
    const key = location.key
    return () => {
      cancel()
      rememberScroll(positions.current, key, readViewScroll())
    }
  }, [location.key, location.pathname, navigationType])

  return null
}
