import { createContext } from 'react'

/** Register an element; the callback says whether it is near the viewport. Returns an unregister function. */
export type ObserveNear = (el: Element, cb: (near: boolean) => void) => () => void

export const NearContext = createContext<ObserveNear>(() => () => undefined)

/** One IntersectionObserver for the whole grid (hundreds of cards would otherwise own one each). */
export function createNearObserver(rootMarginPx = 700): {
  observe: ObserveNear
  disconnect(): void
} {
  if (typeof IntersectionObserver === 'undefined')
    return { observe: () => () => undefined, disconnect: () => undefined }
  const callbacks = new Map<Element, (near: boolean) => void>()
  const io = new IntersectionObserver(
    (entries) => {
      for (const e of entries) callbacks.get(e.target)?.(e.isIntersecting)
    },
    { rootMargin: `${rootMarginPx}px 0px` },
  )
  return {
    observe(el, cb) {
      callbacks.set(el, cb)
      io.observe(el)
      return () => {
        callbacks.delete(el)
        io.unobserve(el)
      }
    },
    disconnect: () => io.disconnect(),
  }
}
