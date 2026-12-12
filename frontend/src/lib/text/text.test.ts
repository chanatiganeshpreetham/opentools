// @vitest-environment node
import { convertCase, splitWords, CASE_STYLES, type CaseStyle } from './caseConvert'
import {
  addAffix,
  dedupeLines,
  joinLines,
  leadingNumber,
  numberLines,
  randomBelow,
  removeEmptyLines,
  reverseLines,
  shuffleLines,
  sortLines,
  splitBy,
  splitLines,
  trimLines,
} from './lines'
import { buildRegex, escapeRegex, runRegex } from './regexCore'
import { countGraphemes, countSentences, countWords, textStats } from './stats'

describe('case converter', () => {
  it.each<[string, CaseStyle, string]>([
    ['hello world', 'upper', 'HELLO WORLD'],
    ['Hello World', 'lower', 'hello world'],
    ['the quick brown fox', 'title', 'The Quick Brown Fox'],
    ["don't stop-believing", 'title', "Don't Stop-Believing"],
    ['hELLO. wORLD! how are you? fine', 'sentence', 'Hello. World! How are you? Fine'],
    ['first line\nsecond line', 'sentence', 'First line\nSecond line'],
    ['hello world foo', 'camel', 'helloWorldFoo'],
    ['hello world foo', 'pascal', 'HelloWorldFoo'],
    ['Hello World Foo', 'snake', 'hello_world_foo'],
    ['Hello World Foo', 'kebab', 'hello-world-foo'],
    ['Hello World Foo', 'constant', 'HELLO_WORLD_FOO'],
    ['fooBarBaz', 'snake', 'foo_bar_baz'],
    ['HTTPServerError', 'snake', 'http_server_error'],
    ['some-kebab_and snake', 'camel', 'someKebabAndSnake'],
    ['user2Id', 'kebab', 'user2-id'],
    ['', 'camel', ''],
    ['___', 'snake', ''],
  ])('%j as %s -> %j', (input, style, expected) => {
    expect(convertCase(input, style)).toBe(expected)
  })

  it('handles special Unicode mappings', () => {
    expect(convertCase('straße', 'upper')).toBe('STRASSE')
    expect(convertCase('ΟΔΟΣ', 'lower')).toBe('οδος') // final sigma
    expect(convertCase('istanbul', 'upper', 'tr')).toBe('İSTANBUL')
    expect(convertCase('istanbul', 'upper', 'en')).toBe('ISTANBUL')
    expect(convertCase('ISPARTA', 'lower', 'tr')).toBe('ısparta')
    expect(convertCase('café ÉCOLE', 'title')).toBe('Café École')
    expect(convertCase('école', 'upper')).toBe('ÉCOLE') // combining mark kept
    expect(convertCase('hi 😀 there', 'upper')).toBe('HI 😀 THERE') // emoji untouched
    expect(convertCase('привет мир', 'title')).toBe('Привет Мир')
  })

  it('ignores an invalid locale instead of throwing', () => {
    expect(convertCase('abc', 'upper', 'not a locale!!')).toBe('ABC')
  })

  it('identifier styles round-trip the same words', () => {
    const words = ['user', 'account', 'id', 'x2', 'parser']
    const text = words.join(' ')
    for (const style of ['camel', 'pascal', 'snake', 'kebab', 'constant'] as CaseStyle[]) {
      const once = convertCase(text, style)
      expect(splitWords(once).map((w) => w.toLowerCase())).toEqual(
        style === 'camel' || style === 'pascal' ? ['user', 'account', 'id', 'x2', 'parser'] : words,
      )
    }
  })

  it('every style is idempotent on its own output', () => {
    for (const [style] of CASE_STYLES) {
      const once = convertCase('Hello wORLD fooBar-baz', style)
      expect(convertCase(once, style)).toBe(once)
    }
  })
})

