import {
  PDFArray,
  PDFBool,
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
  PDFString,
  PDFHexString,
  PDFTextField,
  PDFButton,
  type PDFField,
} from '@cantoo/pdf-lib'
import { PdfError } from '../errors'
import { normalizeBox } from '../geometry/pageGeometry'
import { loadPdf } from '../ops'
import {
  FORM_LIMITS,
  safeLabel,
  type FieldKind,
  type FieldOption,
  type FieldValue,
  type FormField,
  type FormModel,
  type FormWidget,
} from './model'

const FLAG = {
  readOnly: 1 << 0,
  required: 1 << 1,
  multiline: 1 << 12,
  password: 1 << 13,
  fileSelect: 1 << 20,
  comb: 1 << 24,
  richText: 1 << 25,
  multiSelect: 1 << 21,
  edit: 1 << 18,
}
const WIDGET_HIDDEN = 1 << 1
const WIDGET_NOVIEW = 1 << 5

export const refKey = (r: PDFRef) => `${r.objectNumber} ${r.generationNumber} R`

function text(o: unknown): string {
  return o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : ''
}

/** Font size from a default appearance string such as "/Helv 12 Tf 0 g". 0 means automatic. */
export function daFontSize(da: string | undefined): number {
  const m = /(-?[\d.]+)\s+Tf/.exec(da ?? '')
  const v = m ? Number(m[1]) : 0
  return Number.isFinite(v) && v > 0 ? v : 0
}

function widgetsOf(field: PDFField) {
  return field.acroField.getWidgets()
}

function kindOf(f: PDFField): FieldKind {
  if (f instanceof PDFTextField) return 'text'
  if (f instanceof PDFCheckBox) return 'checkbox'
  if (f instanceof PDFRadioGroup) return 'radio'
  if (f instanceof PDFDropdown) return 'dropdown'
  if (f instanceof PDFOptionList) return 'optionlist'
  if (f instanceof PDFSignature) return 'signature'
  return 'button'
}

function pageIndexByAnnot(doc: PDFDocument): Map<string, number> {
  const m = new Map<string, number>()
  doc.getPages().forEach((p, i) => {
    const annots = p.node.Annots()
    if (!annots) return
    for (let k = 0; k < annots.size(); k++) {
      const r = annots.get(k)
      if (r instanceof PDFRef) m.set(refKey(r), i)
    }
  })
  return m
}

function hasJs(doc: PDFDocument): boolean {
  const root = doc.catalog
  const open = root.lookup(PDFName.of('OpenAction'))
  const isJs = (o: unknown) =>
    o instanceof PDFDict &&
    o.lookup(PDFName.of('S')) instanceof PDFName &&
    (o.lookup(PDFName.of('S')) as PDFName).decodeText() === 'JavaScript'
  if (isJs(open)) return true
  const names = root.lookupMaybe(PDFName.of('Names'), PDFDict)
  return !!names?.has(PDFName.of('JavaScript'))
}

