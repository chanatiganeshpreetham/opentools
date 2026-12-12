// @vitest-environment node
import {
  createOrganizeState,
  dropIndex,
  effectiveSize,
  organizeReducer,
  summaryText,
  targetsFor,
  type OrganizeAction,
  type OrganizeState,
  type PageItem,
} from './organize'

const dims = (n: number, w = 100) =>
  Array.from({ length: n }, (_, i) => ({ width: w + i, height: 200 }))
const run = (s: OrganizeState, ...as: OrganizeAction[]) => as.reduce(organizeReducer, s)
const ids = (s: OrganizeState) => s.items.map((i) => i.id)
/** Page list as "file:page" strings, e.g. ['a:0', 'a:1', 'blank']. */
const names = (s: OrganizeState) =>
  s.items.map((i) => (i.blank ? 'blank' : `${i.sourceFileId}:${i.sourcePageIndex}`))
const withFiles = (a = 4, b = 0) => {
  let s = run(createOrganizeState(), { type: 'addFile', fileId: 'a', pages: dims(a) })
  if (b) s = run(s, { type: 'addFile', fileId: 'b', pages: dims(b, 500) })
  return s
}
const sel = (s: OrganizeState) => s.items.filter((i) => s.selected.has(i.id)).map((i) => i.id)

describe('adding files', () => {
  it('appends pages in order with unique ids and no rotation', () => {
    const s = withFiles(3, 2)
    expect(names(s)).toEqual(['a:0', 'a:1', 'a:2', 'b:0', 'b:1'])
    expect(new Set(ids(s)).size).toBe(5)
    expect(s.items.every((i) => i.rotationDelta === 0 && !i.blank)).toBe(true)
    expect(s.items[3]).toMatchObject({ width: 500, height: 200 })
  })
  it('refuses a file that would exceed the page limit and says so', () => {
    const s0 = createOrganizeState(5)
    const s = run(
      s0,
      { type: 'addFile', fileId: 'a', pages: dims(4) },
      { type: 'addFile', fileId: 'b', pages: dims(2) },
    )
    expect(s.items).toHaveLength(4)
    expect(s.note?.text).toMatch(/at most 5 pages/)
  })
  it('ignores an empty file', () => {
    const s = run(createOrganizeState(), { type: 'addFile', fileId: 'a', pages: [] })
    expect(s.items).toHaveLength(0)
    expect(s.past).toHaveLength(0)
  })
})

describe('selection', () => {
  it('toggle, only, range from the anchor in either direction, all, none', () => {
    let s = withFiles(6)
    const [p0, p1, p2, p3, p4, p5] = ids(s) as string[]
    s = run(s, { type: 'select', id: p1!, mode: 'toggle' })
    expect(sel(s)).toEqual([p1])
    s = run(s, { type: 'select', id: p4!, mode: 'range' })
    expect(sel(s)).toEqual([p1, p2, p3, p4])
    s = run(s, { type: 'select', id: p0!, mode: 'range' }) // anchor is still p1
    expect(sel(s)).toEqual([p0, p1])
    s = run(s, { type: 'select', id: p5!, mode: 'only' })
    expect(sel(s)).toEqual([p5])
    s = run(s, { type: 'select', id: p5!, mode: 'toggle' })
    expect(sel(s)).toEqual([])
    s = run(s, { type: 'selectAll' })
    expect(sel(s)).toHaveLength(6)
    s = run(s, { type: 'selectNone' })
    expect(sel(s)).toEqual([])
    expect(s.anchor).toBeNull()
  })
  it('a range with no anchor selects just that page', () => {
    const s0 = withFiles(3)
    const s = run(s0, { type: 'select', id: ids(s0)[2]!, mode: 'range' })
    expect(sel(s)).toEqual([ids(s0)[2]])
  })
  it('odd and even use 1-based positions in the current order', () => {
    let s = withFiles(5)
    const all = ids(s)
    s = run(s, { type: 'selectParity', parity: 'odd' })
    expect(sel(s)).toEqual([all[0], all[2], all[4]])
    s = run(s, { type: 'selectParity', parity: 'even' })
    expect(sel(s)).toEqual([all[1], all[3]])
  })
  it('selection changes are not undoable steps', () => {
    const s = run(withFiles(3), { type: 'selectAll' })
    expect(s.past).toHaveLength(1) // only the add
  })
  it('unknown ids are ignored', () => {
    const s = run(withFiles(2), { type: 'select', id: 'nope', mode: 'toggle' })
    expect(sel(s)).toEqual([])
  })
})

