import { useEffect, useRef, useState, type ReactNode } from 'react'
import { LIMITS } from '../../lib/pdf/limits'
import type { PageSize, ViewDoc } from '../../lib/pdf/viewer/openForView'

/** One page: a lazily drawn pdf.js canvas under an overlay laid out in CSS pixels (zoom = CSS px per display unit). */
function PageBox(props: {
  view: ViewDoc
  index: number
  size: PageSize
  zoom: number
  mode: 'forms' | 'all'
  label: string
  children?: ReactNode
  onNear?: (index: number) => void
}) {
  const { view, index, size, zoom, mode } = props
  const wrap = useRef<HTMLDivElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const [near, setNear] = useState(index < 2)
  const [capped, setCapped] = useState(false)
  const [error, setError] = useState(false)
  const w = size.geom.dispW
  const h = size.geom.dispH

  useEffect(() => {
    const el = wrap.current
    if (!el || typeof IntersectionObserver === 'undefined') return
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries) {
          setNear(e.isIntersecting)
          if (e.isIntersecting) props.onNear?.(index)
        }
      },
      { rootMargin: '900px 0px' },
    )
    io.observe(el)
    return () => io.disconnect()
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [index])

  useEffect(() => {
    const c = canvas.current
    if (!c) return
    if (!near) {
      c.width = 0
      c.height = 0
      return
    }
    let cancelled = false
    let task: { cancel: () => void; promise: Promise<unknown> } | null = null
    const timer = setTimeout(async () => {
      try {
        const page = await view.doc.getPage(index + 1)
        if (cancelled) return
        const dpr = Math.min(2, window.devicePixelRatio || 1)
        let scale = zoom * dpr
        const px = w * h * scale * scale
        if (px > LIMITS.maxRenderPixels) {
          scale = Math.sqrt(LIMITS.maxRenderPixels / (w * h))
          setCapped(true)
        } else setCapped(false)
        const vp = page.getViewport({ scale })
        const buf = document.createElement('canvas')
        buf.width = Math.max(1, Math.floor(vp.width))
        buf.height = Math.max(1, Math.floor(vp.height))
        const ctx = buf.getContext('2d')
        if (!ctx) throw new Error('no canvas')
        ctx.fillStyle = '#ffffff'
        ctx.fillRect(0, 0, buf.width, buf.height)
        task = page.render({
          canvas: buf,
          canvasContext: ctx,
          viewport: vp,
          annotationMode:
            mode === 'forms'
              ? view.pdfjs.AnnotationMode.ENABLE_FORMS
              : view.pdfjs.AnnotationMode.ENABLE,
        })
        await task.promise
        if (cancelled) return
        // old pixels stay on screen until the new render is complete
        c.width = buf.width
        c.height = buf.height
        c.getContext('2d')?.drawImage(buf, 0, 0)
        buf.width = 0
        page.cleanup()
        setError(false)
      } catch (e) {
        if (!cancelled && !(e instanceof Error && e.name === 'RenderingCancelledException'))
          setError(true)
      }
    }, 120)
    return () => {
      cancelled = true
      clearTimeout(timer)
      task?.cancel()
    }
  }, [near, zoom, view, index, w, h, mode])

  return (
    <div
      ref={wrap}
      role="region"
      aria-label={props.label}
      data-page={index}
      className="relative mx-auto mb-4 bg-white shadow ring-1 ring-slate-400"
      style={{ width: w * zoom, height: h * zoom }}
    >
      <canvas
        ref={canvas}
        aria-hidden="true"
        className="absolute inset-0 block"
        style={{ width: w * zoom, height: h * zoom }}
      />
      {error && (
        <p
          role="alert"
          className="absolute inset-x-0 top-2 mx-auto w-fit rounded bg-red-50 px-2 py-1 text-sm text-red-900"
        >
          This page could not be drawn. You can still use its fields and items.
        </p>
      )}
      {capped && (
        <p className="absolute right-1 bottom-1 rounded bg-white/90 px-2 py-0.5 text-xs text-slate-900">
          Zoomed out of memory range; shown at lower sharpness.
        </p>
      )}
      {props.children}
    </div>
  )
}

export function PdfPages(props: {
  view: ViewDoc
  sizes: (PageSize | undefined)[]
  zoom: number
  mode: 'forms' | 'all'
  renderOverlay?: (index: number, size: PageSize) => ReactNode
  onNear?: (index: number) => void
}) {
  const fallback = props.sizes.find(Boolean)
  return (
    <div>
      {Array.from({ length: props.view.pages }, (_, i) => {
        const size = props.sizes[i] ?? fallback
        if (!size) return null
        return (
          <PageBox
            key={i}
            view={props.view}
            index={i}
            size={size}
            zoom={props.zoom}
            mode={props.mode}
            label={`Page ${i + 1} of ${props.view.pages}`}
            onNear={props.onNear}
          >
            {props.renderOverlay?.(i, size)}
          </PageBox>
        )
      })}
    </div>
  )
}
