/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import {
  PDFArray,
  PDFCheckBox,
  PDFDict,
  PDFDocument,
  PDFDropdown,
  PDFName,
  PDFNumber,
  PDFOptionList,
  PDFRadioGroup,
  PDFRef,
  PDFSignature,
  PDFStream,
  PDFTextField,
  StandardFonts,
  type PDFField,
  type PDFPage,
} from '@cantoo/pdf-lib'
import { PdfError } from '../errors'
import { graphicsDepth, nums } from '../annotate/pdfOps'
import type { FontService } from '../fonts/fontService'
import { normalizeText, unsupportedMessage } from '../fonts/coverage'
import { FORM_LIMITS, type FieldValue, type FormField, type FormModel } from './model'
import { readForm, refKey, daFontSize } from './readForm'
import { buildTextAppearance, colorOpsFromDA, hexText } from './textAppearance'

export interface WriteOptions {
  values: Readonly<Record<string, FieldValue>>
  mode: 'fillable' | 'flatten'
  /** Hybrid XFA forms: the user agreed to remove the XFA layer. */
  removeXfa: boolean
  fonts: FontService
}
export interface Problem {
  name: string
  reason: string
}
export interface WriteResult {
  bytes: Uint8Array
  written: number
  failed: Problem[]
  notFlattened: Problem[]
  emptyRequired: string[]
  notes: string[]
  model: FormModel
}

const same = (a: FieldValue, b: FieldValue) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((x, i) => x === b[i])
    : a === b

export async function writeForm(bytes: Uint8Array, o: WriteOptions): Promise<WriteResult> {
  const { model, doc } = await readForm(bytes)
  if (model.pureXfa)
    throw new PdfError(
      'unsupported',
      'This form uses XFA, an Adobe format that browsers cannot fill. Open it in Adobe Acrobat Reader, or ask the issuer for a standard PDF.',
    )
  if (model.hasXfa && !o.removeXfa)
    throw new PdfError(
      'unsupported',
      'This form also contains an XFA layer, which many viewers prefer over the standard fields. Confirm that the XFA layer may be removed from your copy to continue.',
    )
  if (model.fields.length === 0)
    throw new PdfError('unsupported', 'This PDF has no fillable fields.')
  const form = doc.getForm()
  const byKey = new Map<string, PDFField>(form.getFields().map((f) => [refKey(f.ref), f]))
  const helv = await doc.embedFont(StandardFonts.Helvetica)
  const winAnsi = new Set(helv.getCharacterSet())
  const failed: Problem[] = []
  const notes: string[] = []
  let written = 0
  const dirty: PDFField[] = []

  for (const mf of model.fields) {
    const v = o.values[mf.key]
    if (v === undefined || same(v, mf.value)) continue
    const f = byKey.get(mf.key)
    if (!f) {
      failed.push({ name: mf.name, reason: 'The field could not be matched to the PDF.' })
      continue
    }
    if (mf.disabledReason) {
      failed.push({ name: mf.name, reason: mf.disabledReason })
      continue
    }
    try {
      if (await writeOne(doc, o.fonts, f, mf, v, winAnsi, dirty)) written++
    } catch (e) {
      failed.push({
        name: mf.name,
        reason: e instanceof Error ? e.message : 'The value could not be written.',
      })
    }
  }
  for (const f of dirty) {
    try {
      ;(f as PDFTextField).defaultUpdateAppearances(helv)
    } catch (e) {
      failed.push({
        name: f.getName(),
        reason: e instanceof Error ? e.message : 'Its appearance could not be drawn.',
      })
    }
  }
  if (model.hasXfa) {
    form.deleteXFA()
    notes.push(
      'The XFA layer was removed from this copy, so every viewer shows the standard fields.',
    )
  }
  const notFlattened: Problem[] = []
  if (o.mode === 'flatten') flatten(doc, form.getFields(), notFlattened, helv, notes)
  if (model.hasScripts)
    notes.push(
      'This PDF contains scripts. They were not run and were not changed.' +
        (o.mode === 'flatten' ? ' Field scripts were removed with the fields.' : ''),
    )
  if (model.signed)
    notes.push('This PDF was digitally signed. Saving changes breaks that signature.')
  if (model.fields.some((f) => f.calculated))
    notes.push(
      'Some fields are calculated by the form’s own scripts. This tool does not run scripts, so their values were not recalculated.',
    )
  const emptyRequired = model.fields
    .filter((f) => f.required && !f.disabledReason)
    .filter((f) => {
      const v = o.values[f.key] ?? f.value
      return Array.isArray(v) ? v.length === 0 : v === '' || v === false
    })
    .map((f) => f.name)
  const out = await doc.save({ updateFieldAppearances: false })
  return { bytes: out, written, failed, notFlattened, emptyRequired, notes, model }
}