describe('moving', () => {
  it('moves one page earlier and later, and does nothing at the ends', () => {
    let s = withFiles(4)
    const id = (k: number) => ids(s)[k]!
    const third = id(2)
    s = run(s, { type: 'move', ids: [third], direction: -1 })
    expect(names(s)).toEqual(['a:0', 'a:2', 'a:1', 'a:3'])
    s = run(s, { type: 'move', ids: [third], direction: 1 })
    expect(names(s)).toEqual(['a:0', 'a:1', 'a:2', 'a:3'])
    const before = s
    s = run(s, { type: 'move', ids: [id(0)], direction: -1 })
    expect(s.items).toBe(before.items)
    expect(s.past).toHaveLength(before.past.length)
    expect(s.note?.text).toMatch(/Already at the start/)
    s = run(s, { type: 'move', ids: [id(3)], direction: 1 })
    expect(s.note?.text).toMatch(/Already at the end/)
  })
  it('moves a non-adjacent selection one step each, keeping their order', () => {
    const s0 = withFiles(6)
    const v = ids(s0)
    const s = run(s0, { type: 'move', ids: [v[1]!, v[4]!], direction: -1 })
    expect(names(s)).toEqual(['a:1', 'a:0', 'a:2', 'a:4', 'a:3', 'a:5'])
    const t = run(s0, { type: 'move', ids: [v[1]!, v[4]!], direction: 1 })
    expect(names(t)).toEqual(['a:0', 'a:2', 'a:1', 'a:3', 'a:5', 'a:4'])
  })
  it('a block already touching the start stays put while the rest moves earlier', () => {
    const s0 = withFiles(5)
    const v = ids(s0)
    const s = run(s0, { type: 'move', ids: [v[0]!, v[1]!, v[3]!], direction: -1 })
    expect(names(s)).toEqual(['a:0', 'a:1', 'a:3', 'a:2', 'a:4'])
  })
  it('moveTo puts a block at an index among the pages that are not moving', () => {
    const s0 = withFiles(6)
    const v = ids(s0)
    expect(names(run(s0, { type: 'moveTo', ids: [v[4]!], index: 0 }))).toEqual([
      'a:4',
      'a:0',
      'a:1',
      'a:2',
      'a:3',
      'a:5',
    ])
    expect(names(run(s0, { type: 'moveTo', ids: [v[1]!, v[3]!], index: 4 }))).toEqual([
      'a:0',
      'a:2',
      'a:4',
      'a:5',
      'a:1',
      'a:3',
    ])
    expect(names(run(s0, { type: 'moveTo', ids: [v[0]!], index: 99 }))).toEqual([
      'a:1',
      'a:2',
      'a:3',
      'a:4',
      'a:5',
      'a:0',
    ])
    const same = run(s0, { type: 'moveTo', ids: [v[0]!], index: 0 })
    expect(same.items).toBe(s0.items)
  })
  it('dropIndex: before/after a target, null when dropping onto the moving block', () => {
    const s = withFiles(5)
    const v = ids(s)
    const moving = new Set([v[1]!])
    expect(dropIndex(s.items, moving, v[3]!, 'before')).toBe(2)
    expect(dropIndex(s.items, moving, v[3]!, 'after')).toBe(3)
    expect(dropIndex(s.items, moving, v[0]!, 'before')).toBe(0)
    expect(dropIndex(s.items, moving, v[1]!, 'after')).toBeNull()
    expect(dropIndex(s.items, moving, 'zzz', 'after')).toBeNull()
    // end to end: drag page 1 after page 3
    const t = run(s, {
      type: 'moveTo',
      ids: [...moving],
      index: dropIndex(s.items, moving, v[3]!, 'after')!,
    })
    expect(names(t)).toEqual(['a:0', 'a:2', 'a:3', 'a:1', 'a:4'])
  })
})

describe('rotating', () => {
  it('adds up modulo 360 and left from 0 is 270', () => {
    const s0 = withFiles(2)
    const [a, b] = ids(s0) as [string, string]
    let s = run(s0, { type: 'rotate', ids: [a], turns: -90 })
    expect(s.items[0]!.rotationDelta).toBe(270)
    s = run(s, { type: 'rotate', ids: [a], turns: 90 }, { type: 'rotate', ids: [a], turns: 180 })
    expect(s.items[0]!.rotationDelta).toBe(180)
    s = run(s, { type: 'rotate', ids: [a], turns: 180 })
    expect(s.items[0]!.rotationDelta).toBe(0)
    expect(s.items[1]!.rotationDelta).toBe(0)
    s = run(s0, { type: 'rotate', ids: [a, b], turns: 90 })
    expect(s.items.map((i) => i.rotationDelta)).toEqual([90, 90])
  })
  it('effective size swaps for quarter turns', () => {
    const it = { width: 100, height: 200, rotationDelta: 90 as const }
    expect(effectiveSize(it)).toEqual({ width: 200, height: 100 })
    expect(effectiveSize({ ...it, rotationDelta: 180 })).toEqual({ width: 100, height: 200 })
  })
})

