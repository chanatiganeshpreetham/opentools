import { LIMITS_EDIT, type NewObject } from './model'
import { editReducer, initialEdit, type EditAction, type EditState } from './reducer'
import { rng } from '../geometry/testSpecs'
import { rectObj } from './testBuild'

const { id: _i, ...rect } = rectObj({ id: 'x' })
void _i
const base = rect as NewObject
const run = (s: EditState, ...a: EditAction[]) => a.reduce(editReducer, s)

describe('edit reducer', () => {
  it('undo and redo restore exact earlier states over 2000 random action sequences', () => {
    const r = rng(3)
    for (let t = 0; t < 2000; t++) {
      let s = initialEdit
      const snaps: unknown[] = [s.objects]
      const n = 1 + Math.floor(r() * 8)
      for (let i = 0; i < n; i++) {
        const k = r()
        if (k < 0.5 || s.objects.length === 0) s = run(s, { type: 'add', object: base })
        else if (k < 0.8)
          s = run(
            s,
            { type: 'update', id: s.objects[0]!.id, patch: { cx: r() * 100 } },
            { type: 'endGesture' },
          )
        else s = run(s, { type: 'remove', id: s.objects[s.objects.length - 1]!.id })
        snaps.push(s.objects)
      }
      let u = s
      for (let i = snaps.length - 2; i >= 0; i--) {
        u = run(u, { type: 'undo' })
        expect(u.objects).toEqual(snaps[i])
      }
      for (let i = 1; i < snaps.length; i++) {
        u = run(u, { type: 'redo' })
        expect(u.objects).toEqual(snaps[i])
      }
    }
  })

  it('a drag is one history step; a new edit clears redo; history is bounded; sync leaves history alone', () => {
    let s = run(initialEdit, { type: 'add', object: base })
    const id = s.objects[0]!.id
    for (let i = 0; i < 50; i++)
      s = run(s, { type: 'update', id, patch: { cx: i }, gesture: 'move:1' })
    s = run(s, { type: 'endGesture' })
    expect(s.past.length).toBe(2)
    s = run(s, { type: 'undo' })
    expect(s.objects[0]!.cx).toBe(base.cx)
    s = run(s, { type: 'update', id, patch: { cy: 9 } })
    expect(s.future.length).toBe(0)
    const before = s.past.length
    s = run(s, { type: 'sync', id, patch: { h: 99 } })
    expect(s.past.length).toBe(before)
    expect(s.objects[0]!.h).toBe(99)
    let h = initialEdit
    for (let i = 0; i < LIMITS_EDIT.maxHistory + 50; i++) h = run(h, { type: 'add', object: base })
    expect(h.past.length).toBeLessThanOrEqual(LIMITS_EDIT.maxHistory)
  })

  it('refuses beyond the object limit with a notice', () => {
    let s = initialEdit
    for (let i = 0; i < LIMITS_EDIT.maxObjects + 1; i++) s = run(s, { type: 'add', object: base })
    expect(s.objects.length).toBe(LIMITS_EDIT.maxObjects)
    expect(s.notice).toMatch(/up to/)
  })
})
