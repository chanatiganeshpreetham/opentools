/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
/**
 * Page geometry for everything that puts something on a PDF page (forms overlay, annotations export).
 *
 * One source of truth for: the visible box B (CropBox intersected with MediaBox), the normalised rotation R, the
 * UserUnit u, the mapping between PDF user space (y up) and "display units" (du: the displayed, rotated page, origin
 * top-left, y down, 1 du = u user units = 1/72 inch on a UserUnit-1 page), and the matrix A that lets export code draw
 * objects directly in display units. The rules mirror pdf.js (`page.view`, `page.rotate`, `page.userUnit`) and are
 * proven against it in pageGeometry.test.ts.
 */
export type Box = readonly [number, number, number, number]
export type Matrix = readonly [number, number, number, number, number, number]
export type Rotation = 0 | 90 | 180 | 270

export interface PageGeom {
  /** Visible box in user space, normalised (x0 < x1, y0 < y1). */
  readonly box: Box
  /** Width and height of the box in user units. */
  readonly w: number
  readonly h: number
  readonly rotate: Rotation
  readonly userUnit: number
  /** Displayed page size in display units. */
  readonly dispW: number
  readonly dispH: number
  /**
   * True when a CropBox is present but does not overlap the MediaBox. pdf.js then shows the MediaBox, PDFium shows an
   * empty page, so viewers disagree and this tool refuses to place anything on such a page.
   */
  readonly ambiguous: boolean
}

const LETTER: Box = [0, 0, 612, 792]

/** Normalise corners; null when the input is not four finite numbers or the box has no area. */
export function normalizeBox(b: readonly number[] | null | undefined): Box | null {
  if (!b || b.length < 4) return null
  const [a, c, d, e] = b as [number, number, number, number]
  if (![a, c, d, e].every(Number.isFinite)) return null
  const r: Box = [Math.min(a, d), Math.min(c, e), Math.max(a, d), Math.max(c, e)]
  return r[2] - r[0] > 0 && r[3] - r[1] > 0 ? r : null
}

/** pdf.js `get rotate`: only multiples of 90 count, anything else is 0. */
export function normalizeRotation(raw: number | null | undefined): Rotation {
  if (raw == null || !Number.isFinite(raw) || raw % 90 !== 0) return 0
  return ((((raw % 360) + 360) % 360) as Rotation) || 0
}

/** pdf.js `get userUnit`: a positive number, otherwise 1. */
export function normalizeUserUnit(raw: number | null | undefined): number {
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : 1
}

export function resolveGeom(input: {
  mediaBox?: readonly number[] | null
  cropBox?: readonly number[] | null
  rotate?: number | null
  userUnit?: number | null
}): PageGeom {
  const media = normalizeBox(input.mediaBox) ?? LETTER
  const crop = normalizeBox(input.cropBox)
  let box = media
  let ambiguous = false
  if (crop) {
    const i: Box = [
      Math.max(crop[0], media[0]),
      Math.max(crop[1], media[1]),
      Math.min(crop[2], media[2]),
      Math.min(crop[3], media[3]),
    ]
    if (i[2] - i[0] > 0 && i[3] - i[1] > 0) box = i
    else ambiguous = true
  }
  const rotate = normalizeRotation(input.rotate)
  const userUnit = normalizeUserUnit(input.userUnit)
  const w = box[2] - box[0]
  const h = box[3] - box[1]
  const swap = rotate === 90 || rotate === 270
  return {
    box,
    w,
    h,
    rotate,
    userUnit,
    dispW: userUnit * (swap ? h : w),
    dispH: userUnit * (swap ? w : h),
    ambiguous,
  }
}

export interface Pt {
  x: number
  y: number
}

/** PDF user space -> display units (y down). */
export function userToDisplay(g: PageGeom, x: number, y: number): Pt {
  const px = x - g.box[0]
  const py = y - g.box[1]
  const u = g.userUnit
  switch (g.rotate) {
    case 0:
      return { x: u * px, y: u * (g.h - py) }
    case 90:
      return { x: u * py, y: u * px }
    case 180:
      return { x: u * (g.w - px), y: u * py }
    default:
      return { x: u * (g.h - py), y: u * (g.w - px) }
  }
}

/** Display units -> PDF user space. */
export function displayToUser(g: PageGeom, dx: number, dy: number): Pt {
  const sx = dx / g.userUnit
  const sy = dy / g.userUnit
  switch (g.rotate) {
    case 0:
      return { x: g.box[0] + sx, y: g.box[1] + g.h - sy }
    case 90:
      return { x: g.box[0] + sy, y: g.box[1] + sx }
    case 180:
      return { x: g.box[0] + g.w - sx, y: g.box[1] + sy }
    default:
      return { x: g.box[0] + g.w - sy, y: g.box[1] + g.h - sx }
  }
}

/** The `cm` operands that map display units to user space (see the plan, section 3.5). */
export function pageMatrix(g: PageGeom): Matrix {
  const u = 1 / g.userUnit
  const [x0, y0, x1, y1] = g.box
  switch (g.rotate) {
    case 0:
      return [u, 0, 0, -u, x0, y1]
    case 90:
      return [0, u, u, 0, x0, y0]
    case 180:
      return [-u, 0, 0, u, x1, y0]
    default:
      return [0, -u, -u, 0, x1, y1]
  }
}

export interface DRect {
  x: number
  y: number
  w: number
  h: number
}

/** A user-space rectangle (any corner order) as a display rectangle. */
export function rectToDisplay(g: PageGeom, r: readonly number[]): DRect {
  const a = userToDisplay(g, r[0]!, r[1]!)
  const b = userToDisplay(g, r[2]!, r[3]!)
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    w: Math.abs(a.x - b.x),
    h: Math.abs(a.y - b.y),
  }
}

/** A display rectangle as a user-space box [x0,y0,x1,y1]. */
export function rectToUser(g: PageGeom, r: DRect): Box {
  const a = displayToUser(g, r.x, r.y)
  const b = displayToUser(g, r.x + r.w, r.y + r.h)
  return [Math.min(a.x, b.x), Math.min(a.y, b.y), Math.max(a.x, b.x), Math.max(a.y, b.y)]
}

/** Apply a matrix to a point. */
export function applyMatrix(m: Matrix, x: number, y: number): Pt {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] }
}

export interface ViewerPageInfo {
  view: readonly number[]
  rotate: number
  userUnit: number
}

/** True when our reading of a page equals what the viewer (pdf.js) reports; used as an export guard. */
export function agreesWithViewer(g: PageGeom, v: ViewerPageInfo, eps = 1e-6): boolean {
  return (
    v.view.length === 4 &&
    g.box.every((n, i) => Math.abs(n - v.view[i]!) <= eps) &&
    g.rotate === normalizeRotation(v.rotate) &&
    Math.abs(g.userUnit - normalizeUserUnit(v.userUnit)) <= eps
  )
}
