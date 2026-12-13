/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import type { FontSpec } from '../fonts/fontService'
import type { InkObject, LineObject, NewObject, ShapeObject, TextObject } from './model'

export type Tool =
  | 'select'
  | 'match'
  | 'text'
  | 'image'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'draw'
  | 'highlight'
  | 'underline'
  | 'strike'
  | 'signature'
  | 'cover'

export const TOOLS: {
  id: Tool
  label: string
  key: string
  help: string
  pointerOnly?: boolean
}[] = [
  { id: 'select', label: 'Select', key: 'V', help: 'Choose, move, resize and turn items' },
  { id: 'text', label: 'Text', key: 'T', help: 'Click on the page to add a text box' },
  {
    id: 'match',
    label: 'Match style',
    key: 'M',
    help: 'Eyedropper: click text on the page to copy its font, size, bold, italic and colour',
  },
  { id: 'image', label: 'Image', key: 'I', help: 'Add a picture from your device' },
  { id: 'rect', label: 'Rectangle', key: 'R', help: 'Drag to draw a rectangle' },
  { id: 'ellipse', label: 'Ellipse', key: 'E', help: 'Drag to draw an ellipse' },
  { id: 'line', label: 'Line', key: 'L', help: 'Drag to draw a line' },
  { id: 'arrow', label: 'Arrow', key: 'A', help: 'Drag to draw an arrow' },
  {
    id: 'draw',
    label: 'Draw',
    key: 'D',
    help: 'Draw freehand with a finger, pen or mouse',
    pointerOnly: true,
  },
  { id: 'highlight', label: 'Highlight', key: 'H', help: 'Drag over text to highlight it' },
  { id: 'underline', label: 'Underline', key: 'U', help: 'Drag over text to underline it' },
  { id: 'strike', label: 'Strikethrough', key: 'S', help: 'Drag over text to strike it through' },
  { id: 'signature', label: 'Signature', key: 'G', help: 'Draw, type or upload your signature' },
  {
    id: 'cover',
    label: 'Cover',
    key: 'W',
    help: 'Hide what is under it on screen and in print (it stays in the file)',
  },
]

export const MIN_SIZE = 4

export interface Style {
  color: string
  strokeWidth: number
  fill: string
  fontSize: number
  /** Set by Match style: font, size and colour for the next new text box. */
  text?: { font: FontSpec; size: number; color: string; matchedFrom?: string }
}
export const DEFAULT_STYLE: Style = { color: '#1d4ed8', strokeWidth: 2, fill: '', fontSize: 14 }

const base = (page: number, cx: number, cy: number, w: number, h: number) => ({
  page,
  cx,
  cy,
  w,
  h,
  rot: 0,
  opacity: 1,
})

export function newText(
  page: number,
  cx: number,
  cy: number,
  st: Style,
  text = 'Text',
): Omit<TextObject, 'id'> {
  const m = st.text
  return {
    ...base(page, cx, cy, 200, st.fontSize * 1.3),
    kind: 'text',
    text,
    font: m ? { ...m.font } : { family: 'noto', bold: false, italic: false },
    size: m ? m.size : st.fontSize,
    color: m ? m.color : st.color === '#1d4ed8' ? '#000000' : st.color,
    align: 'left',
    lineHeight: 1.3,
    ...(m?.matchedFrom ? { matchedFrom: m.matchedFrom } : {}),
  }
}

/** Object for a drag from (x0,y0) to (x1,y1) in display units. */
export function fromDrag(
  tool: Tool,
  page: number,
  x0: number,
  y0: number,
  x1: number,
  y1: number,
  st: Style,
): NewObject | null {
  const w = Math.abs(x1 - x0)
  const h = Math.abs(y1 - y0)
  const cx = (x0 + x1) / 2
  const cy = (y0 + y1) / 2
  const line = tool === 'line' || tool === 'arrow'
  if (line ? Math.hypot(w, h) < MIN_SIZE : w < MIN_SIZE || h < MIN_SIZE) {
    if (tool === 'highlight' || tool === 'underline' || tool === 'strike') {
      // a click without a drag places a default bar so the tool is usable from a tap
      return fromDrag(tool, page, x0 - 60, y0 - 7, x0 + 60, y0 + 7, st)
    }
    return null
  }
  switch (tool) {
    case 'rect':
    case 'ellipse':
      return {
        ...base(page, cx, cy, w, h),
        kind: tool,
        stroke: st.color,
        strokeWidth: st.strokeWidth,
        fill: st.fill,
        dashed: false,
      } satisfies Omit<ShapeObject, 'id'>
    case 'line':
    case 'arrow':
      return {
        ...base(page, cx, cy, w, h),
        kind: tool,
        stroke: st.color,
        strokeWidth: st.strokeWidth,
        flipX: x1 < x0,
        flipY: y1 < y0,
      } satisfies Omit<LineObject, 'id'>
    case 'highlight':
      return { ...base(page, cx, cy, w, h), kind: 'highlight', color: '#facc15', strokeWidth: 1 }
    case 'underline':
    case 'strike':
      return {
        ...base(page, cx, cy, w, h),
        kind: tool,
        color: st.color,
        strokeWidth: Math.max(1, st.strokeWidth),
      }
    case 'cover':
      return { ...base(page, cx, cy, w, h), kind: 'cover', fill: '#ffffff' }
    default:
      return null
  }
}

