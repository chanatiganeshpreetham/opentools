import { PDFArray, PDFName, PDFNumber, type PDFPage } from '@cantoo/pdf-lib'
import { resolveGeom, type PageGeom } from './pageGeometry'

function numbers(arr: PDFArray | undefined): number[] | null {
  if (!arr) return null
  const out: number[] = []
  for (let i = 0; i < arr.size(); i++) {
    const n = arr.lookupMaybe(i, PDFNumber)
    if (!n) return null
    out.push(n.asNumber())
  }
  return out
}

/** Geometry of a pdf-lib page (inherited MediaBox, CropBox, Rotate; UserUnit is page-level only). */
export function readPageGeom(page: PDFPage): PageGeom {
  const leaf = page.node
  const rot = leaf.Rotate()
  const uu = leaf.lookupMaybe(PDFName.of('UserUnit'), PDFNumber)
  return resolveGeom({
    mediaBox: numbers(leaf.MediaBox()),
    cropBox: numbers(leaf.CropBox()),
    rotate: rot ? rot.asNumber() : 0,
    userUnit: uu ? uu.asNumber() : 1,
  })
}
