// @vitest-environment node
import { PDFDocument, PDFName, PDFString, StandardFonts } from '@cantoo/pdf-lib'
import { mkdirSync, writeFileSync } from 'node:fs'
import { editMetadata, readMetadata, stripMetadata } from './metadata'
import { PdfError } from './errors'
import { encryptedPdf } from './testutil'

const XMP =
  '<?xpacket begin="x"?><x:xmpmeta><dc:creator>SECRETXMPAUTHOR</dc:creator></x:xmpmeta><?xpacket end="w"?>'

async function richPdf(): Promise<Uint8Array> {
  const d = await PDFDocument.create({ updateMetadata: false })
  const f = await d.embedFont(StandardFonts.Helvetica)
  for (const t of ['First page text', 'Second page text'])
    d.addPage([300, 200]).drawText(t, { x: 20, y: 100, size: 12, font: f })
  const info = d.context.obj({})
  info.set(PDFName.of('Title'), PDFString.of('SECRETTITLE'))
  info.set(PDFName.of('Author'), PDFString.of('SECRETAUTHOR'))
  info.set(PDFName.of('Keywords'), PDFString.of('k1, k2'))
  info.set(PDFName.of('Producer'), PDFString.of('SECRETPRODUCER'))
  info.set(PDFName.of('CreationDate'), PDFString.of('D:20240102030405Z'))
  info.set(PDFName.of('MyCustomKey'), PDFString.of('SECRETCUSTOM'))
  d.context.trailerInfo.Info = d.context.register(info)
  const xmp = d.context.stream(XMP, { Type: 'Metadata', Subtype: 'XML' })
  d.catalog.set(PDFName.of('Metadata'), d.context.register(xmp))
  const pageXmp = d.context.stream('<x>SECRETPAGEXMP</x>', { Type: 'Metadata', Subtype: 'XML' })
  d.getPage(1).node.set(PDFName.of('Metadata'), d.context.register(pageXmp))
  d.catalog.set(
    PDFName.of('PieceInfo'),
    d.context.obj({ App: { Private: PDFString.of('SECRETPIECE') } }),
  )
  return d.save({ useObjectStreams: false })
}
const latin1 = (b: Uint8Array) => Buffer.from(b).toString('latin1')

describe('read', () => {
  it('shows what is in the file: fields, dates, custom keys, XMP, page-level extras', async () => {
    const m = await readMetadata(await richPdf())
    expect(m.fields).toEqual({
      Title: 'SECRETTITLE',
      Author: 'SECRETAUTHOR',
      Subject: '',
      Keywords: 'k1, k2',
      Creator: '',
      Producer: 'SECRETPRODUCER',
    })
    expect(m.creationDate).toBe('D:20240102030405Z')
    expect(m.custom).toEqual([{ key: 'MyCustomKey', value: 'SECRETCUSTOM' }])
    expect(m.hasInfo && m.hasXmp && m.hasPieceInfo).toBe(true)
    expect(m.xmpBytes).toBe(XMP.length)
    expect(m.pagesWithExtra).toEqual([2])
  })
  it('a PDF with no metadata reports nothing', async () => {
    const d = await PDFDocument.create({ updateMetadata: false })
    d.addPage()
    const m = await readMetadata(await d.save())
    expect(m.hasInfo).toBe(false)
    expect(m.hasXmp).toBe(false)
    expect(m.custom).toEqual([])
  })
})

describe('strip', () => {
  it('removes every listed item; no secret string survives anywhere in the output bytes; pages unchanged', async () => {
    const src = await richPdf()
    const r = await stripMetadata(src)
    const raw = latin1(r.bytes)
    for (const s of ['SECRET', 'k1, k2', '/Info', '/Metadata', '/PieceInfo'])
      expect(raw).not.toContain(s)
    expect(r.removed).toHaveLength(4)
    const m = await readMetadata(r.bytes)
    expect([m.hasInfo, m.hasXmp, m.hasPieceInfo, m.pagesWithExtra.length]).toEqual([
      false,
      false,
      false,
      0,
    ])
    const after = await PDFDocument.load(r.bytes)
    expect(after.getPageCount()).toBe(2)
    expect(after.getPage(0).getSize()).toEqual({ width: 300, height: 200 })
  })
  it('is idempotent and reports nothing removed on a clean file', async () => {
    const once = await stripMetadata(await richPdf())
    const twice = await stripMetadata(once.bytes)
    expect(twice.removed).toEqual([])
    expect((await readMetadata(twice.bytes)).hasInfo).toBe(false)
  })
})

describe('edit', () => {
  it('sets, clears and keeps fields; Unicode round trips; custom keys and dates are kept; XMP removal optional', async () => {
    const src = await richPdf()
    const out = await editMetadata(
      src,
      { Title: 'Новый заголовок 😀', Author: '', Subject: 'S' },
      { removeXmp: false },
    )
    const m = await readMetadata(out)
    expect(m.fields.Title).toBe('Новый заголовок 😀')
    expect(m.fields.Author).toBe('')
    expect(m.fields.Subject).toBe('S')
    expect(m.fields.Keywords).toBe('k1, k2')
    expect(m.creationDate).toBe('D:20240102030405Z')
    expect(m.custom).toHaveLength(1)
    expect(m.hasXmp).toBe(true)
    expect((await readMetadata(await editMetadata(out, {}, { removeXmp: true }))).hasXmp).toBe(
      false,
    )
    expect(latin1(out)).not.toContain('SECRETAUTHOR')
  })
  it('creates an Info dictionary when the file has none', async () => {
    const d = await PDFDocument.create({ updateMetadata: false })
    d.addPage()
    const out = await editMetadata(await d.save(), { Title: 'T' }, { removeXmp: false })
    expect((await readMetadata(out)).fields.Title).toBe('T')
  })
})

describe('invalid input', () => {
  it('rejects garbage, empty and encrypted files with a PdfError', async () => {
    for (const bad of [new Uint8Array(), Buffer.from('not a pdf'), await encryptedPdf()])
      await expect(readMetadata(bad)).rejects.toBeInstanceOf(PdfError)
    await expect(stripMetadata(Buffer.from('%PDF-1.4 garbage'))).rejects.toBeInstanceOf(PdfError)
  })
})

it('writes PDFs for scripts/verify_pdf_metadata_with_pypdf.py when OT_PDFMETA_DUMP is set', async () => {
  const dir = process.env.OT_PDFMETA_DUMP
  if (!dir) return
  mkdirSync(dir, { recursive: true })
  const src = await richPdf()
  writeFileSync(`${dir}/original.pdf`, src)
  writeFileSync(`${dir}/stripped.pdf`, (await stripMetadata(src)).bytes)
  writeFileSync(
    `${dir}/edited.pdf`,
    await editMetadata(src, { Title: 'Edited ✓', Author: '' }, { removeXmp: true }),
  )
})
