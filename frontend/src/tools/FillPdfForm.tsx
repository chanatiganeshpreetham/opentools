/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { lazy, Suspense, useCallback, useEffect, useMemo, useReducer, useState } from 'react'
import { baseName } from '../lib/download'
import { formReducer, initialForm } from '../lib/pdf/forms/fieldState'
import type { FieldValue, FormField, FormModel } from '../lib/pdf/forms/model'
import { rectToDisplay } from '../lib/pdf/geometry/pageGeometry'
import { FieldControl, fieldLabel, textProblem } from './pdfedit/FieldControl'
import { FieldOverlay } from './pdfedit/FieldOverlay'
import { PdfPages } from './pdfedit/PdfPages'
import { useViewDoc } from './pdfedit/useViewDoc'
import { useZoom, ZoomBar } from './pdfedit/useZoom'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileDropzone,
  FileInfo,
  messageOf,
  ResultPanel,
  Status,
  useJob,
  useSinglePdf,
  type ToolResult,
} from './shared'

const EditorShell = lazy(() => import('./pdfedit/EditorShell'))

const same = (a: FieldValue, b: FieldValue) =>
  Array.isArray(a) && Array.isArray(b)
    ? a.length === b.length && a.every((x, i) => x === b[i])
    : a === b

export default function FillPdfForm() {
  const pdf = useSinglePdf()
  const [read, setRead] = useState<{
    bytes: Uint8Array
    model: FormModel | null
    error: string | null
  } | null>(null)

  useEffect(() => {
    const bytes = pdf.bytes
    if (!bytes) return
    let dead = false
    import('../lib/pdf/forms/readForm')
      .then((m) => m.readForm(bytes))
      .then(
        (r) => !dead && setRead({ bytes, model: r.model, error: null }),
        (e) => !dead && setRead({ bytes, model: null, error: messageOf(e) }),
      )
    return () => {
      dead = true
    }
  }, [pdf.bytes])
  const current = read && read.bytes === pdf.bytes ? read : null
  const model = current?.model ?? null
  const readError = current?.error ?? null
  const reading = !!pdf.bytes && !current

  return (
    <div>
      {!pdf.file && (
        <>
          <PrivacyNote />
          <FileDropzone
            accept="application/pdf,.pdf"
            label="Choose a fillable PDF form or drop it here"
            onFiles={pdf.load}
            disabled={pdf.loading}
          />
        </>
      )}
      <ErrorBox message={pdf.error ?? readError} />
      {pdf.file && readError && (
        <button type="button" className={`${btnSecondary} mt-4`} onClick={pdf.reset}>
          Choose another file
        </button>
      )}
      {reading && <Status>Reading the form...</Status>}
      {pdf.file && pdf.bytes && model && model.pureXfa && (
        <>
          <div
            role="alert"
            className="mt-4 rounded-lg border border-red-700 bg-red-50 p-3 text-red-900"
          >
            <p className="font-medium">
              This form uses XFA, an Adobe format that browsers cannot fill.
            </p>
            <p className="mt-1 text-sm">
              Open it in Adobe Acrobat Reader, or ask the issuer for a standard PDF. Nothing was
              changed.
            </p>
          </div>
          <button type="button" className={`${btnSecondary} mt-4`} onClick={pdf.reset}>
            Choose another file
          </button>
        </>
      )}
      {pdf.file && pdf.bytes && model && !model.pureXfa && model.fields.length === 0 && (
        <>
          <div
            role="status"
            className="mt-4 rounded-lg border border-blue-800 bg-blue-50 p-3 text-slate-900"
          >
            <p className="font-medium">This PDF has no fillable fields.</p>
            <p className="mt-1 text-sm">
              Type on the page instead: add text, tick marks and your signature wherever you need
              them.
            </p>
          </div>
          <Suspense fallback={<Status>Opening the editor...</Status>}>
            <EditorShell bytes={pdf.bytes} fileName={pdf.file.name} onReset={pdf.reset} />
          </Suspense>
        </>
      )}
      {pdf.file && pdf.bytes && model && !model.pureXfa && model.fields.length > 0 && (
        <FormEditor
          key={pdf.file.name + pdf.bytes.length}
          bytes={pdf.bytes}
          name={pdf.file.name}
          size={pdf.file.size}
          pages={pdf.pages}
          model={model}
          onReset={pdf.reset}
        />
      )}
    </div>
  )
}

