import {
  degrees,
  PDFArray,
  PDFDict,
  PDFDocument,
  PDFName,
  PDFPage,
  PDFRef,
  PDFStream,
  type PDFObject,
} from '@cantoo/pdf-lib'
import { PdfError } from './errors'
import { loadPdf } from './ops'

/**
 * Visual PDF organiser: state model (a pure reducer), page-size reading and export.
 *
 * Nothing here touches the DOM, so the reducer is tested with plain Vitest and the export is checked
 * against pypdf (frontend/scripts/verify_organize_with_pypdf.py).
 */

/** Browser limits for this tool. File size and total size reuse LIMITS; the page cap is specific here. */
export const ORGANIZE_LIMITS = {
  /** Pages in the grid at once (sources plus duplicates plus blanks). */
  maxPages: 500,
  /** pdf.js keeps a parsed copy of every file, so the number of open files is capped. */
  maxFiles: 20,
} as const

export type Turn = 0 | 90 | 180 | 270

export interface PageItem {
  /** Unique, stable for the life of the item (duplicates get new ids). Used for React keys and selection. */
  id: string
  /** File the page comes from; '' for a blank page. */
  sourceFileId: string
  /** 0-based page index in that file; -1 for a blank page. */
  sourcePageIndex: number
  /** Extra clockwise rotation, added to the page's own /Rotate on export. */
  rotationDelta: Turn
  /** Size in points as displayed before rotationDelta (CropBox or MediaBox, source /Rotate applied). */
  width: number
  height: number
  blank?: boolean
}

export interface PageDims {
  width: number
  height: number
}

interface Snapshot {
  items: PageItem[]
  selected: ReadonlySet<string>
  anchor: string | null
  /** Description of the action that leaves (past) or was undone from (future) this snapshot. */
  label: string
}

export interface OrganizeNote {
  text: string
  /** True when the action changed the page list (so it can be undone). */
  undoable: boolean
  /** Counts up on every note so equal messages are announced again. */
  seq: number
}

export interface OrganizeState {
  items: PageItem[]
  selected: ReadonlySet<string>
  /** Where a shift-click range starts. */
  anchor: string | null
  nextId: number
  limit: number
  past: Snapshot[]
  future: Snapshot[]
  note: OrganizeNote | null
}

export type OrganizeAction =
  | { type: 'addFile'; fileId: string; pages: PageDims[] }
  | { type: 'removeFile'; fileId: string }
  | { type: 'select'; id: string; mode: 'toggle' | 'only' | 'range' }
  | { type: 'selectAll' }
  | { type: 'selectNone' }
  | { type: 'selectParity'; parity: 'odd' | 'even' }
  | { type: 'move'; ids: string[]; direction: -1 | 1 }
  /** Put the ids, as one block in their current order, at `index` among the pages that are not moving. */
  | { type: 'moveTo'; ids: string[]; index: number }
  | { type: 'rotate'; ids: string[]; turns: 90 | 180 | -90 }
  | { type: 'delete'; ids: string[] }
  | { type: 'duplicate'; ids: string[] }
  /** afterId null inserts at the very start. */
  | { type: 'insertBlank'; afterId: string | null }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset' }

const HISTORY_LIMIT = 200
/** A4 in points, used only when there is no neighbouring page to copy the size from. */
const A4: PageDims = { width: 595, height: 842 }