describe('text statistics', () => {
  // Oracle: values produced by `wc -w` / `wc -l` on the same bytes (GNU coreutils, Git Bash).
  const wc1 =
    "The quick brown fox jumps over the lazy dog.\nIt's a   test\twith  tabs, and punctuation!\n\nLast line (no newline)"
  it('word count equals `wc -w` on ordinary ASCII text (20)', () => {
    expect(countWords(wc1)).toBe(20)
  })
  it('counts graphemes, not UTF-16 units', () => {
    expect(countGraphemes('a')).toBe(1)
    expect(countGraphemes('👨‍👩‍👧‍👦')).toBe(1) // ZWJ family
    expect(countGraphemes('é')).toBe(1) // combining accent
    expect(countGraphemes('🇯🇵🇺🇸')).toBe(2) // two flags
    expect(countGraphemes('a b\tc\n', true)).toBe(3)
    expect('👨‍👩‍👧‍👦'.length).toBeGreaterThan(1)
  })
  it('handles empty and whitespace-only text', () => {
    expect(textStats('')).toMatchObject({
      characters: 0,
      words: 0,
      sentences: 0,
      paragraphs: 0,
      lines: 0,
      bytes: 0,
    })
    const s = textStats('  \n\n  ')
    expect(s.words).toBe(0)
    expect(s.paragraphs).toBe(0)
  })
  it('counts lines, paragraphs, sentences and bytes', () => {
    const s = textStats('One. Two! Three?\n\nFour\nfive')
    expect(s.lines).toBe(4)
    expect(s.paragraphs).toBe(2)
    expect(s.sentences).toBe(4)
    expect(textStats('héllo 日本').bytes).toBe(13) // h1 é2 l1 l1 o1 space1 日3 本3
    expect(textStats('a\n').lines).toBe(1)
    expect(textStats('a\r\nb\r\n').lines).toBe(2)
  })
  it('reading time uses 200 words per minute', () => {
    expect(textStats(Array(200).fill('word').join(' ')).readingSeconds).toBe(60)
    expect(textStats(Array(100).fill('word').join(' ')).readingSeconds).toBe(30)
  })
  it('CJK uses the segmenter (approximate) and does not count punctuation tokens', () => {
    expect(countWords('日本語のテキスト')).toBeGreaterThan(1)
    expect(countWords('- — ...')).toBe(0)
    expect(countWords('e-mail')).toBe(1)
    expect(countSentences('Hello there. General Kenobi!')).toBe(2)
  })
})

