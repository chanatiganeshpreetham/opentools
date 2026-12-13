import { useEffect, useRef, useState } from 'react'
import { fmtSize } from '../../lib/pdf/annotate/match/fontName'
import type { TextRun } from '../../lib/pdf/annotate/match/textRuns'

/**
 * Overlay used by the Match style tool: one button per text run of the page (read only when the page is near the screen),
 * plus a click-anywhere pixel pick for scanned pages. Text is only ever rendered as React text.
 */
export function MatchLayer(props: {
  pageIndex: number
  width: number
  height: number
  zoom: number
  active: boolean
  getRuns: (i: number) => Promise<TextRun[]>
  onPickRun: (run: TextRun, pageIndex: number) => void
  onPickPoint: (x: number, y: number, pageIndex: number) => void
  onFocusRun?: (run: TextRun) => void
  onCancel: () => void
}) {
  const { zoom, pageIndex, active } = props
  const box = useRef<HTMLDivElement>(null)
  const [near, setNear] = useState(false)
  const [runs, setRuns] = useState<TextRun[]>([])
  const [cur, setCur] = useState(0)

  useEffect(() => {
    const el = box.current
    if (!el || !active || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver((e) => setNear(e.some((x) => x.isIntersecting)), {
      rootMargin: '300px 0px',
    })
    io.observe(el)
    return () => io.disconnect()
  }, [active])

  const load = active && near
  const { getRuns } = props
  useEffect(() => {
    if (!load) return
    let dead = false
    void getRuns(pageIndex).then((r) => !dead && setRuns(r))
    return () => {
      dead = true
    }
  }, [load, getRuns, pageIndex])

  if (!active) return null
  const shown = near ? runs : []
  const key = (e: React.KeyboardEvent<HTMLButtonElement>, i: number) => {
    const d =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0
    if (d) {
      e.preventDefault()
      const next =
        e.currentTarget.parentElement?.querySelectorAll<HTMLButtonElement>('button[data-run]')[
          i + d
        ]
      next?.focus()
    } else if (e.key === 'Escape') {
      e.preventDefault()
      e.stopPropagation()
      props.onCancel()
    }
  }
  return (
    <div
      ref={box}
      data-run-page={pageIndex}
      className="absolute inset-0 z-10"
      style={{ cursor: 'crosshair' }}
      onClick={(e) => {
        if (e.target !== e.currentTarget) return
        const r = e.currentTarget.getBoundingClientRect()
        props.onPickPoint((e.clientX - r.left) / zoom, (e.clientY - r.top) / zoom, pageIndex)
      }}
    >
      {shown.map((r, i) => (
        <button
          key={r.index}
          type="button"
          data-run
          tabIndex={i === cur ? 0 : -1}
          title={`${r.fontName || 'Unnamed font'}, ${fmtSize(r.size)} pt`}
          aria-label={`${r.text.slice(0, 40)}, ${r.fontName || 'unnamed font'}, ${fmtSize(r.size)} pt`}
          className="absolute rounded-sm bg-blue-500/10 outline outline-1 outline-blue-700 hover:bg-blue-500/30 hover:outline-2 hover:outline-blue-800 focus-visible:bg-blue-500/30 focus-visible:outline-2 focus-visible:outline-blue-900"
          style={{
            left: r.rect.x * zoom,
            top: r.rect.y * zoom,
            width: Math.max(8, r.rect.w * zoom),
            height: Math.max(8, r.rect.h * zoom),
            cursor: 'pointer',
          }}
          onFocus={() => {
            setCur(i)
            props.onFocusRun?.(r)
          }}
          onKeyDown={(e) => key(e, i)}
          onClick={(e) => {
            e.stopPropagation()
            props.onPickRun(r, pageIndex)
          }}
        />
      ))}
    </div>
  )
}
