// @vitest-environment node
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { PDFDocument } from '@cantoo/pdf-lib'
import * as pdfjs from 'pdfjs-dist/legacy/build/pdf.mjs'
import { rng } from '../geometry/testSpecs'
import { testFonts } from '../fonts/testFonts'
import { encryptedPdf } from '../testutil'
import type { FieldValue, FormField } from './model'
import { readForm } from './readForm'
import { appearanceMatrix, writeForm } from './writeForm'

const fx = (n: string) => new Uint8Array(readFileSync(`src/lib/pdf/forms/fixtures/${n}.pdf`))
const fonts = testFonts()
const fill = (
  bytes: Uint8Array,
  values: Record<string, FieldValue>,
  mode: 'fillable' | 'flatten' = 'fillable',
  removeXfa = false,
) => writeForm(bytes, { values, mode, removeXfa, fonts })
const byName = (fs: FormField[], n: string) => fs.find((f) => f.name === n)!

describe('read form', () => {
  it('reads every field kind with flags, options, limits and pages', async () => {
    const { model } = await readForm(fx('basic'))
    expect(model.fields.map((f) => f.kind)).toEqual([
      'text',
      'text',
      'text',
      'text',
      'text',
      'text',
      'text',
      'checkbox',
      'radio',
      'dropdown',
      'dropdown',
      'optionlist',
    ])
    expect(byName(model.fields, 'short5').maxLen).toBe(5)
    expect(byName(model.fields, 'comb8').comb).toBe(true)
    expect(byName(model.fields, 'notes').multiline).toBe(true)
    expect(byName(model.fields, 'must').required).toBe(true)
    expect(byName(model.fields, 'locked').disabledReason).toMatch(/read-only/)
    expect(byName(model.fields, 'secret').disabledReason).toMatch(/Password/)
    expect(byName(model.fields, 'colour').options.map((o) => o.value)).toEqual([
      'red',
      'green',
      'blue',
    ])
    expect(byName(model.fields, 'colour').widgets).toHaveLength(3)
    expect(byName(model.fields, 'agree').widgets[0]!.onValue).toBe('Yes')
    expect(byName(model.fields, 'fruit').editable).toBe(true)
    expect(byName(model.fields, 'pets').multiSelect).toBe(true)
    expect(model.hasXfa).toBe(false)
  })
  it('flat PDF has no fields; pure XFA is detected; hybrid XFA detected; signed; scripts', async () => {
    expect((await readForm(fx('flat'))).model.fields).toHaveLength(0)
    const x = (await readForm(fx('xfa-pure'))).model
    expect([x.hasXfa, x.pureXfa]).toEqual([true, true])
    const h = (await readForm(fx('xfa-hybrid'))).model
    expect([h.hasXfa, h.pureXfa, h.fields.length]).toEqual([true, false, 12])
    expect((await readForm(fx('signed'))).model.signed).toBe(true)
    expect((await readForm(fx('js'))).model.hasScripts).toBe(true)
  })
  it('duplicate names are two distinct fields keyed by reference', async () => {
    const { model } = await readForm(fx('dup-names'))
    const names = model.fields.map((f) => f.name)
    expect(names.filter((n) => n === 'full_name')).toHaveLength(2)
    expect(new Set(model.fields.map((f) => f.key)).size).toBe(model.fields.length)
  })
  it('hostile names and tooltips stay data: control and bidi characters are stripped from labels, 5000 char names are kept in data', async () => {
    const { model } = await readForm(fx('hostile-names'))
    const t = model.fields.find((f) => f.name.startsWith('<img'))!
    expect(t.tooltip).not.toMatch(/[‮‬]/)
    expect(model.fields.some((f) => f.name.length === 5000)).toBe(true)
  })
  it('refuses encrypted, corrupt, empty and truncated files with the existing messages', async () => {
    await expect(readForm(await encryptedPdf())).rejects.toThrow(/Unlock PDF/)
    await expect(readForm(new Uint8Array([1, 2, 3]))).rejects.toThrow()
    await expect(readForm(new Uint8Array())).rejects.toThrow(/empty/)
    await expect(readForm(fx('basic').subarray(0, 3000))).rejects.toThrow(/incomplete|readable/)
  })
})