describe('line tools', () => {
  it('splits lines handling CRLF and a trailing newline', () => {
    expect(splitLines('a\r\nb\nc\n')).toEqual(['a', 'b', 'c'])
    expect(splitLines('')).toEqual([])
    expect(splitLines('\n')).toEqual([''])
    expect(joinLines(['a', 'b'])).toBe('a\nb')
  })
  it('numeric sort matches `sort -n` (GNU) on numeric lines', () => {
    const input = ['10', '9', '2', '-5', '3.5', '100', '0', '-0.5', '007']
    expect(sortLines(input, { mode: 'numeric' })).toEqual([
      '-5',
      '-0.5',
      '0',
      '2',
      '3.5',
      '007',
      '9',
      '10',
      '100',
    ]) // oracle: printf ... | sort -n
    expect(sortLines(input, { mode: 'numeric', descending: true }).slice(0, 3)).toEqual([
      '100',
      '10',
      '9',
    ])
  })
  it('numeric sort puts lines without a number last, keeping their order', () => {
    expect(sortLines(['b', '2', 'a', '1'], { mode: 'numeric' })).toEqual(['1', '2', 'b', 'a'])
    expect(sortLines(['b', '2', 'a', '1'], { mode: 'numeric', descending: true })).toEqual([
      '2',
      '1',
      'b',
      'a',
    ])
    expect(leadingNumber('  -3.5 apples')).toBe(-3.5)
    expect(leadingNumber('x1')).toBeNull()
  })
  it('code-unit sort matches `LC_ALL=C sort`; collator sort is case-aware', () => {
    expect(sortLines(['b', 'A', 'a', 'B', 'c'], { mode: 'alpha', codeUnits: true })).toEqual([
      'A',
      'B',
      'a',
      'b',
      'c',
    ])
    expect(sortLines(['b', 'A', 'a', 'B', 'c'], { mode: 'alpha', locale: 'en' })).toEqual([
      'a',
      'A',
      'b',
      'B',
      'c',
    ])
    expect(
      sortLines(['b', 'A', 'a'], { mode: 'alpha', ignoreCase: true, codeUnits: true }),
    ).toEqual(['A', 'a', 'b'])
  })
  it('natural sort orders digit runs by value', () => {
    expect(sortLines(['file10', 'file2', 'file1'], { mode: 'natural' })).toEqual([
      'file1',
      'file2',
      'file10',
    ])
    expect(sortLines(['file10', 'file2', 'file1'], { mode: 'alpha', locale: 'en' })).toEqual([
      'file1',
      'file10',
      'file2',
    ])
  })
  it('length sort is stable', () => {
    expect(sortLines(['bb', 'a', 'cc', 'd'], { mode: 'length' })).toEqual(['a', 'd', 'bb', 'cc'])
    expect(sortLines(['bb', 'a', 'cc', 'd'], { mode: 'length', descending: true })).toEqual([
      'bb',
      'cc',
      'a',
      'd',
    ])
  })
  it('property: sorting permutes the input, is idempotent, and stable (seeded random)', () => {
    let seed = 12345
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
    for (let t = 0; t < 200; t++) {
      const lines = Array.from({ length: Math.floor(rnd() * 30) }, () =>
        String.fromCharCode(97 + Math.floor(rnd() * 4)).repeat(1 + Math.floor(rnd() * 3)),
      )
      for (const mode of ['alpha', 'natural', 'length', 'numeric'] as const) {
        const out = sortLines(lines, { mode, locale: 'en' })
        expect([...out].sort()).toEqual([...lines].sort())
        expect(sortLines(out, { mode, locale: 'en' })).toEqual(out)
      }
      // stability: equal-length strings keep their relative order
      const byLen = sortLines(lines, { mode: 'length' })
      for (const len of [1, 2, 3]) {
        expect(byLen.filter((l) => l.length === len)).toEqual(lines.filter((l) => l.length === len))
      }
    }
  })
  it('shuffle is a permutation and randomBelow is unbiased within tolerance', () => {
    const lines = Array.from({ length: 50 }, (_, i) => String(i))
    expect([...shuffleLines(lines)].sort()).toEqual([...lines].sort())
    // Chi-square on 60k draws of 6 buckets; df=5, 99.9% critical value 20.5.
    const counts = Array(6).fill(0) as number[]
    for (let i = 0; i < 60_000; i++) counts[randomBelow(6)]!++
    const exp = 10_000
    const chi = counts.reduce((s, c) => s + (c - exp) ** 2 / exp, 0)
    expect(chi).toBeLessThan(20.5)
    expect(randomBelow(1)).toBe(0)
  })
  it('rejection sampling never returns an out-of-range value (forced biased source)', () => {
    const vals = [0xffffffff, 0xfffffffe, 5]
    let i = 0
    const out = randomBelow(6, (b) => {
      b[0] = vals[i++]!
    })
    expect(out).toBe(5 % 6)
    expect(i).toBe(3) // the two values above the unbiased limit were rejected
  })
  it('dedupe keeps order; options trim / case / keep-last; counts what it removed', () => {
    expect(dedupeLines(['a', 'b', 'a', 'c', 'b'])).toEqual({ lines: ['a', 'b', 'c'], removed: 2 })
    expect(dedupeLines(['A', 'a', ' a'], { ignoreCase: true }).lines).toEqual(['A', ' a'])
    expect(dedupeLines(['A', 'a', ' a'], { ignoreCase: true, trim: true }).lines).toEqual(['A'])
    expect(dedupeLines(['a', 'b', 'a'], { keep: 'last' }).lines).toEqual(['b', 'a'])
    expect(dedupeLines(['é', 'é']).lines).toHaveLength(1) // NFC equal
    const input = ['x', 'y', 'x', 'z', 'y', 'x']
    const r = dedupeLines(input)
    expect(r.lines.length + r.removed).toBe(input.length)
    expect(dedupeLines(r.lines).removed).toBe(0) // idempotent
  })
  it('remove empty, trim, affix, number, join, split', () => {
    expect(removeEmptyLines(['a', '', '  ', 'b'])).toEqual(['a', 'b'])
    expect(removeEmptyLines(['a', '', '  ', 'b'], false)).toEqual(['a', '  ', 'b'])
    expect(trimLines([' a ', '\tb'])).toEqual(['a', 'b'])
    expect(trimLines([' a '], 'start')).toEqual(['a '])
    expect(addAffix(['a', 'b'], '- ', ';')).toEqual(['- a;', '- b;'])
    expect(numberLines(['a', 'b'], 9)).toEqual(['9. a', '10. b'])
    expect(splitBy('a,b,,c', ',')).toEqual(['a', 'b', '', 'c'])
    expect(splitBy('a👍', '')).toEqual(['a', '👍'])
    expect(reverseLines(['a', 'b', 'c'])).toEqual(['c', 'b', 'a'])
  })
})

