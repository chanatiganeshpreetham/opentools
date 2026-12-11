// @vitest-environment node
import { PDFDocument } from '@cantoo/pdf-lib'
import { PdfError } from './errors'
import {
  deletePages,
  extractPages,
  getPageCount,
  loadPdf,
  mergePdfs,
  reorderPdf,
  rotatePdf,
  splitPdf,
} from './ops'
import { encryptedPdf, makePdf, rotations, widths } from './testutil'

const code = async (p: Promise<unknown>) => {
  try {
    await p
  } catch (e) {
    return e instanceof PdfError ? e.code : 'other'
  }
  return 'none'
}

describe('loadPdf', () => {
  it('rejects empty bytes', async () => expect(await code(loadPdf(new Uint8Array()))).toBe('empty'))
  it('rejects garbage', async () =>
    expect(await code(loadPdf(new TextEncoder().encode('not a pdf at all')))).toBe('invalid'))
  it('rejects a truncated PDF', async () => {
    const b = await makePdf(3)
    expect(await code(loadPdf(b.slice(0, Math.floor(b.length / 2))))).toBe('invalid')
  })
  it('rejects encrypted PDFs with a clear code', async () => {
    expect(await code(loadPdf(await encryptedPdf()))).toBe('encrypted')
  })
  it('reads page count', async () => expect(await getPageCount(await makePdf(4))).toBe(4))
})

describe('mergePdfs', () => {
  it('keeps total pages, input order and page order', async () => {
    const a = await makePdf(2, 100) // 100,110
    const b = await makePdf(3, 300) // 300,310,320
    expect(await widths(await mergePdfs([a, b]))).toEqual([100, 110, 300, 310, 320])
    expect(await widths(await mergePdfs([b, a]))).toEqual([300, 310, 320, 100, 110])
  })
  it('merges the same file with itself', async () => {
    const a = await makePdf(2)
    expect(await widths(await mergePdfs([a, a, a]))).toEqual([100, 110, 100, 110, 100, 110])
  })
  it('requires two files', async () =>
    expect(await code(mergePdfs([await makePdf(1)]))).toBe('range'))
  it('fails clearly if one input is bad', async () => {
    expect(await code(mergePdfs([await makePdf(1), new Uint8Array([1, 2, 3])]))).toBe('invalid')
  })
  it('output is a valid PDF that reloads', async () => {
    const out = await mergePdfs([await makePdf(1), await makePdf(1)])
    expect(new TextDecoder().decode(out.slice(0, 5))).toBe('%PDF-')
    expect((await PDFDocument.load(out)).getPageCount()).toBe(2)
  })
})

describe('splitPdf', () => {
  it('ranges: one file per comma part with exactly the requested pages', async () => {
    const parts = await splitPdf(await makePdf(6), 'ranges', '1-2,4,6-')
    expect(parts.map((p) => p.name)).toEqual([
      'part-1-pages-1-2.pdf',
      'part-2-pages-4.pdf',
      'part-3-pages-6.pdf',
    ])
    expect(await widths(parts[0]!.bytes)).toEqual([100, 110])
    expect(await widths(parts[1]!.bytes)).toEqual([130])
    expect(await widths(parts[2]!.bytes)).toEqual([150])
  })
  it('selected: single file, order as written', async () => {
    const parts = await splitPdf(await makePdf(5), 'selected', '4,2-3')
    expect(parts).toHaveLength(1)
    expect(await widths(parts[0]!.bytes)).toEqual([130, 110, 120])
  })
  it('each: one file per page, zero-padded names', async () => {
    const parts = await splitPdf(await makePdf(10), 'each')
    expect(parts).toHaveLength(10)
    expect(parts[0]!.name).toBe('page-01.pdf')
    expect(await widths(parts[9]!.bytes)).toEqual([190])
  })
  it('single-page PDF', async () => {
    expect(await splitPdf(await makePdf(1), 'each')).toHaveLength(1)
  })
  it('out of range is rejected', async () => {
    expect(await code(splitPdf(await makePdf(3), 'ranges', '2-9'))).toBe('range')
  })
})

describe('rotatePdf', () => {
  it('rotates all pages by default and keeps page count/order', async () => {
    const out = await rotatePdf(await makePdf(3), 90)
    expect(await rotations(out)).toEqual([90, 90, 90])
    expect(await widths(out)).toEqual([100, 110, 120])
  })
  it('rotates only selected pages', async () => {
    expect(await rotations(await rotatePdf(await makePdf(4), 180, '2,4'))).toEqual([0, 180, 0, 180])
  })
  it('adds to the existing rotation and wraps at 360', async () => {
    const once = await rotatePdf(await makePdf(1), 270)
    expect(await rotations(await rotatePdf(once, 180))).toEqual([90])
    expect(await rotations(await rotatePdf(once, 90))).toEqual([0])
  })
  it('rejects bad selection', async () => {
    expect(await code(rotatePdf(await makePdf(2), 90, '5'))).toBe('range')
  })
})

describe('reorderPdf', () => {
  it('applies the new order', async () => {
    expect(await widths(await reorderPdf(await makePdf(4), '4,3,2,1'))).toEqual([
      130, 120, 110, 100,
    ])
    expect(await widths(await reorderPdf(await makePdf(4), '2-3,1,4'))).toEqual([
      110, 120, 100, 130,
    ])
  })
  it('identity order is a no-op', async () => {
    expect(await widths(await reorderPdf(await makePdf(3), '1-3'))).toEqual([100, 110, 120])
  })
  it('rejects non-permutations', async () => {
    expect(await code(reorderPdf(await makePdf(3), '1,2'))).toBe('range')
    expect(await code(reorderPdf(await makePdf(3), '1,2,2'))).toBe('range')
  })
})

describe('deletePages', () => {
  it('removes exactly the requested pages', async () => {
    expect(await widths(await deletePages(await makePdf(5), '2,4'))).toEqual([100, 120, 140])
    expect(await widths(await deletePages(await makePdf(5), '1-2'))).toEqual([120, 130, 140])
    expect(await widths(await deletePages(await makePdf(3), '3'))).toEqual([100, 110])
  })
  it('ignores duplicates in the selection', async () => {
    expect(await widths(await deletePages(await makePdf(3), '2,2'))).toEqual([100, 120])
  })
  it('refuses to delete every page', async () => {
    expect(await code(deletePages(await makePdf(2), '1-2'))).toBe('range')
  })
})

describe('extractPages', () => {
  it('preserves page size and rotation when copying', async () => {
    const rotated = await rotatePdf(await makePdf(2), 90)
    const src = await loadPdf(rotated)
    const out = await extractPages(src, [1])
    expect(await rotations(out)).toEqual([90])
    expect(await widths(out)).toEqual([110])
  })
})
