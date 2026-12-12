import { useMemo, useState } from 'react'
import { urlDecode, urlEncode, type UrlMode } from '../../lib/dev/codec'
import { ErrorBox } from '../shared'
import { attempt, Field, Output, Select, Valid } from './parts'

export default function UrlTool() {
  const [mode, setMode] = useState<'encode' | 'decode'>('encode')
  const [variant, setVariant] = useState<UrlMode>('component')
  const [text, setText] = useState('')

  const result = useMemo(
    () =>
      text === ''
        ? null
        : attempt(() => (mode === 'encode' ? urlEncode(text, variant) : urlDecode(text, variant))),
    [text, mode, variant],
  )

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-6">
        <Select
          label="Direction"
          value={mode}
          onChange={setMode}
          options={[
            ['encode', 'Encode'],
            ['decode', 'Decode'],
          ]}
        />
        <Select<UrlMode>
          label="Type"
          value={variant}
          onChange={setVariant}
          options={[
            ['component', "Component (JavaScript encodeURIComponent: leaves ! ' ( ) * ~ - _ .)"],
            ['uri', 'Whole URL (keeps : / ? # & =)'],
            [
              'form',
              'Form data (application/x-www-form-urlencoded: space as +, leaves only * - _ .)',
            ],
          ]}
        />
      </div>
      <Field
        label={mode === 'encode' ? 'Text or URL' : 'Encoded text'}
        value={text}
        onChange={setText}
        rows={6}
      />
      {result && !result.ok && <ErrorBox message={result.message} />}
      {result?.ok && (
        <>
          <Valid>{mode === 'encode' ? 'Encoded.' : 'Decoded.'}</Valid>
          <Output label="Result" value={result.value} filename="url.txt" rows={6} />
        </>
      )}
    </div>
  )
}
