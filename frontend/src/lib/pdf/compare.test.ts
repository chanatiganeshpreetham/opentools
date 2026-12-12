// @vitest-environment node
import fx from './compare.fixtures.json'
import { comparePages, flatten } from './compare'
import type { PageText } from './extractText'

const pages = (lines: string[], nums: number[]): PageText[] => {
  const out = new Map<number, string[]>()
  lines.forEach((l, i) => out.set(nums[i] as number, [...(out.get(nums[i] as number) ?? []), l]))
  return [...out.entries()].map(([page, ls]) => ({ page, text: ls.join('\n') }))
}
const P = (...t: string[]): PageText[] => t.map((text, i) => ({ page: i + 1, text }))
const strict = { ignoreWhitespace: false, ignoreCase: false }

describe('PDF text comparison (oracle: Python dynamic-programming LCS length)', () => {
  it('120 random pairs: unchanged = LCS, and both sides are reconstructed exactly', () => {
    expect(fx.lcs).toHaveLength(120)
    for (const c of fx.lcs) {
      const r = comparePages(pages(c.a, c.pagesA), pages(c.b, c.pagesB), strict)
      expect(r.unchanged, JSON.stringify(c)).toBe(c.lcs)
      expect(r.removed).toBe(c.a.length - c.lcs)
      expect(r.added).toBe(c.b.length - c.lcs)
      expect(r.lines.filter((l) => l.type !== 'add').map((l) => l.text)).toEqual(c.a)
      expect(r.lines.filter((l) => l.type !== 'del').map((l) => l.text)).toEqual(c.b)
      // page numbers follow the lines
      expect(r.lines.filter((l) => l.type !== 'add').map((l) => l.pageA)).toEqual(c.pagesA)
      expect(r.lines.filter((l) => l.type !== 'del').map((l) => l.pageB)).toEqual(c.pagesB)
    }
  })
})

describe('behaviour', () => {
  it('identical text', () => {
    const r = comparePages(P('One\nTwo', 'Three'), P('One\nTwo', 'Three'))
    expect(r).toMatchObject({
      identical: true,
      added: 0,
      removed: 0,
      unchanged: 3,
      layoutOnly: false,
    })
    expect(r.warnings.join(' ')).toContain('Images')
  })
  it('reports a changed line with its pages on both sides', () => {
    const r = comparePages(P('Total: 10', 'Sign here'), P('Intro', 'Total: 12', 'Sign here'))
    expect(r.removed).toBe(1)
    expect(r.added).toBe(2)
    expect(r.changedPagesA).toEqual([1])
    expect(r.changedPagesB).toEqual([1, 2])
    expect(r.lines.find((l) => l.type === 'del')).toMatchObject({ text: 'Total: 10', pageA: 1 })
    expect(r.lines.find((l) => l.text === 'Total: 12')).toMatchObject({ type: 'add', pageB: 2 })
  })
  it('moving text between pages shows as a change on the right pages', () => {
    const r = comparePages(P('A\nB', 'C'), P('A', 'B\nC'))
    expect(r.unchanged).toBe(3)
    expect(r.lines.find((l) => l.text === 'B')).toMatchObject({ type: 'equal', pageA: 1, pageB: 2 })
  })
  it('whitespace and case options', () => {
    expect(comparePages(P('a   b'), P('a b')).identical).toBe(true)
    expect(comparePages(P('a   b'), P('a b'), strict).identical).toBe(false)
    expect(comparePages(P('Hello'), P('hello')).identical).toBe(false)
    expect(
      comparePages(P('Hello'), P('hello'), { ignoreWhitespace: true, ignoreCase: true }).identical,
    ).toBe(true)
  })
  it('rewrapped text is flagged as layout only', () => {
    const r = comparePages(P('The quick brown\nfox jumps'), P('The quick\nbrown fox jumps'))
    expect(r.identical).toBe(false)
    expect(r.layoutOnly).toBe(true)
    expect(r.warnings.join(' ')).toContain('wrapped')
    const real = comparePages(P('The quick brown fox'), P('The slow brown fox'))
    expect(real.layoutOnly).toBe(false)
  })
  it('blank lines are ignored; empty and scanned PDFs get a warning, not a false match', () => {
    expect(flatten(P('a\n\n  \nb')).text).toBe('a\nb')
    const scanned = comparePages(P('', ''), P('', ''))
    expect(scanned.identical).toBe(true)
    expect(scanned.warnings.join(' ')).toContain('no OCR')
    const oneScanned = comparePages(P('Text here'), P(''))
    expect(oneScanned.removed).toBe(1)
    expect(oneScanned.warnings.join(' ')).toContain('second PDF has no selectable text')
    expect(comparePages([], []).identical).toBe(true)
  })
  it('warns about different page counts', () => {
    expect(comparePages(P('a'), P('a', 'b')).warnings.join(' ')).toContain('page counts (1 and 2)')
  })
  it('handles Windows line endings and Unicode', () => {
    const r = comparePages(P('café\r\n日本語'), P('café\n日本語'))
    expect(r.identical).toBe(true)
  })
})
