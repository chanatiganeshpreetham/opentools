import { catalog } from './site/catalog'
import { RELATED, relatedFor } from './related'

const ids = new Set(catalog.map((t) => t.id))

describe('hand-picked related tools', () => {
  it('every key and every target is a real tool id', () => {
    for (const [k, list] of Object.entries(RELATED)) {
      expect(ids.has(k), `key ${k}`).toBe(true)
      for (const id of list) expect(ids.has(id), `${k} -> ${id}`).toBe(true)
    }
  })

  it('no tool points to itself or lists a target twice, and each list has 3 or 4 entries', () => {
    for (const [k, list] of Object.entries(RELATED)) {
      expect(list, k).not.toContain(k)
      expect(new Set(list).size, k).toBe(list.length)
      expect(list.length, k).toBeGreaterThanOrEqual(3)
      expect(list.length, k).toBeLessThanOrEqual(4)
    }
  })

  it('relatedFor gives 3 to 4 other available tools for every tool, curated first', () => {
    for (const t of catalog.filter((x) => x.availability === 'available')) {
      const r = relatedFor(t)
      expect(r.length, t.id).toBeGreaterThanOrEqual(3)
      expect(r.length, t.id).toBeLessThanOrEqual(4)
      expect(
        r.map((x) => x.id),
        t.id,
      ).not.toContain(t.id)
    }
    expect(relatedFor({ id: 'merge-pdf' })[0]?.id).toBe('organize-pdf')
    for (const id of ['merge-pdf', 'reorder-pdf', 'delete-pdf-pages', 'rotate-pdf', 'split-pdf'])
      expect(relatedFor({ id })[0]?.id, id).toBe('organize-pdf')
  })
})