describe('regex core', () => {
  it('finds matches with indexes, groups and named groups (agrees with String.matchAll)', () => {
    const text = 'a1 b22 c333'
    const r = runRegex({ pattern: '([a-z])(?<n>\\d+)', flags: 'g', text })
    if (!r.ok) throw new Error(r.message)
    const ref = [...text.matchAll(/([a-z])(?<n>\d+)/g)]
    expect(r.total).toBe(3)
    expect(r.matches.map((m) => [m.index, m.text])).toEqual(ref.map((m) => [m.index, m[0]]))
    expect(r.matches[1]).toMatchObject({ groups: ['b', '22'], named: { n: '22' } })
  })
  it('replaces with $1, $&, $<name>; case-insensitive and multiline flags work', () => {
    const r = runRegex({
      pattern: '(\\w+)@(\\w+)',
      flags: '',
      text: 'ann@x bob@y',
      replacement: '$2:$1 [$&]',
    })
    expect(r.ok && r.replaced).toBe('x:ann [ann@x] y:bob [bob@y]')
    const n = runRegex({ pattern: '(?<w>cat)', flags: 'i', text: 'Cat cat', replacement: '<$<w>>' })
    expect(n.ok && n.replaced).toBe('<Cat> <cat>')
    const m = runRegex({ pattern: '^a', flags: 'm', text: 'a\na', replacement: 'X' })
    expect(m.ok && m.replaced).toBe('X\nX')
  })
  it('literal mode escapes the pattern and the replacement ($ is not special)', () => {
    const r = runRegex({
      pattern: 'a.b(c)',
      literal: true,
      flags: '',
      text: 'a.b(c) axb(c)',
      replacement: '$1$&',
    })
    expect(r.ok && r.replaced).toBe('$1$& axb(c)')
    expect(escapeRegex('a-b/c.d')).toBe('a-b/c\\.d') // "-" must stay unescaped: invalid in u-mode
    const lit = runRegex({
      pattern: 'a-b (x)',
      literal: true,
      wholeWord: true,
      flags: '',
      text: 'a-b (x) a-b (x)y',
    })
    expect(lit.ok && lit.total).toBe(1)
    const dollars = runRegex({
      pattern: '1',
      literal: true,
      flags: '',
      text: '1+1',
      replacement: '$$',
    })
    expect(dollars.ok && dollars.replaced).toBe('$$+$$')
  })
  it('whole word uses Unicode letters, not just ASCII \\b', () => {
    const r = runRegex({
      pattern: 'cat',
      literal: true,
      wholeWord: true,
      flags: 'i',
      text: 'cat concat Cat cat_ caté cat.',
    })
    expect(r.ok && r.matches.map((m) => m.index)).toEqual([0, 11, 25])
  })
  it('zero-length matches terminate and are counted', () => {
    const r = runRegex({ pattern: 'x*', flags: '', text: 'ab' })
    expect(r.ok && r.total).toBe(3)
  })
  it('reports invalid patterns and flags with a message', () => {
    for (const [pattern, flags] of [
      ['(', ''],
      ['a', 'z'],
      ['a', 'gg'],
      ['[', ''],
      ['', ''],
    ] as const) {
      const r = buildRegex({ pattern, flags })
      expect(r.ok).toBe(false)
    }
    const bad = buildRegex({ pattern: '(', flags: '' })
    expect(!bad.ok && bad.message.length).toBeGreaterThan(5)
  })
  it('caps stored matches but still reports the total', () => {
    const r = runRegex({ pattern: 'a', flags: '', text: 'a'.repeat(100), maxMatches: 10 })
    expect(r.ok && [r.matches.length, r.total, r.truncated]).toEqual([10, 100, true])
  })
  it('does not interpret "__proto__" or constructor-like text specially', () => {
    const r = runRegex({ pattern: '(?<__proto__>a)', flags: '', text: 'a' })
    if (r.ok) expect(Object.getPrototypeOf(r.matches[0]!.named)).toBe(Object.prototype)
  })
  it('rejects absurdly long patterns', () => {
    expect(buildRegex({ pattern: 'a'.repeat(10_001), flags: '' }).ok).toBe(false)
  })
})