export function createOrganizeState(limit: number = ORGANIZE_LIMITS.maxPages): OrganizeState {
  return {
    items: [],
    selected: new Set(),
    anchor: null,
    nextId: 1,
    limit,
    past: [],
    future: [],
    note: null,
  }
}

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`
const pagesText = (n: number) => plural(n, 'page')

/** Size of the page as shown in the grid (after the extra rotation). */
export function effectiveSize(it: Pick<PageItem, 'width' | 'height' | 'rotationDelta'>): PageDims {
  return it.rotationDelta % 180 === 0
    ? { width: it.width, height: it.height }
    : { width: it.height, height: it.width }
}

export function summarize(items: readonly PageItem[]): {
  pages: number
  files: number
  blanks: number
} {
  const files = new Set<string>()
  let blanks = 0
  for (const it of items) {
    if (it.blank) blanks++
    else files.add(it.sourceFileId)
  }
  return { pages: items.length, files: files.size, blanks }
}

/** "12 pages from 2 files", "3 pages from 1 file (1 blank)". */
export function summaryText(items: readonly PageItem[]): string {
  const s = summarize(items)
  if (s.pages === 0) return 'No pages yet'
  const base =
    s.files === 0
      ? plural(s.pages, 'blank page')
      : `${pagesText(s.pages)} from ${plural(s.files, 'file')}`
  return s.blanks > 0 && s.files > 0 ? `${base} (${s.blanks} blank)` : base
}

function commit(
  s: OrganizeState,
  items: PageItem[],
  patch: { selected?: ReadonlySet<string>; anchor?: string | null; nextId?: number },
  label: string,
): OrganizeState {
  const snap: Snapshot = { items: s.items, selected: s.selected, anchor: s.anchor, label }
  return {
    ...s,
    items,
    selected: patch.selected ?? s.selected,
    anchor: patch.anchor === undefined ? s.anchor : patch.anchor,
    nextId: patch.nextId ?? s.nextId,
    past: [...s.past, snap].slice(-HISTORY_LIMIT),
    future: [],
    note: { text: label, undoable: true, seq: (s.note?.seq ?? 0) + 1 },
  }
}

function say(s: OrganizeState, text: string): OrganizeState {
  return { ...s, note: { text, undoable: false, seq: (s.note?.seq ?? 0) + 1 } }
}

function sameOrder(a: readonly PageItem[], b: readonly PageItem[]): boolean {
  return a.length === b.length && a.every((x, i) => x === b[i])
}

function present(s: OrganizeState, ids: readonly string[]): Set<string> {
  const have = new Set(s.items.map((i) => i.id))
  return new Set(ids.filter((id) => have.has(id)))
}

function snapshotOf(s: OrganizeState, label: string): Snapshot {
  return { items: s.items, selected: s.selected, anchor: s.anchor, label }
}

export function organizeReducer(s: OrganizeState, a: OrganizeAction): OrganizeState {
  switch (a.type) {
    case 'addFile': {
      if (a.pages.length === 0) return s
      if (s.items.length + a.pages.length > s.limit)
        return say(
          s,
          `Not added: the organiser holds at most ${s.limit} pages and this file has ${a.pages.length}.`,
        )
      let next = s.nextId
      const added: PageItem[] = a.pages.map((p, i) => ({
        id: `p${next++}`,
        sourceFileId: a.fileId,
        sourcePageIndex: i,
        rotationDelta: 0,
        width: p.width,
        height: p.height,
      }))
      return commit(s, [...s.items, ...added], { nextId: next }, `Added ${pagesText(added.length)}`)
    }
    case 'removeFile': {
      const gone = s.items.filter((i) => i.sourceFileId === a.fileId)
      if (gone.length === 0) return s
      const ids = new Set(gone.map((i) => i.id))
      return commit(
        s,
        s.items.filter((i) => !ids.has(i.id)),
        {
          selected: new Set([...s.selected].filter((id) => !ids.has(id))),
          anchor: s.anchor && ids.has(s.anchor) ? null : s.anchor,
        },
        `Removed the file and its ${pagesText(gone.length)}`,
      )
    }
    case 'select': {
      if (!s.items.some((i) => i.id === a.id)) return s
      if (a.mode === 'only') return { ...s, selected: new Set([a.id]), anchor: a.id }
      if (a.mode === 'toggle') {
        const sel = new Set(s.selected)
        if (!sel.delete(a.id)) sel.add(a.id)
        return { ...s, selected: sel, anchor: a.id }
      }
      const from = s.anchor ? s.items.findIndex((i) => i.id === s.anchor) : -1
      const to = s.items.findIndex((i) => i.id === a.id)
      if (from < 0) return { ...s, selected: new Set([a.id]), anchor: a.id }
      const [lo, hi] = from <= to ? [from, to] : [to, from]
      return { ...s, selected: new Set(s.items.slice(lo, hi + 1).map((i) => i.id)) }
    }
    case 'selectAll':
      return { ...s, selected: new Set(s.items.map((i) => i.id)), anchor: s.items[0]?.id ?? null }
    case 'selectNone':
      return { ...s, selected: new Set(), anchor: null }
    case 'selectParity': {
      const want = a.parity === 'odd' ? 0 : 1 // positions are 1-based: odd = indices 0, 2, 4...
      const ids = s.items.filter((_, i) => i % 2 === want).map((i) => i.id)
      return { ...s, selected: new Set(ids), anchor: ids[0] ?? null }
    }
    case 'move': {
      const ids = present(s, a.ids)
      if (ids.size === 0) return s
      const items = s.items.slice()
      let moved = false
      if (a.direction < 0) {
        for (let i = 1; i < items.length; i++) {
          const cur = items[i] as PageItem
          const prev = items[i - 1] as PageItem
          if (ids.has(cur.id) && !ids.has(prev.id)) {
            items[i - 1] = cur
            items[i] = prev
            moved = true
          }
        }
      } else {
        for (let i = items.length - 2; i >= 0; i--) {
          const cur = items[i] as PageItem
          const nxt = items[i + 1] as PageItem
          if (ids.has(cur.id) && !ids.has(nxt.id)) {
            items[i + 1] = cur
            items[i] = nxt
            moved = true
          }
        }
      }
      if (!moved) return say(s, a.direction < 0 ? 'Already at the start.' : 'Already at the end.')
      const pos = items.findIndex((i) => ids.has(i.id)) + 1
      const dir = a.direction < 0 ? 'earlier' : 'later'
      return commit(
        s,
        items,
        {},
        ids.size === 1
          ? `Moved page ${dir}, now at position ${pos} of ${items.length}`
          : `Moved ${pagesText(ids.size)} ${dir}`,
      )
    }
    case 'moveTo': {
      const ids = present(s, a.ids)
      if (ids.size === 0) return s
      const moving = s.items.filter((i) => ids.has(i.id))
      const rest = s.items.filter((i) => !ids.has(i.id))
      const at = Math.max(0, Math.min(a.index, rest.length))
      const items = [...rest.slice(0, at), ...moving, ...rest.slice(at)]
      if (sameOrder(items, s.items)) return say(s, 'Already there.')
      const pos = at + 1
      return commit(
        s,
        items,
        {},
        moving.length === 1
          ? `Moved page to position ${pos} of ${items.length}`
          : `Moved ${pagesText(moving.length)} to positions ${pos} to ${pos + moving.length - 1}`,
      )
    }
    case 'rotate': {
      const ids = present(s, a.ids)
      if (ids.size === 0) return s
      const items = s.items.map((i) =>
        ids.has(i.id)
          ? { ...i, rotationDelta: ((((i.rotationDelta + a.turns) % 360) + 360) % 360) as Turn }
          : i,
      )
      const how = a.turns === 90 ? 'right' : a.turns === -90 ? 'left' : 'by 180 degrees'
      return commit(s, items, {}, `Rotated ${pagesText(ids.size)} ${how}`)
    }
    case 'delete': {
      const ids = present(s, a.ids)
      if (ids.size === 0) return s
      return commit(
        s,
        s.items.filter((i) => !ids.has(i.id)),
        {
          selected: new Set([...s.selected].filter((id) => !ids.has(id))),
          anchor: s.anchor && ids.has(s.anchor) ? null : s.anchor,
        },
        `Deleted ${pagesText(ids.size)}`,
      )
    }
    case 'duplicate': {
      const ids = present(s, a.ids)
      if (ids.size === 0) return s
      if (s.items.length + ids.size > s.limit)
        return say(s, `Not duplicated: the organiser holds at most ${s.limit} pages.`)
      let next = s.nextId
      const items: PageItem[] = []
      const copies: string[] = []
      for (const it of s.items) {
        items.push(it)
        if (ids.has(it.id)) {
          const copy = { ...it, id: `p${next++}` }
          copies.push(copy.id)
          items.push(copy)
        }
      }
      return commit(
        s,
        items,
        { selected: new Set(copies), anchor: copies[copies.length - 1] ?? null, nextId: next },
        `Duplicated ${pagesText(ids.size)}`,
      )
    }
    case 'insertBlank': {
      if (s.items.length + 1 > s.limit)
        return say(s, `No blank page added: the organiser holds at most ${s.limit} pages.`)
      const at = a.afterId === null ? -1 : s.items.findIndex((i) => i.id === a.afterId)
      if (a.afterId !== null && at < 0) return s
      const neighbour = at >= 0 ? s.items[at] : s.items[0]
      const size = neighbour ? effectiveSize(neighbour) : A4
      const blank: PageItem = {
        id: `p${s.nextId}`,
        sourceFileId: '',
        sourcePageIndex: -1,
        rotationDelta: 0,
        width: size.width,
        height: size.height,
        blank: true,
      }
      const items = [...s.items.slice(0, at + 1), blank, ...s.items.slice(at + 1)]
      return commit(
        s,
        items,
        { selected: new Set([blank.id]), anchor: blank.id, nextId: s.nextId + 1 },
        `Inserted a blank page at position ${at + 2}`,
      )
    }
    case 'undo': {
      const prev = s.past[s.past.length - 1]
      if (!prev) return say(s, 'Nothing to undo.')
      return {
        ...s,
        items: prev.items,
        selected: prev.selected,
        anchor: prev.anchor,
        past: s.past.slice(0, -1),
        future: [snapshotOf(s, prev.label), ...s.future],
        note: { text: `Undid: ${prev.label}`, undoable: false, seq: (s.note?.seq ?? 0) + 1 },
      }
    }
    case 'redo': {
      const next = s.future[0]
      if (!next) return say(s, 'Nothing to redo.')
      return {
        ...s,
        items: next.items,
        selected: next.selected,
        anchor: next.anchor,
        past: [...s.past, snapshotOf(s, next.label)].slice(-HISTORY_LIMIT),
        future: s.future.slice(1),
        note: { text: `Redid: ${next.label}`, undoable: false, seq: (s.note?.seq ?? 0) + 1 },
      }
    }
    case 'reset':
      return createOrganizeState(s.limit)
  }
}

/**
 * Where a dragged block lands. `side` says whether the pointer is on the first or second half of the
 * target card. Returns the `index` for a `moveTo` action, or null when dropping on the block itself.
 */
export function dropIndex(
  items: readonly PageItem[],
  movingIds: ReadonlySet<string>,
  targetId: string,
  side: 'before' | 'after',
): number | null {
  if (movingIds.has(targetId)) return null
  const rest = items.filter((i) => !movingIds.has(i.id))
  const at = rest.findIndex((i) => i.id === targetId)
  if (at < 0) return null
  return side === 'before' ? at : at + 1
}

/** Ids acted on by a per-page command: the whole selection when the page is in it, else just the page. */
export function targetsFor(s: OrganizeState, id: string): string[] {
  return s.selected.has(id) ? s.items.filter((i) => s.selected.has(i.id)).map((i) => i.id) : [id]
}

// ---------------------------------------------------------------------------------------------
// Reading and exporting
// ---------------------------------------------------------------------------------------------

const norm = (a: number): number => ((Math.round(a) % 360) + 360) % 360

/** Size of every page as a viewer shows it (CropBox if present, else MediaBox; /Rotate applied). */
export async function readPageDims(bytes: Uint8Array): Promise<PageDims[]> {
  const doc = await loadPdf(bytes)
  return doc.getPages().map((p) => {
    const box = p.getCropBox()
    const swap = norm(p.getRotation().angle) % 180 === 90
    return swap
      ? { width: box.height, height: box.width }
      : { width: box.width, height: box.height }
  })
}

export interface OrganizeSource {
  id: string
  bytes: Uint8Array
}

function isPageDict(o: PDFObject | undefined): o is PDFDict {
  return (
    o instanceof PDFDict &&
    o.get(PDFName.of('Type')) === PDFName.of('Page') &&
    !(o instanceof PDFStream)
  )
}

/**
 * Remove links that jump to another page of the same document. pdf-lib copies the target page of such a
 * link into the new file as a hidden page that is not in the page tree, so deleted pages would stay inside the
 * output; and after re-ordering the link would point at the wrong place anyway. Links to websites stay.
 */
function dropInternalLinks(doc: PDFDocument): number {
  let dropped = 0
  const SUBTYPE = PDFName.of('Subtype')
  for (const page of doc.getPages()) {
    const annots = page.node.lookupMaybe(PDFName.of('Annots'), PDFArray)
    if (!annots) continue
    const keep: PDFObject[] = []
    for (let i = 0; i < annots.size(); i++) {
      const ref = annots.get(i)
      const annot = annots.lookupMaybe(i, PDFDict)
      let internal = false
      if (annot && annot.get(SUBTYPE) === PDFName.of('Link')) {
        if (annot.has(PDFName.of('Dest'))) internal = true
        const action = annot.lookupMaybe(PDFName.of('A'), PDFDict)
        if (action && action.get(PDFName.of('S')) === PDFName.of('GoTo')) internal = true
      }
      if (internal) dropped++
      else if (ref) keep.push(ref)
    }
    if (keep.length !== annots.size()) {
      if (keep.length === 0) page.node.delete(PDFName.of('Annots'))
      else page.node.set(PDFName.of('Annots'), doc.context.obj(keep))
    }
  }
  return dropped
}

/**
 * Delete every object that cannot be reached from the document root, and never follow a reference into a
 * page that is not in the page tree. Without this, copying one page that belongs to a form field with
 * widgets on other pages (or has a link to another page) carries those other pages' content along.
 * Returns the number of objects removed.
 */
function sweepUnreachable(doc: PDFDocument): number {
  const ctx = doc.context
  const inTree = new Set(doc.getPages().map((p) => p.ref.tag))
  const seen = new Set<string>()
  const stack: PDFObject[] = []
  const { Root, Info, Encrypt } = ctx.trailerInfo
  for (const r of [Root, Info, Encrypt]) if (r) stack.push(r)
  while (stack.length > 0) {
    const obj = stack.pop() as PDFObject
    if (obj instanceof PDFRef) {
      if (seen.has(obj.tag)) continue
      const target = ctx.lookup(obj)
      if (isPageDict(target) && !inTree.has(obj.tag)) continue // a stray page: treated as missing
      seen.add(obj.tag)
      if (target) stack.push(target)
    } else if (obj instanceof PDFStream) {
      for (const [, v] of obj.dict.entries()) stack.push(v)
    } else if (obj instanceof PDFDict) {
      for (const [, v] of obj.entries()) stack.push(v)
    } else if (obj instanceof PDFArray) {
      for (let i = 0; i < obj.size(); i++) stack.push(obj.get(i))
    }
  }
  let removed = 0
  for (const [ref] of ctx.enumerateIndirectObjects()) {
    if (!seen.has(ref.tag)) {
      ctx.delete(ref)
      removed++
    }
  }
  return removed
}

/**
 * Build the organised PDF. Pages are copied with pdf-lib `copyPages` (content, fonts and images are kept as
 * they are, nothing is rasterised); the extra rotation is added to the page's own /Rotate; a blank page is
 * an empty page of the recorded size.
 */
export async function exportOrganized(
  files: readonly OrganizeSource[],
  items: readonly PageItem[],
): Promise<Uint8Array> {
  if (items.length === 0) throw new PdfError('range', 'There are no pages to save.')
  if (items.length > ORGANIZE_LIMITS.maxPages)
    throw new PdfError('too_large', `At most ${ORGANIZE_LIMITS.maxPages} pages can be saved.`)
  const bytesOf = new Map(files.map((f) => [f.id, f.bytes]))
  const needed = [...new Set(items.filter((i) => !i.blank).map((i) => i.sourceFileId))]
  const sources = new Map<string, PDFDocument>()
  for (const id of needed) {
    const bytes = bytesOf.get(id)
    if (!bytes)
      throw new PdfError('invalid', 'A source file is missing. Start over and add it again.')
    sources.set(id, await loadPdf(bytes))
  }
  const out = await PDFDocument.create()
  // One copyPages call per file, so fonts and images shared by several pages are copied once.
  const copied = new Map<string, PDFPage[]>()
  const cursor = new Map<string, number>()
  for (const id of needed) {
    const src = sources.get(id) as PDFDocument
    const indices = items
      .filter((i) => !i.blank && i.sourceFileId === id)
      .map((i) => i.sourcePageIndex)
    for (const ix of indices)
      if (!Number.isInteger(ix) || ix < 0 || ix >= src.getPageCount())
        throw new PdfError('invalid', 'A page number is out of range. Start over and try again.')
    copied.set(id, await out.copyPages(src, indices))
    cursor.set(id, 0)
  }
  for (const it of items) {
    let page: PDFPage
    if (it.blank) {
      page = out.addPage([it.width, it.height])
    } else {
      const k = cursor.get(it.sourceFileId) as number
      cursor.set(it.sourceFileId, k + 1)
      const src = (copied.get(it.sourceFileId) as PDFPage[])[k] as PDFPage
      page = out.addPage(src)
    }
    if (it.rotationDelta !== 0)
      page.setRotation(degrees(norm(page.getRotation().angle + it.rotationDelta)))
  }
  dropInternalLinks(out)
  sweepUnreachable(out)
  return out.save()
}
