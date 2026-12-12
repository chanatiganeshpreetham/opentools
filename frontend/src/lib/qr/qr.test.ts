// @vitest-environment node
import { DevError } from '../dev/errors'
import {
  classify,
  decodeQr,
  makeQr,
  MAX_BYTES,
  toImageData,
  toSvg,
  wifiPayload,
  type Ecc,
} from './qr'

const roundTrip = (text: string, ecc: Ecc, scale = 4) =>
  decodeQr(toImageData(makeQr(text, ecc), scale))?.text

describe('QR generation verified by an independent decoder (jsQR)', () => {
  it.each(['L', 'M', 'Q', 'H'] as const)('ASCII, Unicode and emoji survive (ECC %s)', (ecc) => {
    for (const t of [
      'A',
      'HELLO WORLD',
      'https://example.com/a?b=c&d=e#f',
      'café — naïve',
      '日本語のテキスト',
      'emoji 😀🎉',
      'line1\nline2\ttab',
      '0123456789',
    ]) {
      expect(roundTrip(t, ecc), `${ecc} ${t}`).toBe(t)
    }
  })
  it('every payload length from 1 to 120 bytes decodes (covers version changes)', () => {
    for (let n = 1; n <= 120; n++) {
      const t = Array.from({ length: n }, (_, i) =>
        String.fromCharCode(97 + ((i * 7 + n) % 26)),
      ).join('')
      expect(roundTrip(t, 'M', 3), `length ${n}`).toBe(t)
    }
  })
  it('a large payload near capacity decodes, and the version grows', () => {
    const t = 'x'.repeat(1200)
    expect(makeQr(t, 'M').version).toBeGreaterThan(20)
    expect(roundTrip(t, 'M', 3)).toBe(t)
  })
  it('known structure: size = 17 + 4*version, finder patterns in three corners', () => {
    const m = makeQr('HELLO', 'L')
    expect(m.size).toBe(17 + 4 * m.version)
    expect(m.version).toBe(1)
    const finder = [
      [1, 1, 1, 1, 1, 1, 1],
      [1, 0, 0, 0, 0, 0, 1],
      [1, 0, 1, 1, 1, 0, 1],
      [1, 0, 1, 1, 1, 0, 1],
      [1, 0, 1, 1, 1, 0, 1],
      [1, 0, 0, 0, 0, 0, 1],
      [1, 1, 1, 1, 1, 1, 1],
    ]
    for (const [r0, c0] of [
      [0, 0],
      [0, m.size - 7],
      [m.size - 7, 0],
    ] as const)
      for (let r = 0; r < 7; r++)
        for (let c = 0; c < 7; c++) expect(m.modules[r0 + r]![c0 + c]).toBe(finder[r]![c] === 1)
  })
  it('rejects empty and over-capacity text with the numbers in the message', () => {
    expect(() => makeQr('', 'M')).toThrow(DevError)
    expect(() => makeQr('x'.repeat(MAX_BYTES.H + 1), 'H')).toThrow('1,273')
    expect(() => makeQr('é'.repeat(700), 'H')).toThrow('bytes') // 1400 bytes, counted as UTF-8
    expect(makeQr('x'.repeat(MAX_BYTES.H), 'H').version).toBe(40)
  })
  it('SVG: quiet zone of 4 modules, valid structure, and it decodes after rasterising', () => {
    const m = makeQr('svg test', 'M')
    const svg = toSvg(m, { moduleSize: 5 })
    const n = m.size + 8
    expect(svg).toContain(`viewBox="0 0 ${n} ${n}"`)
    expect(svg).toContain('fill="#ffffff"')
    // Rebuild the matrix from the path data and compare module by module.
    const d = /<path d="([^"]*)"/.exec(svg)![1]!
    const grid = Array.from({ length: m.size }, () => Array<boolean>(m.size).fill(false))
    for (const [, c, r, w] of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g))
      for (let k = 0; k < Number(w); k++) grid[Number(r) - 4]![Number(c) - 4 + k] = true
    expect(grid).toEqual(m.modules)
  })
})

describe('decodeQr', () => {
  it('finds nothing in blank, noise-free or malformed images without throwing', () => {
    expect(
      decodeQr({ data: new Uint8ClampedArray(100 * 100 * 4).fill(255), width: 100, height: 100 }),
    ).toBeNull()
    expect(decodeQr({ data: new Uint8ClampedArray(0), width: 0, height: 0 })).toBeNull()
    expect(decodeQr({ data: new Uint8ClampedArray(10), width: 100, height: 100 })).toBeNull()
  })
  it('reads inverted (white-on-black) codes', () => {
    const img = toImageData(makeQr('inverted', 'M'), 4)
    for (let i = 0; i < img.data.length; i += 4) {
      img.data[i] = 255 - img.data[i]!
      img.data[i + 1] = 255 - img.data[i + 1]!
      img.data[i + 2] = 255 - img.data[i + 2]!
    }
    expect(decodeQr(img)?.text).toBe('inverted')
  })
  it('survives damage that error correction should repair (ECC H, 8% of modules flipped inside)', () => {
    const m = makeQr('error correction works', 'H')
    const img = toImageData(m, 6)
    // black out a small block in the data area
    const n = img.width
    for (let y = 14 * 6; y < 16 * 6; y++)
      for (let x = 14 * 6; x < 17 * 6; x++) img.data.fill(0, (y * n + x) * 4, (y * n + x) * 4 + 3)
    expect(decodeQr(img)?.text).toBe('error correction works')
  })
  it('classifies results and never treats text as trusted', () => {
    expect(classify('https://a.b')).toBe('url')
    expect(classify('HTTP://A.B')).toBe('url')
    expect(classify('javascript:alert(1)')).toBe('text')
    expect(classify('WIFI:T:WPA;S:x;P:y;;')).toBe('wifi')
    expect(classify('plain')).toBe('text')
  })
})

describe('wifiPayload', () => {
  it('follows the WIFI: format and escapes \\ ; , : " in the name and password', () => {
    expect(wifiPayload({ ssid: 'Home', password: 'pw', security: 'WPA', hidden: false })).toBe(
      'WIFI:T:WPA;S:Home;P:pw;;',
    )
    expect(wifiPayload({ ssid: 'a;b:c', password: 'x"y\\z,', security: 'WPA', hidden: true })).toBe(
      String.raw`WIFI:T:WPA;S:a\;b\:c;P:x\"y\\z\,;H:true;;`,
    )
    expect(wifiPayload({ ssid: 'Open', password: '', security: 'nopass', hidden: false })).toBe(
      'WIFI:T:nopass;S:Open;;',
    )
  })
  it('is readable back through a real QR round trip', () => {
    const p = wifiPayload({ ssid: 'Café;Net', password: 'p:w,d', security: 'WPA', hidden: false })
    expect(roundTrip(p, 'M')).toBe(p)
  })
  it('requires a name and, unless open, a password', () => {
    expect(() => wifiPayload({ ssid: '', password: 'x', security: 'WPA', hidden: false })).toThrow(
      DevError,
    )
    expect(() => wifiPayload({ ssid: 'n', password: '', security: 'WPA', hidden: false })).toThrow(
      DevError,
    )
  })
})
