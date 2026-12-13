/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into arrays guarded by the surrounding loop; `noUncheckedIndexedAccess` makes `!` the least noisy form */
import { useEffect, useState } from 'react'
import { closestLabel, fmtSize, toFontSpec } from '../../lib/pdf/annotate/match/fontName'
import { pickedFromRun, type PickedStyle } from '../../lib/pdf/annotate/match/picked'
import { sampleRunColour } from '../../lib/pdf/annotate/match/sampleColour'
import { groupStyles, type StyleGroup, type TextRun } from '../../lib/pdf/annotate/match/textRuns'
import type { PageSize, ViewDoc } from '../../lib/pdf/viewer/openForView'
import { btnSecondary } from '../shared'

interface Row {
  g: StyleGroup
  picked: PickedStyle | null
}

/** "Text style of this page": the distinct styles found on one page, most text first, each one click to apply. Lazy: reads nothing until opened. */
export function StyleList(props: {
  view: ViewDoc | null
  pageIndex: number
  size: PageSize | undefined
  getRuns: (i: number) => Promise<TextRun[]>
  onApply: (p: PickedStyle) => void
}) {
  const { view, pageIndex, size, getRuns } = props
  const [open, setOpen] = useState(false)
  const [data, setData] = useState<{ page: number; rows: Row[] } | null>(null)
  const rows = data && data.page === pageIndex ? data.rows : null

  useEffect(() => {
    if (!open || !view || !size) return
    let dead = false
    void (async () => {
      const groups = groupStyles(await getRuns(pageIndex), 8)
      if (dead) return
      setData({ page: pageIndex, rows: groups.map((g) => ({ g, picked: null })) })
      const page = await view.doc.getPage(pageIndex + 1)
      for (let i = 0; i < groups.length && !dead; i++) {
        const g = groups[i]!
        try {
          const est = await sampleRunColour(page, g.sample.rect, size.geom.dispW, size.geom.dispH)
          if (dead) return
          const picked = pickedFromRun(g.sample, est)
          setData((d) =>
            d && d.page === pageIndex
              ? { page: d.page, rows: d.rows.map((x, j) => (j === i ? { ...x, picked } : x)) }
              : d,
          )
        } catch {
          /* leave the colour unknown: the row can still be applied with black */
        }
      }
    })()
    return () => {
      dead = true
    }
  }, [open, view, size, pageIndex, getRuns])

  return (
    <details
      className="rounded-lg border border-slate-300 p-3"
      onToggle={(e) => setOpen((e.currentTarget as HTMLDetailsElement).open)}
    >
      <summary className="cursor-pointer font-medium">Text style of page {pageIndex + 1}</summary>
      <div className="mt-2" aria-live="polite">
        {rows === null && <p className="text-sm text-slate-800">Reading the text styles...</p>}
        {rows && rows.length === 0 && (
          <p className="text-sm text-slate-800">
            No text found on this page (it may be a scan). Use Match style and click the page to
            pick a colour.
          </p>
        )}
        {rows && rows.length > 0 && (
          <ul className="space-y-2">
            {rows.map(({ g, picked }) => {
              const spec = toFontSpec(g.parsed)
              const colour = picked?.color ?? null
              const label = `${g.fontName || 'Unnamed font'}, ${fmtSize(g.size)} pt${g.parsed.bold ? ', bold' : ''}${g.parsed.italic ? ', italic' : ''}`
              return (
                <li key={g.key} className="flex items-start gap-2">
                  <span
                    aria-hidden="true"
                    className="mt-1 inline-block h-6 w-6 shrink-0 rounded border border-slate-600"
                    style={{ background: colour ?? 'transparent' }}
                  />
                  <span className="min-w-0 flex-1 text-sm">
                    <span className="block break-words font-medium">{label}</span>
                    <span className="block text-slate-800">
                      {colour ? `colour ${colour} (estimated)` : 'colour: reading...'}; closest
                      match {closestLabel(spec)}
                    </span>
                  </span>
                  <button
                    type="button"
                    className={btnSecondary}
                    aria-label={`Use style: ${label}${colour ? `, colour ${colour}` : ''}`}
                    onClick={() =>
                      props.onApply(
                        picked ??
                          pickedFromRun(g.sample, { hex: '#000000', core: 0, confident: false }),
                      )
                    }
                  >
                    Use
                  </button>
                </li>
              )
            })}
          </ul>
        )}
        <p className="mt-2 text-xs text-slate-800">
          Fonts inside a PDF are usually subsets that cannot be reused, so the closest font this
          tool can embed is used. Colours are estimated from the rendered page.
        </p>
      </div>
    </details>
  )
}
