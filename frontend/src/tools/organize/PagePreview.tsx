import { useEffect, useRef, useState } from 'react'
import { effectiveSize, type PageItem } from '../../lib/pdf/organize'
import type { ThumbService } from '../../lib/pdf/thumbs'
import { btnSecondary } from '../shared'

/** Large view of one page in a modal dialog. Escape closes it; Left and Right change page. */
export default function PagePreview(props: {
  items: PageItem[]
  index: number
  svc: ThumbService
  onIndex(i: number): void
  onClose(lastId: string): void
}) {
  const { items, index, svc } = props
  const item = items[index]
  const ref = useRef<HTMLDialogElement>(null)
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })

  useEffect(() => {
    const d = ref.current
    if (!d) return
    if (typeof d.showModal === 'function') d.showModal()
    else d.setAttribute('open', '')
    const onClose = () =>
      latest.current.onClose(latest.current.items[latest.current.index]?.id ?? '')
    d.addEventListener('close', onClose)
    return () => {
      d.removeEventListener('close', onClose)
      if (d.open && typeof d.close === 'function') d.close()
    }
  }, [])

  const blank = item?.blank
  const fileId = item?.sourceFileId
  const pageIndex = item?.sourcePageIndex
  const delta = item?.rotationDelta ?? 0
  useEffect(() => {
    if (blank || fileId === undefined || pageIndex === undefined) return
    const ac = new AbortController()
    let made: string | null = null
    const dpr = Math.min(2, window.devicePixelRatio || 1)
    const w = Math.round(Math.min(window.innerWidth * 0.9, 900) * dpr)
    const h = Math.round(Math.min(window.innerHeight * 0.7, 1100) * dpr)
    svc.preview(fileId, pageIndex, delta, w, h, ac.signal).then(
      (b) => {
        made = URL.createObjectURL(b)
        setFailed(false)
        setUrl(made)
      },
      (e: unknown) => {
        if (!(e instanceof DOMException && e.name === 'AbortError')) setFailed(true)
      },
    )
    return () => {
      ac.abort()
      if (made) URL.revokeObjectURL(made)
      setUrl(null)
      setFailed(false)
    }
  }, [blank, fileId, pageIndex, delta, svc])

  if (!item) return null
  const size = effectiveSize(item)
  const go = (d: number) => {
    const i = index + d
    if (i >= 0 && i < items.length) props.onIndex(i)
  }
  return (
    <dialog
      ref={ref}
      aria-label={`Preview of page ${index + 1}`}
      className="m-auto max-h-[96vh] w-[min(96vw,60rem)] max-w-none rounded-lg border border-slate-400 bg-white p-4 text-slate-900 backdrop:bg-black/60"
      onKeyDown={(e) => {
        if (e.key === 'ArrowLeft') go(-1)
        else if (e.key === 'ArrowRight') go(1)
      }}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-lg font-semibold">
          Page {index + 1} of {items.length}
        </h2>
        <div className="flex gap-2">
          <button
            type="button"
            className={btnSecondary}
            disabled={index === 0}
            onClick={() => go(-1)}
          >
            Previous
          </button>
          <button
            type="button"
            className={btnSecondary}
            disabled={index === items.length - 1}
            onClick={() => go(1)}
          >
            Next
          </button>
          <button
            type="button"
            className={btnSecondary}
            autoFocus
            onClick={() => ref.current?.close()}
          >
            Close
          </button>
        </div>
      </div>
      <div className="mt-3 flex min-h-[40vh] items-center justify-center overflow-auto rounded bg-slate-100 p-3">
        {item.blank ? (
          <div
            className="flex max-h-[70vh] w-full max-w-md items-center justify-center bg-[#ffffff] text-[#475569] shadow ring-1 ring-slate-400"
            style={{ aspectRatio: String(size.width / size.height) }}
          >
            Blank page
          </div>
        ) : url ? (
          <img
            src={url}
            alt={`Page ${index + 1}, large preview`}
            className="max-h-[70vh] max-w-full bg-[#ffffff] object-contain shadow ring-1 ring-slate-400"
          />
        ) : failed ? (
          <p role="alert">This page could not be drawn. It can still be moved, turned and saved.</p>
        ) : (
          <p role="status" className="flex items-center gap-2">
            <span className="ot-spinner" aria-hidden="true" />
            Drawing the page…
          </p>
        )}
      </div>
      <p className="mt-2 text-sm text-slate-700">
        Left and Right arrow keys change page. Escape closes.
      </p>
    </dialog>
  )
}