async function writeOne(
  doc: PDFDocument,
  fonts: FontService,
  f: PDFField,
  mf: FormField,
  v: FieldValue,
  winAnsi: Set<number>,
  dirty: PDFField[],
): Promise<boolean> {
  if (f instanceof PDFTextField) {
    if (typeof v !== 'string') throw new Error('Expected text.')
    let s = normalizeText(v)
    if (!mf.multiline) s = s.replace(/\r\n|\r|\n/g, ' ')
    if (mf.maxLen !== undefined && [...s].length > mf.maxLen)
      throw new Error(`This field is limited to ${mf.maxLen} characters.`)
    const plain = [...s].every((ch) => ch === '\n' || winAnsi.has(ch.codePointAt(0)!))
    if (plain) {
      f.setText(s === '' ? undefined : s)
      dirty.push(f)
    } else await setCustomText(doc, fonts, f, mf, s)
    return true
  }
  if (f instanceof PDFCheckBox) {
    if (typeof v !== 'boolean') throw new Error('Expected on or off.')
    if (v) f.check()
    else f.uncheck()
    return true
  }
  if (f instanceof PDFRadioGroup) {
    if (typeof v !== 'string') throw new Error('Expected one choice.')
    if (v === '') f.clear()
    else f.select(v)
    return true
  }
  if (f instanceof PDFDropdown) {
    const arr = Array.isArray(v) ? v : [String(v)]
    const s = arr.map(normalizeText)
    const inList = s.every((x) => mf.options.some((op) => op.value === x))
    const plain = s.every((x) => [...x].every((ch) => winAnsi.has(ch.codePointAt(0)!)))
    if (s.length === 0 || s[0] === '') f.clear()
    else if (inList && plain) {
      f.select(s)
      dirty.push(f)
    } else if (!inList && !mf.editable) throw new Error('That choice is not in the list.')
    else {
      for (const x of s) await assertWritable(fonts, x)
      const ac = f.acroField as unknown as { setValues(v: unknown[]): void }
      ac.setValues(s.map(hexText))
      await setCustomAp(doc, fonts, f, mf, s[0]!)
    }
    return true
  }
  if (f instanceof PDFOptionList) {
    const s = (Array.isArray(v) ? v : [String(v)]).map(normalizeText)
    if (s.length === 0) f.clear()
    else {
      f.select(s)
      dirty.push(f)
    }
    return true
  }
  throw new Error('This kind of field cannot be filled.')
}

async function assertWritable(fonts: FontService, s: string) {
  const { unsupported } = await fonts.prepare(
    { family: 'noto', bold: false, italic: false },
    s.replace(/\n/g, ' '),
  )
  if (unsupported.length) throw new Error(unsupportedMessage(unsupported, 'This field'))
}

async function setCustomText(
  doc: PDFDocument,
  fonts: FontService,
  f: PDFTextField,
  mf: FormField,
  s: string,
) {
  await assertWritable(fonts, s)
  if (mf.widgets.some((w) => w.mkRotation % 360 !== 0))
    throw new Error(
      'This field is rotated in the form, so values outside Western European text cannot be drawn in it.',
    )
  f.acroField.setValue(hexText(s))
  await setCustomAp(doc, fonts, f, mf, s)
}

