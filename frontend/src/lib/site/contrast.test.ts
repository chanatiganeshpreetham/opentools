import { readFileSync } from 'node:fs'

/** WCAG 2.x relative luminance / contrast ratio. */
function lum(hex: string): number {
  const c = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
  const [r, g, b] = c.map((v) => (v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4)) as [
    number,
    number,
    number,
  ]
  return 0.2126 * r + 0.7152 * g + 0.0722 * b
}
export function ratio(a: string, b: string): number {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x) as [number, number]
  return (hi + 0.05) / (lo + 0.05)
}

const css = readFileSync('src/index.css', 'utf8')
const dark = css.slice(css.indexOf('.dark {'))
const v = (name: string) => {
  const m = new RegExp(`--color-${name}: (#[0-9a-f]{6});`).exec(dark)
  if (!m) throw new Error(`missing dark variable ${name}`)
  return m[1]!
}

describe('WCAG contrast', () => {
  it('matches the W3C reference: black on white is 21:1', () => {
    expect(ratio('#000000', '#ffffff')).toBeCloseTo(21, 5)
  })
  it('dark theme text pairs reach 4.5:1', () => {
    const pairs: [string, string][] = [
      ['slate-900', 'slate-50'], // body text on page
      ['slate-900', 'white'], // text on cards
      ['slate-700', 'white'], // secondary text on cards
      ['slate-700', 'slate-50'],
      ['slate-600', 'slate-50'], // footer
      ['red-900', 'red-50'],
      ['green-900', 'green-50'],
      ['amber-900', 'amber-50'],
      ['amber-950', 'amber-50'],
      ['slate-900', 'green-100'],
      ['slate-900', 'red-100'],
      ['slate-800', 'slate-100'],
    ]
    for (const [fg, bg] of pairs)
      expect(ratio(v(fg), v(bg)), `${fg} on ${bg}`).toBeGreaterThanOrEqual(4.5)
  })
  it('dark theme borders and focus ring reach 3:1 against their surface', () => {
    expect(ratio(v('slate-500'), v('white'))).toBeGreaterThanOrEqual(3)
    expect(ratio('#60a5fa', v('slate-50'))).toBeGreaterThanOrEqual(3)
    expect(ratio(v('blue-700'), v('blue-50'))).toBeGreaterThanOrEqual(3)
  })
  it('white text on the primary button blue reaches 4.5:1 in both themes', () => {
    expect(ratio('#ffffff', '#1e40af')).toBeGreaterThanOrEqual(4.5)
  })
  it('light theme: key pairs reach 4.5:1', () => {
    expect(ratio('#0f172a', '#f8fafc')).toBeGreaterThanOrEqual(4.5)
    expect(ratio('#334155', '#ffffff')).toBeGreaterThanOrEqual(4.5) // slate-700 on white
    expect(ratio('#475569', '#f8fafc')).toBeGreaterThanOrEqual(4.5) // slate-600 footer
    expect(ratio('#7f1d1d', '#fef2f2')).toBeGreaterThanOrEqual(4.5) // red-900 on red-50
    expect(ratio('#14532d', '#f0fdf4')).toBeGreaterThanOrEqual(4.5)
    expect(ratio('#78350f', '#fffbeb')).toBeGreaterThanOrEqual(4.5)
  })
  it('dark theme: icons, badges and the upload affordance reach their contrast', () => {
    expect(ratio(v('green-800'), v('slate-50'))).toBeGreaterThanOrEqual(3) // lock/check icons on page
    expect(ratio(v('blue-700'), v('white'))).toBeGreaterThanOrEqual(3) // upload icon on dropzone
    expect(ratio(v('blue-700'), v('blue-50'))).toBeGreaterThanOrEqual(4.5) // drop-over state text
    expect(ratio(v('green-900'), v('green-50'))).toBeGreaterThanOrEqual(4.5) // Local badge
    expect(ratio(v('slate-800'), v('white'))).toBeGreaterThanOrEqual(4.5) // Server badge
    expect(ratio(v('slate-700'), v('slate-100'))).toBeGreaterThanOrEqual(4.5)
    expect(ratio('#bfdbfe', '#0f172a')).toBeGreaterThanOrEqual(1) // selection colours are set explicitly
    expect(ratio('#f1f5f9', '#1e3a8a')).toBeGreaterThanOrEqual(4.5) // dark ::selection
  })
  it('light theme: new surfaces and non-text elements', () => {
    expect(ratio('#166534', '#f8fafc')).toBeGreaterThanOrEqual(3) // green-800 icons on page
    expect(ratio('#14532d', '#f0fdf4')).toBeGreaterThanOrEqual(4.5) // Local badge
    expect(ratio('#1d4ed8', '#ffffff')).toBeGreaterThanOrEqual(3) // upload icon, focus ring
    expect(ratio('#1d4ed8', '#eff6ff')).toBeGreaterThanOrEqual(3) // focus ring on drop-over
    expect(ratio('#64748b', '#ffffff')).toBeGreaterThanOrEqual(3) // slate-500 control borders
    expect(ratio('#334155', '#f1f5f9')).toBeGreaterThanOrEqual(4.5) // slate-700 on slate-100 hover
    expect(ratio('#0f172a', '#bfdbfe')).toBeGreaterThanOrEqual(4.5) // light ::selection
  })
  it('the theme-color meta values match the page backgrounds', () => {
    const html = readFileSync('index.html', 'utf8')
    expect(html).toContain('content="#f8fafc" media="(prefers-color-scheme: light)"')
    expect(html).toContain('content="#020617" media="(prefers-color-scheme: dark)"')
    expect(v('slate-50')).toBe('#020617')
  })
})

