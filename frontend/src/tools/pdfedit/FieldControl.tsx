/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { useId } from 'react'
import type { FieldValue, FormField } from '../../lib/pdf/forms/model'
import { safeLabel } from '../../lib/pdf/forms/model'
import { splitRuns, unsupportedMessage } from '../../lib/pdf/fonts/coverage'

export const fieldLabel = (f: FormField) => safeLabel(f.tooltip || f.name) || 'Field'

/** Live check of typed text against the scripts the tool can write (sync, range based; export re-checks with the font files). */
export function textProblem(f: FormField, value: FieldValue): string {
  if (f.kind !== 'text' && f.kind !== 'dropdown') return ''
  const s = Array.isArray(value) ? value.join(' ') : String(value)
  if (!s) return ''
  // WinAnsi text is always fine; anything else must be covered by a shipped Noto subset
  const { unsupported } = splitRuns(s.normalize('NFC').replace(/[\r\n\t]/g, ' '))
  return unsupported.length ? unsupportedMessage(unsupported, fieldLabel(f)) : ''
}

export interface ControlProps {
  field: FormField
  value: FieldValue
  onChange: (v: FieldValue, gesture?: string) => void
  onBlur: () => void
  /** Overlay: bare control sized by the page; list: normal form control. */
  variant: 'overlay' | 'list'
  /** Overlay only: which widget of the field this control sits on. */
  widgetIndex?: number
  style?: React.CSSProperties
  id?: string
}

const base =
  'border border-slate-600 bg-white text-slate-900 focus:outline-2 focus:outline-offset-1 focus:outline-blue-800 disabled:cursor-not-allowed disabled:bg-slate-200 aria-[invalid=true]:border-red-700 aria-[invalid=true]:bg-red-50'
const listCls = `${base} min-h-11 w-full rounded-md px-3 py-2`
const overlayCls = `${base} absolute box-border bg-blue-50/80 px-1 leading-none`

export function FieldControl(p: ControlProps) {
  const { field: f, value, variant } = p
  const uid = useId()
  const cls = variant === 'list' ? listCls : overlayCls
  const disabled = !!f.disabledReason
  const label = fieldLabel(f)
  const common = {
    id: p.id,
    'aria-label': variant === 'overlay' ? label : undefined,
    'aria-required': f.required || undefined,
    'aria-invalid': textProblem(f, value) ? true : undefined,
    'aria-describedby': f.disabledReason || f.calculated ? `${uid}-d` : undefined,
    disabled,
    onBlur: p.onBlur,
    style: p.style,
  }
  const note = disabled
    ? f.disabledReason
    : f.calculated
      ? 'Calculated by the form’s own script. This tool does not run scripts, so it will not update by itself.'
      : ''
  let control: React.ReactNode
  if (f.kind === 'text') {
    const v = String(value)
    control = f.multiline ? (
      <textarea
        {...common}
        className={`${cls} resize-none py-1`}
        value={v}
        maxLength={f.maxLen}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => p.onChange(e.target.value, f.key)}
      />
    ) : (
      <input
        {...common}
        type="text"
        className={cls}
        value={v}
        maxLength={f.maxLen}
        autoComplete="off"
        spellCheck={false}
        onChange={(e) => p.onChange(e.target.value, f.key)}
      />
    )
  } else if (f.kind === 'checkbox') {
    control = (
      <input
        {...common}
        type="checkbox"
        className={
          variant === 'list' ? 'h-6 w-6' : `${overlayCls} m-0 cursor-pointer appearance-auto`
        }
        checked={value === true}
        onChange={(e) => p.onChange(e.target.checked)}
      />
    )
  } else if (f.kind === 'radio') {
    if (variant === 'overlay') {
      const w = f.widgets[p.widgetIndex ?? 0]!
      const on = w.onValue ?? ''
      control = (
        <input
          {...common}
          aria-label={`${label}: ${on}`}
          type="radio"
          name={`ov-${f.key}`}
          className={`${overlayCls} m-0 cursor-pointer appearance-auto`}
          checked={value === on}
          onChange={() => p.onChange(on)}
        />
      )
    } else {
      control = (
        <fieldset disabled={disabled} className="m-0 border-0 p-0">
          <legend className="sr-only">{label}</legend>
          <div className="flex flex-wrap gap-3">
            {f.options.map((o) => (
              <label key={o.value} className="flex min-h-11 items-center gap-2">
                <input
                  type="radio"
                  name={`ls-${f.key}`}
                  checked={value === o.value}
                  onChange={() => p.onChange(o.value)}
                  onBlur={p.onBlur}
                />
                {safeLabel(o.label)}
              </label>
            ))}
            {value !== '' && (
              <button
                type="button"
                className="min-h-11 px-2 text-sm underline"
                onClick={() => p.onChange('')}
              >
                Clear
              </button>
            )}
          </div>
        </fieldset>
      )
    }
  } else if (f.kind === 'dropdown') {
    if (f.editable) {
      const listId = `${uid}-opts`
      control = (
        <>
          <input
            {...common}
            type="text"
            list={listId}
            className={cls}
            value={String(value)}
            autoComplete="off"
            onChange={(e) => p.onChange(e.target.value, f.key)}
          />
          <datalist id={listId}>
            {f.options.map((o) => (
              <option key={o.value} value={o.value} label={safeLabel(o.label)} />
            ))}
          </datalist>
        </>
      )
    } else {
      control = (
        <select
          {...common}
          className={cls}
          value={String(value)}
          onChange={(e) => p.onChange(e.target.value)}
        >
          <option value="">(none)</option>
          {f.options.map((o) => (
            <option key={o.value} value={o.value}>
              {safeLabel(o.label)}
            </option>
          ))}
        </select>
      )
    }
  } else if (f.kind === 'optionlist') {
    control = (
      <select
        {...common}
        multiple
        className={`${cls} ${variant === 'overlay' ? 'h-full' : ''}`}
        value={Array.isArray(value) ? value : []}
        onChange={(e) => p.onChange([...e.target.selectedOptions].map((o) => o.value))}
      >
        {f.options.map((o) => (
          <option key={o.value} value={o.value}>
            {safeLabel(o.label)}
          </option>
        ))}
      </select>
    )
  } else {
    control = (
      <span className="text-sm text-slate-700" style={p.style}>
        {note}
      </span>
    )
  }
  return (
    <>
      {control}
      {note && variant === 'list' && (
        <p id={`${uid}-d`} className="mt-1 text-sm text-slate-700">
          {note}
        </p>
      )}
      {note && variant === 'overlay' && (
        <span id={`${uid}-d`} className="sr-only">
          {note}
        </span>
      )}
    </>
  )
}
