import { useId } from 'react'
import { FAMILIES, type Family } from '../../lib/pdf/fonts/fontService'
import { kindLabel, HEX, type PageObject } from '../../lib/pdf/annotate/model'
import { btnSecondary, inputCls } from '../shared'

const r2 = (n: number) => Math.round(n * 100) / 100

function Num(props: {
  label: string
  value: number
  onCommit: (v: number) => void
  onBlur: () => void
  step?: number
  min?: number
  max?: number
  id: string
}) {
  return (
    <div>
      <label htmlFor={props.id} className="block text-sm font-medium">
        {props.label}
      </label>
      <input
        id={props.id}
        type="number"
        inputMode="decimal"
        className={`${inputCls} w-full`}
        value={Number.isFinite(props.value) ? r2(props.value) : 0}
        step={props.step ?? 1}
        min={props.min}
        max={props.max}
        onChange={(e) => {
          const v = e.target.valueAsNumber
          if (Number.isFinite(v)) props.onCommit(v)
        }}
        onBlur={props.onBlur}
      />
    </div>
  )
}

function Color(props: {
  label: string
  value: string
  onChange: (v: string) => void
  allowNone?: boolean
  id: string
}) {
  const ok = HEX.test(props.value)
  return (
    <div>
      <label htmlFor={props.id} className="block text-sm font-medium">
        {props.label}
      </label>
      <div className="flex gap-2">
        <input
          id={props.id}
          className={`${inputCls} w-28`}
          value={props.value}
          placeholder={props.allowNone ? 'none' : '#000000'}
          aria-invalid={!ok && props.value !== ''}
          onChange={(e) => {
            const v = e.target.value.trim()
            if (HEX.test(v) || (props.allowNone && v === '')) props.onChange(v)
            else props.onChange(props.value)
          }}
          spellCheck={false}
        />
        <input
          type="color"
          aria-label={`${props.label} picker`}
          className="h-11 w-11 rounded border border-slate-500 bg-white p-0.5"
          value={ok ? props.value : '#000000'}
          onChange={(e) => props.onChange(e.target.value)}
        />
        {props.allowNone && (
          <button type="button" className={btnSecondary} onClick={() => props.onChange('')}>
            None
          </button>
        )}
      </div>
    </div>
  )
}

