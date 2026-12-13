import type { FontSpec } from '../fonts/fontService'

/**
 * Objects the user places on a page. All geometry is in display units (du) of the displayed, rotated page:
 * origin top-left, y down, 1 du = 1/72 inch on a UserUnit-1 page. Position is the centre (cx, cy) of the
 * unrotated box (w x h); `rot` turns the object clockwise on screen about that centre.
 */
export type ObjectKind =
  | 'text'
  | 'image'
  | 'rect'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'ink'
  | 'highlight'
  | 'underline'
  | 'strike'
  | 'cover'

export interface BaseObject {
  id: string
  page: number
  kind: ObjectKind
  cx: number
  cy: number
  w: number
  h: number
  /** Degrees clockwise on screen. */
  rot: number
  opacity: number
  /** Optional label used by screen readers and the object list, e.g. "Signature". */
  label?: string
}

export interface TextObject extends BaseObject {
  kind: 'text'
  text: string
  font: FontSpec
  size: number
  color: string
  align: 'left' | 'center' | 'right'
  lineHeight: number
  /** Name of the PDF font this style was matched from (information only; the font itself is not available). */
  matchedFrom?: string
}
export interface ImageObject extends BaseObject {
  kind: 'image'
  assetId: string
}
export interface ShapeObject extends BaseObject {
  kind: 'rect' | 'ellipse'
  stroke: string
  strokeWidth: number
  /** '' = no fill */
  fill: string
  dashed: boolean
}
export interface LineObject extends BaseObject {
  kind: 'line' | 'arrow'
  stroke: string
  strokeWidth: number
  /** The line runs from the top-left to the bottom-right corner of its box, mirrored when set. */
  flipX: boolean
  flipY: boolean
}
export interface InkObject extends BaseObject {
  kind: 'ink'
  /** Strokes as flat [x0,y0,x1,y1,...] relative to the centre of the ORIGINAL box (bw x bh); scaled by w/bw and h/bh. */
  strokes: number[][]
  bw: number
  bh: number
  stroke: string
  strokeWidth: number
}
export interface MarkObject extends BaseObject {
  kind: 'highlight' | 'underline' | 'strike'
  color: string
  strokeWidth: number
}
export interface CoverObject extends BaseObject {
  kind: 'cover'
  fill: string
}
export type PageObject =
  TextObject | ImageObject | ShapeObject | LineObject | InkObject | MarkObject | CoverObject

/** A page object that has not been given an id yet (Omit distributed over the union). */
export type NewObject = PageObject extends infer U
  ? U extends PageObject
    ? Omit<U, 'id'>
    : never
  : never

export interface Asset {
  bytes: Uint8Array
  mime: 'image/png' | 'image/jpeg'
  width: number
  height: number
}

export const HEX = /^#[0-9a-fA-F]{6}$/
export function parseColor(c: string): [number, number, number] {
  const h = HEX.test(c) ? c : '#000000'
  return [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16) / 255) as [number, number, number]
}

export const LIMITS_EDIT = {
  maxObjects: 2000,
  maxInkPoints: 20_000,
  maxHistory: 200,
  maxAssetBytes: 100 * 1024 * 1024,
  maxImagePixels: 25_000_000,
  maxTextChars: 20_000,
} as const

export const kindLabel: Record<ObjectKind, string> = {
  text: 'Text box',
  image: 'Image',
  rect: 'Rectangle',
  ellipse: 'Ellipse',
  line: 'Line',
  arrow: 'Arrow',
  ink: 'Drawing',
  highlight: 'Highlight',
  underline: 'Underline',
  strike: 'Strikethrough',
  cover: 'Cover',
}
