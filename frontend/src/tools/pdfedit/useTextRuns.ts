import { useCallback, useEffect, useRef } from 'react'
import { readRuns, type PageLike, type TextRun } from '../../lib/pdf/annotate/match/textRuns'
import type { PageSize, ViewDoc } from '../../lib/pdf/viewer/openForView'

const KEEP_PAGES = 6

/** Text runs per page, read on demand and kept for the last few pages only (bounded memory). */
export function useTextRuns(view: ViewDoc | null, sizes: (PageSize | undefined)[]) {
  const cache = useRef(new Map<number, Promise<TextRun[]>>())
  useEffect(() => {
    cache.current = new Map()
  }, [view])
  const sizesRef = useRef(sizes)
  useEffect(() => {
    sizesRef.current = sizes
  })
  return useCallback(
    (pageIndex: number): Promise<TextRun[]> => {
      const hit = cache.current.get(pageIndex)
      if (hit) {
        cache.current.delete(pageIndex)
        cache.current.set(pageIndex, hit)
        return hit
      }
      const size = sizesRef.current[pageIndex]
      if (!view || !size) return Promise.resolve([])
      const p = view.doc
        .getPage(pageIndex + 1)
        .then((page) => readRuns(page as unknown as PageLike, size.geom))
        .catch(() => [] as TextRun[])
      cache.current.set(pageIndex, p)
      while (cache.current.size > KEEP_PAGES)
        cache.current.delete(cache.current.keys().next().value as number)
      return p
    },
    [view],
  )
}