/** Numeric, keyboard-friendly alternative to dragging for every property (WCAG 2.5.7). */
export function Properties(props: {
  o: PageObject
  pageW: number
  pageH: number
  pageCount: number
  update: (patch: Partial<PageObject>, gesture: string) => void
  endGesture: () => void
  onDelete: () => void
  onDuplicate: () => void
  onDuplicateAll: () => void
  onOrder: (to: 'front' | 'back' | 'forward' | 'backward') => void
  registerText: (el: HTMLTextAreaElement | null) => void
  onTextChange: (t: string) => void
}) {
  const { o } = props
  const uid = useId()
  const g = (f: string) => `num:${o.id}:${f}`
  const up = (patch: Partial<PageObject>, f: string) => props.update(patch, g(f))
  const top = o.kind === 'text' ? o.h : o.h
  return (
    <section
      aria-label={`Properties of the selected ${kindLabel[o.kind].toLowerCase()}`}
      className="space-y-3"
    >
      <h3 className="font-medium">
        {kindLabel[o.kind]} (page {o.page + 1})
      </h3>
      {o.kind === 'text' && (
        <>
          <div>
            <label htmlFor={`${uid}-text`} className="block text-sm font-medium">
              Text
            </label>
            <textarea
              ref={(el) => props.registerText(el)}
              id={`${uid}-text`}
              className={`${inputCls} w-full`}
              rows={3}
              value={o.text}
              maxLength={20000}
              onChange={(e) => props.onTextChange(e.target.value)}
              onBlur={props.endGesture}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label htmlFor={`${uid}-font`} className="block text-sm font-medium">
                Font
              </label>
              <select
                id={`${uid}-font`}
                className={`${inputCls} w-full`}
                value={o.font.family}
                onChange={(e) =>
                  up({ font: { ...o.font, family: e.target.value as Family } }, 'font')
                }
                onBlur={props.endGesture}
              >
                {FAMILIES.map((f) => (
                  <option key={f.id} value={f.id}>
                    {f.label}
                  </option>
                ))}
              </select>
            </div>
            <Num
              id={`${uid}-size`}
              label="Size"
              value={o.size}
              min={4}
              max={300}
              onCommit={(v) => up({ size: Math.max(4, Math.min(300, v)) }, 'size')}
              onBlur={props.endGesture}
            />
          </div>
          <div className="flex flex-wrap gap-4">
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={o.font.bold}
                onChange={(e) => up({ font: { ...o.font, bold: e.target.checked } }, 'bold')}
              />{' '}
              Bold
            </label>
            <label className="flex min-h-11 items-center gap-2">
              <input
                type="checkbox"
                checked={o.font.italic}
                onChange={(e) => up({ font: { ...o.font, italic: e.target.checked } }, 'italic')}
              />{' '}
              Italic
            </label>
            <div>
              <label htmlFor={`${uid}-align`} className="sr-only">
                Alignment
              </label>
              <select
                id={`${uid}-align`}
                className={inputCls}
                value={o.align}
                onChange={(e) =>
                  up({ align: e.target.value as 'left' | 'center' | 'right' }, 'align')
                }
              >
                <option value="left">Align left</option>
                <option value="center">Align centre</option>
                <option value="right">Align right</option>
              </select>
            </div>
          </div>
          <Color
            id={`${uid}-color`}
            label="Text colour"
            value={o.color}
            onChange={(v) => up({ color: v }, 'color')}
          />
          {o.matchedFrom && (
            <p className="text-sm text-slate-900">
              Closest match to <strong className="break-all">{o.matchedFrom}</strong>. This is not
              the same font: fonts inside a PDF are usually subsets that cannot be reused.
            </p>
          )}
          <p className="text-xs text-slate-800">
            Noto Sans covers Latin, Cyrillic, Greek and Vietnamese. The built-in fonts cover Western
            European text only. Other scripts are not supported yet.
          </p>
        </>
      )}
      {(o.kind === 'rect' || o.kind === 'ellipse') && (
        <>
          <Color
            id={`${uid}-stroke`}
            label="Outline colour"
            value={o.stroke}
            onChange={(v) => up({ stroke: v || '#000000' }, 'stroke')}
          />
          <Color
            id={`${uid}-fill`}
            label="Fill colour"
            value={o.fill}
            allowNone
            onChange={(v) => up({ fill: v }, 'fill')}
          />
          <Num
            id={`${uid}-sw`}
            label="Outline width"
            value={o.strokeWidth}
            min={0}
            max={50}
            step={0.5}
            onCommit={(v) => up({ strokeWidth: Math.max(0, v) }, 'sw')}
            onBlur={props.endGesture}
          />
          <label className="flex min-h-11 items-center gap-2">
            <input
              type="checkbox"
              checked={o.dashed}
              onChange={(e) => up({ dashed: e.target.checked }, 'dash')}
            />{' '}
            Dashed outline
          </label>
        </>
      )}
      {(o.kind === 'line' || o.kind === 'arrow' || o.kind === 'ink') && (
        <>
          <Color
            id={`${uid}-stroke`}
            label="Colour"
            value={o.stroke}
            onChange={(v) => up({ stroke: v || '#000000' }, 'stroke')}
          />
          <Num
            id={`${uid}-sw`}
            label="Width"
            value={o.strokeWidth}
            min={0.5}
            max={50}
            step={0.5}
            onCommit={(v) => up({ strokeWidth: Math.max(0.5, v) }, 'sw')}
            onBlur={props.endGesture}
          />
        </>
      )}
      {(o.kind === 'highlight' || o.kind === 'underline' || o.kind === 'strike') && (
        <>
          <Color
            id={`${uid}-color`}
            label="Colour"
            value={o.color}
            onChange={(v) => up({ color: v || '#facc15' }, 'color')}
          />
          {o.kind !== 'highlight' && (
            <Num
              id={`${uid}-sw`}
              label="Line width"
              value={o.strokeWidth}
              min={0.5}
              max={20}
              step={0.5}
              onCommit={(v) => up({ strokeWidth: Math.max(0.5, v) }, 'sw')}
              onBlur={props.endGesture}
            />
          )}
        </>
      )}
      {o.kind === 'cover' && (
        <>
          <Color
            id={`${uid}-fill`}
            label="Cover colour"
            value={o.fill}
            onChange={(v) => up({ fill: v || '#ffffff' }, 'fill')}
          />
          <p className="rounded border border-amber-700 bg-amber-50 p-2 text-sm text-slate-900">
            This hides what is under it on screen and in print. The original text or picture is
            still inside the file and can be recovered. To remove sensitive information, use a
            redaction tool.
          </p>
        </>
      )}
      <fieldset className="grid grid-cols-2 gap-2">
        <legend className="mb-1 text-sm font-medium">
          Position and size (points, from the top left of the page)
        </legend>
        <Num
          id={`${uid}-x`}
          label="Left"
          value={o.cx - o.w / 2}
          onCommit={(v) => up({ cx: v + o.w / 2 }, 'x')}
          onBlur={props.endGesture}
        />
        <Num
          id={`${uid}-y`}
          label="Top"
          value={o.cy - top / 2}
          onCommit={(v) => up({ cy: v + top / 2 }, 'y')}
          onBlur={props.endGesture}
        />
        <Num
          id={`${uid}-w`}
          label="Width"
          value={o.w}
          min={4}
          onCommit={(v) => up({ w: Math.max(4, v), ...(o.kind === 'text' ? {} : {}) }, 'w')}
          onBlur={props.endGesture}
        />
        {o.kind !== 'text' && (
          <Num
            id={`${uid}-h`}
            label="Height"
            value={o.h}
            min={o.kind === 'line' || o.kind === 'arrow' ? 0 : 4}
            onCommit={(v) => up({ h: Math.max(0, v) }, 'h')}
            onBlur={props.endGesture}
          />
        )}
        <Num
          id={`${uid}-rot`}
          label="Rotation (degrees)"
          value={o.rot}
          step={1}
          onCommit={(v) => up({ rot: ((v % 360) + 360) % 360 }, 'rot')}
          onBlur={props.endGesture}
        />
        {o.kind !== 'cover' && (
          <Num
            id={`${uid}-op`}
            label="Opacity (%)"
            value={o.opacity * 100}
            min={5}
            max={100}
            onCommit={(v) => up({ opacity: Math.min(1, Math.max(0.05, v / 100)) }, 'op')}
            onBlur={props.endGesture}
          />
        )}
      </fieldset>
      <div className="flex flex-wrap gap-2">
        <button type="button" className={btnSecondary} onClick={props.onDuplicate}>
          Duplicate
        </button>
        {props.pageCount > 1 && (
          <button type="button" className={btnSecondary} onClick={props.onDuplicateAll}>
            Copy to all pages
          </button>
        )}
        <button type="button" className={btnSecondary} onClick={() => props.onOrder('forward')}>
          Bring forward
        </button>
        <button type="button" className={btnSecondary} onClick={() => props.onOrder('backward')}>
          Send backward
        </button>
        <button
          type="button"
          className={`${btnSecondary} border-red-800 text-red-900`}
          onClick={props.onDelete}
        >
          Delete
        </button>
      </div>
      <p className="text-xs text-slate-800">
        Keyboard: arrows move 1 point (Shift: 10); Alt+arrows resize; [ and ] turn by 1 degree
        (Shift: 15); Page Up and Page Down change the order; Delete removes; Ctrl+D duplicates.
      </p>
    </section>
  )
}
