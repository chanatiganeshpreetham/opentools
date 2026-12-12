import {
  deleteSignature,
  loadSignature,
  parseSignature,
  saveSignature,
  SIGNATURE_KEY,
} from './signatureStore'

function fakeStorage(full = false) {
  const m = new Map<string, string>()
  return {
    m,
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => {
      if (full) throw new DOMException('full', 'QuotaExceededError')
      m.set(k, v)
    },
    removeItem: (k: string) => void m.delete(k),
  }
}

describe('saved signature (opt-in, local)', () => {
  it('nothing is stored unless save is called; save, load, delete round trip', () => {
    const st = fakeStorage()
    expect(loadSignature(st)).toBeNull()
    expect(st.m.size).toBe(0)
    expect(saveSignature({ v: 1, kind: 'type', text: 'Ada' }, st)).toBe(true)
    expect(loadSignature(st)).toEqual({ v: 1, kind: 'type', text: 'Ada' })
    deleteSignature(st)
    expect(st.m.has(SIGNATURE_KEY)).toBe(false)
  })
  it('reports failure (not saved) when storage is full, blocked, or the data is too large', () => {
    expect(saveSignature({ v: 1, kind: 'type', text: 'x' }, fakeStorage(true))).toBe(false)
    expect(saveSignature({ v: 1, kind: 'type', text: 'x' }, null)).toBe(false)
    expect(
      saveSignature(
        { v: 1, kind: 'draw', strokes: [new Array(30_000).fill(1.123456)] },
        fakeStorage(),
      ),
    ).toBe(false)
  })
  it('rejects tampered or malformed stored data', () => {
    expect(parseSignature('not json')).toBeNull()
    expect(parseSignature(JSON.stringify({ v: 2, kind: 'type', text: 'a' }))).toBeNull()
    expect(parseSignature(JSON.stringify({ v: 1, kind: 'draw', strokes: [[1, 'x']] }))).toBeNull()
    expect(
      parseSignature(
        JSON.stringify({ v: 1, kind: 'image', dataUrl: 'data:text/html;base64,PHNjcmlwdD4=' }),
      ),
    ).toBeNull()
    expect(
      parseSignature(JSON.stringify({ v: 1, kind: 'image', dataUrl: 'javascript:alert(1)' })),
    ).toBeNull()
    expect(
      parseSignature(
        JSON.stringify({ v: 1, kind: 'image', dataUrl: 'data:image/png;base64,iVBORw0KGgo=' }),
      ),
    ).not.toBeNull()
    expect(parseSignature('{"__proto__":{"kind":"type"}}')).toBeNull()
  })
})