function PrivacyNote() {
  return (
    <p className="mb-3 text-sm text-slate-800">
      Your file stays on your device. Nothing is uploaded, and nothing is stored. Scripts inside a
      form are never run.
    </p>
  )
}

function FormEditor(props: {
  bytes: Uint8Array
  name: string
  size: number
  pages: number
  model: FormModel
  onReset: () => void
}) {
  const { model } = props
  const initial = useMemo(
    () => Object.fromEntries(model.fields.map((f) => [f.key, f.value])),
    [model],
  )
  const [state, dispatch] = useReducer(formReducer, initial, initialForm)
  const { view, sizes, error } = useViewDoc(props.bytes)
  const maxW = Math.max(0, ...sizes.map((s) => s?.geom.dispW ?? 0))
  const { attachBox, ...z } = useZoom(maxW)
  const [mode, setMode] = useState<'fillable' | 'flatten'>('fillable')
  const [removeXfa, setRemoveXfa] = useState(false)
  const [okSigned, setOkSigned] = useState(false)
  const [announce, setAnnounce] = useState('')
  const [result, setResult] = useState<ToolResult | null>(null)
  const [problems, setProblems] = useState<{ name: string; reason: string }[]>([])
  const [required, setRequired] = useState<string[]>([])
  const job = useJob()
  const [coarse] = useState(
    () => typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches,
  )

  const set = useCallback(
    (key: string, value: FieldValue, gesture?: string) =>
      dispatch({ type: 'set', key, value, gesture }),
    [],
  )
  const endGesture = useCallback(() => dispatch({ type: 'endGesture' }), [])
  const val = (f: FormField) => state.values[f.key] ?? f.value

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const t = e.target as HTMLElement | null
      if (
        t &&
        /^(INPUT|TEXTAREA|SELECT)$/.test(t.tagName) &&
        !(t as HTMLInputElement).type?.match(/checkbox|radio/)
      )
        return
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
        setAnnounce(e.shiftKey ? 'Redo' : 'Undo')
      } else if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        dispatch({ type: 'redo' })
        setAnnounce('Redo')
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const editable = model.fields.filter((f) => !f.disabledReason)
  const changed = model.fields.filter((f) => !f.disabledReason && !same(val(f), f.value))
  const emptyRequired = editable.filter(
    (f) =>
      f.required &&
      (Array.isArray(val(f))
        ? (val(f) as string[]).length === 0
        : val(f) === '' || val(f) === false),
  )
  const badText = editable.filter((f) => textProblem(f, val(f)))

  // list order = reading order
  const ordered = useMemo(() => {
    return model.fields
      .map((f) => {
        const w = f.widgets[0]!
        const s = sizes[w.page]
        const r = s ? rectToDisplay(s.geom, w.rect) : { x: 0, y: 0 }
        return { f, page: w.page, top: r.y, left: r.x }
      })
      .sort(
        (a, b) =>
          a.page - b.page || (Math.abs(a.top - b.top) > 4 ? a.top - b.top : a.left - b.left),
      )
      .map((x) => x.f)
  }, [model, sizes])

  const jumpTo = (f: FormField) => {
    const el = document.getElementById(`ov-${f.key}-0`)
    el?.scrollIntoView({ block: 'center' })
    el?.focus()
    setAnnounce(`Field ${fieldLabel(f)} on page ${f.widgets[0]!.page + 1}`)
  }
  const nextEmptyRequired = () => {
    const f = ordered.find((x) => emptyRequired.includes(x))
    if (f) jumpTo(f)
    else setAnnounce('No required field is empty.')
  }

  const download = () =>
    job.run(async () => {
      const [{ writeForm }, { getFontService }] = await Promise.all([
        import('../lib/pdf/forms/writeForm'),
        import('../lib/pdf/fonts/fontLoader'),
      ])
      const values: Record<string, FieldValue> = {}
      for (const f of changed) values[f.key] = val(f)
      const r = await writeForm(props.bytes, { values, mode, removeXfa, fonts: getFontService() })
      setProblems([...r.failed, ...r.notFlattened])
      setRequired(r.emptyRequired)
      const parts = [`Filled ${r.written} field${r.written === 1 ? '' : 's'}.`]
      if (r.failed.length)
        parts.push(`${r.failed.length} could not be written (see the list above).`)
      if (r.emptyRequired.length)
        parts.push(
          `${r.emptyRequired.length} required field${r.emptyRequired.length === 1 ? ' is' : 's are'} still empty.`,
        )
      parts.push(
        mode === 'flatten'
          ? 'Flattened: the answers are now part of the page and cannot be edited.'
          : 'The form is still fillable.',
      )
      parts.push(...r.notes)
      setResult({
        filename: `${baseName(props.name)}-${mode === 'flatten' ? 'flattened' : 'filled'}.pdf`,
        bytes: r.bytes,
        mime: 'application/pdf',
        summary: parts.join(' '),
      })
    })

  const blocked = (model.hasXfa && !removeXfa) || (model.signed && !okSigned)

  if (result)
    return (
      <div>
        {problems.length > 0 && (
          <div
            role="alert"
            className="mt-4 rounded-lg border border-amber-700 bg-amber-50 p-3 text-slate-900"
          >
            <p className="font-medium">Not everything could be written:</p>
            <ul className="mt-1 list-disc pl-5 text-sm">
              {problems.map((p, i) => (
                <li key={i}>
                  <strong>{fieldLabelText(p.name)}</strong>: {p.reason}
                </li>
              ))}
            </ul>
          </div>
        )}
        {required.length > 0 && (
          <p className="mt-2 text-sm">
            Empty required fields: {required.map(fieldLabelText).join(', ')}.
          </p>
        )}
        <ResultPanel
          result={result}
          onReset={() => {
            setResult(null)
            props.onReset()
          }}
        />
        <button type="button" className={`${btnSecondary} mt-3`} onClick={() => setResult(null)}>
          Back to the form
        </button>
      </div>
    )

  return (
    <div className="mt-4">
      <FileInfo name={props.name} pages={props.pages} size={props.size} />
      <p className="mt-2 text-sm text-slate-800">
        Processed on your device. {changed.length} of {editable.length} fillable fields changed.
        {emptyRequired.length > 0 &&
          ` ${emptyRequired.length} required field${emptyRequired.length === 1 ? '' : 's'} empty.`}
      </p>
      {model.hasScripts && (
        <p className="mt-2 rounded border border-slate-500 bg-slate-50 p-2 text-sm">
          This PDF contains scripts. They are never run here, so automatic formatting, validation
          and calculations do not happen.
        </p>
      )}
      <div
        className="sticky top-0 z-20 -mx-1 mt-3 flex flex-wrap items-center gap-3 border-b border-slate-300 bg-white px-1 py-2"
        role="toolbar"
        aria-label="Form tools"
      >
        <button
          type="button"
          className={btnSecondary}
          disabled={state.past.length === 0}
          aria-disabled={state.past.length === 0}
          onClick={() => {
            dispatch({ type: 'undo' })
            setAnnounce('Undo')
          }}
        >
          Undo
        </button>
        <button
          type="button"
          className={btnSecondary}
          disabled={state.future.length === 0}
          aria-disabled={state.future.length === 0}
          onClick={() => {
            dispatch({ type: 'redo' })
            setAnnounce('Redo')
          }}
        >
          Redo
        </button>
        <ZoomBar zoom={z.zoom} onStep={z.step} onFit={() => z.setMode('fit')} />
        <button
          type="button"
          className={btnSecondary}
          onClick={nextEmptyRequired}
          disabled={emptyRequired.length === 0}
        >
          Next empty required field
        </button>
      </div>
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      <ErrorBox message={error} />
      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div
          ref={attachBox}
          className="max-h-[80vh] overflow-auto rounded-lg border border-slate-300 bg-slate-100 p-1"
          tabIndex={-1}
        >
          {view && (
            <PdfPages
              view={view}
              sizes={sizes}
              zoom={z.zoom}
              mode="forms"
              renderOverlay={(i, s) => (
                <FieldOverlay
                  fields={model.fields}
                  pageIndex={i}
                  size={s}
                  zoom={z.zoom}
                  coarse={coarse}
                  values={state.values}
                  onChange={set}
                  onBlur={endGesture}
                />
              )}
            />
          )}
          {!view && !error && <Status>Opening the page view...</Status>}
        </div>
        <aside aria-label="All fields" className="rounded-lg border border-slate-300 p-3">
          <details open>
            <summary className="cursor-pointer font-medium">Fields ({model.fields.length})</summary>
            <p className="mt-1 text-sm text-slate-800">
              You can type here or directly on the page. Both stay in step.
            </p>
            <ul className="mt-2 max-h-[60vh] space-y-4 overflow-auto pr-1">
              {ordered.map((f) => (
                <li key={f.key}>
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <label htmlFor={`ls-${f.key}`} className="font-medium">
                      {fieldLabel(f)}
                      {f.required && (
                        <span className="ml-1 text-sm font-normal text-amber-900"> (required)</span>
                      )}
                    </label>
                    <button
                      type="button"
                      className="min-h-11 px-1 text-sm underline"
                      onClick={() => jumpTo(f)}
                    >
                      Page {f.widgets[0]!.page + 1}: show
                    </button>
                  </div>
                  <FieldControl
                    field={f}
                    value={val(f)}
                    variant="list"
                    id={`ls-${f.key}`}
                    onChange={(v, g) => set(f.key, v, g)}
                    onBlur={endGesture}
                  />
                  {textProblem(f, val(f)) && (
                    <p role="alert" className="mt-1 text-sm text-red-900">
                      {textProblem(f, val(f))}
                    </p>
                  )}
                </li>
              ))}
            </ul>
          </details>
        </aside>
      </div>
      <section
        aria-label="Download"
        className="mt-5 rounded-lg border border-slate-400 bg-white p-4"
      >
        <fieldset>
          <legend className="font-medium">How should the file be saved?</legend>
          <label className="mt-2 flex items-start gap-2">
            <input
              type="radio"
              name="mode"
              className="mt-1.5"
              checked={mode === 'fillable'}
              onChange={() => setMode('fillable')}
            />
            <span>
              <strong>Keep fillable.</strong> The answers are stored in the form fields, so the
              recipient can read them as data and change them.
            </span>
          </label>
          <label className="mt-2 flex items-start gap-2">
            <input
              type="radio"
              name="mode"
              className="mt-1.5"
              checked={mode === 'flatten'}
              onChange={() => setMode('flatten')}
            />
            <span>
              <strong>Flatten.</strong> The answers become part of the page like printed text. They
              can no longer be edited as fields. Your original file is not changed.
            </span>
          </label>
        </fieldset>
        {model.hasXfa && (
          <label className="mt-3 flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1.5"
              checked={removeXfa}
              onChange={(e) => setRemoveXfa(e.target.checked)}
            />
            <span>
              This form also has an XFA layer. Many viewers prefer it over the standard fields, so I
              agree that it is removed from my copy.
            </span>
          </label>
        )}
        {model.signed && (
          <label className="mt-3 flex items-start gap-2">
            <input
              type="checkbox"
              className="mt-1.5"
              checked={okSigned}
              onChange={(e) => setOkSigned(e.target.checked)}
            />
            <span>
              This document is digitally signed. I understand that saving changes breaks the
              signature.
            </span>
          </label>
        )}
        {badText.length > 0 && (
          <p className="mt-3 text-sm text-red-900">
            Some text uses characters that cannot be written. Fix the fields marked above, or they
            will be skipped.
          </p>
        )}
        <div className="mt-4 flex flex-wrap gap-3">
          <button
            type="button"
            className={btnPrimary}
            onClick={download}
            disabled={job.busy || blocked}
          >
            {job.busy
              ? 'Working...'
              : `Fill and download (${mode === 'flatten' ? 'flattened' : 'fillable'})`}
          </button>
          <button type="button" className={btnSecondary} onClick={props.onReset}>
            Choose another file
          </button>
        </div>
        <ErrorBox message={job.error} />
        <p className="mt-3 text-sm text-slate-800">
          Standard form fields only. Calculations, date and number formatting inside the form need
          the form&rsquo;s own scripts, which are not run. Text can be Latin, Cyrillic, Greek or
          Vietnamese; Chinese, Japanese, Korean, Arabic, Hebrew and Indian scripts are not supported
          yet.
        </p>
      </section>
    </div>
  )
}

function fieldLabelText(s: string) {
  return s.length > 80 ? `${s.slice(0, 79)}…` : s
}