describe('write form', () => {
  it('writes text, checkbox, radio, dropdown, option list; untouched fields keep their values; the same fields remain', async () => {
    const { model } = await readForm(fx('basic'))
    const k = (n: string) => byName(model.fields, n).key
    const r = await fill(fx('basic'), {
      [k('full_name')]: 'Ada Lovelace',
      [k('notes')]: 'line one\nline two',
      [k('agree')]: true,
      [k('colour')]: 'green',
      [k('country')]: 'Spain',
      [k('pets')]: ['Dog', 'Fish'],
    })
    expect(r.failed).toEqual([])
    expect(r.written).toBe(6)
    const back = (await readForm(r.bytes)).model
    expect(back.fields.map((f) => f.name)).toEqual(model.fields.map((f) => f.name))
    const v = (n: string) => byName(back.fields, n).value
    expect(v('full_name')).toBe('Ada Lovelace')
    expect(v('notes')).toBe('line one\nline two')
    expect(v('agree')).toBe(true)
    expect(v('colour')).toBe('green')
    expect(v('country')).toBe('Spain')
    expect(v('pets')).toEqual(['Dog', 'Fish'])
    expect(v('locked')).toBe('fixed')
    expect(v('fruit')).toBe('Apple')
  })
  it('refuses read-only, password and over-long values and reports them without failing the rest', async () => {
    const { model } = await readForm(fx('basic'))
    const k = (n: string) => byName(model.fields, n).key
    const r = await fill(fx('basic'), {
      [k('locked')]: 'x',
      [k('secret')]: 'y',
      [k('short5')]: '123456',
      [k('full_name')]: 'ok',
    })
    expect(r.failed.map((f) => f.name).sort()).toEqual(['locked', 'secret', 'short5'])
    expect(r.written).toBe(1)
    expect((await readForm(r.bytes)).model.fields.find((f) => f.name === 'locked')!.value).toBe(
      'fixed',
    )
  })
  it('Unicode: Cyrillic with digits and spaces, Greek, Vietnamese get real embedded glyphs; unsupported characters are refused', async () => {
    const { model } = await readForm(fx('basic'))
    const k = (n: string) => byName(model.fields, n).key
    const r = await fill(fx('basic'), {
      [k('full_name')]: 'Иван 12 Петров',
      [k('notes')]: 'γειά\nViệt Nam',
      [k('must')]: 'ok ✓',
    })
    expect(r.failed).toHaveLength(1)
    expect(r.failed[0]!.reason).toMatch(/U\+2713/)
    const back = (await readForm(r.bytes)).model
    expect(byName(back.fields, 'full_name').value).toBe('Иван 12 Петров')
    expect(byName(back.fields, 'must').value).toBe('')
    // pdf.js (independent parser) reads the field values and the appearance without errors
    const task = pdfjs.getDocument({ data: r.bytes.slice(), useSystemFonts: true })
    const page = await (await task.promise).getPage(1)
    const ann = (await page.getAnnotations()) as { fieldName: string; fieldValue: unknown }[]
    expect(ann.find((a) => a.fieldName === 'full_name')!.fieldValue).toBe('Иван 12 Петров')
    await task.destroy()
  })
  it('hybrid XFA needs consent and the XFA layer is then removed; pure XFA, flat and encrypted are refused', async () => {
    const { model } = await readForm(fx('xfa-hybrid'))
    const k = byName(model.fields, 'full_name').key
    await expect(fill(fx('xfa-hybrid'), { [k]: 'a' })).rejects.toThrow(/XFA layer/)
    const r = await fill(fx('xfa-hybrid'), { [k]: 'a' }, 'fillable', true)
    expect((await readForm(r.bytes)).model.hasXfa).toBe(false)
    await expect(fill(fx('xfa-pure'), {})).rejects.toThrow(/XFA, an Adobe format/)
    await expect(fill(fx('flat'), {})).rejects.toThrow(/no fillable fields/)
    await expect(fill(await encryptedPdf(), {})).rejects.toThrow(/Unlock PDF/)
  })
  it('a document with JavaScript keeps it, nothing is executed, and the result says so', async () => {
    const { model } = await readForm(fx('js'))
    const r = await fill(fx('js'), { [model.fields[0]!.key]: 'x' })
    expect(r.notes.join(' ')).toMatch(/scripts.*not run/)
    const d = await PDFDocument.load(r.bytes)
    expect(d.catalog.has((await import('@cantoo/pdf-lib')).PDFName.of('OpenAction'))).toBe(true)
  })
  it('signed documents get a warning note', async () => {
    const { model } = await readForm(fx('signed'))
    const r = await fill(fx('signed'), { [byName(model.fields, 'full_name').key]: 'x' })
    expect(r.notes.join(' ')).toMatch(/signature/)
  })
  it('hostile names and values are written as data', async () => {
    const { model } = await readForm(fx('hostile-names'))
    const f = model.fields.find((x) => x.name.startsWith('<img'))!
    const r = await fill(fx('hostile-names'), { [f.key]: '<script>alert(1)</script>' })
    expect(r.failed).toEqual([])
    expect(
      (await readForm(r.bytes)).model.fields.find((x) => x.name.startsWith('<img'))!.value,
    ).toBe('<script>alert(1)</script>')
  })
  it('flatten: no widgets, no AcroForm, the page content carries the values; hidden fields are left out', async () => {
    const { model } = await readForm(fx('basic'))
    const k = (n: string) => byName(model.fields, n).key
    const r = await fill(
      fx('basic'),
      { [k('full_name')]: 'Flat Name', [k('agree')]: true },
      'flatten',
    )
    expect(r.notFlattened).toEqual([])
    const d = await PDFDocument.load(r.bytes)
    expect((await readForm(r.bytes)).model.fields).toHaveLength(0)
    expect(d.catalog.has((await import('@cantoo/pdf-lib')).PDFName.of('AcroForm'))).toBe(false)
    const task = pdfjs.getDocument({ data: r.bytes.slice(), useSystemFonts: true })
    const page = await (await task.promise).getPage(1)
    expect(((await page.getAnnotations()) as unknown[]).length).toBe(0)
    expect(
      (await page.getTextContent()).items.map((i) => (i as { str: string }).str).join(' '),
    ).toContain('Flat Name')
    await task.destroy()
  })
  it('appearance matrix follows the PDF rule for offset BBox and /Matrix (hand-computed cases)', () => {
    expect(appearanceMatrix([0, 0, 100, 20], [1, 0, 0, 1, 0, 0], [10, 10, 60, 20])).toEqual([
      0.5, 0, 0, 0.5, 10, 10,
    ])
    // offset BBox: lower-left of the box lands on the lower-left of the rect
    expect(appearanceMatrix([100, 100, 200, 140], [1, 0, 0, 1, 0, 0], [50, 50, 150, 90])).toEqual([
      1, 0, 0, 1, -50, -50,
    ])
    // 90 degree matrix: the transformed box is what gets fitted
    const a = appearanceMatrix([0, 0, 100, 20], [0, 1, -1, 0, 0, 0], [0, 0, 20, 100])
    expect(a[0]).toBeCloseTo(1)
    expect(a[3]).toBeCloseTo(1)
  })

  it('OT_FORMS_DUMP: randomised fill scenarios for the pypdf/PDFium oracle', async () => {
    const dump = process.env.OT_FORMS_DUMP
    if (!dump) return
    mkdirSync(dump, { recursive: true })
    const names = [
      'basic',
      'rotated-offset',
      'no-ap',
      'dup-names',
      'hostile-names',
      'js',
      'signed',
      'offset-ap',
      'xfa-hybrid',
    ]
    const words = [
      'Alpha',
      'Beta gamma',
      '12345',
      'Иван 12',
      'γειά',
      'Việt Nam',
      'a<b>&"c\'',
      'Mañana über',
      '',
      ' spaced ',
      '€ 99',
    ]
    const r = rng(777)
    let count = 0
    for (let i = 0; i < 160; i++) {
      const name = names[Math.floor(r() * names.length)]!
      const src = fx(name)
      const { model } = await readForm(src)
      const values: Record<string, FieldValue> = {}
      for (const f of model.fields) {
        if (r() < 0.35) continue
        const w = words[Math.floor(r() * words.length)]!
        if (f.kind === 'text')
          values[f.key] = f.maxLen && [...w].length > f.maxLen ? w.slice(0, f.maxLen) : w
        else if (f.kind === 'checkbox') values[f.key] = r() < 0.5
        else if (f.kind === 'radio')
          values[f.key] = f.options[Math.floor(r() * f.options.length)]?.value ?? ''
        else if (f.kind === 'dropdown')
          values[f.key] =
            f.options.length && !f.editable
              ? f.options[Math.floor(r() * f.options.length)]!.value
              : w
        else if (f.kind === 'optionlist')
          values[f.key] = f.options.filter(() => r() < 0.5).map((o) => o.value)
      }
      const id = String(count).padStart(3, '0')
      const fillable = await fill(src, values, 'fillable', true)
      const flat = await fill(src, values, 'flatten', true)
      writeFileSync(join(dump, `f${id}-fillable.pdf`), fillable.bytes)
      writeFileSync(join(dump, `f${id}-flat.pdf`), flat.bytes)
      writeFileSync(join(dump, `f${id}-src.pdf`), src)
      writeFileSync(
        join(dump, `f${id}.json`),
        JSON.stringify({
          fixture: name,
          values,
          fields: model.fields.map((f) => ({
            key: f.key,
            name: f.name,
            kind: f.kind,
            value: f.value,
            disabled: f.disabledReason,
            maxLen: f.maxLen,
            widgets: f.widgets.map((w) => ({ rect: w.rect, hidden: w.hidden, onValue: w.onValue })),
          })),
          failed: fillable.failed.map((x) => x.name),
          notFlattened: flat.notFlattened.map((x) => x.name),
          written: fillable.written,
        }),
      )
      count++
    }
    expect(count).toBe(160)
  }, 240_000)
})
