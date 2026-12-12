import { FEATURED_JOBS, POPULAR_ORDER, sortByPopularity } from './curation'
import { catalog, groupOf } from './site/catalog'

const ids = new Set(catalog.map((t) => t.id))

describe('Home curation', () => {
  it('featured jobs are real, distinct tools', () => {
    expect(FEATURED_JOBS.length).toBeGreaterThanOrEqual(8)
    expect(FEATURED_JOBS.length).toBeLessThanOrEqual(10)
    for (const j of FEATURED_JOBS) expect(ids.has(j.id), j.id).toBe(true)
    expect(new Set(FEATURED_JOBS.map((j) => j.id)).size).toBe(FEATURED_JOBS.length)
  })

  it('popular lists only name real tools of that group, without duplicates', () => {
    for (const [g, list] of Object.entries(POPULAR_ORDER)) {
      expect(new Set(list).size, g).toBe(list.length)
      for (const id of list) {
        const t = catalog.find((x) => x.id === id)
        expect(t, id).toBeDefined()
        expect(groupOf(t!), id).toBe(g)
      }
    }
  })

  it('curated tools come first and the rest stay visible, alphabetically', () => {
    const pdf = catalog.filter((t) => groupOf(t) === 'pdf')
    const sorted = sortByPopularity('pdf', pdf).map((t) => t.id)
    expect(sorted).toHaveLength(pdf.length)
    expect(sorted.slice(0, 3)).toEqual(['merge-pdf', 'optimize-pdf', 'split-pdf'])
  })
})
