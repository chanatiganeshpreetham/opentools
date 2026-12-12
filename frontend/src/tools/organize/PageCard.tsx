import {
  memo,
  useContext,
  useEffect,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import type { PageItem } from '../../lib/pdf/organize'
import type { ThumbService } from '../../lib/pdf/thumbs'
import { GripIcon, RotateLeftIcon, RotateRightIcon, TrashIcon } from './icons'
import { NearContext } from './near'

/** Everything a card needs from the grid. Stable for the life of the grid so memoised cards do not re-render. */
export interface CardApi {
  select(id: string, e: { shiftKey: boolean }): void
  keydown(e: KeyboardEvent, id: string): void
  rotate(id: string, turns: 90 | -90): void
  remove(id: string): void
  preview(id: string): void
  focused(id: string): void
  pointerDown(e: PointerEvent, id: string, fromHandle: boolean): void
}

export interface CardProps {
  item: PageItem
  position: number
  total: number
  fileName: string
  fileNumber: number
  showFile: boolean
  selected: boolean
  tabbable: boolean
  dropSide: 'before' | 'after' | null
  dragging: boolean
  svc: ThumbService
  api: CardApi
}

/** Width in CSS pixels that thumbnails are drawn at; the card shows them slightly smaller or equal. */
export const THUMB_CSS_WIDTH = 160

export function tileLabel(
  item: PageItem,
  position: number,
  total: number,
  fileName: string,
  showFile: boolean,
): string {
  const parts = [`Page ${position} of ${total}`]
  if (item.blank) parts.push('blank page')
  else
    parts.push(
      showFile
        ? `${fileName}, page ${item.sourcePageIndex + 1}`
        : `from page ${item.sourcePageIndex + 1}`,
    )
  if (item.rotationDelta) parts.push(`turned ${item.rotationDelta} degrees clockwise`)
  return parts.join(', ')
}

/** The picture of one page: a page-shaped frame (so layout never jumps) that turns with CSS. */
function PageShape({ item, url, failed }: { item: PageItem; url: string | null; failed: boolean }) {
  const a = item.width / item.height
  const odd = item.rotationDelta % 180 !== 0
  // Fit the unturned page inside the box; when it is turned a quarter, its width runs along the box height.
  const width = odd ? `min(100cqh, calc(100cqw * ${a}))` : `min(100cqw, calc(100cqh * ${a}))`
  return (
    <div
      className="relative bg-[#ffffff] shadow-sm ring-1 ring-slate-400 motion-safe:transition-transform motion-safe:duration-150"
      style={{ width, aspectRatio: String(a), transform: `rotate(${item.rotationDelta}deg)` }}
      data-rotation={item.rotationDelta}
    >
      {url && <img src={url} alt="" draggable={false} className="block h-full w-full" />}
      {!url && !item.blank && (
        <span className="absolute inset-0 flex items-center justify-center text-[0.7rem] text-[#475569]">
          {failed ? 'No preview' : ''}
        </span>
      )}
      {!url && !item.blank && !failed && (
        <span className="ot-thumb-skeleton absolute inset-0" aria-hidden="true" />
      )}
      {item.blank && (
        <span className="absolute inset-0 flex items-center justify-center text-[0.7rem] text-[#475569]">
          Blank
        </span>
      )}
    </div>
  )
}

function Card(p: CardProps) {
  const { item, api, svc } = p
  const liRef = useRef<HTMLLIElement>(null)
  const observe = useContext(NearContext)
  const [near, setNear] = useState(() => typeof IntersectionObserver === 'undefined')
  const [url, setUrl] = useState<string | null>(null)
  const [failed, setFailed] = useState(false)

  useEffect(() => {
    const el = liRef.current
    if (!el) return
    return observe(el, setNear)
  }, [observe])

  const skipThumb = item.blank
  const fileId = item.sourceFileId
  const pageIndex = item.sourcePageIndex
  useEffect(() => {
    if (!near || skipThumb) return
    const ac = new AbortController()
    const dpr = typeof window === 'undefined' ? 1 : window.devicePixelRatio || 1
    svc.thumbnailUrl(fileId, pageIndex, { cssWidth: THUMB_CSS_WIDTH, dpr }, ac.signal).then(
      (u) => {
        setFailed(false)
        setUrl(u)
      },
      (e: unknown) => {
        if (!ac.signal.aborted && !(e instanceof DOMException && e.name === 'AbortError'))
          setFailed(true)
      },
    )
    return () => {
      ac.abort()
      setUrl(null)
    }
  }, [near, skipThumb, fileId, pageIndex, svc])

  const label = tileLabel(item, p.position, p.total, p.fileName, p.showFile)
  const n = p.position
  // Far-away cards are bare frames (same size) so a 500-page file keeps a small DOM.
  const showActions = near || p.tabbable
  return (
    <li
      ref={liRef}
      data-page-id={item.id}
      data-selected={p.selected || undefined}
      className={`relative flex flex-col rounded-lg border-2 p-2 ${p.selected ? 'border-blue-700 bg-blue-50' : 'border-slate-300 bg-white'} ${p.dragging ? 'opacity-40' : ''}`}
    >
      {p.dropSide && (
        <span
          aria-hidden="true"
          className={`absolute top-0 bottom-0 z-10 w-1 rounded bg-blue-700 ${p.dropSide === 'before' ? '-left-[7px]' : '-right-[7px]'}`}
        />
      )}
      <div
        role="checkbox"
        aria-checked={p.selected}
        aria-label={label}
        tabIndex={p.tabbable ? 0 : -1}
        data-tile
        className="relative block aspect-[3/4] w-full cursor-pointer touch-pan-y rounded select-none [container-type:size]"
        onClick={(e) => api.select(item.id, e)}
        onDoubleClick={() => api.preview(item.id)}
        onKeyDown={(e) => api.keydown(e, item.id)}
        onFocus={() => api.focused(item.id)}
        onPointerDown={(e) => api.pointerDown(e, item.id, false)}
      >
        <span className="flex h-full w-full items-center justify-center">
          <PageShape item={item} url={url} failed={failed} />
        </span>
        <span
          aria-hidden="true"
          className="absolute top-1 left-1 min-w-6 rounded bg-slate-900 px-1.5 text-center text-xs font-semibold text-white"
        >
          {n}
        </span>
        {p.showFile && !item.blank && (
          <span
            aria-hidden="true"
            title={p.fileName}
            className="absolute bottom-1 left-1 max-w-[70%] truncate rounded border border-slate-500 bg-slate-100 px-1.5 text-xs text-slate-800"
          >
            File {p.fileNumber}
          </span>
        )}
        {p.selected && (
          <span
            aria-hidden="true"
            className="absolute right-1 bottom-1 flex h-6 w-6 items-center justify-center rounded-full bg-blue-800 text-sm font-bold text-[#ffffff]"
          >
            ✓
          </span>
        )}
      </div>
      {showActions && (
        <button
          type="button"
          aria-label={`Drag page ${n} to a new place`}
          title="Drag to move (or use the Move buttons)"
          tabIndex={-1}
          data-grip
          className="absolute top-2 right-2 flex h-10 w-10 touch-none items-center justify-center rounded-md border border-slate-400 bg-white/90 text-slate-800 hover:bg-slate-100"
          onPointerDown={(e) => api.pointerDown(e, item.id, true)}
          onClick={(e) => e.preventDefault()}
        >
          <GripIcon />
        </button>
      )}
      {showActions ? (
        <div className="mt-1 grid grid-cols-3 gap-0.5">
          <CardButton
            label={`Rotate page ${n} left`}
            tab={p.tabbable}
            onClick={() => api.rotate(item.id, -90)}
          >
            <RotateLeftIcon />
          </CardButton>
          <CardButton
            label={`Rotate page ${n} right`}
            tab={p.tabbable}
            onClick={() => api.rotate(item.id, 90)}
          >
            <RotateRightIcon />
          </CardButton>
          <CardButton
            label={`Delete page ${n}`}
            tab={p.tabbable}
            onClick={() => api.remove(item.id)}
          >
            <TrashIcon />
          </CardButton>
        </div>
      ) : (
        <div className="mt-1 h-11" aria-hidden="true" />
      )}
    </li>
  )
}

function CardButton(props: {
  label: string
  tab: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-label={props.label}
      title={props.label}
      tabIndex={props.tab ? 0 : -1}
      onClick={props.onClick}
      className="flex min-h-11 items-center justify-center rounded-md text-slate-800 hover:bg-slate-100 active:bg-slate-200"
    >
      {props.children}
    </button>
  )
}

export default memo(Card)