describe('deleting, duplicating, blanks, files', () => {
  it('deletes the listed pages, clears them from the selection, and undo brings them and the selection back', () => {
    let s = withFiles(5)
    const v = ids(s)
    s = run(
      s,
      { type: 'select', id: v[1]!, mode: 'toggle' },
      { type: 'select', id: v[3]!, mode: 'toggle' },
    )
    const before = s
    s = run(s, { type: 'delete', ids: sel(s) })
    expect(names(s)).toEqual(['a:0', 'a:2', 'a:4'])
    expect(sel(s)).toEqual([])
    expect(s.note).toMatchObject({ text: 'Deleted 2 pages', undoable: true })
    s = run(s, { type: 'undo' })
    expect(s.items).toEqual(before.items)
    expect(sel(s)).toEqual([v[1], v[3]])
  })
  it('can delete every page, leaving an empty list', () => {
    const s0 = withFiles(2)
    expect(run(s0, { type: 'delete', ids: ids(s0) }).items).toEqual([])
  })
  it('duplicates each page right after itself, with new ids, and selects the copies', () => {
    const s0 = withFiles(3)
    const v = ids(s0)
    const s = run(
      s0,
      { type: 'rotate', ids: [v[0]!], turns: 90 },
      { type: 'duplicate', ids: [v[0]!, v[2]!] },
    )
    expect(names(s)).toEqual(['a:0', 'a:0', 'a:1', 'a:2', 'a:2'])
    expect(new Set(ids(s)).size).toBe(5)
    expect(s.items[1]!.rotationDelta).toBe(90)
    expect(sel(s)).toEqual([s.items[1]!.id, s.items[4]!.id])
  })
  it('refuses to duplicate or add a blank past the limit', () => {
    let s = run(createOrganizeState(3), { type: 'addFile', fileId: 'a', pages: dims(3) })
    const d = run(s, { type: 'duplicate', ids: [ids(s)[0]!] })
    expect(d.items).toHaveLength(3)
    expect(d.note?.text).toMatch(/at most 3 pages/)
    s = run(s, { type: 'insertBlank', afterId: null })
    expect(s.items).toHaveLength(3)
  })
  it('inserts a blank page the size of its neighbour as shown (rotation included)', () => {
    let s = withFiles(3) // widths 100, 101, 102; height 200
    const v = ids(s)
    s = run(s, { type: 'rotate', ids: [v[1]!], turns: 90 }, { type: 'insertBlank', afterId: v[1]! })
    expect(names(s)).toEqual(['a:0', 'a:1', 'blank', 'a:2'])
    expect(s.items[2]).toMatchObject({
      blank: true,
      width: 200,
      height: 101,
      rotationDelta: 0,
      sourcePageIndex: -1,
    })
    expect(sel(s)).toEqual([s.items[2]!.id])
  })
  it('a blank at the start copies the first page; with no pages it is A4', () => {
    const s0 = withFiles(2)
    const s = run(s0, { type: 'insertBlank', afterId: null })
    expect(names(s)).toEqual(['blank', 'a:0', 'a:1'])
    expect(s.items[0]).toMatchObject({ width: 100, height: 200 })
    const e = run(createOrganizeState(), { type: 'insertBlank', afterId: null })
    expect(e.items[0]).toMatchObject({ width: 595, height: 842, blank: true })
  })
  it('removeFile deletes only that file’s pages (including copies) and can be undone', () => {
    const s0 = withFiles(2, 2)
    const s1 = run(s0, { type: 'duplicate', ids: [ids(s0)[3]!] })
    const s2 = run(s1, { type: 'removeFile', fileId: 'b' })
    expect(names(s2)).toEqual(['a:0', 'a:1'])
    expect(names(run(s2, { type: 'undo' }))).toEqual(names(s1))
  })
  it('targetsFor: the whole selection when the page is in it, else just the page', () => {
    let s = withFiles(4)
    const v = ids(s)
    s = run(
      s,
      { type: 'select', id: v[1]!, mode: 'toggle' },
      { type: 'select', id: v[3]!, mode: 'toggle' },
    )
    expect(targetsFor(s, v[3]!)).toEqual([v[1], v[3]])
    expect(targetsFor(s, v[0]!)).toEqual([v[0]])
  })
})

