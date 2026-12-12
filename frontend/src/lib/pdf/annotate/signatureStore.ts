/**
 * Opt-in, device-local storage of one signature. Off by default: nothing is written unless the user ticks
 * "Remember on this device". Stored only in this browser (localStorage), never sent anywhere, deletable at any time.
 */
export const SIGNATURE_KEY = 'opentools.signature'
const MAX_BYTES = 200 * 1024

export type SavedSignature =
  | { v: 1; kind: 'draw'; strokes: number[][] }
  | { v: 1; kind: 'type'; text: string }
  | { v: 1; kind: 'image'; dataUrl: string }

function isNums(a: unknown): a is number[] {
  return (
    Array.isArray(a) &&
    a.length <= 40_000 &&
    a.every((n) => typeof n === 'number' && Number.isFinite(n))
  )
}

/** Strict validation: whatever is in storage is treated as untrusted data. */
export function parseSignature(raw: string | null): SavedSignature | null {
  if (!raw || raw.length > MAX_BYTES * 2) return null
  try {
    const o = JSON.parse(raw) as Record<string, unknown>
    if (o.v !== 1) return null
    if (
      o.kind === 'draw' &&
      Array.isArray(o.strokes) &&
      o.strokes.length <= 200 &&
      o.strokes.every(isNums)
    )
      return { v: 1, kind: 'draw', strokes: o.strokes as number[][] }
    if (o.kind === 'type' && typeof o.text === 'string' && o.text.length <= 100)
      return { v: 1, kind: 'type', text: o.text }
    if (
      o.kind === 'image' &&
      typeof o.dataUrl === 'string' &&
      /^data:image\/(png|jpeg);base64,[A-Za-z0-9+/=]+$/.test(o.dataUrl) &&
      o.dataUrl.length <= MAX_BYTES * 1.4
    )
      return { v: 1, kind: 'image', dataUrl: o.dataUrl }
  } catch {
    /* not ours */
  }
  return null
}

export function loadSignature(
  storage: Pick<Storage, 'getItem'> | null = safeStorage(),
): SavedSignature | null {
  try {
    return parseSignature(storage?.getItem(SIGNATURE_KEY) ?? null)
  } catch {
    return null
  }
}

/** Returns false when storage is blocked, full or the signature is too large (the caller then says it was not saved). */
export function saveSignature(
  s: SavedSignature,
  storage: Pick<Storage, 'setItem'> | null = safeStorage(),
): boolean {
  try {
    const raw = JSON.stringify(s)
    if (!storage || raw.length > MAX_BYTES) return false
    storage.setItem(SIGNATURE_KEY, raw)
    return true
  } catch {
    return false
  }
}

export function deleteSignature(storage: Pick<Storage, 'removeItem'> | null = safeStorage()): void {
  try {
    storage?.removeItem(SIGNATURE_KEY)
  } catch {
    /* nothing to delete */
  }
}

function safeStorage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
