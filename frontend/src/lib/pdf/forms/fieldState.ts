import type { FieldValue } from './model'

export interface FormState {
  values: Record<string, FieldValue>
  past: Record<string, FieldValue>[]
  future: Record<string, FieldValue>[]
  /** Typing in one field is one undo step: gesture = field key while it has focus. */
  gesture: string | null
}
export type FormAction =
  | { type: 'set'; key: string; value: FieldValue; gesture?: string }
  | { type: 'endGesture' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'reset'; values: Record<string, FieldValue> }

export const MAX_FORM_HISTORY = 200

export const initialForm = (values: Record<string, FieldValue> = {}): FormState => ({
  values,
  past: [],
  future: [],
  gesture: null,
})

export function formReducer(s: FormState, a: FormAction): FormState {
  switch (a.type) {
    case 'set': {
      const g = a.gesture ?? null
      const coalesce = g !== null && s.gesture === g
      return {
        values: { ...s.values, [a.key]: a.value },
        past: coalesce ? s.past : [...s.past, s.values].slice(-MAX_FORM_HISTORY),
        future: [],
        gesture: g,
      }
    }
    case 'endGesture':
      return s.gesture === null ? s : { ...s, gesture: null }
    case 'undo': {
      const p = s.past[s.past.length - 1]
      return p
        ? { values: p, past: s.past.slice(0, -1), future: [s.values, ...s.future], gesture: null }
        : s
    }
    case 'redo': {
      const f = s.future[0]
      return f
        ? { values: f, past: [...s.past, s.values], future: s.future.slice(1), gesture: null }
        : s
    }
    case 'reset':
      return initialForm(a.values)
  }
}

/** Tab order: page, then top to bottom, then left to right (PDF /Tabs is not exposed by the viewer library). */
export function tabOrder<T extends { page: number; top: number; left: number }>(items: T[]): T[] {
  return items
    .slice()
    .sort(
      (a, b) => a.page - b.page || (Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left),
    )
}