describe('undo and redo', () => {
  it('walks back and forth, a new action clears redo, notes say what happened', () => {
    let s = withFiles(3)
    const v = ids(s)
    s = run(s, { type: 'rotate', ids: [v[0]!], turns: 90 }, { type: 'delete', ids: [v[2]!] })
    s = run(s, { type: 'undo' })
    expect(s.note?.text).toBe('Undid: Deleted 1 page')
    expect(names(s)).toEqual(['a:0', 'a:1', 'a:2'])
    s = run(s, { type: 'undo' })
    expect(s.items[0]!.rotationDelta).toBe(0)
    s = run(s, { type: 'redo' })
    expect(s.note?.text).toBe('Redid: Rotated 1 page right')
    expect(s.items[0]!.rotationDelta).toBe(90)
    s = run(s, { type: 'move', ids: [v[1]!], direction: -1 })
    expect(s.future).toHaveLength(0)
    expect(run(s, { type: 'redo' }).note?.text).toBe('Nothing to redo.')
  })
  it('says so when there is nothing to undo, and keeps at most 200 steps', () => {
    expect(run(createOrganizeState(), { type: 'undo' }).note?.text).toBe('Nothing to undo.')
    let s = withFiles(2)
    for (let i = 0; i < 260; i++) s = run(s, { type: 'rotate', ids: [ids(s)[0]!], turns: 90 })
    expect(s.past.length).toBe(200)
  })
  it('reset clears everything including history', () => {
    const s = run(withFiles(3), { type: 'reset' })
    expect(s.items).toEqual([])
    expect(s.past).toEqual([])
  })
})

describe('summaryText', () => {
  it('counts pages, files and blanks', () => {
    expect(summaryText([])).toBe('No pages yet')
    expect(summaryText(withFiles(1).items)).toBe('1 page from 1 file')
    expect(summaryText(withFiles(7, 5).items)).toBe('12 pages from 2 files')
    const s = run(withFiles(2), { type: 'insertBlank', afterId: null })
    expect(summaryText(s.items)).toBe('3 pages from 1 file (1 blank)')
    expect(
      summaryText(run(createOrganizeState(), { type: 'insertBlank', afterId: null }).items),
    ).toBe('1 blank page')
  })
})

// ---------------------------------------------------------------------------------------------------
// Property-style: seeded random sequences, with invariants checked after every step.
// ---------------------------------------------------------------------------------------------------