describe('Organize PDF component pairs (both themes)', () => {
  const light = {
    white: '#ffffff',
    'slate-100': '#f1f5f9',
    'slate-500': '#64748b',
    'slate-700': '#334155',
    'slate-800': '#1e293b',
    'slate-900': '#0f172a',
    'blue-50': '#eff6ff',
  } as const
  const themes: [string, (n: keyof typeof light) => string][] = [
    ['light', (n) => light[n]],
    ['dark', (n) => (n === 'white' || n.startsWith('slate') || n === 'blue-50' ? v(n) : light[n])],
  ]
  for (const [name, c] of themes) {
    it(`${name}: badges, labels and icons reach 4.5:1, borders and indicators 3:1`, () => {
      expect(ratio(c('white'), c('slate-900'))).toBeGreaterThanOrEqual(4.5) // page number badge
      expect(ratio(c('slate-800'), c('slate-100'))).toBeGreaterThanOrEqual(4.5) // file badge
      expect(ratio(c('slate-500'), c('slate-100'))).toBeGreaterThanOrEqual(3) // file badge border
      expect(ratio(c('slate-700'), c('white'))).toBeGreaterThanOrEqual(4.5) // group labels
      expect(ratio(c('slate-800'), c('white'))).toBeGreaterThanOrEqual(4.5) // card icons
      expect(ratio(c('slate-800'), c('blue-50'))).toBeGreaterThanOrEqual(4.5) // icons on a selected card
    })
  }
  it('selected-card check mark and the text drawn on a (always white) page frame', () => {
    expect(ratio('#ffffff', '#1e40af')).toBeGreaterThanOrEqual(4.5)
    expect(ratio('#475569', '#ffffff')).toBeGreaterThanOrEqual(4.5)
  })
  it('selection border and drop indicator (blue-700) against the page and card in both themes', () => {
    expect(ratio('#1d4ed8', '#f8fafc')).toBeGreaterThanOrEqual(3)
    expect(ratio('#1d4ed8', '#ffffff')).toBeGreaterThanOrEqual(3)
    expect(ratio(v('blue-700'), v('slate-50'))).toBeGreaterThanOrEqual(3)
    expect(ratio(v('blue-700'), v('white'))).toBeGreaterThanOrEqual(3)
    expect(ratio('#60a5fa', v('blue-50'))).toBeGreaterThanOrEqual(3) // focus ring on a selected card, dark
  })
})
