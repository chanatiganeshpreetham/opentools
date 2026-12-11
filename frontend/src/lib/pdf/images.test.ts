// @vitest-environment node
import { PDFDocument } from '@cantoo/pdf-lib'
import { PdfError } from './errors'
import { imagesToPdf } from './images'
import { imageSize, jpegOrientation, sniffImage } from './imageinfo'
import { zipFiles } from '../zip'
import { unzipSync } from 'fflate'
import { makePng, TINY_JPEG } from './testutil'
import { pngHeaderOnly } from '../image/testutil'

describe('image info', () => {
  it('sniffs formats by magic bytes', () => {
    expect(sniffImage(makePng(2, 2))).toBe('png')
    expect(sniffImage(TINY_JPEG)).toBe('jpeg')
    expect(sniffImage(new TextEncoder().encode('RIFFxxxxWEBPVP8 '))).toBe('webp')
    expect(sniffImage(new TextEncoder().encode('GIF89a......'))).toBe('gif')
    expect(sniffImage(new TextEncoder().encode('hello world!!'))).toBeNull()
    expect(sniffImage(new Uint8Array())).toBeNull()
  })
  it('reads PNG and JPEG dimensions from headers', () => {
    expect(imageSize(makePng(30, 20))).toEqual({ width: 30, height: 20 })
    expect(imageSize(TINY_JPEG)).toEqual({ width: 1, height: 1 })
  })
  it('rejects unreadable headers', () => {
    expect(() =>
      imageSize(new Uint8Array([0xff, 0xd8, 0xff, 0xd9, 0, 0, 0, 0, 0, 0, 0, 0])),
    ).toThrow(PdfError)
  })
  it('parses EXIF orientation (both byte orders) and defaults to 1', () => {
    const exif = (little: boolean, orient: number) => {
      const t = new Uint8Array(26)
      const v = new DataView(t.buffer)
      t.set(new TextEncoder().encode(little ? 'II' : 'MM'), 0)
      v.setUint16(2, 42, little)
      v.setUint32(4, 8, little)
      v.setUint16(8, 1, little) // one entry
      v.setUint16(10, 0x0112, little)
      v.setUint16(12, 3, little)
      v.setUint32(14, 1, little)
      v.setUint16(18, orient, little)
      const app1 = new Uint8Array(2 + 2 + 6 + t.length)
      const av = new DataView(app1.buffer)
      app1[0] = 0xff
      app1[1] = 0xe1
      av.setUint16(2, 2 + 6 + t.length)
      app1.set(new TextEncoder().encode('Exif\0\0'), 4)
      app1.set(t, 10)
      return Uint8Array.from([0xff, 0xd8, ...app1, 0xff, 0xda, 0, 0])
    }
    expect(jpegOrientation(exif(true, 6))).toBe(6)
    expect(jpegOrientation(exif(false, 3))).toBe(3)
    expect(jpegOrientation(exif(true, 9))).toBe(1)
    expect(jpegOrientation(TINY_JPEG)).toBe(1)
    expect(jpegOrientation(makePng(2, 2))).toBe(1)
  })
})

describe('imagesToPdf', () => {
  it('creates one page per image in order, matching aspect ratio', async () => {
    const out = await imagesToPdf([makePng(40, 20), makePng(20, 40), TINY_JPEG], 'match')
    const d = await PDFDocument.load(out)
    expect(d.getPageCount()).toBe(3)
    const [p0, p1] = d.getPages()
    expect(p0!.getWidth() / p0!.getHeight()).toBeCloseTo(2)
    expect(p1!.getWidth() / p1!.getHeight()).toBeCloseTo(0.5)
    expect(Math.max(p0!.getWidth(), p0!.getHeight())).toBeCloseTo(841.89)
  })
  it('A4 and Letter pick orientation from the image', async () => {
    const a4 = await PDFDocument.load(await imagesToPdf([makePng(40, 20), makePng(20, 40)], 'a4'))
    expect(a4.getPage(0).getWidth()).toBeCloseTo(841.89)
    expect(a4.getPage(1).getWidth()).toBeCloseTo(595.28)
    const letter = await PDFDocument.load(await imagesToPdf([makePng(20, 40)], 'letter'))
    expect([letter.getPage(0).getWidth(), letter.getPage(0).getHeight()]).toEqual([612, 792])
  })
  it('rejects empty input, WebP/GIF and corrupt images', async () => {
    await expect(imagesToPdf([], 'a4')).rejects.toBeInstanceOf(PdfError)
    await expect(
      imagesToPdf([new TextEncoder().encode('GIF89a......')], 'a4'),
    ).rejects.toMatchObject({ code: 'unsupported' })
    const broken = makePng(10, 10).slice(0, 40)
    await expect(imagesToPdf([broken], 'a4')).rejects.toMatchObject({ code: 'invalid' })
  })
  it('rejects images over the pixel limit before decoding', async () => {
    await expect(imagesToPdf([pngHeaderOnly(20000, 20000)], 'a4')).rejects.toMatchObject({
      code: 'too_large',
    })
  })
})

describe('zipFiles', () => {
  it('de-duplicates names that collide after sanitising', () => {
    const z = unzipSync(
      zipFiles([
        { name: '../x.pdf', bytes: new Uint8Array([1]) },
        { name: '../x.pdf', bytes: new Uint8Array([2]) },
      ]),
    )
    expect(Object.keys(z).sort()).toEqual(['.._x-2.pdf', '.._x.pdf'])
  })
  it('round-trips and de-duplicates names', () => {
    const z = zipFiles([
      { name: 'a.pdf', bytes: new Uint8Array([1]) },
      { name: 'a.pdf', bytes: new Uint8Array([2]) },
      { name: '../evil/x.pdf', bytes: new Uint8Array([3]) },
    ])
    const files = unzipSync(z)
    expect(Object.keys(files).sort()).toEqual(['.._evil_x.pdf', 'a-2.pdf', 'a.pdf'])
    expect([...files['a-2.pdf']!]).toEqual([2])
  })
})
