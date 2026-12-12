/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { LIMITS_EDIT, type NewObject, type PageObject } from './model'

export interface EditState {
  objects: PageObject[]
  past: PageObject[][]
  future: PageObject[][]
  /** Key of the gesture being coalesced into one history step (typing, dragging). */
  gesture: string | null
  nextId: number
  /** Set when an action was refused (limit reached); the UI shows and clears it. */
  notice: string | null
}

export type EditAction =
  | { type: 'add'; object: NewObject & { id?: string } }
  | { type: 'update'; id: string; patch: Partial<PageObject>; gesture?: string }
  | { type: 'remove'; id: string }
  | { type: 'duplicate'; id: string; dx?: number; dy?: number; page?: number }
  | { type: 'order'; id: string; to: 'front' | 'back' | 'forward' | 'backward' }
  | { type: 'sync'; id: string; patch: Partial<PageObject> }
  | { type: 'endGesture' }
  | { type: 'undo' }
  | { type: 'redo' }
  | { type: 'clearNotice' }

export const initialEdit: EditState = {
  objects: [],
  past: [],
  future: [],
  gesture: null,
  nextId: 1,
  notice: null,
}

function commit(s: EditState, objects: PageObject[], gesture: string | null): EditState {
  const coalesce = gesture !== null && s.gesture === gesture
  const past = coalesce ? s.past : [...s.past, s.objects].slice(-LIMITS_EDIT.maxHistory)
  return { ...s, objects, past, future: [], gesture, notice: null }
}

export function editReducer(s: EditState, a: EditAction): EditState {
  switch (a.type) {
    case 'add': {
      if (s.objects.length >= LIMITS_EDIT.maxObjects)
        return { ...s, notice: `A document can hold up to ${LIMITS_EDIT.maxObjects} added items.` }
      const id = a.object.id ?? `o${s.nextId}`
      const obj = { ...a.object, id } as PageObject
      return { ...commit(s, [...s.objects, obj], null), nextId: s.nextId + 1 }
    }
    case 'update': {
      const i = s.objects.findIndex((o) => o.id === a.id)
      if (i < 0) return s
      const next = s.objects.slice()
      next[i] = { ...s.objects[i]!, ...a.patch, id: a.id } as PageObject
      return commit(s, next, a.gesture ?? null)
    }
    case 'remove': {
      if (!s.objects.some((o) => o.id === a.id)) return s
      return commit(
        s,
        s.objects.filter((o) => o.id !== a.id),
        null,
      )
    }
    case 'duplicate': {
      const src = s.objects.find((o) => o.id === a.id)
      if (!src) return s
      if (s.objects.length >= LIMITS_EDIT.maxObjects)
        return { ...s, notice: `A document can hold up to ${LIMITS_EDIT.maxObjects} added items.` }
      const copy = {
        ...src,
        id: `o${s.nextId}`,
        page: a.page ?? src.page,
        cx: src.cx + (a.dx ?? 12),
        cy: src.cy + (a.dy ?? 12),
      } as PageObject
      return { ...commit(s, [...s.objects, copy], null), nextId: s.nextId + 1 }
    }
    case 'order': {
      const i = s.objects.findIndex((o) => o.id === a.id)
      if (i < 0) return s
      const arr = s.objects.slice()
      const [o] = arr.splice(i, 1)
      const j =
        a.to === 'front'
          ? arr.length
          : a.to === 'back'
            ? 0
            : Math.max(0, Math.min(arr.length, i + (a.to === 'forward' ? 1 : -1)))
      arr.splice(j, 0, o!)
      if (j === i) return s
      return commit(s, arr, null)
    }
    case 'endGesture':
      return s.gesture === null ? s : { ...s, gesture: null }
    case 'undo': {
      const prev = s.past[s.past.length - 1]
      if (!prev) return s
      return {
        ...s,
        objects: prev,
        past: s.past.slice(0, -1),
        future: [s.objects, ...s.future],
        gesture: null,
        notice: null,
      }
    }
    case 'redo': {
      const nxt = s.future[0]
      if (!nxt) return s
      return {
        ...s,
        objects: nxt,
        past: [...s.past, s.objects],
        future: s.future.slice(1),
        gesture: null,
        notice: null,
      }
    }
    case 'sync': {
      // Derived geometry (text height after layout): changes the current objects without a history step.
      const i = s.objects.findIndex((o) => o.id === a.id)
      if (i < 0) return s
      const next = s.objects.slice()
      next[i] = { ...s.objects[i]!, ...a.patch, id: a.id } as PageObject
      return { ...s, objects: next }
    }
    case 'clearNotice':
      return s.notice ? { ...s, notice: null } : s
  }
}

export const canUndo = (s: EditState) => s.past.length > 0
export const canRedo = (s: EditState) => s.future.length > 0
