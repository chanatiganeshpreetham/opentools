// @vitest-environment node
import { centeredAspectRect, computeResize, downscaleSteps, validateCrop } from './dims'
import { ImageError } from './errors'
import { assertPixelBudget, headerSize } from './header'
import { EXT, MIME, outputName, uniqueNames } from './names'
import { bytes, cat, jpegWith, pngHeaderOnly, webpWith } from './testutil'

const code = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e instanceof ImageError ? e.code : 'other'
  }
  return 'none'
}
const src = { width: 400, height: 300 }

describe('computeResize', () => {
  it('exact with aspect ratio kept: one side given', () => {
    expect(computeResize(src, { mode: 'exact', width: 200, keepAspect: true })).toEqual({
      width: 200,
      height: 150,
    })
    expect(computeResize(src, { mode: 'exact', height: 150, keepAspect: true })).toEqual({
      width: 200,
      height: 150,
    })
  })
  it('exact with aspect kept and both given acts as a bounding box', () => {
    expect(
      computeResize(src, { mode: 'exact', width: 100, height: 100, keepAspect: true }),
    ).toEqual({ width: 100, height: 75 })
  })
  it('exact without aspect needs both and may distort', () => {
    expect(computeResize(src, { mode: 'exact', width: 50, height: 90, keepAspect: false })).toEqual(
      { width: 50, height: 90 },
    )
    expect(code(() => computeResize(src, { mode: 'exact', width: 50, keepAspect: false }))).toBe(
      'range',
    )
  })
  it('percent', () => {
    expect(computeResize(src, { mode: 'percent', percent: 50 })).toEqual({
      width: 200,
      height: 150,
    })
    expect(computeResize(src, { mode: 'percent', percent: 200 })).toEqual({
      width: 800,
      height: 600,
    })
  })
  it('never produces a zero side', () => {
    expect(computeResize({ width: 1000, height: 1 }, { mode: 'percent', percent: 1 })).toEqual({
      width: 10,
      height: 1,
    })
  })
  it('fit: bounding box, no upscaling by default', () => {
    expect(
      computeResize(src, { mode: 'fit', maxWidth: 200, maxHeight: 200, allowUpscale: false }),
    ).toEqual({ width: 200, height: 150 })
    expect(computeResize(src, { mode: 'fit', maxWidth: 1000, allowUpscale: false })).toEqual(src)
    expect(computeResize(src, { mode: 'fit', maxWidth: 800, allowUpscale: true })).toEqual({
      width: 800,
      height: 600,
    })
  })
  it.each([
    [{ mode: 'exact', keepAspect: true }],
    [{ mode: 'exact', width: 0, keepAspect: true }],
    [{ mode: 'exact', width: -5, keepAspect: true }],
    [{ mode: 'exact', width: 1.5, keepAspect: true }],
    [{ mode: 'exact', width: Infinity, keepAspect: true }],
    [{ mode: 'percent', percent: 0 }],
    [{ mode: 'percent', percent: -10 }],
    [{ mode: 'percent', percent: NaN }],
    [{ mode: 'fit', allowUpscale: false }],
  ] as const)('rejects %j', (spec) => {
    expect(code(() => computeResize(src, spec))).toBe('range')
  })
  it('refuses outputs over the pixel limit', () => {
    expect(code(() => computeResize(src, { mode: 'percent', percent: 100000 }))).toBe('too_large')
    expect(code(() => computeResize(src, { mode: 'exact', width: 40000, keepAspect: true }))).toBe(
      'too_large',
    )
  })
})

describe('validateCrop', () => {
  it('accepts rectangles inside the image, including the full image', () => {
    expect(validateCrop(src, { x: 0, y: 0, width: 400, height: 300 })).toBeTruthy()
    expect(validateCrop(src, { x: 399, y: 299, width: 1, height: 1 })).toBeTruthy()
  })
  it.each([
    { x: -1, y: 0, width: 10, height: 10 },
    { x: 0, y: 0, width: 0, height: 10 },
    { x: 395, y: 0, width: 10, height: 10 },
    { x: 0, y: 295, width: 10, height: 10 },
    { x: 0.5, y: 0, width: 10, height: 10 },
  ])('rejects %j', (r) => {
    expect(code(() => validateCrop(src, r))).toBe('range')
  })
})

