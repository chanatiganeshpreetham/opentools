import { useEffect, useState } from 'react'
import { btnSecondary } from '../shared'

export const ZOOM_STEPS = [0.5, 0.75, 1, 1.25, 1.5, 2, 3] as const

/** Zoom = CSS pixels per display unit. 'fit' follows the width of the scroll area. */
export function useZoom(maxPageWidth: number) {
  const [box, setBox] = useState<HTMLDivElement | null>(null)
  const [mode, setMode] = useState<'fit' | number>('fit')
  const [width, setWidth] = useState(0)
  useEffect(() => {
    const el = box
    if (!el) return
    const ro = new ResizeObserver(() => setWidth(el.clientWidth))
    ro.observe(el) // reports the initial size too
    return () => ro.disconnect()
  }, [box])
  const fit =
    maxPageWidth > 0 && width > 0 ? Math.max(0.2, Math.min(3, (width - 8) / maxPageWidth)) : 1
  const zoom = mode === 'fit' ? fit : mode
  const step = (dir: 1 | -1) => {
    const cur = zoom
    const next =
      dir > 0
        ? ZOOM_STEPS.find((z) => z > cur + 0.01)
        : [...ZOOM_STEPS].reverse().find((z) => z < cur - 0.01)
    if (next) setMode(next)
  }
  return { attachBox: setBox, zoom, mode, setMode, step }
}

export function ZoomBar(props: { zoom: number; onStep: (d: 1 | -1) => void; onFit: () => void }) {
  return (
    <div role="group" aria-label="Zoom" className="flex items-center gap-2">
      <button
        type="button"
        className={btnSecondary}
        onClick={() => props.onStep(-1)}
        aria-label="Zoom out"
      >
        &minus;
      </button>
      <span className="min-w-14 text-center text-sm" aria-live="polite">
        {Math.round(props.zoom * 100)}%
      </span>
      <button
        type="button"
        className={btnSecondary}
        onClick={() => props.onStep(1)}
        aria-label="Zoom in"
      >
        +
      </button>
      <button type="button" className={btnSecondary} onClick={props.onFit}>
        Fit width
      </button>
    </div>
  )
}
