import { useMemo, useState } from 'react'
import { decodeBase64, encodeBase64 } from '../../lib/dev/codec'
import { ErrorBox } from '../shared'
import { attempt, Check, Field, Output, Select, Valid, Warnings } from './parts'

export default function Base64Tool() {
  const [mode, setMode] = useState<'encode' | 'decode'>('encode')
  const [text, setText] = useState('')
  const [urlSafe, setUrlSafe] = useState(false)
  const [padding, setPadding] = useState(true)

  const result = useMemo(
    () =>
      text === ''
        ? null
        : attempt(() =>
            mode === 'encode'
              ? {
                  kind: 'encode' as const,
                  out: encodeBase64(text, { urlSafe, padding }),
                  warnings: [] as string[],
                }
              : (() => {
                  const d = decodeBase64(text)
                  return {
                    kind: 'decode' as const,
                    out: d.text ?? '',
                    bytes: d.bytes,
                    binary: d.text === null,
                    warnings: d.warnings,
                  }
                })(),
          ),
    [text, mode, urlSafe, padding],
  )

  return (
    <div className="space-y-4">
      <Select
        label="Direction"
        value={mode}
        onChange={setMode}
        options={[
          ['encode', 'Text → Base64'],
          ['decode', 'Base64 → text'],
        ]}
      />
      <Field
        label={mode === 'encode' ? 'Text' : 'Base64'}
        value={text}
        onChange={setText}
        rows={8}
        help="Text is handled as UTF-8, so accents, CJK and emoji work."
      />
      {mode === 'encode' && (
        <div className="flex flex-wrap gap-6">
          <Check label="URL-safe alphabet (- and _)" checked={urlSafe} onChange={setUrlSafe} />
          <Check label="Include = padding" checked={padding} onChange={setPadding} />
        </div>
      )}
      {result && !result.ok && <ErrorBox message={result.message} />}
      {result?.ok && (
        <>
          <Valid>{mode === 'encode' ? 'Encoded.' : 'Decoded.'}</Valid>
          <Warnings list={result.value.warnings} />
          <Output
            label={mode === 'encode' ? 'Base64' : 'Text'}
            value={result.value.out}
            filename={
              mode === 'encode'
                ? 'encoded.txt'
                : result.value.kind === 'decode' && result.value.binary
                  ? 'decoded.bin'
                  : 'decoded.txt'
            }
            bytes={
              result.value.kind === 'decode' && result.value.binary ? result.value.bytes : undefined
            }
            mime={
              result.value.kind === 'decode' && result.value.binary
                ? 'application/octet-stream'
                : undefined
            }
            rows={8}
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        Base64 is an encoding, not encryption: anyone can decode it. Output is standard Base64 (RFC
        4648 section 4: + and /, with = padding) unless you choose the URL-safe alphabet or turn
        padding off. Decoding accepts both alphabets, line breaks, a data: prefix and missing
        padding.
      </p>
    </div>
  )
}
