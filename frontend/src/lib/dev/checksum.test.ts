// @vitest-environment node
import fx from './checksum.fixtures.json'
import { DevError } from './errors'
import { ALGORITHMS, digest, toHex } from './hash'
import { parseExpected, verifyBytes } from './checksum'

const fromHex = (h: string) => Uint8Array.from(h.match(/../g) ?? [], (x) => parseInt(x, 16))
const err = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  return ''
}

describe('digests against Python hashlib and the NIST long-message vectors', () => {
  it('every algorithm matches for sizes around the 64- and 128-byte block boundaries', async () => {
    for (const c of fx) {
      const data = 'hex' in c ? fromHex(c.hex as string) : new Uint8Array(1_000_000).fill(97)
      for (const a of ALGORITHMS)
        expect(
          toHex(await digest(a, data)),
          `${a} ${'hex' in c ? (c.hex as string).length / 2 : 'million a'}`,
        ).toBe((c as unknown as Record<string, string>)[a])
    }
  })
  it('RFC 6234 / FIPS 180 "abc" vectors', async () => {
    const abc = new TextEncoder().encode('abc')
    expect(toHex(await digest('SHA-1', abc))).toBe('a9993e364706816aba3e25717850c26c9cd0d89d')
    expect(toHex(await digest('SHA-256', abc))).toBe(
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad',
    )
  })
})

describe('parseExpected', () => {
  const h256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'
  it('accepts upper case, spaces, colons, prefixes, GNU and BSD formats', () => {
    for (const t of [
      h256,
      h256.toUpperCase(),
      `sha256:${h256}`,
      `SHA-256 = ${h256}`,
      `${h256}  file.bin`,
      `${h256} *file.bin`,
      `SHA256 (file.bin) = ${h256}`,
      h256.replace(/(..)/g, '$1:').slice(0, -1),
      `\n\n  ${h256}  \nsecond line`,
    ])
      expect(parseExpected(t).hex).toBe(h256)
    expect(parseExpected(`${h256}  my file.txt`).filename).toBe('my file.txt')
    expect(parseExpected(h256).algorithm).toBe('SHA-256')
  })
  it('refuses wrong lengths, non-hex, conflicting names and empty input', () => {
    expect(err(() => parseExpected(''))).toContain('Paste')
    expect(err(() => parseExpected('xyz'))).toContain('0-9')
    expect(err(() => parseExpected('abcd'))).toContain('4 hex digits')
    expect(err(() => parseExpected(`sha1:${h256}`))).toContain('fits SHA-256')
  })
})

describe('verifyBytes', () => {
  it('matches, mismatches (one digit off), flags SHA-1 as weak', async () => {
    const abc = new TextEncoder().encode('abc')
    const ok = await verifyBytes(
      abc,
      'BA7816BF8F01CFEA414140DE5DAE2223B00361A396177A9CB410FF61F20015AD',
    )
    expect(ok).toMatchObject({ match: true, weak: false, algorithm: 'SHA-256' })
    const bad = await verifyBytes(
      abc,
      'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ae',
    )
    expect(bad.match).toBe(false)
    expect(bad.actual.slice(0, -1)).toBe(bad.expected.slice(0, -1))
    expect(await verifyBytes(abc, 'a9993e364706816aba3e25717850c26c9cd0d89d')).toMatchObject({
      match: true,
      weak: true,
    })
    expect(
      (
        await verifyBytes(
          new Uint8Array(),
          'e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855',
        )
      ).match,
    ).toBe(true)
  })
})