export async function readForm(bytes: Uint8Array): Promise<{ model: FormModel; doc: PDFDocument }> {
  const doc = await loadPdf(bytes)
  const acro = doc.catalog.lookupMaybe(PDFName.of('AcroForm'), PDFDict)
  const hasXfa = !!acro?.has(PDFName.of('XFA'))
  const needAppearances =
    acro?.lookup(PDFName.of('NeedAppearances')) instanceof PDFBool &&
    (acro.lookup(PDFName.of('NeedAppearances')) as PDFBool).asBoolean()
  if (!acro) {
    return {
      doc,
      model: {
        fields: [],
        pageCount: doc.getPageCount(),
        hasXfa: false,
        pureXfa: false,
        signed: false,
        hasScripts: hasJs(doc),
        needAppearances: false,
      },
    }
  }
  let form
  try {
    form = doc.getForm()
  } catch {
    throw new PdfError(
      'invalid',
      'The form fields of this PDF could not be read. The file may be damaged.',
    )
  }
  const pdfFields = form.getFields()
  if (pdfFields.length > FORM_LIMITS.maxFields)
    throw new PdfError(
      'too_large',
      `This form has more than ${FORM_LIMITS.maxFields} fields, which the browser cannot edit reliably.`,
    )
  const annotPage = pageIndexByAnnot(doc)
  const fields: FormField[] = []
  let signed = false
  let scripts = hasJs(doc)
  for (const f of pdfFields) {
    const kind = kindOf(f)
    const af = f.acroField
    const flags = af.getFlags()
    const dict = af.dict
    const aa = dict.lookupMaybe(PDFName.of('AA'), PDFDict)
    if (aa || dict.has(PDFName.of('A'))) scripts = true
    const calculated = !!aa?.has(PDFName.of('C'))
    if (kind === 'signature' && dict.has(PDFName.of('V'))) signed = true
    const widgets: FormWidget[] = []
    for (const w of widgetsOf(f)) {
      const rectArr = w.Rect()
      const nums: number[] = []
      if (rectArr)
        for (let i = 0; i < rectArr.size(); i++)
          nums.push(rectArr.lookupMaybe(i, PDFNumber)?.asNumber() ?? NaN)
      const rect = normalizeBox(nums)
      const wref = w.dict.context.getObjectRef(w.dict)
      const key = wref ? refKey(wref) : ''
      const page = annotPage.get(key)
      if (!rect || page === undefined) continue
      const fl = w.F()?.asNumber() ?? 0
      let onValue: string | undefined
      if (kind === 'checkbox' || kind === 'radio') onValue = w.getOnValue()?.decodeText()
      const mk = w.MK()
      const mkRotation = mk?.lookupMaybe(PDFName.of('R'), PDFNumber)?.asNumber() ?? 0
      widgets.push({
        ref: key,
        page,
        rect,
        hidden: (fl & (WIDGET_HIDDEN | WIDGET_NOVIEW)) !== 0,
        onValue,
        mkRotation,
      })
    }
    if (widgets.length === 0) continue
    let value: FieldValue = ''
    let options: FieldOption[] = []
    let maxLen: number | undefined
    let alignment = 0
    try {
      if (f instanceof PDFTextField) {
        value = f.getText() ?? ''
        maxLen = f.getMaxLength()
        alignment =
          f.getAlignment() === undefined
            ? 0
            : (({ left: 0, center: 1, right: 2 } as Record<string, number>)[
                String(f.getAlignment()).toLowerCase()
              ] ?? 0)
      } else if (f instanceof PDFCheckBox) value = f.isChecked()
      else if (f instanceof PDFRadioGroup) {
        value = f.getSelected() ?? ''
        options = widgets
          .map((w) => w.onValue ?? '')
          .filter(Boolean)
          .map((v) => ({ value: v, label: v }))
      } else if (f instanceof PDFDropdown || f instanceof PDFOptionList) {
        const ac = af as unknown as {
          getOptions(): { value: PDFString | PDFHexString; display?: PDFString | PDFHexString }[]
        }
        options = ac
          .getOptions()
          .map((o) => ({ value: text(o.value), label: text(o.display) || text(o.value) }))
        const sel = f.getSelected()
        value = f instanceof PDFDropdown && !(flags & FLAG.multiSelect) ? (sel[0] ?? '') : sel
      }
    } catch {
      /* a value we cannot read is shown empty; the field stays editable */
    }
    const da =
      af.getDefaultAppearance() ??
      (acro.lookup(PDFName.of('DA')) instanceof PDFString
        ? (acro.lookup(PDFName.of('DA')) as PDFString).decodeText()
        : undefined)
    const name = f.getName()
    const tuObj = dict.lookup(PDFName.of('TU'))
    const readOnly = (flags & FLAG.readOnly) !== 0
    const password = kind === 'text' && (flags & FLAG.password) !== 0
    const fileSelect = kind === 'text' && (flags & FLAG.fileSelect) !== 0
    const richText = kind === 'text' && (flags & FLAG.richText) !== 0
    let disabledReason = ''
    if (kind === 'button')
      disabledReason =
        'This is a button. Buttons in PDFs can run scripts or submit forms, and this tool never does either.'
    else if (readOnly) disabledReason = 'This field is read-only in the form.'
    else if (password)
      disabledReason =
        'Password fields cannot be filled here, because the PDF format does not allow saving their value.'
    else if (fileSelect) disabledReason = 'This field selects a file, which a PDF cannot store.'
    else if (kind === 'signature')
      disabledReason = 'Signature field. Use Edit PDF to add a picture of your signature.'
    fields.push({
      key: refKey(f.ref),
      name,
      tooltip: safeLabel(text(tuObj)),
      kind,
      readOnly,
      required: (flags & FLAG.required) !== 0,
      multiline: kind === 'text' && (flags & FLAG.multiline) !== 0,
      password,
      comb: kind === 'text' && (flags & FLAG.comb) !== 0,
      fileSelect,
      richText,
      multiSelect:
        kind === 'optionlist' || (kind === 'dropdown' && (flags & FLAG.multiSelect) !== 0),
      editable: kind === 'dropdown' && (flags & FLAG.edit) !== 0,
      maxLen,
      alignment,
      fontSize: daFontSize(da),
      options,
      value,
      widgets,
      calculated,
      disabledReason,
    })
  }
  const pureXfa = hasXfa && fields.length === 0
  return {
    doc,
    model: {
      fields,
      pageCount: doc.getPageCount(),
      hasXfa,
      pureXfa,
      signed,
      hasScripts: scripts,
      needAppearances,
    },
  }
}

void PDFArray
void PDFButton