async function setCustomAp(
  doc: PDFDocument,
  fonts: FontService,
  f: PDFField,
  mf: FormField,
  s: string,
) {
  if (mf.widgets.some((w) => w.mkRotation % 360 !== 0))
    throw new Error(
      'This field is rotated in the form, so values outside Western European text cannot be drawn in it.',
    )
  const da = f.acroField.getDefaultAppearance() ?? ''
  for (const w of f.acroField.getWidgets()) {
    const rect = w.getRectangle()
    const ref = await buildTextAppearance(doc, fonts, {
      value: s,
      size: daFontSize(da),
      alignment: mf.alignment,
      multiline: mf.multiline,
      comb: mf.comb,
      maxLen: mf.maxLen,
      colorOps: colorOpsFromDA(da),
      width: rect.width,
      height: rect.height,
    })
    w.setNormalAppearance(ref)
  }
}

// ---------------------------------------------------------------------------------------------------------------
// Own flatten (see the plan, section 2.8): the normal appearance of every visible widget is drawn on the page with
// the mapping the PDF specification prescribes (appearance box, transformed by /Matrix, fitted into /Rect).

const num = (a: PDFArray, i: number) => a.lookupMaybe(i, PDFNumber)?.asNumber() ?? 0

export function appearanceMatrix(
  bbox: number[],
  matrix: number[],
  rect: number[],
): [number, number, number, number, number, number] {
  const [m0, m1, m2, m3, m4, m5] = matrix as [number, number, number, number, number, number]
  const xs: number[] = []
  const ys: number[] = []
  for (const [x, y] of [
    [bbox[0]!, bbox[1]!],
    [bbox[2]!, bbox[1]!],
    [bbox[2]!, bbox[3]!],
    [bbox[0]!, bbox[3]!],
  ] as const) {
    xs.push(m0 * x + m2 * y + m4)
    ys.push(m1 * x + m3 * y + m5)
  }
  const tx0 = Math.min(...xs)
  const ty0 = Math.min(...ys)
  const tw = Math.max(...xs) - tx0
  const th = Math.max(...ys) - ty0
  const rw = rect[2]! - rect[0]!
  const rh = rect[3]! - rect[1]!
  const sx = tw > 0 ? rw / tw : 1
  const sy = th > 0 ? rh / th : 1
  return [sx, 0, 0, sy, rect[0]! - tx0 * sx, rect[1]! - ty0 * sy]
}

function apStream(
  doc: PDFDocument,
  w: ReturnType<PDFField['acroField']['getWidgets']>[number],
  on: boolean,
): PDFRef | null {
  const n = w.AP()?.get(PDFName.of('N'))
  if (!n) return null
  const target = n instanceof PDFRef ? doc.context.lookup(n) : n
  if (target instanceof PDFStream) return n instanceof PDFRef ? n : null
  if (target instanceof PDFDict) {
    const as = w.getAppearanceState()?.decodeText()
    let name = as
    if (!name || name === 'Off') name = on ? w.getOnValue()?.decodeText() : undefined
    if (!name || name === 'Off') name = as
    if (!name) return null
    const s = target.get(PDFName.of(name))
    return s instanceof PDFRef && doc.context.lookup(s) instanceof PDFStream ? s : null
  }
  return null
}

