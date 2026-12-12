// @vitest-environment node
import { DevError } from '../dev/errors'
import { MAX_SVG_BYTES, MAX_SVG_SIDE, prepareSvg } from './svg'

const fails = (fn: () => unknown): string => {
  try {
    fn()
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected a DevError')
}
const X = 'xmlns="http://www.w3.org/2000/svg"'
const one = { scale: 1 }

describe('SVG preparation (checks before drawing through <img>)', () => {
  it('reads width/height with units', () => {
    const r = prepareSvg(`<svg ${X} width="2in" height="1in"><rect/></svg>`, one)
    expect([r.naturalWidth, r.naturalHeight]).toEqual([192, 96])
    expect(prepareSvg(`<svg ${X} width="72pt" height="36pt"/>`, one)).toMatchObject({
      naturalWidth: 96,
      naturalHeight: 48,
    })
    expect(prepareSvg(`<svg ${X} width="10mm" height="25.4mm"/>`, one).naturalHeight).toBeCloseTo(
      96,
      6,
    )
    expect(prepareSvg(`<svg ${X} width="100px" height="50"/>`, { scale: 3 })).toMatchObject({
      width: 300,
      height: 150,
    })
  })
  it('falls back to the viewBox, then to 300x150, with a warning', () => {
    const a = prepareSvg(`<svg ${X} viewBox="0 0 40 20"/>`, one)
    expect([a.naturalWidth, a.naturalHeight]).toEqual([40, 20])
    expect(a.warnings.join(' ')).toContain('viewBox')
    const b = prepareSvg(`<svg ${X} width="100" viewBox="0 0 40 20"/>`, one)
    expect([b.naturalWidth, b.naturalHeight]).toEqual([100, 50])
    const c = prepareSvg(`<svg ${X} width="50%" height="50%"/>`, one)
    expect([c.naturalWidth, c.naturalHeight]).toEqual([300, 150])
    expect(c.warnings.join(' ')).toContain('300 x 150')
  })
  it('sets explicit pixel size and a viewBox on the root, and adds a missing namespace', () => {
    const r = prepareSvg('<svg width="10" height="5"><rect width="10" height="5"/></svg>', {
      scale: 2,
    })
    expect(r.svg).toContain('xmlns="http://www.w3.org/2000/svg"')
    expect(r.svg).toMatch(/<svg width="20" height="10" /)
    expect(r.svg).toContain('viewBox="0 0 10 5"')
    expect((r.svg.match(/width=/g) ?? []).length).toBe(2) // root + rect
  })
  it('target width keeps the aspect ratio', () => {
    const r = prepareSvg(`<svg ${X} width="200" height="100"/>`, { scale: 1, targetWidth: 50 })
    expect([r.width, r.height]).toEqual([50, 25])
  })
  it('removes scripts and event handlers (they never run in <img>, but the copy stays inert)', () => {
    const r = prepareSvg(
      `<svg ${X} width="1" height="1" onload="alert(1)"><script>alert(2)</script><script href="x"/><rect onclick='x()' width="1"/></svg>`,
      one,
    )
    expect(r.svg).not.toMatch(/script|onload|onclick|alert/i)
    expect(r.warnings.join(' ')).toContain('Scripts')
  })
  it('refuses references to outside files and addresses', () => {
    const bad = [
      '<image href="https://example.com/a.png"/>',
      '<image xlink:href="http://x/y.png"/>',
      '<image href="//evil/y.png"/>',
      '<image href="file.png"/>',
      '<use href="other.svg#a"/>',
      '<rect style="fill:url(https://x/y)"/>',
      '<style>@import url(https://x/a.css);</style>',
      '<style>.a{background:url("http://x/b.png")}</style>',
      '<rect fill="url(other.svg#g)"/>',
    ]
    for (const b of bad)
      expect(
        fails(() => prepareSvg(`<svg ${X} width="1" height="1">${b}</svg>`, one)),
        b,
      ).toMatch(/outside|@import/)
  })
  it('allows internal references, embedded data images and plain links', () => {
    const ok = [
      '<defs><linearGradient id="g"/></defs><rect fill="url(#g)"/>',
      '<use href="#a"/>',
      '<image href="data:image/png;base64,AAAA"/>',
      '<a href="https://example.com"><rect/></a>',
      '<a xlink:href="https://example.com"><rect/></a>',
    ]
    for (const g of ok)
      expect(() => prepareSvg(`<svg ${X} width="1" height="1">${g}</svg>`, one), g).not.toThrow()
    expect(
      prepareSvg(`<svg ${X} width="1" height="1"><a href="https://x.test"><rect/></a></svg>`, one)
        .svg,
    ).not.toContain('x.test')
  })
  it('refuses entities, style-sheet links, foreignObject, non-SVG and empty input; comments are dropped', () => {
    expect(fails(() => prepareSvg(`<!DOCTYPE svg [<!ENTITY a "b">]><svg ${X}/>`, one))).toContain(
      'entities',
    )
    expect(fails(() => prepareSvg(`<?xml-stylesheet href="a.css"?><svg ${X}/>`, one))).toContain(
      'style sheet',
    )
    expect(fails(() => prepareSvg(`<svg ${X}><foreignObject/></svg>`, one))).toContain(
      'foreignObject',
    )
    expect(fails(() => prepareSvg('<html></html>', one))).toContain('not look like an SVG')
    expect(fails(() => prepareSvg('', one))).toContain('empty')
    expect(fails(() => prepareSvg('x'.repeat(MAX_SVG_BYTES + 1), one))).toContain('limit')
    expect(
      prepareSvg(`<svg ${X} width="1" height="1"><!-- <script>x</script> @import --></svg>`, one)
        .svg,
    ).not.toContain('<!--')
    expect(() =>
      prepareSvg(
        `<!DOCTYPE svg PUBLIC "-//W3C//DTD SVG 1.1//EN" "http://www.w3.org/Graphics/SVG/1.1/DTD/svg11.dtd"><svg ${X} width="1" height="1"/>`,
        one,
      ),
    ).not.toThrow()
  })
  it('limits output size', () => {
    expect(fails(() => prepareSvg(`<svg ${X} width="10000" height="10000"/>`, one))).toContain(
      'megapixels',
    )
    expect(
      fails(() =>
        prepareSvg(`<svg ${X} width="10" height="10"/>`, {
          scale: 1,
          targetWidth: MAX_SVG_SIDE + 1,
        }),
      ),
    ).toContain('pixels per side')
    expect(fails(() => prepareSvg(`<svg ${X} width="10" height="10"/>`, { scale: 0 }))).toContain(
      'at least 1',
    )
  })
})
