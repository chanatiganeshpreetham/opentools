import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent,
  type PointerEvent,
} from 'react'
import { dropIndex, type PageItem } from '../../lib/pdf/organize'
import type { ThumbService } from '../../lib/pdf/thumbs'
import { createNearObserver, NearContext } from './near'
import PageCard, { type CardApi } from './PageCard'

export type GridCommand =
  | { kind: 'move'; id: string; direction: -1 | 1 }
  | { kind: 'moveEdge'; id: string; edge: 'start' | 'end' }
  /** `single`: from a button on the card, so only that page; otherwise from the keyboard, so the selection if it is in it. */
  | { kind: 'rotate'; id: string; turns: 90 | -90; single: boolean }
  | { kind: 'remove'; id: string; single: boolean }
  | { kind: 'selectAll' }

export interface FileLabel {
  name: string
  number: number
}

interface Props {
  items: PageItem[]
  selected: ReadonlySet<string>
  files: ReadonlyMap<string, FileLabel>
  showFile: boolean
  svc: ThumbService
  tabbableId: string | null
  onSelect(id: string, shift: boolean): void
  onCommand(c: GridCommand): void
  onDrop(ids: string[], index: number): void
  onPreview(id: string): void
  onFocused(id: string): void
  onFiles(files: File[]): void
  /** Spoken, polite. */
  announce(text: string): void
}

interface Drag {
  ids: string[]
  startX: number
  startY: number
  active: boolean
  fromHandle: boolean
  slot: { id: string; side: 'before' | 'after' } | null
}

const EDGE = 70
const SCROLL_STEP = 18

