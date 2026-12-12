import { useCallback, useEffect, useRef, useState } from 'react'
import {
  openForView,
  pageSize,
  type PageSize,
  type ViewDoc,
} from '../../lib/pdf/viewer/openForView'

/** Opens `bytes` for viewing and loads page sizes in batches (cheap), nearest pages first. */
export function useViewDoc(bytes: Uint8Array | null) {
  const [view, setView] = useState<ViewDoc | null>(null)
  const [sizes, setSizes] = useState<(PageSize | undefined)[]>([])
  const [error, setError] = useState<string | null>(null)
  const liveRef = useRef<ViewDoc | null>(null)

  useEffect(() => {
    if (!bytes) return
    let dead = false
    ;(async () => {
      try {
        const v = await openForView(bytes)
        if (dead) {
          await v.destroy()
          return
        }
        liveRef.current = v
        setView(v)
        setSizes(new Array(v.pages).fill(undefined))
        for (let start = 0; start < v.pages && !dead; start += 40) {
          const idx = Array.from({ length: Math.min(40, v.pages - start) }, (_, k) => start + k)
          const got = await Promise.all(idx.map((i) => pageSize(v, i).catch(() => undefined)))
          if (dead) return
          setSizes((prev) => {
            const next = prev.slice()
            idx.forEach((i, k) => (next[i] = got[k]))
            return next
          })
        }
      } catch (e) {
        if (!dead) setError(e instanceof Error ? e.message : 'This file could not be opened.')
      }
    })()
    return () => {
      dead = true
      const v = liveRef.current
      liveRef.current = null
      setView(null)
      setSizes([])
      if (v) void v.destroy()
    }
  }, [bytes])

  /** Page infos for the pages that carry items; loads the ones not yet known. */
  const ensureSizes = useCallback(
    async (indexes: number[]) => {
      const v = liveRef.current
      const out = new Map<number, PageSize>()
      if (!v) return out
      for (const i of indexes) out.set(i, sizes[i] ?? (await pageSize(v, i)))
      return out
    },
    [sizes],
  )

  return { view, sizes, error, ensureSizes }
}
