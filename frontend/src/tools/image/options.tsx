import { inputCls } from '../shared'
import type { OutFormat } from '../../lib/image/process'

export type FormatChoice = OutFormat | 'same'

export function FormatField(props: {
  value: FormatChoice
  onChange: (v: FormatChoice) => void
  allowSame?: boolean
  id?: string
  label?: string
}) {
  const id = props.id ?? 'format'
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {props.label ?? 'Output format'}
      </label>
      <select
        id={id}
        className={`${inputCls} mt-1`}
        value={props.value}
        onChange={(e) => props.onChange(e.target.value as FormatChoice)}
      >
        {props.allowSame && <option value="same">Same as the original</option>}
        <option value="jpeg">JPEG</option>
        <option value="png">PNG (lossless)</option>
        <option value="webp">WebP</option>
      </select>
    </div>
  )
}

/** Quality only applies to JPEG and WebP; PNG is always lossless. */
export function QualityField(props: { value: number; onChange: (v: number) => void; id?: string }) {
  const id = props.id ?? 'quality'
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        Quality: {props.value}
      </label>
      <input
        id={id}
        type="range"
        min={1}
        max={100}
        value={props.value}
        onChange={(e) => props.onChange(Number(e.target.value))}
        className="mt-2 w-64 max-w-full"
        aria-describedby={`${id}-help`}
      />
      <p id={`${id}-help`} className="text-sm text-slate-700">
        Applies to JPEG and WebP. Lower values give smaller files with visible quality loss.
      </p>
    </div>
  )
}

export function numberOrUndefined(s: string): number | undefined {
  if (s.trim() === '') return undefined
  const n = Number(s)
  return Number.isNaN(n) ? undefined : n
}
