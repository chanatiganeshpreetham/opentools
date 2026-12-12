// @vitest-environment node
import { DevError } from './errors'
import {
  diffLines,
  diffStats,
  splitLines,
  unifiedDiff,
  wordSegments,
  MAX_DIFF_CHANGES,
} from './diff'

const rebuild = (ops: ReturnType<typeof diffLines>) => ({
  a: ops.filter((o) => o.type !== 'add').map((o) => o.text),
  b: ops.filter((o) => o.type !== 'del').map((o) => o.text),
})

describe('splitLines', () => {
  it('handles CRLF, CR, trailing newline and empty text', () => {
    expect(splitLines('a\r\nb\rc\nd\n')).toEqual(['a', 'b', 'c', 'd'])
    expect(splitLines('')).toEqual([])
    expect(splitLines('\n')).toEqual([''])
    expect(splitLines('a\n\nb')).toEqual(['a', '', 'b'])
  })
})

describe('diffLines', () => {
  it('reports identical texts as all equal', () => {
    const ops = diffLines('a\nb', 'a\nb')
    expect(ops.every((o) => o.type === 'equal')).toBe(true)
    expect(diffStats(ops)).toEqual({ added: 0, removed: 0, unchanged: 2 })
  })
  it('finds additions, removals and replacements with line numbers', () => {
    const ops = diffLines('a\nb\nc\nd', 'a\nc\nx\nd')
    expect(ops.map((o) => `${o.type[0]}:${o.text}`)).toEqual(['e:a', 'd:b', 'e:c', 'a:x', 'e:d'])
    expect(ops[1]).toMatchObject({ a: 2 })
    expect(ops[3]).toMatchObject({ b: 3 })
  })
  it('handles empty sides', () => {
    expect(diffStats(diffLines('', 'a\nb'))).toEqual({ added: 2, removed: 0, unchanged: 0 })
    expect(diffStats(diffLines('a\nb', ''))).toEqual({ added: 0, removed: 2, unchanged: 0 })
    expect(diffLines('', '')).toEqual([])
  })
  it('ignores whitespace and case on request but shows original text', () => {
    expect(
      diffStats(
        diffLines('Hello   World', 'hello world', { ignoreWhitespace: true, ignoreCase: true }),
      ).added,
    ).toBe(0)
    expect(diffStats(diffLines('a  b', 'a b')).added).toBe(1)
    const ops = diffLines('A\nb', 'a\nb', { ignoreCase: true })
    expect(ops[0]?.text).toBe('A')
  })
  it('distinguishes Unicode lines', () => {
    expect(diffStats(diffLines('日本\n😀', '日本\n😁'))).toMatchObject({
      added: 1,
      removed: 1,
      unchanged: 1,
    })
  })
  it('reconstructs both inputs for random edits (property test)', () => {
    let seed = 12345
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
    for (let t = 0; t < 200; t++) {
      const a = Array.from({ length: Math.floor(rnd() * 30) }, () => String(Math.floor(rnd() * 6)))
      const b = a.filter(() => rnd() > 0.2)
      for (let k = 0; k < rnd() * 6; k++)
        b.splice(Math.floor(rnd() * (b.length + 1)), 0, String(Math.floor(rnd() * 9)))
      const ops = diffLines(a.join('\n'), b.join('\n'))
      expect(rebuild(ops)).toEqual({ a, b })
    }
  })
  it('produces a minimal script for a classic example', () => {
    const ops = diffLines('A\nB\nC\nA\nB\nB\nA', 'C\nB\nA\nB\nA\nC')
    expect(ops.filter((o) => o.type !== 'equal')).toHaveLength(5) // Myers paper: D = 5
  })
  it('handles a long file with a few edits quickly', () => {
    const base = Array.from({ length: 100000 }, (_, i) => `line ${i}`)
    const changed = base.slice()
    changed[500] = 'changed'
    changed.splice(70000, 1)
    const t = Date.now()
    const ops = diffLines(base.join('\n'), changed.join('\n'))
    expect(diffStats(ops)).toMatchObject({ added: 1, removed: 2 })
    expect(Date.now() - t).toBeLessThan(3000)
  })
  it('refuses wildly different inputs with a clear error instead of hanging', () => {
    const a = Array.from({ length: MAX_DIFF_CHANGES + 10 }, (_, i) => `a${i}`).join('\n')
    const b = Array.from({ length: MAX_DIFF_CHANGES + 10 }, (_, i) => `b${i}`).join('\n')
    expect(() => diffLines(a, b)).toThrow(DevError)
  })
})

