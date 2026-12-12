/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
// Shared generators for geometry-related tests (seeded, reproducible).
import { PDFDocument, PDFName, PDFNumber } from '@cantoo/pdf-lib'

/** Small seeded PRNG so a failure prints a reproducible seed. */
export function rng(seed: number) {
  let s = seed >>> 0
  return () => {
    s = (s + 0x6d2b79f5) >>> 0
    let t = s
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export interface Spec {
  media: number[]
  crop: number[] | null
  rotate: number | null
  userUnit: number | null
}

export function randomSpec(r: () => number): Spec {
  const ri = (a: number, b: number) => Math.round(a + r() * (b - a))
  const x0 = ri(-300, 300)
  const y0 = ri(-300, 300)
  const w = ri(80, 900)
  const h = ri(80, 900)
  let media = [x0, y0, x0 + w, y0 + h]
  if (r() < 0.15) media = [media[2]!, media[3]!, media[0]!, media[1]!] // reversed corners
  let crop: number[] | null = null
  const k = r()
  if (k < 0.55) {
    // inside
    const cx0 = x0 + ri(0, Math.floor(w / 2))
    const cy0 = y0 + ri(0, Math.floor(h / 2))
    crop = [
      cx0,
      cy0,
      cx0 + ri(20, Math.max(21, x0 + w - cx0)),
      cy0 + ri(20, Math.max(21, y0 + h - cy0)),
    ]
  } else if (k < 0.65)
    crop = [x0 - 50, y0 - 50, x0 + w + 50, y0 + h + 50] // larger
  else if (k < 0.75)
    crop = [x0 + w + 10, y0 + h + 10, x0 + w + 100, y0 + h + 100] // disjoint
  else if (k < 0.82) crop = [x0 + w / 2, y0 + h / 2, x0 + w + 80, y0 + h + 80] // partially outside
  const rots = [0, 90, 180, 270, -90, 450, 45, null, -270, 720]
  const uus = [null, 1, 0.5, 2, 10, 0, -1]
  return {
    media,
    crop,
    rotate: rots[ri(0, rots.length - 1)]!,
    userUnit: uus[ri(0, uus.length - 1)]!,
  }
}

export async function buildPdf(spec: Spec): Promise<Uint8Array> {
  const d = await PDFDocument.create()
  const p = d.addPage()
  const ctx = d.context
  p.node.set(PDFName.of('MediaBox'), ctx.obj(spec.media))
  if (spec.crop) p.node.set(PDFName.of('CropBox'), ctx.obj(spec.crop))
  else p.node.delete(PDFName.of('CropBox'))
  if (spec.rotate !== null) p.node.set(PDFName.of('Rotate'), PDFNumber.of(spec.rotate))
  if (spec.userUnit !== null) p.node.set(PDFName.of('UserUnit'), PDFNumber.of(spec.userUnit))
  return d.save()
}
