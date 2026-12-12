import { useSyncExternalStore } from 'react'

/** Favourite and recently used tool IDs, kept in localStorage. Only tool IDs are ever stored. */
export const FAVORITES_KEY = 'opentools.favorites'
export const RECENT_KEY = 'opentools.recent'
export const MAX_RECENT = 6
export const MAX_FAVORITES = 50

const EVENT = 'opentools:saved-changed'

function storage(): Storage | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}

/** Parse a stored list defensively: corrupt JSON, wrong types and unknown IDs are dropped. */
export function parseIds(raw: string | null, known: ReadonlySet<string>, max: number): string[] {
  if (!raw) return []
  let value: unknown
  try {
    value = JSON.parse(raw)
  } catch {
    return []
  }
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const v of value) {
    if (typeof v === 'string' && known.has(v) && !out.includes(v)) out.push(v)
    if (out.length >= max) break
  }
  return out
}

export function readIds(key: string, known: ReadonlySet<string>, max: number): string[] {
  try {
    return parseIds(storage()?.getItem(key) ?? null, known, max)
  } catch {
    return []
  }
}

function write(key: string, ids: string[]) {
  try {
    storage()?.setItem(key, JSON.stringify(ids))
  } catch {
    /* storage full or blocked: saved tools are a convenience only */
  }
  window.dispatchEvent(new Event(EVENT))
}

export function toggleFavorite(id: string, known: ReadonlySet<string>) {
  const cur = readIds(FAVORITES_KEY, known, MAX_FAVORITES)
  write(FAVORITES_KEY, cur.includes(id) ? cur.filter((x) => x !== id) : [id, ...cur])
}

export function recordRecent(id: string, known: ReadonlySet<string>) {
  const cur = readIds(RECENT_KEY, known, MAX_RECENT)
  if (cur[0] === id) return
  write(RECENT_KEY, [id, ...cur.filter((x) => x !== id)].slice(0, MAX_RECENT))
}

export function clearSaved() {
  try {
    storage()?.removeItem(FAVORITES_KEY)
    storage()?.removeItem(RECENT_KEY)
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT))
}

function subscribe(cb: () => void) {
  window.addEventListener(EVENT, cb)
  window.addEventListener('storage', cb)
  return () => {
    window.removeEventListener(EVENT, cb)
    window.removeEventListener('storage', cb)
  }
}

/** Snapshot is the raw string so React can compare by value. */
function raw(key: string): string {
  try {
    return storage()?.getItem(key) ?? ''
  } catch {
    return ''
  }
}

export function useSavedIds(key: string, known: ReadonlySet<string>, max: number): string[] {
  const snapshot = useSyncExternalStore(
    subscribe,
    () => raw(key),
    () => '',
  )
  return parseIds(snapshot || null, known, max)
}