describe('unifiedDiff', () => {
  it('formats hunks with context like diff -u', () => {
    const ops = diffLines('1\n2\n3\n4\n5\n6\n7\n8\n9\n10', '1\n2\n3\n4\nFIVE\n6\n7\n8\n9\n10')
    expect(unifiedDiff(ops, { a: 'old', b: 'new' }, 2)).toBe(
      '--- old\n+++ new\n@@ -3,5 +3,5 @@\n 3\n 4\n-5\n+FIVE\n 6\n 7',
    )
  })
  it('is empty when nothing changed and merges nearby hunks', () => {
    expect(unifiedDiff(diffLines('a', 'a'))).toBe('')
    const ops = diffLines('a\nb\nc\nd\ne', 'A\nb\nc\nd\nE')
    expect(unifiedDiff(ops, undefined, 3).match(/^@@/gm)).toHaveLength(1)
  })
  it('uses the previous line number for pure insertions at the start', () => {
    expect(unifiedDiff(diffLines('', 'x'), undefined, 0)).toContain('@@ -0,0 +1,1 @@')
  })
})

describe('wordSegments', () => {
  const join = (s: { text: string }[]) => s.map((x) => x.text).join('')
  it('marks only the changed words and reconstructs both lines exactly', () => {
    const r = wordSegments('the quick brown fox', 'the quick red fox')
    expect(r.old).toEqual([
      { text: 'the quick ', changed: false },
      { text: 'brown', changed: true },
      { text: ' fox', changed: false },
    ])
    expect(r.new.filter((s) => s.changed).map((s) => s.text)).toEqual(['red'])
  })
  it('handles empty sides, punctuation, Unicode and identical lines', () => {
    expect(wordSegments('', 'abc')).toEqual({ old: [], new: [{ text: 'abc', changed: true }] })
    expect(wordSegments('same', 'same').old).toEqual([{ text: 'same', changed: false }])
    const r = wordSegments('naïve café, ok', 'naïve cafe, ok')
    expect(r.old.filter((s) => s.changed).map((s) => s.text)).toEqual(['café'])
    expect(r.new.filter((s) => s.changed).map((s) => s.text)).toEqual(['cafe'])
  })
  it('property: concatenating segments gives back each line (300 random pairs)', () => {
    let seed = 7
    const rnd = (n: number) =>
      Math.floor(((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * n)
    const words = ['a', 'bb', ' ', '  ', ',', 'é', '😀', 'x_1', '\t']
    const line = () => Array.from({ length: rnd(12) }, () => words[rnd(words.length)]).join('')
    for (let t = 0; t < 300; t++) {
      const a = line()
      const b = line()
      const r = wordSegments(a, b)
      expect(join(r.old)).toBe(a)
      expect(join(r.new)).toBe(b)
    }
  })
  it('does not refine very long lines (everything marked changed, still reconstructs)', () => {
    const a = 'w '.repeat(500)
    const r = wordSegments(a, a + 'x')
    expect(r.old).toEqual([{ text: a, changed: true }])
  })
})

it('dumps random line-diff cases for the GNU diff --minimal check when OT_DIFF_DUMP is set', async () => {
  const f = process.env.OT_DIFF_DUMP
  if (!f) return
  const { writeFileSync } = await import('node:fs')
  let seed = 99
  const rnd = (n: number) =>
    Math.floor(((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff) * n)
  const cases = Array.from({ length: 300 }, () => {
    const mk = () => Array.from({ length: rnd(25) }, () => 'abcde'[rnd(5)]).join('\n')
    const a = mk()
    const b = mk()
    const st = diffStats(diffLines(a, b))
    return { a, b, added: st.added, removed: st.removed }
  })
  writeFileSync(f, JSON.stringify(cases))
})
