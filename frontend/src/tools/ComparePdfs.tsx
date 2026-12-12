import { useMemo, useRef, useState } from 'react'
import { downloadBytes } from '../lib/download'
import { comparePages, type CompareLine, type CompareOptions } from '../lib/pdf/compare'
import type { PageText } from '../lib/pdf/extractText'
import { attempt, Check, Valid, Warnings } from './dev/parts'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  FileInfo,
  messageOf,
  Status,
  useSinglePdf,
} from './shared'

const CONTEXT = 2
const MARK = { equal: ' ', add: '+', del: '−' } as const
const LABEL = { equal: 'unchanged', add: 'added', del: 'removed' } as const

type Row = CompareLine | { skipped: number; key: number }

function collapse(lines: CompareLine[]): Row[] {
  const keep = new Array<boolean>(lines.length).fill(false)
  lines.forEach((l, i) => {
    if (l.type !== 'equal')
      for (let k = Math.max(0, i - CONTEXT); k <= Math.min(lines.length - 1, i + CONTEXT); k++)
        keep[k] = true
  })
  const out: Row[] = []
  for (let i = 0; i < lines.length; i++) {
    if (keep[i]) out.push(lines[i] as CompareLine)
    else {
      const start = i
      while (i + 1 < lines.length && !keep[i + 1]) i++
      out.push({ skipped: i - start + 1, key: start })
    }
  }
  return out
}

const pageCell = (l: CompareLine) =>
  [l.pageA ? `A p.${l.pageA}` : '', l.pageB ? `B p.${l.pageB}` : ''].filter(Boolean).join(' · ')

function report(lines: CompareLine[], nameA: string, nameB: string): string {
  const head = [`--- ${nameA}`, `+++ ${nameB}`, '']
  return head
    .concat(
      lines
        .filter((l) => l.type !== 'equal')
        .map((l) => `${l.type === 'add' ? '+' : '-'} [${pageCell(l)}] ${l.text}`),
    )
    .join('\n')
}