/** Default object placed in the middle of a page (keyboard and touch route). */
export function defaultAt(
  tool: Tool,
  page: number,
  cx: number,
  cy: number,
  st: Style,
): NewObject | null {
  switch (tool) {
    case 'text':
      return newText(page, cx, cy, st)
    case 'rect':
    case 'ellipse':
      return fromDrag(tool, page, cx - 60, cy - 40, cx + 60, cy + 40, st)
    case 'line':
    case 'arrow':
      return (
        fromDrag(tool, page, cx - 60, cy, cx + 60, cy, { ...st }) ??
        fromDrag(tool, page, cx - 60, cy, cx + 60, cy + 0.01, st)
      )
    case 'highlight':
    case 'underline':
    case 'strike':
      return fromDrag(tool, page, cx - 60, cy - 7, cx + 60, cy + 7, st)
    case 'cover':
      return fromDrag('cover', page, cx - 60, cy - 15, cx + 60, cy + 15, st)
    default:
      return null
  }
}

/** Ink object from absolute display points; strokes are stored relative to the bounding box centre. */
export function inkFrom(
  page: number,
  strokes: number[][],
  color: string,
  strokeWidth: number,
): Omit<InkObject, 'id'> | null {
  let minX = Infinity
  let minY = Infinity
  let maxX = -Infinity
  let maxY = -Infinity
  for (const s of strokes)
    for (let i = 0; i < s.length; i += 2) {
      minX = Math.min(minX, s[i]!)
      maxX = Math.max(maxX, s[i]!)
      minY = Math.min(minY, s[i + 1]!)
      maxY = Math.max(maxY, s[i + 1]!)
    }
  if (!Number.isFinite(minX)) return null
  const w = Math.max(1, maxX - minX)
  const h = Math.max(1, maxY - minY)
  const cx = (minX + maxX) / 2
  const cy = (minY + maxY) / 2
  return {
    ...base(page, cx, cy, w, h),
    kind: 'ink',
    strokes: strokes.map((s) => s.map((v, i) => (i % 2 === 0 ? v - cx : v - cy))),
    bw: w,
    bh: h,
    stroke: color,
    strokeWidth,
  }
}

export type Handle = 'nw' | 'n' | 'ne' | 'e' | 'se' | 's' | 'sw' | 'w'
const SIGN: Record<Handle, [number, number]> = {
  nw: [-1, -1],
  n: [0, -1],
  ne: [1, -1],
  e: [1, 0],
  se: [1, 1],
  s: [0, 1],
  sw: [-1, 1],
  w: [-1, 0],
}
export const HANDLES = Object.keys(SIGN) as Handle[]

/** Point in display units -> the object's own frame (centre origin, unrotated). */
export function toLocal(o: { cx: number; cy: number; rot: number }, px: number, py: number) {
  const t = (-o.rot * Math.PI) / 180
  const dx = px - o.cx
  const dy = py - o.cy
  return { x: dx * Math.cos(t) - dy * Math.sin(t), y: dx * Math.sin(t) + dy * Math.cos(t) }
}
export function toDisplay(o: { cx: number; cy: number; rot: number }, lx: number, ly: number) {
  const t = (o.rot * Math.PI) / 180
  return {
    x: o.cx + lx * Math.cos(t) - ly * Math.sin(t),
    y: o.cy + lx * Math.sin(t) + ly * Math.cos(t),
  }
}

/** New box when a handle is dragged to display point (px,py). The opposite side stays put (Alt: the centre stays put). */
export function resizeBox(
  o: { cx: number; cy: number; w: number; h: number; rot: number },
  handle: Handle,
  px: number,
  py: number,
  opt: { keepAspect?: boolean; fromCenter?: boolean; widthOnly?: boolean } = {},
) {
  const [sx, sy] = SIGN[handle]
  const l = toLocal(o, px, py)
  let w = o.w
  let h = o.h
  let lcx = 0
  let lcy = 0
  if (sx !== 0) {
    if (opt.fromCenter) w = Math.max(MIN_SIZE, 2 * Math.abs(l.x))
    else {
      const fixed = (-sx * o.w) / 2
      const moved = sx > 0 ? Math.max(l.x, fixed + MIN_SIZE) : Math.min(l.x, fixed - MIN_SIZE)
      w = sx * (moved - fixed)
      lcx = (moved + fixed) / 2
    }
  }
  if (sy !== 0 && !opt.widthOnly) {
    if (opt.fromCenter) h = Math.max(MIN_SIZE, 2 * Math.abs(l.y))
    else {
      const fixed = (-sy * o.h) / 2
      const moved = sy > 0 ? Math.max(l.y, fixed + MIN_SIZE) : Math.min(l.y, fixed - MIN_SIZE)
      h = sy * (moved - fixed)
      lcy = (moved + fixed) / 2
    }
  }
  if (opt.keepAspect && sx !== 0 && sy !== 0 && o.w > 0 && o.h > 0) {
    const k = Math.max(w / o.w, h / o.h)
    w = o.w * k
    h = o.h * k
    if (!opt.fromCenter) {
      lcx = sx * (w / 2 - o.w / 2)
      lcy = sy * (h / 2 - o.h / 2)
    }
  }
  const c = toDisplay(o, lcx, lcy)
  return { w, h, cx: c.x, cy: c.y }
}

/** Rotation (degrees clockwise, 0..360) for a pointer at (px,py) while the rotate handle is dragged. */
export function rotationFor(
  o: { cx: number; cy: number },
  px: number,
  py: number,
  snap: boolean,
): number {
  let a = (Math.atan2(py - o.cy, px - o.cx) * 180) / Math.PI + 90
  if (snap) a = Math.round(a / 15) * 15
  return ((a % 360) + 360) % 360
}

export const normDeg = (d: number) => ((d % 360) + 360) % 360

/** Corners of the rotated box in display units, for bounds checks and the selection outline. */
export function corners(o: { cx: number; cy: number; w: number; h: number; rot: number }) {
  return (
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ] as const
  ).map(([a, b]) => toDisplay(o, (a * o.w) / 2, (b * o.h) / 2))
}