describe('centeredAspectRect', () => {
  it('square from a landscape image is centred', () => {
    expect(centeredAspectRect(src, 1, 1)).toEqual({ x: 50, y: 0, width: 300, height: 300 })
  })
  it('16:9 from a portrait image uses the full width', () => {
    expect(centeredAspectRect({ width: 300, height: 400 }, 16, 9)).toEqual({
      x: 0,
      y: 115,
      width: 300,
      height: 169,
    })
  })
  it('stays inside tiny images', () => {
    const r = centeredAspectRect({ width: 1, height: 1 }, 16, 9)
    expect(r.width).toBe(1)
    expect(r.height).toBeGreaterThanOrEqual(1)
  })
  it('rejects invalid ratios', () =>
    expect(code(() => centeredAspectRect(src, 0, 1))).toBe('range'))
})

describe('downscaleSteps', () => {
  it('halves until close to the target, then lands on the target', () => {
    const s = downscaleSteps({ width: 4000, height: 3000 }, { width: 500, height: 375 })
    expect(s.at(-1)).toEqual({ width: 500, height: 375 })
    expect(s.length).toBeGreaterThan(1)
    for (let i = 1; i < s.length; i++) expect(s[i]!.width).toBeLessThanOrEqual(s[i - 1]!.width)
  })
  it('single step for upscale or small reductions', () => {
    expect(downscaleSteps(src, { width: 800, height: 600 })).toEqual([{ width: 800, height: 600 }])
    expect(downscaleSteps(src, { width: 300, height: 225 })).toEqual([{ width: 300, height: 225 }])
  })
})

describe('headerSize / assertPixelBudget', () => {
  it('reads PNG, JPEG, GIF and WebP (VP8X, VP8L) headers', () => {
    expect(headerSize(pngHeaderOnly(30, 20))).toEqual({ width: 30, height: 20 })
    expect(headerSize(jpegWith({}))).toEqual({ width: 1, height: 1 })
    const gif = cat(bytes('GIF89a'), new Uint8Array([7, 0, 5, 0]), new Uint8Array(10))
    expect(headerSize(gif)).toEqual({ width: 7, height: 5 })
    expect(headerSize(webpWith({}, 8, 6))).toEqual({ width: 8, height: 6 })
    const lossless = new Uint8Array(30)
    lossless.set(bytes('RIFF'), 0)
    lossless.set(bytes('WEBP'), 8)
    lossless.set(bytes('VP8L'), 12)
    lossless[20] = 0x2f
    new DataView(lossless.buffer).setUint32(21, (299 << 14) | 399, true) // 400x300
    expect(headerSize(lossless)).toEqual({ width: 400, height: 300 })
  })
  it('returns null for unknown data', () => {
    expect(headerSize(bytes('hello'))).toBeNull()
  })
  it('refuses images over the pixel budget before decoding', () => {
    expect(code(() => assertPixelBudget(pngHeaderOnly(20000, 20000), 'big.png'))).toBe('too_large')
    expect(code(() => assertPixelBudget(pngHeaderOnly(10000, 10000), 'ok.png'))).toBe('none') // exactly 100 MP
    expect(code(() => assertPixelBudget(pngHeaderOnly(0, 10), 'zero.png'))).toBe('invalid')
  })
})

describe('names', () => {
  it('builds safe output names', () => {
    expect(outputName('photo.final.JPG', '-small', EXT.jpeg!)).toBe('photo.final-small.jpg')
    expect(outputName('../../etc/passwd', '', 'png')).toBe('passwd.png')
    expect(outputName('C:\\dir\\a b.png', '-x', 'webp')).toBe('a b-x.webp')
    expect(outputName('', '', 'png')).toBe('image.png')
    expect(outputName('文档 ✓.png', '', 'png')).toBe('文档 ✓.png')
    expect(MIME.webp).toBe('image/webp')
  })
  it('makes batch names unique, ignoring case', () => {
    expect(uniqueNames(['a.jpg', 'A.jpg', 'a.jpg', 'b.png'])).toEqual([
      'a.jpg',
      'A-2.jpg',
      'a-3.jpg',
      'b.png',
    ])
  })
})
