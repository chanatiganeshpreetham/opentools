import type { Box } from '../geometry/pageGeometry'

export type FieldKind =
  'text' | 'checkbox' | 'radio' | 'dropdown' | 'optionlist' | 'signature' | 'button'
export type FieldValue = string | boolean | string[]

export interface FormWidget {
  /** pdf-lib object reference of the widget, e.g. "12 0 R". */
  ref: string
  page: number
  /** Normalised /Rect in user space. */
  rect: Box
  /** Hidden or NoView: not shown. */
  hidden: boolean
  /** Checkbox / radio export value of this widget. */
  onValue?: string
  /** Net rotation of the widget's own content (/MK /R), degrees. */
  mkRotation: number
}

export interface FieldOption {
  value: string
  label: string
}

export interface FormField {
  /** Key = the field's object reference, never its name (names can collide). */
  key: string
  name: string
  tooltip: string
  kind: FieldKind
  readOnly: boolean
  required: boolean
  multiline: boolean
  password: boolean
  comb: boolean
  fileSelect: boolean
  richText: boolean
  multiSelect: boolean
  editable: boolean
  maxLen?: number
  /** 0 left, 1 centre, 2 right */
  alignment: number
  /** Font size from /DA; 0 = automatic. */
  fontSize: number
  options: FieldOption[]
  value: FieldValue
  widgets: FormWidget[]
  /** Calculated by the form's own script (/AA /C): shown, but this tool does not run scripts. */
  calculated: boolean
  /** Why the tool does not let you edit this field, in plain words (empty when editable). */
  disabledReason: string
}

export interface FormModel {
  fields: FormField[]
  pageCount: number
  hasXfa: boolean
  /** XFA form with no real widgets: cannot be filled here. */
  pureXfa: boolean
  signed: boolean
  hasScripts: boolean
  needAppearances: boolean
}

export const FORM_LIMITS = { maxFields: 5000 } as const

/** Display text derived from untrusted PDF strings: control and bidi override characters removed, length capped. */
export function safeLabel(s: string, max = 200): string {
  const t = s
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001f\u007f-\u009f‪-‮⁦-⁩‎‏]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
  return t.length > max ? `${t.slice(0, max - 1)}…` : t
}
