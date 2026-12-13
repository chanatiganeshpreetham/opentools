/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { useRef, useState } from 'react'
import {
  HANDLES,
  inkFrom,
  fromDrag,
  newText,
  resizeBox,
  rotationFor,
  toLocal,
  type Handle,
  type Style,
  type Tool,
} from '../../lib/pdf/annotate/defaults'
import type { Layout } from '../../lib/pdf/annotate/textLayout'
import type { NewObject, PageObject } from '../../lib/pdf/annotate/model'
import { describe, ObjectSvg } from './ObjectSvg'
import type { EditAction } from '../../lib/pdf/annotate/reducer'
import { simplify } from '../../lib/pdf/annotate/ink'

interface Drag {
  kind: 'move' | 'resize' | 'rotate' | 'create' | 'draw'
  id?: string
  handle?: Handle
  startX: number
  startY: number
  start?: PageObject
  points?: number[][]
  last?: { x: number; y: number }
}

const HANDLE_CURSOR: Record<Handle, string> = {
  nw: 'nwse-resize',
  se: 'nwse-resize',
  ne: 'nesw-resize',
  sw: 'nesw-resize',
  n: 'ns-resize',
  s: 'ns-resize',
  e: 'ew-resize',
  w: 'ew-resize',
}

export function ObjectLayer(props: {
  pageIndex: number
  width: number
  height: number
  zoom: number
  objects: PageObject[]
  layouts: Map<string, Layout>
  imageUrls: Map<string, string>
  tool: Tool
  style: Style
  selectedId: string | null
  snap: boolean
  dispatch: (a: EditAction) => void
  onSelect: (id: string | null) => void
  onTool: (t: Tool) => void
  onAnnounce: (s: string) => void
  onObjectKey: (e: React.KeyboardEvent, o: PageObject) => void
  onCreated: (id: string, kind: string) => void
}) {
  const { zoom, tool } = props
  const svg = useRef<SVGSVGElement>(null)
  const drag = useRef<Drag | null>(null)
  const [draft, setDraft] = useState<NewObject | null>(null)
  const [livePath, setLivePath] = useState<number[][] | null>(null)

  const du = (e: { clientX: number; clientY: number }) => {
    const r = svg.current!.getBoundingClientRect()
    return { x: (e.clientX - r.left) / zoom, y: (e.clientY - r.top) / zoom }
  }
  const selected = props.objects.find((o) => o.id === props.selectedId) ?? null
  const hOf = (o: PageObject) =>
    o.kind === 'text' ? (props.layouts.get(o.id)?.height ?? o.h) : o.h

  const down = (e: React.PointerEvent<SVGSVGElement>) => {
    if (e.pointerType === 'mouse' && e.button !== 0) return
    const t = e.target as Element
    const hEl = t.closest('[data-handle]')
    const oEl = t.closest('[data-oid]')
    const p = du(e)
    if (tool === 'match') return
    if (hEl && selected) {
      const h = hEl.getAttribute('data-handle')!
      drag.current =
        h === 'rot'
          ? { kind: 'rotate', id: selected.id, startX: p.x, startY: p.y, start: selected }
          : {
              kind: 'resize',
              id: selected.id,
              handle: h as Handle,
              startX: p.x,
              startY: p.y,
              start: { ...selected, h: hOf(selected) },
            }
    } else if (tool === 'select') {
      if (oEl) {
        const o = props.objects.find((x) => x.id === oEl.getAttribute('data-oid'))
        if (!o) return
        props.onSelect(o.id)
        drag.current = { kind: 'move', id: o.id, startX: p.x, startY: p.y, start: o }
      } else {
        props.onSelect(null)
        return
      }
    } else if (tool === 'text') {
      const a = newText(props.pageIndex, p.x + 100, p.y + 10, props.style)
      props.dispatch({ type: 'add', object: a })
      props.onCreated('', 'text')
      props.onTool('select')
      return
    } else if (tool === 'draw') {
      drag.current = { kind: 'draw', startX: p.x, startY: p.y, points: [[p.x, p.y]] }
      setLivePath([[p.x, p.y]])
    } else if (tool === 'image' || tool === 'signature') {
      return
    } else {
      drag.current = { kind: 'create', startX: p.x, startY: p.y }
    }
    svg.current!.setPointerCapture(e.pointerId)
    e.preventDefault()
  }

  const move = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    if (!d) return
    const p = du(e)
    if (d.kind === 'draw') {
      const evs = (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent]
      const pts = d.points!
      for (const ce of evs) {
        const q = du(ce as PointerEvent)
        const last = pts[pts.length - 1]!
        if (Math.hypot(q.x - last[0]!, q.y - last[1]!) > 0.5 / zoom && pts.length < 20_000)
          pts.push([q.x, q.y])
      }
      setLivePath(pts.slice())
      return
    }
    if (d.kind === 'create') {
      setDraft(fromDrag(tool, props.pageIndex, d.startX, d.startY, p.x, p.y, props.style))
      return
    }
    const s = d.start!
    if (d.kind === 'move') {
      let cx = s.cx + (p.x - d.startX)
      let cy = s.cy + (p.y - d.startY)
      cx = Math.min(props.width, Math.max(0, cx))
      cy = Math.min(props.height, Math.max(0, cy))
      let note = ''
      if (props.snap && s.rot % 360 === 0) {
        const th = 6 / zoom
        const w = s.w
        const h = hOf(s)
        const xs: [number, number, string][] = [
          [0, w / 2, 'left page edge'],
          [props.width / 2, 0, 'page centre'],
          [props.width, -w / 2, 'right page edge'],
        ]
        for (const [target, off, name] of xs) {
          // object left/centre/right against the target
          for (const a of [-w / 2, 0, w / 2])
            if (Math.abs(cx + a - target) < th) {
              cx = target - a
              note = `snapped to ${name}`
              break
            }
          void off
        }
        const ys: [number, string][] = [
          [0, 'top page edge'],
          [props.height / 2, 'page centre'],
          [props.height, 'bottom page edge'],
        ]
        for (const [target, name] of ys)
          for (const a of [-h / 2, 0, h / 2])
            if (Math.abs(cy + a - target) < th) {
              cy = target - a
              note = `snapped to ${name}`
              break
            }
      }
      if (note) props.onAnnounce(note)
      props.dispatch({ type: 'update', id: d.id!, patch: { cx, cy }, gesture: `move:${d.id}` })
    } else if (d.kind === 'resize') {
      const nb = resizeBox({ ...s, h: hOf(s) }, d.handle!, p.x, p.y, {
        keepAspect: e.shiftKey || s.kind === 'image',
        fromCenter: e.altKey,
        widthOnly: s.kind === 'text',
      })
      props.dispatch({
        type: 'update',
        id: d.id!,
        patch: s.kind === 'text' ? { w: nb.w, cx: nb.cx, cy: s.cy } : nb,
        gesture: `resize:${d.id}`,
      })
    } else if (d.kind === 'rotate') {
      props.dispatch({
        type: 'update',
        id: d.id!,
        patch: { rot: rotationFor(s, p.x, p.y, e.shiftKey) },
        gesture: `rotate:${d.id}`,
      })
    }
  }

  const up = (e: React.PointerEvent<SVGSVGElement>) => {
    const d = drag.current
    drag.current = null
    if (!d) return
    const p = du(e)
    if (d.kind === 'create') {
      const o = fromDrag(tool, props.pageIndex, d.startX, d.startY, p.x, p.y, props.style)
      setDraft(null)
      if (o) {
        props.dispatch({ type: 'add', object: o })
        props.onCreated('', o.kind)
      }
    } else if (d.kind === 'draw') {
      const pts = simplify(d.points!.flat(), 0.4)
      setLivePath(null)
      const o = inkFrom(props.pageIndex, [pts], props.style.color, props.style.strokeWidth)
      if (o) {
        props.dispatch({ type: 'add', object: o })
        props.onCreated('', 'ink')
      }
    } else props.dispatch({ type: 'endGesture' })
    try {
      svg.current?.releasePointerCapture(e.pointerId)
    } catch {
      /* already released */
    }
  }

  const handleR = 7 / zoom
  const hitR = 20 / zoom
  const drawing = tool !== 'select'
  return (
    <svg
      ref={svg}
      viewBox={`0 0 ${props.width} ${props.height}`}
      width={props.width * zoom}
      height={props.height * zoom}
      className="absolute inset-0"
      style={{
        touchAction:
          drawing && tool !== 'image' && tool !== 'signature' && tool !== 'match'
            ? 'none'
            : 'pan-x pan-y pinch-zoom',
        cursor: drawing ? 'crosshair' : 'default',
      }}
      onPointerDown={down}
      onPointerMove={move}
      onPointerUp={up}
      onPointerCancel={up}
      aria-label={`Items on page ${props.pageIndex + 1}`}
      role="group"
    >
      {props.objects.map((o) => (
        <g
          key={o.id}
          data-oid={o.id}
          tabIndex={0}
          role="group"
          aria-roledescription="item on the page"
          aria-label={`${describe(o)}, page ${o.page + 1}${o.id === props.selectedId ? ', selected' : ''}`}
          transform={`translate(${o.cx} ${o.cy}) rotate(${o.rot})`}
          style={{
            touchAction: tool === 'select' ? 'none' : undefined,
            cursor: tool === 'select' ? 'move' : undefined,
            outline: 'none',
          }}
          onFocus={() => props.onSelect(o.id)}
          onKeyDown={(e) => props.onObjectKey(e, o)}
        >
          <ObjectSvg
            o={o}
            layout={props.layouts.get(o.id)}
            imageUrl={o.kind === 'image' ? props.imageUrls.get(o.assetId) : undefined}
          />
          {/* invisible hit area so thin lines are easy to grab */}
          <rect
            x={-o.w / 2 - 6 / zoom}
            y={-hOf(o) / 2 - 6 / zoom}
            width={o.w + 12 / zoom}
            height={hOf(o) + 12 / zoom}
            fill="transparent"
          />
        </g>
      ))}
      {draft && (
        <g
          transform={`translate(${draft.cx} ${draft.cy}) rotate(0)`}
          pointerEvents="none"
          opacity={0.7}
        >
          <ObjectSvg o={{ ...draft, id: 'draft' } as PageObject} />
        </g>
      )}
      {livePath && (
        <polyline
          pointerEvents="none"
          fill="none"
          stroke={props.style.color}
          strokeWidth={props.style.strokeWidth}
          strokeLinecap="round"
          strokeLinejoin="round"
          points={livePath.map((p) => p.join(',')).join(' ')}
        />
      )}
      {selected && selected.page === props.pageIndex && tool === 'select' && (
        <g transform={`translate(${selected.cx} ${selected.cy}) rotate(${selected.rot})`}>
          <rect
            x={-selected.w / 2}
            y={-hOf(selected) / 2}
            width={selected.w}
            height={hOf(selected)}
            fill="none"
            stroke="#1d4ed8"
            strokeWidth={1.5 / zoom}
            strokeDasharray={`${4 / zoom} ${3 / zoom}`}
            pointerEvents="none"
          />
          {HANDLES.filter((h) => selected.kind !== 'text' || h === 'e' || h === 'w').map((h) => {
            const x = h.includes('e') ? selected.w / 2 : h.includes('w') ? -selected.w / 2 : 0
            const y = h.includes('s') ? hOf(selected) / 2 : h.includes('n') ? -hOf(selected) / 2 : 0
            return (
              <g key={h} data-handle={h} style={{ cursor: HANDLE_CURSOR[h], touchAction: 'none' }}>
                <circle cx={x} cy={y} r={hitR} fill="transparent" />
                <circle
                  cx={x}
                  cy={y}
                  r={handleR}
                  fill="#ffffff"
                  stroke="#1d4ed8"
                  strokeWidth={2 / zoom}
                />
              </g>
            )
          })}
          <g data-handle="rot" style={{ cursor: 'grab', touchAction: 'none' }}>
            <line
              x1={0}
              y1={-hOf(selected) / 2}
              x2={0}
              y2={-hOf(selected) / 2 - 24 / zoom}
              stroke="#1d4ed8"
              strokeWidth={1.5 / zoom}
              pointerEvents="none"
            />
            <circle cx={0} cy={-hOf(selected) / 2 - 24 / zoom} r={hitR} fill="transparent" />
            <circle
              cx={0}
              cy={-hOf(selected) / 2 - 24 / zoom}
              r={handleR}
              fill="#1d4ed8"
              stroke="#ffffff"
              strokeWidth={1.5 / zoom}
            />
          </g>
        </g>
      )}
    </svg>
  )
}

void toLocal
