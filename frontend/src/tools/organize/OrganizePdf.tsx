import {
  useCallback,
  useEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import NextStep from '../../components/NextStep'
import { baseName, downloadBytes } from '../../lib/download'
import { formatBytes, LIMITS } from '../../lib/pdf/limits'
import {
  createOrganizeState,
  exportOrganized,
  ORGANIZE_LIMITS,
  organizeReducer,
  readPageDims,
  summarize,
  summaryText,
  targetsFor,
} from '../../lib/pdf/organize'
import { ThumbService } from '../../lib/pdf/thumbs'
import { btnPrimary, btnSecondary, ErrorBox, FileDropzone, messageOf, useJob } from '../shared'
import PageGrid, { type FileLabel, type GridCommand } from './PageGrid'
import PagePreview from './PagePreview'

interface FileRec extends FileLabel {
  size: number
  pages: number
}

const isPdf = (f: File) => f.type === 'application/pdf' || /\.pdf$/i.test(f.name)

function Group({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div role="group" aria-label={label} className="flex flex-wrap items-center gap-2">
      <span className="w-full text-xs font-semibold tracking-wide text-slate-700 uppercase sm:w-auto">
        {label}
      </span>
      {children}
    </div>
  )
}

export default function OrganizePdf() {
  const [state, dispatch] = useReducer(organizeReducer, undefined, () => createOrganizeState())
  const [svc] = useState(() => new ThumbService())
  const [files, setFiles] = useState<ReadonlyMap<string, FileRec>>(new Map())
  const [problems, setProblems] = useState<string | null>(null)
  const [loading, setLoading] = useState(false)
  const [announcement, setAnnouncement] = useState('')
  const [active, setActive] = useState<string | null>(null)
  const [previewIndex, setPreviewIndex] = useState<number | null>(null)
  const [done, setDone] = useState<{
    filename: string
    size: number
    pages: number
    forItems: unknown
  } | null>(null)
  const [confirmReset, setConfirmReset] = useState(false)
  const job = useJob()

  const bytesRef = useRef(new Map<string, Uint8Array>())
  const fileCounter = useRef(0)
  const latest = useRef(state)
  const refocus = useRef<string | null>(null)
  const scrollTo = useRef<string | null>(null)
  const undoRef = useRef<HTMLButtonElement>(null)
  const focusUndo = useRef(false)
  useEffect(() => {
    latest.current = state
  })

  // The thumbnail service lives as long as the tool is on screen; unmounting destroys every pdf.js document.
  useEffect(
    () => () => {
      void svc.release()
    },
    [svc],
  )

  // After a keyboard- or button-driven change, put focus (and the viewport) back on the page that moved.
  useEffect(() => {
    const focusId = refocus.current
    const scrollId = scrollTo.current
    refocus.current = null
    scrollTo.current = null
    if (focusUndo.current) {
      focusUndo.current = false
      undoRef.current?.focus()
    } else if (focusId) {
      const tile = document.querySelector<HTMLElement>(`[data-page-id="${focusId}"] [data-tile]`)
      tile?.focus()
      tile?.scrollIntoView({ block: 'nearest' })
    } else if (scrollId) {
      document.querySelector(`[data-page-id="${scrollId}"]`)?.scrollIntoView({ block: 'nearest' })
    }
  }, [state.items])

  const items = state.items
  const sum = summarize(items)
  const selectedIds = useMemo(
    () => items.filter((i) => state.selected.has(i.id)).map((i) => i.id),
    [items, state.selected],
  )
  const nSel = selectedIds.length
  const tabbableId = items.some((i) => i.id === active) ? active : (items[0]?.id ?? null)
  const atLimit = items.length >= ORGANIZE_LIMITS.maxPages

  const announce = useCallback((t: string) => setAnnouncement(t), [])

  const addFiles = useCallback(
    async (picked: File[]) => {
      setLoading(true)
      setProblems(null)
      const notes: string[] = []
      let total = latest.current.items.length
      let count = bytesRef.current.size
      let totalBytes = [...bytesRef.current.values()].reduce((n, b) => n + b.length, 0)
      let added = 0
      let addedPages = 0
      for (const f of picked) {
        if (!isPdf(f)) {
          notes.push(`"${f.name}" is not a PDF.`)
          continue
        }
        if (count >= ORGANIZE_LIMITS.maxFiles) {
          notes.push(`Stopped at ${ORGANIZE_LIMITS.maxFiles} files.`)
          break
        }
        if (f.size > LIMITS.maxFileBytes || totalBytes + f.size > LIMITS.maxTotalBytes) {
          notes.push(`"${f.name}" is too large for the browser (${formatBytes(f.size)}).`)
          continue
        }
        try {
          const bytes = new Uint8Array(await f.arrayBuffer())
          const dims = await readPageDims(bytes)
          if (total + dims.length > ORGANIZE_LIMITS.maxPages) {
            notes.push(
              `"${f.name}" has ${dims.length} pages. With the ${total} already here that is over the ${ORGANIZE_LIMITS.maxPages}-page limit. Remove some pages first, or cut the file down with Split PDF.`,
            )
            continue
          }
          const id = crypto.randomUUID()
          svc.addFile(id, bytes)
          bytesRef.current.set(id, bytes)
          const number = ++fileCounter.current
          setFiles((m) =>
            new Map(m).set(id, { name: f.name, number, size: f.size, pages: dims.length }),
          )
          dispatch({ type: 'addFile', fileId: id, pages: dims })
          total += dims.length
          totalBytes += f.size
          count++
          added++
          addedPages += dims.length
        } catch (e) {
          notes.push(`"${f.name}": ${messageOf(e)}`)
        }
      }
      setLoading(false)
      if (notes.length) setProblems(notes.join(' '))
      if (added) announce(`Added ${added} ${added === 1 ? 'file' : 'files'}, ${addedPages} pages.`)
    },
    [svc, announce],
  )

  const startOver = () => {
    dispatch({ type: 'reset' })
    for (const id of files.keys()) void svc.removeFile(id)
    bytesRef.current.clear()
    setFiles(new Map())
    setProblems(null)
    setDone(null)
    setPreviewIndex(null)
    setConfirmReset(false)
    announce('Everything was cleared. Choose PDF files to start again.')
    setTimeout(() => document.querySelector<HTMLInputElement>('input[type=file]')?.focus(), 0)
  }

  const neighbourAfterRemoval = (ids: string[]) => {
    const gone = new Set(ids)
    const first = items.findIndex((i) => gone.has(i.id))
    const rest = items.filter((i) => !gone.has(i.id))
    return rest[Math.min(first, rest.length - 1)]?.id ?? null
  }

  const move = (ids: string[], direction: -1 | 1) => {
    if (!ids.length) return
    scrollTo.current = ids[0] ?? null
    dispatch({ type: 'move', ids, direction })
  }
  const moveEdge = (ids: string[], edge: 'start' | 'end') => {
    if (!ids.length) return
    scrollTo.current = ids[0] ?? null
    dispatch({ type: 'moveTo', ids, index: edge === 'start' ? 0 : items.length })
  }
  const remove = (ids: string[], fromToolbar: boolean) => {
    if (!ids.length) return
    if (fromToolbar) focusUndo.current = true
    else refocus.current = neighbourAfterRemoval(ids)
    dispatch({ type: 'delete', ids })
  }
  const insertBlank = () => {
    const last = selectedIds[selectedIds.length - 1] ?? items[items.length - 1]?.id ?? null
    dispatch({ type: 'insertBlank', afterId: items.length ? last : null })
  }

  const onCommand = (c: GridCommand) => {
    if (c.kind === 'selectAll') return dispatch({ type: 'selectAll' })
    const ids =
      c.kind !== 'rotate' && c.kind !== 'remove'
        ? targetsFor(state, c.id)
        : c.single
          ? [c.id]
          : targetsFor(state, c.id)
    switch (c.kind) {
      case 'move':
        refocus.current = c.id
        return move(ids, c.direction)
      case 'moveEdge':
        refocus.current = c.id
        return moveEdge(ids, c.edge)
      case 'rotate':
        return dispatch({ type: 'rotate', ids, turns: c.turns })
      case 'remove':
        return remove(ids, false)
    }
  }

  const download = () =>
    job.run(async () => {
      const sources = [...bytesRef.current].map(([id, bytes]) => ({ id, bytes }))
      const bytes = await exportOrganized(sources, items)
      const only = files.size === 1 ? [...files.values()][0] : undefined
      const filename = only ? `${baseName(only.name)}-organized.pdf` : 'organized.pdf'
      downloadBytes(bytes, filename, 'application/pdf')
      setDone({ filename, size: bytes.length, pages: items.length, forItems: items })
      announce(`Saved ${filename}, ${items.length} pages, ${formatBytes(bytes.length)}.`)
    })

  // Undo and redo work wherever focus is (a button that just became disabled drops focus to the page body).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (!(e.ctrlKey || e.metaKey)) return
      const t = e.target
      if (t instanceof Element && t.closest('input, textarea, select, [contenteditable="true"]'))
        return
      if (document.querySelector('dialog[open]')) return
      const k = e.key.toLowerCase()
      if (k === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
      } else if (k === 'y') {
        e.preventDefault()
        dispatch({ type: 'redo' })
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const note = state.note
  const liveNote = note ? note.text + (note.seq % 2 ? ' ' : '') : ''
  const canUndo = state.past.length > 0
  const canRedo = state.future.length > 0
  const empty = items.length === 0
  const hadFiles = files.size > 0

  const addInput = (
    <label
      className={`${btnSecondary} inline-flex cursor-pointer items-center focus-within:outline focus-within:outline-[3px] focus-within:outline-offset-2 focus-within:outline-blue-700 ${loading ? 'opacity-60' : ''}`}
    >
      Add PDFs
      <input
        type="file"
        className="sr-only"
        accept="application/pdf,.pdf"
        multiple
        disabled={loading}
        onChange={(e) => {
          void addFiles(Array.from(e.target.files ?? []))
          e.target.value = ''
        }}
      />
    </label>
  )

  return (
    <div>
      <span role="status" aria-live="polite" className="sr-only" data-testid="organize-live">
        {liveNote}
      </span>
      <span role="status" aria-live="polite" className="sr-only">
        {announcement}
      </span>

      {!hadFiles && (
        <>
          <FileDropzone
            accept="application/pdf,.pdf"
            multiple
            label="Choose PDF files or drop them here"
            hint="Add one PDF, or several to combine them. Pages appear as thumbnails you can drag, turn and delete."
            onFiles={(f) => void addFiles(f)}
            onRejected={(bad) =>
              setProblems(
                `${bad.map((f) => `"${f.name}"`).join(', ')}: only PDF files can be organised.`,
              )
            }
            disabled={loading}
          />
          <ul className="mt-4 list-disc pl-5 text-sm text-slate-700">
            <li>Drag pages to reorder them, or use the Move buttons or the keyboard.</li>
            <li>Select pages to turn, copy, delete or move several at once.</li>
            <li>Drop in more than one PDF to merge and reorder in one view.</li>
          </ul>
        </>
      )}
      {loading && (
        <p role="status" className="mt-4 flex items-center gap-2 text-slate-800">
          <span className="ot-spinner" aria-hidden="true" />
          Reading your PDFs…
        </p>
      )}
      <ErrorBox message={problems ?? job.error} />

      {hadFiles && (
        <div>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <p className="text-lg font-semibold" data-testid="organize-summary">
              {summaryText(items)}
              {nSel > 0 && <span className="font-normal text-slate-700"> · {nSel} selected</span>}
            </p>
            <div className="flex flex-wrap items-center gap-2">
              {addInput}
              {!confirmReset ? (
                <button
                  type="button"
                  className={btnSecondary}
                  onClick={() => setConfirmReset(true)}
                >
                  Start over
                </button>
              ) : (
                <span
                  role="group"
                  aria-label="Confirm start over"
                  className="flex items-center gap-2"
                >
                  <span className="text-sm">Clear all pages and files?</span>
                  <button type="button" className={btnSecondary} onClick={startOver}>
                    Yes, start over
                  </button>
                  <button
                    type="button"
                    className={btnSecondary}
                    autoFocus
                    onClick={() => setConfirmReset(false)}
                  >
                    Keep working
                  </button>
                </span>
              )}
            </div>
          </div>

          <ul aria-label="Files" className="mt-2 flex flex-wrap gap-2 text-sm">
            {[...files].map(([id, f]) => {
              const inUse = items.some((i) => i.sourceFileId === id)
              return (
                <li
                  key={id}
                  className="flex items-center gap-2 rounded-md border border-slate-300 bg-white py-0.5 pr-0.5 pl-2"
                >
                  <span className="font-medium">File {f.number}</span>
                  <span className="max-w-[12rem] truncate text-slate-700" title={f.name}>
                    {f.name}
                  </span>
                  <span className="text-slate-700">
                    {f.pages} {f.pages === 1 ? 'page' : 'pages'}
                  </span>
                  <button
                    type="button"
                    className="min-h-9 rounded px-2 text-slate-800 underline hover:bg-slate-100 disabled:opacity-50"
                    disabled={!inUse}
                    aria-label={`Remove all pages of ${f.name}`}
                    onClick={() => dispatch({ type: 'removeFile', fileId: id })}
                  >
                    Remove
                  </button>
                </li>
              )
            })}
          </ul>

          <div className="mt-4 flex flex-wrap gap-x-6 gap-y-3 rounded-lg border border-slate-300 bg-white p-3">
            <Group label="History">
              <button
                type="button"
                ref={undoRef}
                className={btnSecondary}
                disabled={!canUndo}
                onClick={() => dispatch({ type: 'undo' })}
                title="Undo (Ctrl+Z)"
              >
                Undo
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={!canRedo}
                onClick={() => dispatch({ type: 'redo' })}
                title="Redo (Ctrl+Shift+Z)"
              >
                Redo
              </button>
            </Group>
            <Group label="Select">
              <button
                type="button"
                className={btnSecondary}
                disabled={empty}
                onClick={() => dispatch({ type: 'selectAll' })}
              >
                Select all
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0}
                onClick={() => dispatch({ type: 'selectNone' })}
              >
                Select none
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={empty}
                onClick={() => dispatch({ type: 'selectParity', parity: 'odd' })}
              >
                Odd pages
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={empty}
                onClick={() => dispatch({ type: 'selectParity', parity: 'even' })}
              >
                Even pages
              </button>
            </Group>
            <Group label="Selected pages">
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0}
                onClick={() => dispatch({ type: 'rotate', ids: selectedIds, turns: -90 })}
              >
                Rotate left
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0}
                onClick={() => dispatch({ type: 'rotate', ids: selectedIds, turns: 90 })}
              >
                Rotate right
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0 || atLimit}
                onClick={() => dispatch({ type: 'duplicate', ids: selectedIds })}
              >
                Duplicate
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0}
                onClick={() => remove(selectedIds, true)}
              >
                Delete
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel !== 1}
                onClick={() => setPreviewIndex(items.findIndex((i) => i.id === selectedIds[0]))}
              >
                Preview
              </button>
            </Group>
            <Group label="Move selected">
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0}
                onClick={() => move(selectedIds, -1)}
              >
                Move earlier
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0}
                onClick={() => move(selectedIds, 1)}
              >
                Move later
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0}
                onClick={() => moveEdge(selectedIds, 'start')}
              >
                Move to start
              </button>
              <button
                type="button"
                className={btnSecondary}
                disabled={nSel === 0}
                onClick={() => moveEdge(selectedIds, 'end')}
              >
                Move to end
              </button>
            </Group>
            <Group label="Add">
              <button
                type="button"
                className={btnSecondary}
                disabled={atLimit}
                onClick={insertBlank}
                title="Inserted after the last selected page, or at the end"
              >
                Insert blank page
              </button>
            </Group>
          </div>

          {note?.undoable && /^(Deleted|Removed)/.test(note.text) && (
            <p
              className="mt-3 flex flex-wrap items-center gap-3 text-sm"
              data-testid="organize-notice"
            >
              <span>{note.text}.</span>
              <button
                type="button"
                className={btnSecondary}
                onClick={() => dispatch({ type: 'undo' })}
              >
                Undo
              </button>
            </p>
          )}
          {note && !note.undoable && /at most|Not /.test(note.text) && (
            <p
              role="alert"
              className="mt-3 rounded-lg border border-amber-700 bg-amber-50 p-3 text-sm text-amber-900"
            >
              {note.text}
            </p>
          )}

          <p className="mt-3 text-sm text-slate-700">
            Click a page to select it, Shift-click to select a range. Drag the handle on a page (or
            any part of it with a mouse) to move it; selected pages move together.
          </p>

          <div className="mt-3">
            {empty ? (
              <div className="rounded-lg border border-dashed border-slate-500 p-8 text-center">
                <p className="font-medium">No pages left.</p>
                <p className="mt-1 text-sm text-slate-700">Undo the last step, or add PDFs.</p>
                <div className="mt-3 flex justify-center gap-2">
                  <button
                    type="button"
                    className={btnSecondary}
                    disabled={!canUndo}
                    onClick={() => dispatch({ type: 'undo' })}
                  >
                    Undo
                  </button>
                  {addInput}
                </div>
              </div>
            ) : (
              <PageGrid
                items={items}
                selected={state.selected}
                files={files}
                showFile={sum.files > 1}
                svc={svc}
                tabbableId={tabbableId}
                onSelect={(id, shift) =>
                  dispatch({ type: 'select', id, mode: shift ? 'range' : 'toggle' })
                }
                onCommand={onCommand}
                onDrop={(ids, index) => dispatch({ type: 'moveTo', ids, index })}
                onPreview={(id) => setPreviewIndex(items.findIndex((i) => i.id === id))}
                onFocused={setActive}
                onFiles={(f) => void addFiles(f.filter(isPdf))}
                announce={announce}
              />
            )}
          </div>

          <details className="mt-4 text-sm">
            <summary className="min-h-11 cursor-pointer py-2 font-medium">
              Keyboard shortcuts
            </summary>
            <ul className="list-disc pl-5 text-slate-700">
              <li>
                Arrow keys, Home and End move between pages. Space selects, Shift+Space selects a
                range.
              </li>
              <li>Enter opens a large preview; Escape closes it.</li>
              <li>
                Ctrl or Cmd + Shift + Left or Right moves the page earlier or later; with Home or
                End it goes to the start or end.
              </li>
              <li>
                R turns right, Shift+R turns left, Delete removes. Ctrl or Cmd + A selects all.
              </li>
              <li>Ctrl or Cmd + Z undoes, Ctrl or Cmd + Shift + Z redoes.</li>
            </ul>
          </details>

          <p
            className="mt-3 rounded-lg border border-slate-300 bg-white p-3 text-sm text-slate-800"
            data-testid="organize-limits"
          >
            <strong>What may not survive:</strong> form fields keep their look but can no longer be
            filled in, bookmarks (the outline) are removed, and links that jump to another page are
            removed. Links to websites are kept. Digital signatures stop being valid. Page content,
            fonts and images are copied as they are, and turning a page only changes its rotation
            setting.
          </p>

          {done && done.forItems === items && (
            <section
              aria-label="Result"
              className="mt-4 rounded-lg border border-green-800 bg-green-50 p-4"
            >
              <p className="font-medium text-green-900">
                Saved {done.filename}: {done.pages} {done.pages === 1 ? 'page' : 'pages'},{' '}
                {formatBytes(done.size)}.
              </p>
              <NextStep />
            </section>
          )}

          <div className="sticky bottom-0 z-10 -mx-4 mt-4 flex flex-wrap items-center justify-between gap-3 border-t border-slate-300 bg-white px-4 py-3">
            <span className="text-sm text-slate-800">
              {empty ? 'Nothing to save yet.' : `Ready: ${summaryText(items)}.`}
            </span>
            <button
              type="button"
              className={btnPrimary}
              disabled={empty || job.busy}
              onClick={() => void download()}
            >
              {job.busy ? 'Building the PDF…' : 'Download organized PDF'}
            </button>
          </div>
        </div>
      )}

      {previewIndex !== null && items[previewIndex] && (
        <PagePreview
          items={items}
          index={previewIndex}
          svc={svc}
          onIndex={setPreviewIndex}
          onClose={(lastId) => {
            setPreviewIndex(null)
            if (lastId)
              setTimeout(
                () =>
                  document
                    .querySelector<HTMLElement>(`[data-page-id="${lastId}"] [data-tile]`)
                    ?.focus(),
                0,
              )
          }}
        />
      )}
    </div>
  )
}
