import { useId } from 'react'
import { inputCls } from '../shared'

export function TextBox(props: {
  label: string
  value: string
  onChange: (v: string) => void
  mono?: boolean
}) {
  const id = useId()
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {props.label}
      </label>
      <input
        id={id}
        className={`${inputCls} mt-1 w-full font-mono`}
        value={props.value}
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        onChange={(e) => props.onChange(e.target.value)}
      />
    </div>
  )
}