function rng(seed: number) {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = Math.imul(a ^ (a >>> 15), 1 | a)
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

const srcKey = (i: PageItem) => (i.blank ? 'blank' : `${i.sourceFileId}:${i.sourcePageIndex}`)
const countBy = (items: PageItem[]) => {
  const m = new Map<string, number>()
  for (const i of items) m.set(srcKey(i), (m.get(srcKey(i)) ?? 0) + 1)
  return m
}
const sorted = (m: Map<string, number>) => [...m.entries()].sort(([a], [b]) => (a < b ? -1 : 1))

function randomAction(s: OrganizeState, r: () => number): OrganizeAction {
  const pick = <T>(xs: T[]): T => xs[Math.floor(r() * xs.length)] as T
  const subset = () => s.items.filter(() => r() < 0.3).map((i) => i.id)
  const any = () => (s.items.length ? pick(ids(s)) : 'none')
  const k = Math.floor(r() * 16)
  switch (k) {
    case 0:
      return { type: 'select', id: any(), mode: pick(['toggle', 'only', 'range'] as const) }
    case 1:
      return pick([
        { type: 'selectAll' },
        { type: 'selectNone' },
        { type: 'selectParity', parity: 'odd' },
        { type: 'selectParity', parity: 'even' },
      ] as OrganizeAction[])
    case 2:
    case 3:
      return { type: 'move', ids: subset(), direction: r() < 0.5 ? -1 : 1 }
    case 4:
    case 5:
      return { type: 'moveTo', ids: subset(), index: Math.floor(r() * (s.items.length + 2)) }
    case 6:
    case 7:
      return { type: 'rotate', ids: subset(), turns: pick([90, 180, -90] as const) }
    case 8:
      return { type: 'delete', ids: subset().slice(0, 3) }
    case 9:
      return { type: 'duplicate', ids: subset().slice(0, 3) }
    case 10:
      return { type: 'insertBlank', afterId: r() < 0.2 ? null : any() }
    case 11:
      return { type: 'removeFile', fileId: pick(['a', 'b', 'c']) }
    case 12:
      return {
        type: 'addFile',
        fileId: `n${s.nextId}`,
        pages: dims(1 + Math.floor(r() * 4), 50 + Math.floor(r() * 400)),
      }
    default:
      return pick([{ type: 'undo' }, { type: 'redo' }, { type: 'undo' }] as OrganizeAction[])
  }
}

describe('randomised sequences keep every invariant', () => {
  it('200 sequences of 80 actions', () => {
    for (let seed = 1; seed <= 200; seed++) {
      const r = rng(seed)
      const limit = 12 + Math.floor(r() * 40)
      let s = createOrganizeState(limit)
      s = run(
        s,
        { type: 'addFile', fileId: 'a', pages: dims(5, 100) },
        { type: 'addFile', fileId: 'b', pages: dims(3, 400) },
        { type: 'addFile', fileId: 'c', pages: dims(2, 700) },
      )
      const original = new Map(s.items.map((i) => [srcKey(i), [i.width, i.height]]))
      for (let step = 0; step < 80; step++) {
        const a = randomAction(s, r)
        const before = s
        s = organizeReducer(before, a)
        const where = `seed ${seed} step ${step} ${JSON.stringify(a)}`
        // structure
        const all = ids(s)
        expect(new Set(all).size, where).toBe(all.length)
        expect(s.items.length, where).toBeLessThanOrEqual(limit)
        for (const id of s.selected) expect(all.includes(id), where).toBe(true)
        expect(s.anchor === null || all.includes(s.anchor), where).toBe(true)
        for (const i of s.items) {
          expect([0, 90, 180, 270], where).toContain(i.rotationDelta)
          if (!i.blank)
            expect([i.width, i.height], where).toEqual(
              original.get(srcKey(i)) ?? [i.width, i.height],
            )
        }
        // per-action expectations: nothing lost or duplicated unless intended
        const was = countBy(before.items)
        const now = countBy(s.items)
        const t = a.type
        if (
          [
            'move',
            'moveTo',
            'rotate',
            'select',
            'selectAll',
            'selectNone',
            'selectParity',
          ].includes(t)
        ) {
          expect(all.slice().sort(), where).toEqual(ids(before).slice().sort())
          expect(sorted(now), where).toEqual(sorted(was))
        }
        if (t === 'rotate') expect(all, where).toEqual(ids(before))
        if (t === 'move' || t === 'moveTo') {
          const rot = (x: OrganizeState) =>
            Object.fromEntries(x.items.map((i) => [i.id, i.rotationDelta]))
          expect(rot(s), where).toEqual(rot(before))
        }
        if (t === 'delete') {
          const gone = new Set(a.ids)
          expect(all, where).toEqual(ids(before).filter((id) => !gone.has(id)))
        }
        if (t === 'duplicate' && s.items.length !== before.items.length) {
          const n = new Set(a.ids.filter((id) => ids(before).includes(id))).size
          expect(s.items.length - before.items.length, where).toBe(n)
          expect(
            all.filter((id) => ids(before).includes(id)),
            where,
          ).toEqual(ids(before))
        }
        if (t === 'insertBlank' && s.items.length !== before.items.length)
          expect(s.items.length, where).toBe(before.items.length + 1)
        // undo / redo round trip after any action that made a history entry
        if (t !== 'undo' && t !== 'redo' && s.past.length > before.past.length) {
          const u = organizeReducer(s, { type: 'undo' })
          expect(u.items, where).toEqual(before.items)
          expect(u.selected, where).toEqual(before.selected)
          expect(organizeReducer(u, { type: 'redo' }).items, where).toEqual(s.items)
        }
      }
      // unwind the whole history (back to an empty list), then replay exactly that many steps
      const finalItems = s.items
      const depth = s.past.length
      let u = s
      for (let k = 0; k < depth; k++) u = organizeReducer(u, { type: 'undo' })
      expect(u.past, `seed ${seed} unwound`).toHaveLength(0)
      expect(u.items, `seed ${seed} unwound`).toEqual([])
      for (let k = 0; k < depth; k++) u = organizeReducer(u, { type: 'redo' })
      expect(u.items, `seed ${seed} replay`).toEqual(finalItems)
    }
  }, 120_000)
})
