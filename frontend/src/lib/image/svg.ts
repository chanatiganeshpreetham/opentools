import { DevError } from '../dev/errors'

/** Biggest SVG text accepted. */
export const MAX_SVG_BYTES = 5 * 1024 * 1024
/** Output limits: pixels per side and total, so the canvas cannot exhaust memory. */
export const MAX_SVG_SIDE = 16384
export const MAX_SVG_PIXELS = 36_000_000

export interface SvgPrepared {
  /** Cleaned SVG text with explicit pixel width and height, safe to hand to an <img>. */
  svg: string
  /** Size of the SVG at 100%, in CSS pixels. */
  naturalWidth: number
  naturalHeight: number
  width: number
  height: number
  warnings: string[]
}

export interface SvgSizeOptions {
  /** Multiplier on the natural size (ignored when `targetWidth` is set). */
  scale: number
  /** Output width in pixels; height follows the aspect ratio. */
  targetWidth?: number
}

const UNITS: Record<string, number> = {
  '': 1,
  px: 1,
  pt: 96 / 72,
  pc: 16,
  mm: 96 / 25.4,
  cm: 96 / 2.54,
  in: 96,
}

function lengthPx(v: string | undefined): number | null {
  if (v === undefined) return null
  const m = /^\s*([+]?(?:\d+\.?\d*|\.\d+)(?:[eE][+-]?\d+)?)\s*(px|pt|pc|mm|cm|in)?\s*$/.exec(v)
  if (!m) return null // %, em, ex, auto and so on need a layout context
  return Number(m[1]) * (UNITS[m[2] ?? ''] as number)
}

function attr(tag: string, name: string): string | undefined {
  const m = new RegExp(`(?:^|\\s)${name}\\s*=\\s*(?:"([^"]*)"|'([^']*)')`, 'i').exec(tag)
  return m ? (m[1] ?? m[2]) : undefined
}

const SAFE_DATA = /^data:image\/(png|jpe?g|gif|webp|svg\+xml)[;,]/i
const isLocalRef = (v: string) => v.trim().startsWith('#') || SAFE_DATA.test(v.trim())

/**
 * Checks and prepares an SVG for drawing through <img>. Browsers never run scripts or load outside
 * files for an SVG used as an image; this function additionally refuses documents that point to
 * outside files, so the picture you get is the picture you see in the file.
 */
