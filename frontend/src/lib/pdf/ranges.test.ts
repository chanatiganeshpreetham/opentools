import { PdfError } from './errors'
import { parseGroups, parseOrder, parsePageSpec } from './ranges'

const code = (fn: () => unknown) => {
  try {
    fn()
  } catch (e) {
    return e instanceof PdfError ? e.code : 'other'
  }
  return 'none'
}

describe('parsePageSpec', () => {
  it('parses singles, ranges and open ranges (0-based)', () => {
    expect(parsePageSpec('1-3, 5, 8-', 9)).toEqual([0, 1, 2, 4, 7, 8])
  })
  it('ignores whitespace and dedupes by default', () => {
    expect(parsePageSpec(' 2 , 2-3 ', 5)).toEqual([1, 2])
  })
  it('keeps duplicates and order when allowed', () => {
    expect(parsePageSpec('3,1,3', 3, { allowDuplicates: true })).toEqual([2, 0, 2])
  })
  it('accepts the boundary pages', () => {
    expect(parsePageSpec('1', 1)).toEqual([0])
    expect(parsePageSpec('1-', 1)).toEqual([0])
  })
  it.each(['', '  ', ',', '1,,2', 'a', '1-a', '0', '0-2', '-3', '3-1', '1--2', '1.5', '١'])(
    'rejects %j',
    (s) => {
      expect(code(() => parsePageSpec(s, 5))).toBe('range')
    },
  )
  it('rejects out-of-range pages', () => {
    expect(code(() => parsePageSpec('6', 5))).toBe('range')
    expect(code(() => parsePageSpec('4-6', 5))).toBe('range')
  })
  it('handles very large numbers without crashing', () => {
    expect(code(() => parsePageSpec('99999999999999999999', 5))).toBe('range')
  })
})

describe('parseGroups', () => {
  it('keeps parts separate', () => {
    expect(parseGroups('1-2,4', 4)).toEqual([[0, 1], [3]])
  })
})

describe('parseOrder', () => {
  it('accepts a full permutation', () => {
    expect(parseOrder('3,1-2', 3)).toEqual([2, 0, 1])
  })
  it('rejects missing pages and names them', () => {
    try {
      parseOrder('1,3', 4)
      throw new Error('no')
    } catch (e) {
      expect((e as PdfError).message).toMatch(/Missing: 2, 4/)
    }
  })
  it('rejects repeated pages', () => {
    expect(code(() => parseOrder('1,1,2', 3))).toBe('range')
  })
})
