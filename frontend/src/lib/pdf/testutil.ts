// @vitest-environment node
import { PDFDocument } from '@cantoo/pdf-lib'
import { deflateSync, crc32 } from 'node:zlib'

/** PDF whose page i has width 100+i*10 and height 200, so order and identity are checkable. */
export async function makePdf(pages: number, widthBase = 100): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  for (let i = 0; i < pages; i++) d.addPage([widthBase + i * 10, 200])
  return d.save()
}

export async function widths(bytes: Uint8Array): Promise<number[]> {
  const d = await PDFDocument.load(bytes)
  return d.getPages().map((p) => Math.round(p.getWidth()))
}

export async function rotations(bytes: Uint8Array): Promise<number[]> {
  const d = await PDFDocument.load(bytes)
  return d.getPages().map((p) => p.getRotation().angle)
}

export async function encryptedPdf(): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  d.addPage([100, 100])
  d.encrypt({ userPassword: 'secret', ownerPassword: 'owner' })
  return d.save()
}

function chunk(type: string, data: Uint8Array): Uint8Array {
  const out = new Uint8Array(12 + data.length)
  const v = new DataView(out.buffer)
  v.setUint32(0, data.length)
  out.set(new TextEncoder().encode(type), 4)
  out.set(data, 8)
  v.setUint32(8 + data.length, crc32(out.subarray(4, 8 + data.length)))
  return out
}

/** Valid RGB PNG of the given size (solid colour). */
export function makePng(width: number, height: number): Uint8Array {
  const ihdr = new Uint8Array(13)
  const v = new DataView(ihdr.buffer)
  v.setUint32(0, width)
  v.setUint32(4, height)
  ihdr[8] = 8
  ihdr[9] = 2
  const row = new Uint8Array(1 + width * 3).fill(200)
  row[0] = 0
  const raw = new Uint8Array(row.length * height)
  for (let y = 0; y < height; y++) raw.set(row, y * row.length)
  const parts = [
    new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw)),
    chunk('IEND', new Uint8Array()),
  ]
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let o = 0
  for (const p of parts) {
    out.set(p, o)
    o += p.length
  }
  return out
}

/** Minimal 1x1 baseline JPEG. */
const TINY_JPEG_BODY = Uint8Array.from(
  Buffer.from(
    '/9j/4AAQSkZJRgABAQEASABIAAD/2wBDAP//////////////////////////////////////////////////////////////////////////////////////wgALCAABAAEBAREA/8QAFBABAAAAAAAAAAAAAAAAAAAAAP/aAAgBAQABPxA=',
    'base64',
  ),
)

/** The body above ends inside the scan; a complete file needs the End-Of-Image marker. */
export const TINY_JPEG = Uint8Array.from([...TINY_JPEG_BODY, 0xff, 0xd9])
