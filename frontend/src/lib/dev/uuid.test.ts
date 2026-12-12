// @vitest-environment node
import { DevError } from './errors'
import { digest, hashAll, toHex, utf8Bytes } from './hash'
import { generateUuids, uuidV4, uuidV7 } from './uuid'

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const V7 = /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

describe('uuid', () => {
  it('v4 has the right version/variant bits for any random input', () => {
    expect(uuidV4(() => new Uint8Array(16))).toBe('00000000-0000-4000-8000-000000000000')
    expect(uuidV4(() => new Uint8Array(16).fill(255))).toBe('ffffffff-ffff-4fff-bfff-ffffffffffff')
    for (let i = 0; i < 200; i++) expect(uuidV4()).toMatch(V4)
  })
  it('v7 encodes the timestamp in the first 48 bits and sorts by time', () => {
    const z = () => new Uint8Array(16)
    expect(uuidV7(0x0123456789ab, z)).toBe('01234567-89ab-7000-8000-000000000000')
    const a = uuidV7(1_700_000_000_000, z)
    const b = uuidV7(1_700_000_000_001, z)
    expect(a < b).toBe(true)
    for (let i = 0; i < 100; i++) expect(uuidV7()).toMatch(V7)
  })
  it('does not mutate the random buffer it is given', () => {
    const buf = new Uint8Array(16).fill(7)
    uuidV4(() => buf)
    expect(Array.from(buf)).toEqual(new Array(16).fill(7))
  })
  it('generates unique values and applies formatting', () => {
    const list = generateUuids({ version: 4, count: 1000 })
    expect(new Set(list).size).toBe(1000)
    expect(generateUuids({ version: 4, count: 1, uppercase: true })[0]).toMatch(/^[0-9A-F-]{36}$/)
    expect(generateUuids({ version: 7, count: 1, hyphens: false })[0]).toMatch(/^[0-9a-f]{32}$/)
  })
  it.each([0, -1, 1001, 1.5, NaN])('rejects count %s', (count) => {
    expect(() => generateUuids({ version: 4, count })).toThrow(DevError)
  })
})

describe('hash (Web Crypto)', () => {
  it('matches published test vectors', async () => {
    const h = await hashAll(utf8Bytes('abc'))
    expect(h['SHA-256']).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad')
    expect(h['SHA-1']).toBe('a9993e364706816aba3e25717850c26c9cd0d89d')
    expect(h['SHA-384'].startsWith('cb00753f45a35e8b')).toBe(true)
    expect(h['SHA-512'].startsWith('ddaf35a193617aba')).toBe(true)
  })
  it('hashes the empty input', async () => {
    expect((await hashAll(new Uint8Array()))['SHA-256']).toBe(
      'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
    )
  })
  it('hashes text as UTF-8 and is deterministic; composed and decomposed forms differ', async () => {
    const composed = (await hashAll(utf8Bytes('é')))['SHA-256']
    expect(composed).toBe((await hashAll(utf8Bytes('é')))['SHA-256'])
    expect(composed).not.toBe((await hashAll(utf8Bytes('é')))['SHA-256'])
    expect(composed).toHaveLength(64)
  })
  it('hashes a 20 MB buffer', async () => {
    const big = new Uint8Array(20 * 1024 * 1024).fill(97)
    expect(await digest('SHA-256', big)).toHaveLength(32)
  })
  it('toHex can uppercase', () => {
    expect(toHex(new Uint8Array([255, 1]), true)).toBe('FF01')
  })
})

describe('uuid v7 monotonicity (RFC 9562 section 6.2, method 1)', () => {
  const strictlyIncreasing = (l: string[]) => l.every((x, i) => i === 0 || (l[i - 1] as string) < x)
  it('10,000 values from one batch at real time are strictly increasing, with correct bits', () => {
    const list = generateUuids({ version: 7, count: 1000 }).concat(
      ...Array.from({ length: 9 }, () => generateUuids({ version: 7, count: 1000 })),
    )
    expect(list).toHaveLength(10_000)
    expect(strictlyIncreasing(list)).toBe(true)
    for (const u of list) {
      expect(u).toMatch(V7)
      expect(u[14]).toBe('7') // version nibble
      expect('89ab').toContain(u[19] as string) // variant 10xx
    }
  })
  it('10,000 values in ONE frozen millisecond stay ordered (counter overflow advances the timestamp)', () => {
    const state = { ms: -1, counter: 0 }
    const list = Array.from({ length: 10_000 }, () => uuidV7(1_700_000_000_000, undefined, state))
    expect(new Set(list).size).toBe(10_000)
    expect(strictlyIncreasing(list)).toBe(true)
  })
  it('a clock that moves backwards never produces a smaller value', () => {
    const state = { ms: -1, counter: 0 }
    const a = uuidV7(2_000, undefined, state)
    const b = uuidV7(1_000, undefined, state)
    expect(a < b).toBe(true)
  })
  it('timestamp field decodes to the given millisecond and the counter increments by one', () => {
    const z = () => new Uint8Array(16)
    const state = { ms: -1, counter: 0 }
    const a = uuidV7(0x0123456789ab, z, state)
    const b = uuidV7(0x0123456789ab, z, state)
    expect(a.slice(0, 13)).toBe('01234567-89ab')
    expect(a.slice(14, 18)).toBe('7000')
    expect(b.slice(14, 18)).toBe('7001')
  })
})
