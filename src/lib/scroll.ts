export function scrollViewToTop(): void {
  const behavior: ScrollBehavior = 'smooth'
  window.scrollTo({ top: 0, left: 0, behavior })
  document.documentElement.scrollTo({ top: 0, left: 0, behavior })
  document.body.scrollTo({ top: 0, left: 0, behavior })
  for (const node of document.querySelectorAll<HTMLElement>('body *')) {
    if (node.scrollTop <= 0) continue
    if (node.closest('[role="dialog"]')) continue
    const style = getComputedStyle(node)
    if (!/(auto|scroll)/.test(`${style.overflow} ${style.overflowY}`)) continue
    node.scrollTo({ top: 0, left: 0, behavior })
  }
}
