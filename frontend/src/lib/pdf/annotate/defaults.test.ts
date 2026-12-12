import {
  corners,
  fromDrag,
  inkFrom,
  newText,
  DEFAULT_STYLE,
  resizeBox,
  rotationFor,
  toDisplay,
  toLocal,
  HANDLES,
  defaultAt,
  type Handle,
} from './defaults'
import { rng } from '../geometry/testSpecs'

describe('object geometry helpers', () => {
  it('toLocal and toDisplay are inverses for random boxes and angles', () => {
    const r = rng(5)
    for (let i = 0; i < 1000; i++) {
      const o = { cx: r() * 500, cy: r() * 500, rot: r() * 360 }
      const x = r() * 600
      const y = r() * 600
      const l = toLocal(o, x, y)
      const d = toDisplay(o, l.x, l.y)
      expect(Math.abs(d.x - x) + Math.abs(d.y - y)).toBeLessThan(1e-9)
    }
  })

  it('resize: the side opposite the dragged handle stays where it was (random boxes, angles, handles)', () => {
    const r = rng(11)
    for (let i = 0; i < 2000; i++) {
      const o = {
        cx: 100 + r() * 300,
        cy: 100 + r() * 300,
        w: 20 + r() * 200,
        h: 20 + r() * 200,
        rot: Math.round(r() * 360),
      }
      const handle = HANDLES[Math.floor(r() * 8)] as Handle
      // drag the handle to a random point in front of the opposite side
      const target = toDisplay(o, (r() - 0.2) * o.w * 1.5, (r() - 0.2) * o.h * 1.5)
      const nb = resizeBox(o, handle, target.x, target.y)
      expect(nb.w).toBeGreaterThanOrEqual(4)
      expect(nb.h).toBeGreaterThanOrEqual(4)
      const sx = handle.includes('e') ? 1 : handle.includes('w') ? -1 : 0
      const sy = handle.includes('s') ? 1 : handle.includes('n') ? -1 : 0
      // the fixed corner/edge point, before and after
      const fx = sx === 0 ? 0 : (-sx * o.w) / 2
      const fy = sy === 0 ? 0 : (-sy * o.h) / 2
      const before = toDisplay(o, fx, fy)
      const after = toDisplay(
        { ...nb, rot: o.rot },
        sx === 0 ? 0 : (-sx * nb.w) / 2,
        sy === 0 ? 0 : (-sy * nb.h) / 2,
      )
      expect(
        Math.hypot(before.x - after.x, before.y - after.y),
        `${handle} ${JSON.stringify(o)}`,
      ).toBeLessThan(1e-7)
    }
  })

  it('aspect lock keeps the ratio; Alt resizes about the centre', () => {
    const o = { cx: 100, cy: 100, w: 100, h: 50, rot: 0 }
    const a = resizeBox(o, 'se', 250, 130, { keepAspect: true })
    expect(a.w / a.h).toBeCloseTo(2, 9)
    const c = resizeBox(o, 'e', 200, 100, { fromCenter: true })
    expect([c.cx, c.cy, c.w]).toEqual([100, 100, 200])
  })

  it('rotation handle: 0 degrees above the centre, 15 degree snap', () => {
    expect(rotationFor({ cx: 0, cy: 0 }, 0, -50, false)).toBeCloseTo(0)
    expect(rotationFor({ cx: 0, cy: 0 }, 50, 0, false)).toBeCloseTo(90)
    expect(rotationFor({ cx: 0, cy: 0 }, 50, -45, true)).toBe(45)
  })

  it('drag creates normalised boxes; tiny drags are ignored except for marks which become a default bar', () => {
    const o = fromDrag('rect', 0, 300, 200, 100, 50, DEFAULT_STYLE)!
    expect([o.cx, o.cy, o.w, o.h]).toEqual([200, 125, 200, 150])
    expect(fromDrag('rect', 0, 10, 10, 11, 11, DEFAULT_STYLE)).toBeNull()
    expect(fromDrag('highlight', 0, 100, 100, 101, 100, DEFAULT_STYLE)!.w).toBe(120)
    const ln = fromDrag('line', 0, 50, 80, 10, 20, DEFAULT_STYLE)!
    expect((ln as unknown as { flipX: boolean }).flipX).toBe(true)
    expect((ln as unknown as { flipY: boolean }).flipY).toBe(true)
    expect(defaultAt('draw', 0, 1, 1, DEFAULT_STYLE)).toBeNull()
    expect(defaultAt('text', 0, 100, 100, DEFAULT_STYLE)!.kind).toBe('text')
    expect(newText(0, 1, 2, DEFAULT_STYLE).text).toBe('Text')
  })

  it('ink strokes are stored relative to their bounding-box centre', () => {
    const o = inkFrom(2, [[10, 10, 30, 50, 50, 10]], '#000000', 2)!
    expect([o.cx, o.cy, o.w, o.h, o.bw, o.bh]).toEqual([30, 30, 40, 40, 40, 40])
    expect(o.strokes[0]).toEqual([-20, -20, 0, 20, 20, -20])
    expect(inkFrom(0, [], '#000000', 2)).toBeNull()
    const pts = corners({ cx: 0, cy: 0, w: 10, h: 10, rot: 90 })
    expect(pts[0]!.x).toBeCloseTo(5)
  })
})