export function prepareSvg(raw: string, size: SvgSizeOptions): SvgPrepared {
  if (raw.trim() === '') throw new DevError('The SVG is empty.')
  if (raw.length > MAX_SVG_BYTES)
    throw new DevError(
      `The SVG is over ${MAX_SVG_BYTES / 1024 / 1024} MB, the limit for this tool.`,
    )
  const warnings: string[] = []
  let s = raw.replace(/^\uFEFF/, '').replace(/<!--[\s\S]*?-->/g, '')

  if (/<!DOCTYPE[^>]*\[|<!ENTITY/i.test(s))
    throw new DevError(
      'This SVG declares custom entities (a DOCTYPE with an internal subset). They are refused because they can expand into huge documents. Remove the DOCTYPE and try again.',
    )
  s = s.replace(/<!DOCTYPE[^>]*>/gi, '')
  if (/<\?xml-stylesheet/i.test(s))
    throw new DevError('This SVG links to an outside style sheet, which is not supported.')
  if (/<foreignObject/i.test(s))
    throw new DevError(
      'This SVG contains <foreignObject> (embedded HTML). Browsers draw it inconsistently and some block saving the result, so it is not supported.',
    )

  const root = /<svg(?=[\s>/])[^>]*>/i.exec(s)
  if (!root) throw new DevError('This does not look like an SVG file (no <svg> element).')

  // Scripts and event handlers never run when an SVG is drawn as an image; they are removed so the cleaned copy is inert too.
  const before = s
  s = s
    .replace(/<script\b[\s\S]*?<\/script\s*>/gi, '')
    .replace(/<script\b[^>]*\/>/gi, '')
    .replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*')/gi, '')
  if (s !== before)
    warnings.push(
      'Scripts and event handlers were removed. They do not run when an SVG is drawn as an image.',
    )

  // External references
  for (const t of s.matchAll(/<([a-zA-Z][\w:.-]*)(\s[^>]*)?>/g)) {
    const name = (t[1] as string).toLowerCase()
    const body = t[2] ?? ''
    if (name === 'a') continue // links are never fetched; the href is dropped below
    for (const h of body.matchAll(/(?:^|\s)(?:xlink:)?href\s*=\s*(?:"([^"]*)"|'([^']*)')/gi)) {
      const v = h[1] ?? h[2] ?? ''
      if (!isLocalRef(v))
        throw new DevError(
          `This SVG refers to an outside file or address ("${v.slice(0, 60)}"). Only references inside the file (#id) and embedded data: images are supported. Embed the image or inline the content, then try again.`,
        )
    }
  }
  s = s.replace(/(<a\b[^>]*?)\s+(?:xlink:)?href\s*=\s*(?:"[^"]*"|'[^']*')/gi, '$1')
  if (/@import/i.test(s))
    throw new DevError(
      'This SVG uses @import to load an outside style sheet, which is not supported.',
    )
  for (const u of s.matchAll(/url\(\s*(['"]?)(.*?)\1\s*\)/gi)) {
    if (!isLocalRef(u[2] as string))
      throw new DevError(
        `This SVG uses url(${(u[2] as string).slice(0, 60)}), which points outside the file. Only url(#id) and embedded data: images are supported.`,
      )
  }
  if (!/<svg[^>]*\sxmlns\s*=\s*["']http:\/\/www\.w3\.org\/2000\/svg["']/i.test(s))
    s = s.replace(/<svg(?=[\s>/])/i, '<svg xmlns="http://www.w3.org/2000/svg"')

  // Natural size
  const tag = (/<svg(?=[\s>/])[^>]*>/i.exec(s) as RegExpExecArray)[0]
  let w = lengthPx(attr(tag, 'width'))
  let h = lengthPx(attr(tag, 'height'))
  const vb = attr(tag, 'viewBox')
    ?.trim()
    .split(/[\s,]+/)
    .map(Number)
  const hasVb =
    !!vb &&
    vb.length === 4 &&
    vb.every(Number.isFinite) &&
    (vb[2] as number) > 0 &&
    (vb[3] as number) > 0
  if ((w === null || h === null) && hasVb) {
    const ar = (vb[2] as number) / (vb[3] as number)
    if (w === null && h === null) {
      w = vb[2] as number
      h = vb[3] as number
    } else if (w === null) w = (h as number) * ar
    else h = w / ar
    warnings.push('The SVG does not give a full pixel size; the size was taken from its viewBox.')
  }
  if (w === null || h === null || !(w > 0) || !(h > 0)) {
    w = 300
    h = 150
    warnings.push('The SVG has no usable width, height or viewBox, so 300 x 150 pixels is assumed.')
  }
  const naturalWidth = w
  const naturalHeight = h
  if (size.targetWidth === undefined && !(size.scale > 0))
    throw new DevError('Choose an output size of at least 1 pixel.')
  let outW: number
  let outH: number
  if (size.targetWidth !== undefined) {
    outW = Math.round(size.targetWidth)
    outH = Math.max(1, Math.round((naturalHeight * outW) / naturalWidth))
  } else {
    outW = Math.max(1, Math.round(naturalWidth * size.scale))
    outH = Math.max(1, Math.round(naturalHeight * size.scale))
  }
  if (!Number.isFinite(outW) || outW < 1 || outH < 1)
    throw new DevError('Choose an output size of at least 1 pixel.')
  if (outW > MAX_SVG_SIDE || outH > MAX_SVG_SIDE || outW * outH > MAX_SVG_PIXELS)
    throw new DevError(
      `The result would be ${outW} x ${outH} pixels. The limit is ${MAX_SVG_SIDE} pixels per side and ${MAX_SVG_PIXELS / 1_000_000} megapixels in total.`,
    )

  // Give the root explicit pixel width/height so the browser rasterises at exactly this size.
  let newTag = tag.replace(/\s(?:width|height)\s*=\s*(?:"[^"]*"|'[^']*')/gi, '')
  if (!hasVb) {
    newTag = newTag.replace(/\sviewBox\s*=\s*(?:"[^"]*"|'[^']*')/i, '')
    newTag = newTag.replace(/<svg/i, `<svg viewBox="0 0 ${naturalWidth} ${naturalHeight}"`)
  }
  newTag = newTag.replace(/<svg/i, `<svg width="${outW}" height="${outH}"`)
  s = s.replace(tag, () => newTag)
  return { svg: s, naturalWidth, naturalHeight, width: outW, height: outH, warnings }
}
