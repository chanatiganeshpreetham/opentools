import { PDFDocument, StandardFonts } from '@cantoo/pdf-lib'
import { expect, type Page } from '@playwright/test'
import { readFile } from 'node:fs/promises'

/** Watches a page for console errors and for any request that leaves our origin or carries a body. */
export function watch(page: Page, origin = process.env.E2E_BASE_URL ?? 'http://localhost:4181') {
  const errors: string[] = []
  const foreign: string[] = []
  const bodies: string[] = []
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text())
  })
  page.on('pageerror', (e) => errors.push(String(e)))
  page.on('request', (r) => {
    const u = r.url()
    if (!u.startsWith(origin) && !u.startsWith('blob:') && !u.startsWith('data:')) foreign.push(u)
    if (r.method() !== 'GET' && r.method() !== 'HEAD') bodies.push(`${r.method()} ${u}`)
    else if (r.postData()) bodies.push(`${r.method()} ${u} (has body)`)
  })
  return {
    expectClean() {
      expect(errors, 'console errors').toEqual([])
      expect(foreign, 'requests to other origins').toEqual([])
      expect(bodies, 'requests with a body (file content would be uploaded this way)').toEqual([])
    },
  }
}

export async function samplePdf(pages = 2, w = 612, h = 792): Promise<Buffer> {
  const doc = await PDFDocument.create()
  const font = await doc.embedFont(StandardFonts.Helvetica)
  for (let i = 0; i < pages; i++) {
    const p = doc.addPage([w, h])
    p.drawText(`Original page ${i + 1}`, { x: 72, y: h - 100, size: 24, font })
  }
  return Buffer.from(await doc.save())
}

export const pdfUpload = (name: string, buffer: Buffer) => ({
  name,
  mimeType: 'application/pdf',
  buffer,
})

export async function readDownload(path: string): Promise<Uint8Array> {
  return new Uint8Array(await readFile(path))
}

/** Text of every page of a PDF, as pdf.js sees it (an independent reader from the one that wrote the file). */
export async function pdfText(bytes: Uint8Array): Promise<string[]> {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true, verbosity: 0 })
  const doc = await task.promise
  const out: string[] = []
  for (let i = 1; i <= doc.numPages; i++) {
    const t = await (await doc.getPage(i)).getTextContent()
    out.push(t.items.map((x) => ('str' in x ? x.str : '')).join(' '))
  }
  await task.destroy()
  return out
}

/** Clicks the export button, then the result's Download button, and returns the decoded file. */
export async function exportAndRead(page: Page, exportName: string | RegExp): Promise<Uint8Array> {
  await page.getByRole('button', { name: exportName }).click()
  const btn = page.getByRole('button', { name: /^Download .*\.pdf/ })
  await btn.waitFor({ timeout: 30_000 })
  const [d] = await Promise.all([page.waitForEvent('download'), btn.click()])
  return readDownload(await d.path())
}

/** The last text item containing `needle` as pdf.js reads it: size in points (from the transform) and first fill colour operands of the page content. */
export async function textItemInfo(bytes: Uint8Array, pageNo: number, needle: string) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs')
  const task = pdfjs.getDocument({ data: bytes.slice(), useSystemFonts: true, verbosity: 0 })
  const doc = await task.promise
  const page = await doc.getPage(pageNo)
  const tc = await page.getTextContent()
  const it = (tc.items as { str: string; transform: number[] }[]).find(
    (x) => 'str' in x && x.str.includes(needle),
  )
  await task.destroy()
  return it ? { size: Math.hypot(it.transform[0]!, it.transform[1]!), str: it.str } : null
}