export default function ComparePdfs() {
  const a = useSinglePdf()
  const b = useSinglePdf()
  const [opts, setOpts] = useState<CompareOptions>({ ignoreWhitespace: true, ignoreCase: false })
  const [all, setAll] = useState(false)
  const [busy, setBusy] = useState(false)
  const [progress, setProgress] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [texts, setTexts] = useState<{ a: PageText[]; b: PageText[] } | null>(null)
  const abort = useRef<AbortController | null>(null)

  const result = useMemo(
    () => (texts ? attempt(() => comparePages(texts.a, texts.b, opts)) : null),
    [texts, opts],
  )
  const rows = useMemo(
    () => (result?.ok ? (all ? result.value.lines : collapse(result.value.lines)) : []),
    [result, all],
  )

  const run = async () => {
    if (!a.bytes || !b.bytes) return
    setError(null)
    setTexts(null)
    setBusy(true)
    abort.current = new AbortController()
    try {
      const { extractPdfText } = await import('../lib/pdf/extractTextBrowser')
      const one = (bytes: Uint8Array, label: string) =>
        extractPdfText(bytes, {
          spec: '',
          markers: false,
          signal: abort.current?.signal,
          onProgress: (d, t) => setProgress(`${label}: page ${d} of ${t}`),
        })
      const ra = await one(a.bytes, 'First PDF')
      const rb = await one(b.bytes, 'Second PDF')
      setTexts({ a: ra.pages, b: rb.pages })
    } catch (e) {
      setError(messageOf(e))
    } finally {
      setBusy(false)
      setProgress('')
    }
  }
  const reset = () => {
    abort.current?.abort()
    a.reset()
    b.reset()
    setTexts(null)
    setError(null)
  }
  const ready = a.file && b.file

  return (
    <div className="space-y-4">
      <div className="grid gap-4 md:grid-cols-2">
        <section aria-label="First PDF">
          <h2 className="mb-2 font-medium">First PDF (original)</h2>
          {a.file ? (
            <FileInfo name={a.file.name} pages={a.pages} size={a.file.size} />
          ) : (
            <FileDropzone
              accept="application/pdf,.pdf"
              label="Choose the first PDF"
              hint="Processed in your browser."
              onFiles={a.load}
              disabled={busy || a.loading}
            />
          )}
          <ErrorBox message={a.error} />
        </section>
        <section aria-label="Second PDF">
          <h2 className="mb-2 font-medium">Second PDF (changed)</h2>
          {b.file ? (
            <FileInfo name={b.file.name} pages={b.pages} size={b.file.size} />
          ) : (
            <FileDropzone
              accept="application/pdf,.pdf"
              label="Choose the second PDF"
              hint="Processed in your browser."
              onFiles={b.load}
              disabled={busy || b.loading}
            />
          )}
          <ErrorBox message={b.error} />
        </section>
      </div>
      {ready && (
        <div className="flex flex-wrap gap-3">
          <button type="button" className={btnPrimary} onClick={() => void run()} disabled={busy}>
            Compare text
          </button>
          <button type="button" className={btnSecondary} onClick={reset}>
            Choose other files
          </button>
        </div>
      )}
      <ErrorBox message={error} />
      {busy && <Status>{progress || 'Reading text…'}</Status>}
      {result && !result.ok && <ErrorBox message={result.message} />}
      {result?.ok && ready && (
        <section aria-label="Differences" className="space-y-3">
          <Warnings list={result.value.warnings} />
          {result.value.identical ? (
            <Valid>No differences in the extracted text.</Valid>
          ) : (
            <Valid>
              <span data-testid="cmp-summary">
                {result.value.added} line{result.value.added === 1 ? '' : 's'} added,{' '}
                {result.value.removed} removed, {result.value.unchanged} unchanged.
              </span>{' '}
              {result.value.changedPagesA.length > 0 &&
                `Removed from page${result.value.changedPagesA.length === 1 ? '' : 's'} ${result.value.changedPagesA.join(', ')} of the first PDF. `}
              {result.value.changedPagesB.length > 0 &&
                `Added on page${result.value.changedPagesB.length === 1 ? '' : 's'} ${result.value.changedPagesB.join(', ')} of the second.`}
            </Valid>
          )}
          <div className="flex flex-wrap gap-6">
            <Check
              label="Ignore differences in spacing"
              checked={opts.ignoreWhitespace}
              onChange={(v) => setOpts({ ...opts, ignoreWhitespace: v })}
            />
            <Check
              label="Ignore upper/lower case"
              checked={opts.ignoreCase}
              onChange={(v) => setOpts({ ...opts, ignoreCase: v })}
            />
            <Check label="Show every unchanged line" checked={all} onChange={setAll} />
          </div>
          {!result.value.identical && (
            <div className="overflow-x-auto rounded border border-slate-300 bg-white">
              <table
                className="w-full border-collapse font-mono text-sm"
                aria-label="Line differences"
              >
                <thead className="sr-only">
                  <tr>
                    <th scope="col">Pages</th>
                    <th scope="col">Change</th>
                    <th scope="col">Text</th>
                  </tr>
                </thead>
                <tbody>
                  {rows.map((r, i) =>
                    'skipped' in r ? (
                      <tr key={`s${r.key}`} className="bg-slate-100 text-slate-700">
                        <td colSpan={3} className="px-2 py-1 text-center">
                          … {r.skipped} unchanged line{r.skipped === 1 ? '' : 's'} …
                        </td>
                      </tr>
                    ) : (
                      <tr
                        key={i}
                        data-diff={r.type}
                        className={
                          r.type === 'add'
                            ? 'bg-green-100 text-green-950'
                            : r.type === 'del'
                              ? 'bg-red-100 text-red-950'
                              : ''
                        }
                      >
                        <td className="px-2 py-0.5 align-top whitespace-nowrap text-slate-700">
                          {pageCell(r)}
                        </td>
                        <td className="px-1 py-0.5 align-top" aria-label={LABEL[r.type]}>
                          {MARK[r.type]}
                        </td>
                        <td className="px-2 py-0.5 break-words whitespace-pre-wrap">{r.text}</td>
                      </tr>
                    ),
                  )}
                </tbody>
              </table>
            </div>
          )}
          {!result.value.identical && (
            <button
              type="button"
              className={btnSecondary}
              onClick={() =>
                downloadBytes(
                  new TextEncoder().encode(
                    report(
                      result.value.lines,
                      a.file?.name ?? 'first.pdf',
                      b.file?.name ?? 'second.pdf',
                    ),
                  ),
                  'pdf-differences.txt',
                  'text/plain;charset=utf-8',
                )
              }
            >
              Download differences (.txt)
            </button>
          )}
        </section>
      )}
      <p className="text-sm text-slate-700">
        Only the text stored in the PDFs is compared, line by line, ignoring blank lines. Images,
        colours, fonts, sizes and exact layout are not compared, so two PDFs that look different can
        show no differences, and re-wrapped text can show as changed (the tool says when the words
        are the same). Scanned PDFs have no text and there is no OCR. Text order follows how each
        PDF stores it, which is not always the reading order for columns and tables.
        Password-protected PDFs must be unlocked first.
      </p>
    </div>
  )
}
