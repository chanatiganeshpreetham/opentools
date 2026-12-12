import {
  PDFDict,
  PDFHexString,
  PDFName,
  PDFRef,
  PDFString,
  type PDFDocument,
} from '@cantoo/pdf-lib'
import { loadPdf } from './ops'

export const EDITABLE_FIELDS = [
  'Title',
  'Author',
  'Subject',
  'Keywords',
  'Creator',
  'Producer',
] as const
export type EditableField = (typeof EDITABLE_FIELDS)[number]
const DATE_FIELDS = ['CreationDate', 'ModDate'] as const
const KNOWN = new Set<string>([...EDITABLE_FIELDS, ...DATE_FIELDS, 'Trapped'])

export interface PdfMetadata {
  fields: Record<EditableField, string>
  creationDate: string
  modDate: string
  /** Info entries other than the standard ones, as readable text. */
  custom: { key: string; value: string }[]
  hasInfo: boolean
  hasXmp: boolean
  xmpBytes: number
  /** Pages (1-based) that carry their own /Metadata or /PieceInfo entry. */
  pagesWithExtra: number[]
  /** The catalog has /PieceInfo (application-private data). */
  hasPieceInfo: boolean
}

function textOf(v: unknown): string {
  if (v instanceof PDFString || v instanceof PDFHexString) return v.decodeText()
  if (v instanceof PDFName) return v.decodeText()
  return v === undefined ? '' : String(v)
}

function infoDict(doc: PDFDocument): PDFDict | undefined {
  const raw = doc.context.trailerInfo.Info
  if (!raw) return undefined
  const d = doc.context.lookup(raw)
  return d instanceof PDFDict ? d : undefined
}

function xmpLength(doc: PDFDocument): number {
  const m = doc.catalog.get(PDFName.of('Metadata'))
  if (!m) return 0
  const s = doc.context.lookup(m) as { getContents?: () => Uint8Array } | undefined
  return s?.getContents ? s.getContents().length : 0
}

export async function readMetadata(bytes: Uint8Array): Promise<PdfMetadata> {
  const doc = await loadPdf(bytes)
  const info = infoDict(doc)
  const get = (k: string) => textOf(info?.get(PDFName.of(k)))
  const fields = Object.fromEntries(EDITABLE_FIELDS.map((k) => [k, get(k)])) as Record<
    EditableField,
    string
  >
  const custom: { key: string; value: string }[] = []
  for (const [k, v] of info?.entries() ?? []) {
    const key = k.decodeText()
    if (!KNOWN.has(key)) custom.push({ key, value: textOf(doc.context.lookup(v)) })
  }
  const pagesWithExtra: number[] = []
  doc.getPages().forEach((p, i) => {
    if (p.node.has(PDFName.of('Metadata')) || p.node.has(PDFName.of('PieceInfo')))
      pagesWithExtra.push(i + 1)
  })
  return {
    fields,
    creationDate: get('CreationDate'),
    modDate: get('ModDate'),
    custom,
    hasInfo: info !== undefined,
    hasXmp: doc.catalog.has(PDFName.of('Metadata')),
    xmpBytes: xmpLength(doc),
    pagesWithExtra,
    hasPieceInfo: doc.catalog.has(PDFName.of('PieceInfo')),
  }
}

function removeEntry(doc: PDFDocument, dict: PDFDict, name: string): boolean {
  const key = PDFName.of(name)
  const v = dict.get(key)
  if (v === undefined) return false
  dict.delete(key)
  if (v instanceof PDFRef) doc.context.delete(v)
  return true
}

const SAVE = { useObjectStreams: false } as const

/**
 * Sets (non-empty string) or removes (empty string) the given Info fields. Fields not listed are left alone,
 * including dates and custom keys. When `removeXmp` is true the XMP packet is removed too, because otherwise
 * viewers that prefer XMP keep showing the old values.
 */
export async function editMetadata(
  bytes: Uint8Array,
  values: Partial<Record<EditableField, string>>,
  opts: { removeXmp: boolean },
): Promise<Uint8Array> {
  const doc = await loadPdf(bytes)
  let info = infoDict(doc)
  if (!info) {
    info = doc.context.obj({})
    doc.context.trailerInfo.Info = doc.context.register(info)
  }
  for (const [k, v] of Object.entries(values) as [EditableField, string][]) {
    if (v === '') removeEntry(doc, info, k)
    else info.set(PDFName.of(k), PDFHexString.fromText(v))
  }
  if (opts.removeXmp) removeEntry(doc, doc.catalog, 'Metadata')
  return doc.save(SAVE)
}

export interface StripResult {
  bytes: Uint8Array
  /** Plain-language list of what was removed (empty when the file had no metadata). */
  removed: string[]
}

/** Removes the whole Info dictionary, the document XMP packet, application-private /PieceInfo data and any page-level /Metadata. */
export async function stripMetadata(bytes: Uint8Array): Promise<StripResult> {
  const doc = await loadPdf(bytes)
  const removed: string[] = []
  const raw = doc.context.trailerInfo.Info
  if (raw) {
    const d = doc.context.lookup(raw)
    const n = d instanceof PDFDict ? d.keys().length : 0
    if (raw instanceof PDFRef) doc.context.delete(raw)
    doc.context.trailerInfo.Info = undefined
    removed.push(
      `Document information (${n} entries: title, author, dates, producer and any custom keys)`,
    )
  }
  if (removeEntry(doc, doc.catalog, 'Metadata')) removed.push('XMP metadata packet')
  if (removeEntry(doc, doc.catalog, 'PieceInfo'))
    removed.push('Application-private data (PieceInfo)')
  let pageExtras = 0
  for (const p of doc.getPages()) {
    if (removeEntry(doc, p.node, 'Metadata')) pageExtras++
    if (removeEntry(doc, p.node, 'PieceInfo')) pageExtras++
  }
  if (pageExtras) removed.push(`Page-level metadata entries (${pageExtras})`)
  return { bytes: await doc.save(SAVE), removed }
}
