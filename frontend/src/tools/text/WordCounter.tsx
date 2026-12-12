import { useMemo, useState } from 'react'
import { formatBytes } from '../../lib/pdf/limits'
import { textStats, WORDS_PER_MINUTE } from '../../lib/text/stats'
import { Field } from '../dev/parts'

function reading(sec: number): string {
  if (sec < 60) return `${sec} sec`
  const m = Math.floor(sec / 60)
  return `${m} min ${sec % 60} sec`
}

export default function WordCounter() {
  const [text, setText] = useState('')
  const s = useMemo(() => textStats(text), [text])
  const rows: [string, string][] = [
    ['Words', s.words.toLocaleString('en-US')],
    ['Characters', s.characters.toLocaleString('en-US')],
    ['Characters (no spaces)', s.charactersNoSpaces.toLocaleString('en-US')],
    ['Sentences', s.sentences.toLocaleString('en-US')],
    ['Paragraphs', s.paragraphs.toLocaleString('en-US')],
    ['Lines', s.lines.toLocaleString('en-US')],
    ['Size (UTF-8)', formatBytes(s.bytes)],
    ['Reading time', reading(s.readingSeconds)],
  ]
  return (
    <div className="space-y-4">
      <Field
        label="Text"
        value={text}
        onChange={setText}
        rows={12}
        onFile
        accept=".txt,.md,text/plain"
      />
      <dl role="status" aria-label="Statistics" className="grid grid-cols-2 gap-3 sm:grid-cols-4">
        {rows.map(([k, v]) => (
          <div key={k} className="rounded border border-slate-300 bg-white p-3">
            <dt className="text-sm text-slate-700">{k}</dt>
            <dd className="text-xl font-semibold">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="text-sm text-slate-700">
        Characters are what a reader sees as one character, so an emoji counts once. Words are
        space-separated tokens that contain a letter or digit; Chinese, Japanese and Thai words are
        found with the browser's segmenter and are approximate. Reading time assumes{' '}
        {WORDS_PER_MINUTE} words per minute.
      </p>
    </div>
  )
}
