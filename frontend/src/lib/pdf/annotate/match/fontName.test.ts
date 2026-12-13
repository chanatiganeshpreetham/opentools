import { describePicked, fmtSize, parseFontName, toFontSpec, type Category } from './fontName'

type Row = [string, Category, boolean, boolean]
// [raw name from a PDF, category, bold, italic]
const ROWS: Row[] = [
  ['Helvetica', 'sans', false, false],
  ['Helvetica-Bold', 'sans', true, false],
  ['Helvetica-Oblique', 'sans', false, true],
  ['Helvetica-BoldOblique', 'sans', true, true],
  ['Arial', 'sans', false, false],
  ['ArialMT', 'sans', false, false],
  ['Arial-BoldMT', 'sans', true, false],
  ['Arial-ItalicMT', 'sans', false, true],
  ['Arial-BoldItalicMT', 'sans', true, true],
  ['ABCDEF+Arial-BoldItalicMT', 'sans', true, true],
  ['Arial,Bold', 'sans', true, false],
  ['Arial,BoldItalic', 'sans', true, true],
  ['Arial-Black', 'sans', true, false],
  ['ArialNarrow', 'sans', false, false],
  ['ArialNarrow-Bold', 'sans', true, false],
  ['TimesNewRomanPSMT', 'serif', false, false],
  ['TimesNewPSMT', 'serif', false, false],
  ['TimesNewRomanPS-BoldMT', 'serif', true, false],
  ['TimesNewRomanPS-ItalicMT', 'serif', false, true],
  ['TimesNewRomanPS-BoldItalicMT', 'serif', true, true],
  ['Times-Roman', 'serif', false, false],
  ['Times-Bold', 'serif', true, false],
  ['Times-Italic', 'serif', false, true],
  ['Times-BoldItalic', 'serif', true, true],
  ['TimesNewRoman,Italic', 'serif', false, true],
  ['Courier', 'mono', false, false],
  ['Courier-Bold', 'mono', true, false],
  ['Courier-Oblique', 'mono', false, true],
  ['Courier-BoldOblique', 'mono', true, true],
  ['CourierNewPSMT', 'mono', false, false],
  ['CourierNewPS-BoldMT', 'mono', true, false],
  ['CourierNewPS-ItalicMT', 'mono', false, true],
  ['CourierNewPS-BoldItalicMT', 'mono', true, true],
  ['Calibri', 'sans', false, false],
  ['Calibri-Bold', 'sans', true, false],
  ['Calibri-Light', 'sans', false, false],
  ['Calibri-LightItalic', 'sans', false, true],
  ['Calibri-Italic', 'sans', false, true],
  ['Cambria', 'serif', false, false],
  ['Cambria-Bold', 'serif', true, false],
  ['Georgia', 'serif', false, false],
  ['Georgia-BoldItalic', 'serif', true, true],
  ['Verdana', 'sans', false, false],
  ['Verdana-Bold', 'sans', true, false],
  ['Tahoma-Bold', 'sans', true, false],
  ['SegoeUI-Semibold', 'sans', true, false],
  ['SegoeUI-Light', 'sans', false, false],
  ['OpenSans-ExtraBold', 'sans', true, false],
  ['OpenSans-Regular', 'sans', false, false],
  ['Roboto-BlackItalic', 'sans', true, true],
  ['Roboto-Thin', 'sans', false, false],
  ['NotoSans-Regular', 'sans', false, false],
  ['ABCDEF+NotoSans-Bold', 'sans', true, false],
  ['NotoSerif-Italic', 'serif', false, true],
  ['NotoSansMono-Regular', 'mono', false, false],
  ['Consolas', 'mono', false, false],
  ['Consolas-Bold', 'mono', true, false],
  ['Menlo-Regular', 'mono', false, false],
  ['LucidaConsole', 'mono', false, false],
  ['DejaVuSansMono-Bold', 'mono', true, false],
  ['DejaVuSerif', 'serif', false, false],
  ['Garamond-Italic', 'serif', false, true],
  ['Palatino-Roman', 'serif', false, false],
  ['PalatinoLinotype-Bold', 'serif', true, false],
  ['BookAntiqua', 'serif', false, false],
  ['Minion-It', 'serif', false, true],
  ['MinionPro-BoldIt', 'serif', true, true],
  ['SourceSansPro-Semibold', 'sans', true, false],
  ['SourceSerifPro-Regular', 'serif', false, false],
  ['CMR10', 'serif', false, false],
  ['CMBX12', 'serif', true, false],
  ['LiberationSans-Bold', 'sans', true, false],
  ['LiberationSerif', 'serif', false, false],
  ['Lato-Heavy', 'sans', true, false],
  ['Montserrat-ExtraLight', 'sans', false, false],
  ['Helvetica-Light', 'sans', false, false],
  ['Frutiger-Roman', 'sans', false, false],
  ['Univers-Condensed', 'sans', false, false],
  ['Helvetica-Narrow-Bold', 'sans', true, false],
  ['Arial Bold', 'sans', true, false],
  ['Times New Roman Italic', 'serif', false, true],
]