function flatten(
  doc: PDFDocument,
  fields: PDFField[],
  notFlattened: Problem[],
  helv: Awaited<ReturnType<PDFDocument['embedFont']>>,
  notes: string[],
) {
  const pageOf = new Map<string, { page: PDFPage; idx: number }>()
  doc.getPages().forEach((p, idx) => {
    const a = p.node.Annots()
    if (a)
      for (let i = 0; i < a.size(); i++) {
        const r = a.get(i)
        if (r instanceof PDFRef) pageOf.set(refKey(r), { page: p, idx })
      }
  })
  const draw = new Map<PDFPage, string>()
  const remove = new Map<PDFPage, Set<string>>()
  let skipped = 0
  for (const f of fields) {
    const on =
      f instanceof PDFCheckBox
        ? f.isChecked()
        : f instanceof PDFRadioGroup
          ? (f.getSelected() ?? '') !== ''
          : false
    for (const w of f.acroField.getWidgets()) {
      const wref = w.dict.context.getObjectRef(w.dict)
      const where = wref ? pageOf.get(refKey(wref)) : undefined
      if (!wref || !where) {
        notFlattened.push({ name: f.getName(), reason: 'The field is not on any page.' })
        continue
      }
      ;(remove.get(where.page) ?? remove.set(where.page, new Set()).get(where.page)!).add(
        refKey(wref),
      )
      const fl = w.F()?.asNumber() ?? 0
      if (fl & ((1 << 1) | (1 << 5))) {
        skipped++
        continue
      }
      let ref = apStream(doc, w, f instanceof PDFCheckBox ? on : false)
      if (
        !ref &&
        (f instanceof PDFTextField || f instanceof PDFDropdown || f instanceof PDFOptionList)
      ) {
        try {
          f.defaultUpdateAppearances(helv)
        } catch {
          /* reported below */
        }
        ref = apStream(doc, w, false)
      }
      if (!ref) {
        // checkboxes and radios that are off have no appearance to draw: that is correct, not a loss
        if (f instanceof PDFCheckBox || f instanceof PDFRadioGroup || f instanceof PDFSignature)
          continue
        notFlattened.push({ name: f.getName(), reason: 'The field has no appearance to draw.' })
        continue
      }
      const st = doc.context.lookup(ref) as PDFStream
      const res = st.dict.lookup(PDFName.of('Resources'))
      if (res instanceof PDFDict) {
        const xo = res.lookup(PDFName.of('XObject'))
        if (xo instanceof PDFDict && xo.values().some((v) => v === ref)) {
          notFlattened.push({
            name: f.getName(),
            reason: 'Its appearance refers to itself and was skipped.',
          })
          continue
        }
      }
      const bb = st.dict.lookupMaybe(PDFName.of('BBox'), PDFArray)
      const mx = st.dict.lookupMaybe(PDFName.of('Matrix'), PDFArray)
      const rr = w.Rect()
      if (!bb || !rr) {
        notFlattened.push({ name: f.getName(), reason: 'The field has no usable appearance box.' })
        continue
      }
      const box = [num(bb, 0), num(bb, 1), num(bb, 2), num(bb, 3)]
      const rect = [num(rr, 0), num(rr, 1), num(rr, 2), num(rr, 3)]
      const rectN = [
        Math.min(rect[0]!, rect[2]!),
        Math.min(rect[1]!, rect[3]!),
        Math.max(rect[0]!, rect[2]!),
        Math.max(rect[1]!, rect[3]!),
      ]
      const matrix = mx
        ? [num(mx, 0), num(mx, 1), num(mx, 2), num(mx, 3), num(mx, 4), num(mx, 5)]
        : [1, 0, 0, 1, 0, 0]
      const a = appearanceMatrix(box, matrix, rectN)
      const nm = where.page.node.newXObject('OTFlat', ref).toString().slice(1)
      draw.set(where.page, (draw.get(where.page) ?? '') + `q\n${nums(...a)} cm\n/${nm} Do\nQ\n`)
    }
  }
  for (const [page, text] of draw) {
    const depth = graphicsDepth(page)
    const pad = depth && depth > 0 ? 'Q\n'.repeat(Math.min(depth, 1000)) : ''
    page.node.normalize()
    page.node.addContentStream(doc.context.register(doc.context.flateStream(`${pad}${text}`)))
  }
  for (const [page, refs] of remove) {
    const annots = page.node.Annots()
    if (!annots) continue
    for (let i = annots.size() - 1; i >= 0; i--) {
      const r = annots.get(i)
      if (r instanceof PDFRef && refs.has(refKey(r))) annots.remove(i)
    }
  }
  doc.catalog.delete(PDFName.of('AcroForm'))
  if (skipped) notes.push(`${skipped} hidden field(s) were left out.`)
}

export const FORM_MAX = FORM_LIMITS.maxFields