export default function PageGrid(props: Props) {
  const { items, selected, files, showFile, svc, tabbableId } = props
  const listRef = useRef<HTMLOListElement>(null)
  const ghostRef = useRef<HTMLDivElement>(null)
  const near = useMemo(() => createNearObserver(), [])
  useEffect(() => () => near.disconnect(), [near])

  // The newest props, readable from long-lived listeners without re-creating them.
  const latest = useRef(props)
  useEffect(() => {
    latest.current = props
  })

  const [dragIds, setDragIds] = useState<ReadonlySet<string>>(new Set())
  const [slot, setSlot] = useState<Drag['slot']>(null)
  const [overFiles, setOverFiles] = useState(false)
  const drag = useRef<Drag | null>(null)
  const pointer = useRef({ x: 0, y: 0 })
  const suppressClick = useRef(false)
  const raf = useRef(0)
  const refreshSlotRef = useRef<() => void>(() => undefined)

  const slotAtRef = useRef<(x: number, y: number) => Drag['slot']>(() => null)
  const slotAt = useCallback((x: number, y: number): Drag['slot'] => {
    const d = drag.current
    if (!d) return null
    let li = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-page-id]') ?? null
    if (!li) {
      // Over a gap: use the nearest card.
      let best = Infinity
      for (const el of listRef.current?.children ?? []) {
        const r = el.getBoundingClientRect()
        const dx = Math.max(r.left - x, 0, x - r.right)
        const dy = Math.max(r.top - y, 0, y - r.bottom)
        const dist = dx * dx + dy * dy
        if (dist < best) {
          best = dist
          li = el as HTMLElement
        }
      }
      if (!li || best > 120 * 120) return null
    }
    const id = li.dataset.pageId as string
    if (d.ids.includes(id)) return null
    const r = li.getBoundingClientRect()
    return { id, side: x < r.left + r.width / 2 ? 'before' : 'after' }
  }, [])

  useEffect(() => {
    slotAtRef.current = slotAt
  }, [slotAt])

  const endDrag = useCallback((drop: boolean) => {
    const d = drag.current
    if (d?.active && drop) d.slot = slotAtRef.current(pointer.current.x, pointer.current.y)
    drag.current = null
    cancelAnimationFrame(raf.current)
    window.removeEventListener('pointermove', onMove)
    window.removeEventListener('pointerup', onUp)
    window.removeEventListener('pointercancel', onCancel)
    window.removeEventListener('keydown', onKey, true)
    document.body.style.removeProperty('cursor')
    setDragIds(new Set())
    setSlot(null)
    if (d?.active) {
      suppressClick.current = true
      setTimeout(() => {
        suppressClick.current = false
      }, 0)
      if (drop && d.slot) {
        const idx = dropIndex(latest.current.items, new Set(d.ids), d.slot.id, d.slot.side)
        if (idx !== null) latest.current.onDrop(d.ids, idx)
      } else if (drop) latest.current.announce('Dropped where it started. Nothing moved.')
      else latest.current.announce('Move cancelled.')
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const refreshSlot = useCallback(() => {
    const d = drag.current
    if (!d?.active) return
    const next = slotAt(pointer.current.x, pointer.current.y)
    if (next?.id !== d.slot?.id || next?.side !== d.slot?.side) {
      d.slot = next
      setSlot(next)
    }
  }, [slotAt])

  useEffect(() => {
    refreshSlotRef.current = refreshSlot
  }, [refreshSlot])

  const loop = useCallback(() => {
    const d = drag.current
    if (!d?.active) return
    const { y } = pointer.current
    if (y < EDGE) window.scrollBy(0, -SCROLL_STEP)
    else if (y > window.innerHeight - EDGE) window.scrollBy(0, SCROLL_STEP)
    refreshSlot()
    raf.current = requestAnimationFrame(loop)
  }, [refreshSlot])

  function onMove(e: globalThis.PointerEvent) {
    const d = drag.current
    if (!d) return
    pointer.current = { x: e.clientX, y: e.clientY }
    if (!d.active) {
      const dist = Math.hypot(e.clientX - d.startX, e.clientY - d.startY)
      if (dist < (d.fromHandle ? 3 : 6)) return
      d.active = true
      setDragIds(new Set(d.ids))
      document.body.style.cursor = 'grabbing'
      latest.current.announce(
        `Dragging ${d.ids.length === 1 ? 'a page' : `${d.ids.length} pages`}. Release to drop, Escape to cancel.`,
      )
      raf.current = requestAnimationFrame(loop)
    }
    refreshSlotRef.current()
    const g = ghostRef.current
    if (g) g.style.transform = `translate(${e.clientX + 12}px, ${e.clientY + 12}px)`
    e.preventDefault()
  }
  function onUp() {
    endDrag(true)
  }
  function onCancel() {
    endDrag(false)
  }
  function onKey(e: globalThis.KeyboardEvent) {
    if (e.key === 'Escape' && drag.current) {
      e.preventDefault()
      e.stopPropagation()
      endDrag(false)
    }
  }

  useEffect(() => () => endDrag(false), [endDrag])

  const focusTile = (el: HTMLElement | undefined) => {
    el?.focus()
    el?.scrollIntoView({ block: 'nearest' })
  }

  const api = useMemo<CardApi>(
    () => ({
      select(id, e) {
        if (suppressClick.current) {
          suppressClick.current = false
          return
        }
        latest.current.onSelect(id, e.shiftKey)
      },
      focused: (id) => latest.current.onFocused(id),
      rotate: (id, turns) => latest.current.onCommand({ kind: 'rotate', id, turns, single: true }),
      remove: (id) => latest.current.onCommand({ kind: 'remove', id, single: true }),
      preview: (id) => latest.current.onPreview(id),
      pointerDown(e: PointerEvent, id, fromHandle) {
        if (e.button !== 0) return
        if (e.pointerType === 'touch' && !fromHandle) return
        if (!fromHandle && (e.target as Element).closest('button')) return
        if (fromHandle) e.preventDefault()
        const { selected: sel, items: all } = latest.current
        const ids = sel.has(id) ? all.filter((i) => sel.has(i.id)).map((i) => i.id) : [id]
        drag.current = {
          ids,
          startX: e.clientX,
          startY: e.clientY,
          active: false,
          fromHandle,
          slot: null,
        }
        pointer.current = { x: e.clientX, y: e.clientY }
        window.addEventListener('pointermove', onMove, { passive: false })
        window.addEventListener('pointerup', onUp)
        window.addEventListener('pointercancel', onCancel)
        window.addEventListener('keydown', onKey, true)
      },
      keydown(e: KeyboardEvent, id) {
        if (e.target !== e.currentTarget) return
        const mod = e.ctrlKey || e.metaKey
        const tiles = [...(listRef.current?.querySelectorAll<HTMLElement>('[data-tile]') ?? [])]
        const at = tiles.indexOf(e.currentTarget as HTMLElement)
        const cmd = (c: GridCommand) => {
          e.preventDefault()
          latest.current.onCommand(c)
        }
        switch (e.key) {
          case ' ':
            e.preventDefault()
            latest.current.onSelect(id, e.shiftKey)
            return
          case 'Enter':
            e.preventDefault()
            latest.current.onPreview(id)
            return
          case 'ArrowLeft':
          case 'ArrowRight':
            if (mod && e.shiftKey)
              return cmd({ kind: 'move', id, direction: e.key === 'ArrowLeft' ? -1 : 1 })
            if (mod || e.altKey) return
            e.preventDefault()
            return focusTile(tiles[at + (e.key === 'ArrowLeft' ? -1 : 1)])
          case 'ArrowUp':
          case 'ArrowDown': {
            if (mod || e.altKey) return
            e.preventDefault()
            let cols = 1
            const first = tiles[0]?.closest('li')?.getBoundingClientRect().top
            const lis = [...(listRef.current?.children ?? [])]
            while (cols < lis.length && lis[cols]?.getBoundingClientRect().top === first) cols++
            return focusTile(tiles[at + (e.key === 'ArrowUp' ? -cols : cols)])
          }
          case 'Home':
          case 'End':
            if (mod && e.shiftKey)
              return cmd({ kind: 'moveEdge', id, edge: e.key === 'Home' ? 'start' : 'end' })
            if (mod || e.altKey) return
            e.preventDefault()
            return focusTile(e.key === 'Home' ? tiles[0] : tiles[tiles.length - 1])
          case 'Delete':
          case 'Backspace':
            return cmd({ kind: 'remove', id, single: false })
          case 'a':
          case 'A':
            if (mod) cmd({ kind: 'selectAll' })
            return
          case 'r':
          case 'R':
            if (!mod && !e.altKey)
              cmd({ kind: 'rotate', id, turns: e.shiftKey ? -90 : 90, single: false })
            return
        }
      },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  )

  const hasFiles = (e: React.DragEvent) => Array.from(e.dataTransfer.types).includes('Files')

  return (
    <NearContext.Provider value={near.observe}>
      <div
        data-dropzone
        className={`rounded-lg ${overFiles ? 'outline-dashed outline-2 outline-offset-4 outline-blue-700' : ''}`}
        onDragOver={(e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          setOverFiles(true)
        }}
        onDragLeave={() => setOverFiles(false)}
        onDrop={(e) => {
          if (!hasFiles(e)) return
          e.preventDefault()
          setOverFiles(false)
          props.onFiles(Array.from(e.dataTransfer.files))
        }}
      >
        <ol
          ref={listRef}
          aria-label="Pages, in output order"
          className="grid gap-3 [grid-template-columns:repeat(auto-fill,minmax(8rem,1fr))]"
        >
          {items.map((it, i) => {
            const f = files.get(it.sourceFileId)
            return (
              <PageCard
                key={it.id}
                item={it}
                position={i + 1}
                total={items.length}
                fileName={f?.name ?? ''}
                fileNumber={f?.number ?? 0}
                showFile={showFile}
                selected={selected.has(it.id)}
                tabbable={it.id === tabbableId}
                dropSide={slot?.id === it.id ? slot.side : null}
                dragging={dragIds.has(it.id)}
                svc={svc}
                api={api}
              />
            )
          })}
        </ol>
      </div>
      {dragIds.size > 0 && (
        <div
          ref={ghostRef}
          aria-hidden="true"
          className="pointer-events-none fixed top-0 left-0 z-50 rounded-md border border-blue-700 bg-white px-3 py-1 text-sm font-medium shadow-lg"
          style={{
            transform: `translate(${pointer.current.x + 12}px, ${pointer.current.y + 12}px)`,
          }}
        >
          {dragIds.size === 1 ? '1 page' : `${dragIds.size} pages`}
        </div>
      )}
    </NearContext.Provider>
  )
}
