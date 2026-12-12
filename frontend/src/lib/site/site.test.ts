import { catalog, filterTools, groupOf, normalize, TEXT_TOOL_IDS } from './catalog'
import { toolDescription, toolTitle } from './meta'
import { MAX_RECENT, parseIds } from './saved'
import { parseTheme, resolveDark } from './theme'

const available = catalog.filter((t) => t.availability === 'available')

describe('filterTools', () => {
  it('is case- and diacritics-insensitive and AND-matches words', () => {
    expect(normalize('Café ÉCOLE')).toBe('cafe ecole')
    expect(filterTools(catalog, { q: '  JSON ' }).length).toBeGreaterThan(0)
    expect(filterTools(catalog, { q: 'merge pdf' }).map((t) => t.id)).toContain('merge-pdf')
    expect(filterTools(catalog, { q: 'merge zzz' })).toHaveLength(0)
    expect(filterTools(catalog, { q: '' })).toHaveLength(catalog.length)
  })
  it('matches registry keywords and ids', () => {
    expect(filterTools(catalog, { q: 'jpg' }).map((t) => t.id)).toContain('convert-image')
    expect(filterTools(catalog, { q: 'exif' }).map((t) => t.id)).toContain('remove-image-metadata')
    expect(filterTools(catalog, { q: 'uuid-generator' })).toHaveLength(1)
  })
  it('filters by group and by local-only', () => {
    const imgs = filterTools(catalog, { group: 'image' })
    expect(imgs.length).toBeGreaterThan(0)
    expect(imgs.every((t) => t.category === 'image')).toBe(true)
    const local = filterTools(catalog, { localOnly: true })
    expect(local.every((t) => t.processing_mode === 'browser')).toBe(true)
    expect(local.map((t) => t.id)).not.toContain('optimize-pdf')
  })
  it('text display group comes from the frontend list, not the registry category', () => {
    for (const id of TEXT_TOOL_IDS) {
      const t = catalog.find((x) => x.id === id)
      if (t) expect(groupOf(t)).toBe('text')
    }
    expect(groupOf(catalog.find((t) => t.id === 'json-formatter')!)).toBe('developer')
  })
})

describe('catalogue metadata', () => {
  it('ids are unique and every available tool has a docs_ref', () => {
    expect(new Set(catalog.map((t) => t.id)).size).toBe(catalog.length)
    for (const t of available) expect(t.docs_ref, t.id).toBeTruthy()
  })
  it('titles and descriptions are unique, within SEO length limits', () => {
    const titles = available.map(toolTitle)
    const descs = available.map(toolDescription)
    expect(new Set(titles).size).toBe(titles.length)
    expect(new Set(descs).size).toBe(descs.length)
    for (const t of titles) expect(t.length).toBeLessThanOrEqual(60)
    for (const d of descs) expect(d.length).toBeLessThanOrEqual(160)
  })
  it('server tools say so, browser tools say nothing is uploaded', () => {
    for (const t of available) {
      const p = t.privacy.toLowerCase()
      if (t.processing_mode === 'browser') expect(p, t.id).toContain('not uploaded')
      else expect(p, t.id).toContain('uploaded')
    }
  })
})

describe('saved tools storage parsing', () => {
  const known = new Set(['a', 'b', 'c'])
  it('drops corrupt JSON, wrong shapes, unknown ids, duplicates; caps length', () => {
    expect(parseIds(null, known, 6)).toEqual([])
    expect(parseIds('{oops', known, 6)).toEqual([])
    expect(parseIds('{"a":1}', known, 6)).toEqual([])
    expect(parseIds('["a",1,null,"zz","a","b"]', known, 6)).toEqual(['a', 'b'])
    expect(parseIds('["a","b","c"]', known, 2)).toEqual(['a', 'b'])
    expect(MAX_RECENT).toBe(6)
  })
})

describe('theme helpers', () => {
  it('parses unknown values as system and resolves dark', () => {
    expect(parseTheme('dark')).toBe('dark')
    expect(parseTheme('light')).toBe('light')
    expect(parseTheme('purple')).toBe('system')
    expect(parseTheme(null)).toBe('system')
    expect(resolveDark('system', true)).toBe(true)
    expect(resolveDark('light', true)).toBe(false)
    expect(resolveDark('dark', false)).toBe(true)
  })
})
