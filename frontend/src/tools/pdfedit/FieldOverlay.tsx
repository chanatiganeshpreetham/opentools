import { rectToDisplay } from '../../lib/pdf/geometry/pageGeometry'
import type { FieldValue, FormField } from '../../lib/pdf/forms/model'
import type { PageSize } from '../../lib/pdf/viewer/openForView'
import { FieldControl, textProblem } from './FieldControl'
import { tabOrder } from '../../lib/pdf/forms/fieldState'

export function FieldOverlay(props: {
  fields: FormField[]
  pageIndex: number
  size: PageSize
  zoom: number
  coarse: boolean
  values: Record<string, FieldValue>
  onChange: (key: string, v: FieldValue, gesture?: string) => void
  onBlur: () => void
}) {
  const { zoom, size } = props
  const items: {
    f: FormField
    wi: number
    page: number
    top: number
    left: number
    x: number
    y: number
    w: number
    h: number
  }[] = []
  for (const f of props.fields)
    f.widgets.forEach((w, wi) => {
      if (w.page !== props.pageIndex || w.hidden) return
      const r = rectToDisplay(size.geom, w.rect)
      items.push({ f, wi, page: w.page, top: r.y, left: r.x, x: r.x, y: r.y, w: r.w, h: r.h })
    })
  return (
    <>
      {tabOrder(items).map(({ f, wi, x, y, w, h }) => {
        const auto = Math.min(12, h * 0.6)
        const fs = (f.fontSize || auto) * zoom
        const min = f.kind === 'checkbox' || f.kind === 'radio' ? 0 : props.coarse ? 16 : 7
        const style: React.CSSProperties = {
          left: x * zoom,
          top: y * zoom,
          width: Math.max(w * zoom, 14),
          height: Math.max(h * zoom, 14),
          fontSize: Math.max(fs, min),
          textAlign: f.alignment === 1 ? 'center' : f.alignment === 2 ? 'right' : 'left',
          ...(f.required && !props.values[f.key]
            ? { outline: '2px dashed #b45309', outlineOffset: -1 }
            : {}),
        }
        if (f.kind === 'signature' || f.kind === 'button') return null
        const v = props.values[f.key] ?? f.value
        return (
          <FieldControl
            key={`${f.key}-${wi}`}
            id={`ov-${f.key}-${wi}`}
            field={f}
            value={v}
            variant="overlay"
            widgetIndex={wi}
            style={style}
            onChange={(val, g) => props.onChange(f.key, val, g)}
            onBlur={props.onBlur}
            // invalid state is derived from the value inside the control
            {...(textProblem(f, v) ? {} : {})}
          />
        )
      })}
    </>
  )
}