describe('font name parsing', () => {
  it.each(ROWS)('%s -> %s bold=%s italic=%s', (raw, category, bold, italic) => {
    const p = parseFontName(raw)
    expect({ category: p.category, bold: p.bold, italic: p.italic }).toEqual({
      category,
      bold,
      italic,
    })
  })

  it('has at least 50 real-world names in the table', () => {
    expect(ROWS.length).toBeGreaterThanOrEqual(50)
  })

  it('strips only a real subset prefix (six capitals and a plus)', () => {
    expect(parseFontName('ABCDEF+Arial-BoldMT').clean).toBe('Arial-BoldMT')
    expect(parseFontName('/XYZABC+Times-Roman').clean).toBe('Times-Roman')
    expect(parseFontName('AB+Arial').clean).toBe('AB+Arial')
    expect(parseFontName('Abcdef+Arial').clean).toBe('Abcdef+Arial')
  })

  it('unknown or internal names: no claim from the name, pdf.js flags decide, default sans regular', () => {
    for (const raw of ['', '   ', 'g_d0_f1', 'F1', 'font2']) {
      const p = parseFontName(raw)
      expect(p.unknown).toBe(true)
      expect(p).toMatchObject({ category: 'sans', bold: false, italic: false })
    }
    expect(parseFontName('g_d0_f1', { bold: true, italic: true, mono: true })).toMatchObject({
      category: 'mono',
      bold: true,
      italic: true,
    })
    expect(parseFontName('Weird-Font', { serif: true }).category).toBe('serif')
    expect(parseFontName('QuuxFont-Regular')).toMatchObject({
      category: 'sans',
      bold: false,
      italic: false,
    })
  })

  it('pdf.js flags add bold or italic but a "Light" name stays regular', () => {
    expect(parseFontName('Foo', { bold: true }).bold).toBe(true)
    expect(parseFontName('Foo', { italic: true }).italic).toBe(true)
    expect(parseFontName('Foo', { black: true }).bold).toBe(true)
    expect(parseFontName('Calibri-Light', { bold: true }).bold).toBe(false)
  })

  it('a family that merely contains the word black is not bold', () => {
    expect(parseFontName('Blackadder').bold).toBe(false)
    expect(parseFontName('BlackadderITC-Regular').bold).toBe(false)
  })

  it('maps to what we can embed and never to the original font', () => {
    expect(toFontSpec({ category: 'sans', bold: true, italic: false })).toEqual({
      family: 'noto',
      bold: true,
      italic: false,
    })
    expect(toFontSpec({ category: 'serif', bold: false, italic: true })).toEqual({
      family: 'times',
      bold: false,
      italic: true,
    })
    expect(toFontSpec({ category: 'mono', bold: true, italic: true })).toEqual({
      family: 'courier',
      bold: true,
      italic: true,
    })
  })

  it('formats sizes and the announcement', () => {
    expect(fmtSize(12)).toBe('12')
    expect(fmtSize(11.96)).toBe('12')
    expect(fmtSize(9.5)).toBe('9.5')
    expect(
      describePicked({
        original: 'Arial-BoldMT',
        size: 12,
        bold: true,
        italic: false,
        color: '#1a1a1a',
      }),
    ).toBe('Picked: Arial-BoldMT, 12 pt, bold, colour #1a1a1a')
  })
})
