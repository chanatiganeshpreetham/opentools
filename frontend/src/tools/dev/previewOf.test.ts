import { PREVIEW_CHARS, PREVIEW_THRESHOLD, previewOf } from './parts'

describe('previewOf (large outputs are previewed, not rendered whole)', () => {
  it('returns small values unchanged', () => {
    expect(previewOf('abc')).toEqual({ text: 'abc', truncated: false })
    const edge = 'x'.repeat(PREVIEW_THRESHOLD)
    expect(previewOf(edge).truncated).toBe(false)
  })
  it('truncates just above the threshold at a line break and keeps it a prefix', () => {
    const big = Array.from({ length: 40_000 }, (_, i) => `line ${i}`).join('\n')
    expect(big.length).toBeGreaterThan(PREVIEW_THRESHOLD)
    const p = previewOf(big)
    expect(p.truncated).toBe(true)
    expect(big.startsWith(p.text)).toBe(true)
    expect(p.text.length).toBeLessThanOrEqual(PREVIEW_CHARS)
    expect(big[p.text.length]).toBe('\n')
  })
  it('cuts a single huge line at the character limit', () => {
    const p = previewOf('y'.repeat(PREVIEW_THRESHOLD + 1))
    expect(p.text).toHaveLength(PREVIEW_CHARS)
  })
})
