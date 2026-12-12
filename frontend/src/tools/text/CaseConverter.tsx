import { useMemo, useState } from 'react'
import { CASE_STYLES, convertCase, type CaseStyle } from '../../lib/text/caseConvert'
import { Field, Output, Select } from '../dev/parts'
import { inputCls } from '../shared'

export default function CaseConverter() {
  const [text, setText] = useState('')
  const [style, setStyle] = useState<CaseStyle>('title')
  const [locale, setLocale] = useState('')
  const out = useMemo(() => convertCase(text, style, locale.trim()), [text, style, locale])
  return (
    <div className="space-y-4">
      <Field label="Text" value={text} onChange={setText} rows={8} />
      <div className="flex flex-wrap items-end gap-6">
        <Select<CaseStyle>
          label="Convert to"
          value={style}
          onChange={setStyle}
          options={CASE_STYLES}
        />
        <div>
          <label htmlFor="locale" className="block font-medium">
            Language (optional)
          </label>
          <input
            id="locale"
            className={`${inputCls} mt-1 w-32`}
            value={locale}
            placeholder="e.g. tr"
            onChange={(e) => setLocale(e.target.value)}
            aria-describedby="locale-help"
          />
          <p id="locale-help" className="text-sm text-slate-700">
            A language code such as tr or de changes rules like the Turkish dotted I.
          </p>
        </div>
      </div>
      <Output label="Result" value={out} filename="converted.txt" rows={8} />
      <p className="text-sm text-slate-700">
        camelCase, snake_case and similar styles split text into words and treat symbols as
        separators. Acronyms are flattened (HTTPServer becomes httpServer).
      </p>
    </div>
  )
}
