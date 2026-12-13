/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { useCallback, useEffect, useMemo, useReducer, useRef, useState } from 'react'
import { unsupportedMessage } from '../../lib/pdf/fonts/coverage'
import { baseName } from '../../lib/download'
import {
  DEFAULT_STYLE,
  defaultAt,
  inkFrom,
  newText,
  TOOLS,
  toDisplay,
  type Style,
  type Tool,
} from '../../lib/pdf/annotate/defaults'
import {
  LIMITS_EDIT,
  type Asset,
  type NewObject,
  type PageObject,
} from '../../lib/pdf/annotate/model'
import { editReducer, initialEdit } from '../../lib/pdf/annotate/reducer'
import type { Layout } from '../../lib/pdf/annotate/textLayout'
import {
  btnPrimary,
  btnSecondary,
  ErrorBox,
  FileInfo,
  ResultPanel,
  Status,
  useJob,
  type ToolResult,
} from '../shared'
import {
  announcePicked,
  pickedFromPixel,
  pickedFromRun,
  type PickedStyle,
} from '../../lib/pdf/annotate/match/picked'
import { closestLabel, fmtSize } from '../../lib/pdf/annotate/match/fontName'
import { sampleRunColour, samplePointColour } from '../../lib/pdf/annotate/match/sampleColour'
import type { TextRun } from '../../lib/pdf/annotate/match/textRuns'
import { describe } from './ObjectSvg'
import { MatchLayer } from './MatchLayer'
import { StyleList } from './StyleList'
import { useTextRuns } from './useTextRuns'
import { ObjectLayer } from './ObjectLayer'
import { PdfPages } from './PdfPages'
import { Properties } from './Properties'
import { SignatureDialog, type SignatureResult } from './SignatureDialog'
import { useViewDoc } from './useViewDoc'
import { useZoom, ZoomBar } from './useZoom'

const isTyping = (t: EventTarget | null) => {
  const el = t as HTMLElement | null
  return !!el && (/^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName) || el.isContentEditable)
}

/** The page editor shared by Edit PDF, Sign PDF and the no-fields case of Fill PDF form. */
export default function EditorShell(props: {
  bytes: Uint8Array
  fileName: string
  size?: number
  onReset: () => void
  startWith?: 'signature'
}) {
  const [state, dispatch] = useReducer(editReducer, initialEdit)
  const { view, sizes, error, ensureSizes } = useViewDoc(props.bytes)
  const maxW = Math.max(0, ...sizes.map((s) => s?.geom.dispW ?? 0))
  const { attachBox, ...z } = useZoom(maxW)
  const [tool, setTool] = useState<Tool>('select')
  const [style, setStyle] = useState<Style>(DEFAULT_STYLE)
  const [selected, setSelected] = useState<string | null>(null)
  const [page, setPage] = useState(0)
  const [announce, setAnnounce] = useState('')
  const [sigOpen, setSigOpen] = useState(props.startWith === 'signature')
  const [snap, setSnap] = useState(true)
  const [result, setResult] = useState<ToolResult | null>(null)
  const [layouts, setLayouts] = useState<Map<string, Layout>>(new Map())
  const [imageUrls, setImageUrls] = useState<Map<string, string>>(new Map())
  const [notice, setNotice] = useState<string | null>(null)
  const assets = useRef(new Map<string, Asset>())
  const clip = useRef<PageObject | null>(null)
  const layoutKeys = useRef(new Map<string, string>())
  const textRef = useRef<HTMLTextAreaElement>(null)
  const imageInput = useRef<HTMLInputElement>(null)
  const job = useJob()
  const objs = state.objects
  const shownNotice = notice ?? state.notice
  const sel = objs.find((o) => o.id === selected) ?? null
  const say = useCallback((s: string) => setAnnounce(s), [])
  const pages = view?.pages ?? 0

  useEffect(
    () => () => {
      setImageUrls((m) => {
        m.forEach((u) => URL.revokeObjectURL(u))
        return new Map()
      })
    },
    [],
  )

  // Text layout (shared engine with the export) for every text object; also registers the browser faces for the preview.
  useEffect(() => {
    let dead = false
    const texts = objs.filter((o) => o.kind === 'text')
    const keep = new Set(texts.map((o) => o.id))
    for (const id of [...layoutKeys.current.keys()])
      if (!keep.has(id)) layoutKeys.current.delete(id)
    ;(async () => {
      for (const o of texts) {
        if (o.kind !== 'text') continue
        const key = JSON.stringify([o.text, o.font, o.size, o.w, o.align, o.lineHeight])
        if (layoutKeys.current.get(o.id) === key) continue
        layoutKeys.current.set(o.id, key)
        try {
          const [{ textLayoutFor }, { getFontService, registerFace }] = await Promise.all([
            import('../../lib/pdf/annotate/export'),
            import('../../lib/pdf/fonts/fontLoader'),
          ])
          const svc = getFontService()
          const lay = await textLayoutFor(svc, o)
          if (o.font.family === 'noto')
            for (const l of lay.lines)
              for (const p of l.parts) if (p.subset) await registerFace(svc, o.font, p.subset)
          if (dead) return
          setLayouts((m) => new Map(m).set(o.id, lay))
          if (Math.abs(lay.height - o.h) > 0.01) {
            const c = toDisplay(o, 0, (lay.height - o.h) / 2)
            dispatch({ type: 'sync', id: o.id, patch: { h: lay.height, cx: c.x, cy: c.y } })
          }
        } catch (e) {
          layoutKeys.current.delete(o.id)
          if (!dead) setNotice(e instanceof Error ? e.message : 'Text could not be laid out.')
        }
      }
    })()
    return () => {
      dead = true
    }
  }, [objs])

  const pageSizeOf = (i: number) => sizes[i] ?? sizes.find(Boolean)
  const centre = (i: number) => {
    const s = pageSizeOf(i)
    return { x: (s?.geom.dispW ?? 600) / 2, y: (s?.geom.dispH ?? 800) / 2 }
  }
  const unsupported = (o: PageObject) =>
    o.kind === 'text' && (layouts.get(o.id)?.unsupported.length ?? 0) > 0

  const addObject = (o: NewObject, label: string) => {
    dispatch({ type: 'add', object: o })
    setSelected(`o${state.nextId}`)
    setTool('select')
    say(`${label} added on page ${o.page + 1}. Use the arrow keys to move it.`)
    if (o.kind === 'text') setTimeout(() => textRef.current?.focus(), 50)
  }

  const getRuns = useTextRuns(view, sizes)
  const [pickedInfo, setPickedInfo] = useState<PickedStyle | null>(null)

  /** Applies a picked style to the selected text box, or makes it the style of the next new text box. */
  const applyPicked = (p: PickedStyle) => {
    setPickedInfo(p)
    const msg = announcePicked(p)
    if (p.source === 'pixel') {
      if (sel?.kind === 'text') {
        upd(sel.id, { color: p.color }, `match:${sel.id}`)
        dispatch({ type: 'endGesture' })
      } else
        setStyle({
          ...style,
          color: p.color,
          text: style.text && { ...style.text, color: p.color },
        })
      setTool('select')
      return say(msg)
    }
    if (sel?.kind === 'text') {
      upd(
        sel.id,
        { font: p.font, size: p.size, color: p.color, matchedFrom: p.original || undefined },
        `match:${sel.id}`,
      )
      dispatch({ type: 'endGesture' })
      setTool('select')
      return say(`${msg} Applied to the selected text.`)
    }
    setStyle({
      ...style,
      text: { font: p.font, size: p.size, color: p.color, matchedFrom: p.original || undefined },
    })
    setTool('text')
    say(`${msg} Click the page, or use Place text, to add text in this style.`)
  }
  const pickRun = async (run: TextRun, pageIndex: number) => {
    const s = pageSizeOf(pageIndex)
    if (!view || !s) return
    say('Reading the colour...')
    try {
      const pg = await view.doc.getPage(pageIndex + 1)
      applyPicked(
        pickedFromRun(run, await sampleRunColour(pg, run.rect, s.geom.dispW, s.geom.dispH)),
      )
    } catch {
      setNotice('The colour could not be read from this page. The font and size were not changed.')
    }
  }
  const pickPoint = async (x: number, y: number, pageIndex: number) => {
    const s = pageSizeOf(pageIndex)
    if (!view || !s) return
    try {
      const pg = await view.doc.getPage(pageIndex + 1)
      applyPicked(pickedFromPixel(await samplePointColour(pg, x, y, s.geom.dispW, s.geom.dispH)))
    } catch {
      setNotice('The colour could not be read from this page.')
    }
  }
  /** Keyboard route: jump to the first text run on the target page; arrows move between runs, Enter picks, Escape cancels. */
  const pickFromText = async () => {
    setTool('match')
    say(
      `Match style. Use the arrow keys to move between text on page ${page + 1}, Enter to pick, Escape to cancel.`,
    )
    for (let i = 0; i < 40; i++) {
      document.querySelector(`[data-run-page="${page}"]`)?.scrollIntoView({ block: 'start' })
      const b = document.querySelector<HTMLButtonElement>(
        `[data-run-page="${page}"] button[data-run]`,
      )
      if (b) return b.focus()
      await new Promise((r) => setTimeout(r, 100))
    }
    say(
      `No text found on page ${page + 1}. It may be a scan: click the page to pick a colour instead.`,
    )
  }

  const addAtCentre = () => {
    if (tool === 'image') return imageInput.current?.click()
    if (tool === 'signature') return setSigOpen(true)
    const c = centre(page)
    if (tool === 'text') return addObject(newText(page, c.x, c.y, style), 'Text box')
    const o = defaultAt(tool, page, c.x, c.y, style)
    if (!o)
      return say(
        'Drawing freehand needs a pointer. Use Rectangle, Line or Text instead, or the Signature tool to type your name.',
      )
    addObject(o, TOOLS.find((t) => t.id === tool)!.label)
  }

  const addImage = async (file: File, label?: string) => {
    try {
      const { prepareImage } = await import('../../lib/pdf/imagePrep')
      const { sniffImage, imageSize } = await import('../../lib/pdf/imageinfo')
      const bytes = await prepareImage(file)
      const kind = sniffImage(bytes)
      const { width, height } = imageSize(bytes)
      if (width * height > LIMITS_EDIT.maxImagePixels)
        throw new Error(
          `This picture is ${width} x ${height} pixels. The limit is ${LIMITS_EDIT.maxImagePixels / 1_000_000} megapixels.`,
        )
      let total = bytes.length
      assets.current.forEach((a) => (total += a.bytes.length))
      if (total > LIMITS_EDIT.maxAssetBytes)
        throw new Error('The pictures added so far are too large together.')
      const id = `a${assets.current.size + 1}-${Math.random().toString(36).slice(2, 8)}`
      const mime = kind === 'jpeg' ? 'image/jpeg' : 'image/png'
      assets.current.set(id, { bytes, mime, width, height })
      const url = URL.createObjectURL(new Blob([bytes as BlobPart], { type: mime }))
      setImageUrls((m) => new Map(m).set(id, url))
      const k = Math.min(1, 220 / width, 220 / height)
      const c = centre(page)
      addObject(
        {
          kind: 'image',
          assetId: id,
          page,
          cx: c.x,
          cy: c.y,
          w: width * k,
          h: height * k,
          rot: 0,
          opacity: 1,
          ...(label ? { label } : {}),
        },
        label ?? 'Image',
      )
    } catch (e) {
      setNotice(e instanceof Error ? e.message : 'This picture could not be added.')
    }
  }

  const applySignature = async (r: SignatureResult) => {
    setSigOpen(false)
    const c = centre(page)
    let res = r
    if (r.kind === 'saved') {
      const s = r.saved
      if (s.kind === 'draw') res = { kind: 'draw', strokes: s.strokes }
      else if (s.kind === 'type') res = { kind: 'type', text: s.text }
      else {
        // decoded by hand: the production CSP (connect-src 'self') does not allow fetch() of a data: URL
        const bin = atob(s.dataUrl.slice(s.dataUrl.indexOf(',') + 1))
        const blob = new Blob([Uint8Array.from(bin, (c) => c.charCodeAt(0))], {
          type: s.dataUrl.startsWith('data:image/jpeg') ? 'image/jpeg' : 'image/png',
        })
        res = { kind: 'image', file: new File([blob], 'signature.png', { type: blob.type }) }
      }
    }
    if (res.kind === 'draw') {
      const o = inkFrom(page, res.strokes, '#0f172a', 2)
      if (!o) return
      const k = Math.min(1, 180 / o.w, 90 / o.h)
      const placed: NewObject = {
        ...o,
        cx: c.x,
        cy: c.y,
        w: o.w * k,
        h: o.h * k,
        label: 'Signature',
      }
      return addObject(placed, 'Signature')
    }
    if (res.kind === 'type') {
      const t = newText(page, c.x, c.y, style, res.text)
      return addObject(
        {
          ...t,
          font: { family: 'noto', bold: false, italic: true },
          size: 32,
          color: '#0f172a',
          label: 'Signature',
        },
        'Signature',
      )
    }
    if (res.kind === 'image') return addImage(res.file, 'Signature')
  }

  // ---- editing helpers
  const upd = (id: string, patch: Partial<PageObject>, gesture: string) =>
    dispatch({ type: 'update', id, patch, gesture })
  const nudge = (o: PageObject, dx: number, dy: number) => {
    const c = toDisplay({ cx: 0, cy: 0, rot: 0 }, dx, dy)
    upd(o.id, { cx: o.cx + c.x, cy: o.cy + c.y }, `key:${o.id}`)
    say(`Moved to ${Math.round(o.cx + dx - o.w / 2)}, ${Math.round(o.cy + dy - o.h / 2)}`)
  }
  const remove = (o: PageObject) => {
    dispatch({ type: 'remove', id: o.id })
    say(`${describe(o)} deleted. Press Control Z to undo.`)
  }
  const copy = (o: PageObject) => {
    clip.current = o
    say('Copied')
  }
  const paste = () => {
    const o = clip.current
    if (!o) return
    const { id: _id, ...rest } = o
    void _id
    dispatch({ type: 'add', object: { ...rest, page, cx: o.cx + 12, cy: o.cy + 12 } as NewObject })
    setSelected(`o${state.nextId}`)
    say('Pasted')
  }
  const onObjectKey = (e: React.KeyboardEvent, o: PageObject) => {
    const big = e.shiftKey ? 10 : 1
    const mod = e.ctrlKey || e.metaKey
    const arrows: Record<string, [number, number]> = {
      ArrowLeft: [-1, 0],
      ArrowRight: [1, 0],
      ArrowUp: [0, -1],
      ArrowDown: [0, 1],
    }
    const a = arrows[e.key]
    if (a && !mod) {
      e.preventDefault()
      if (e.altKey) {
        const w = Math.max(4, o.w + a[0] * big)
        const h =
          o.kind === 'text'
            ? o.h
            : Math.max(o.kind === 'line' || o.kind === 'arrow' ? 0 : 4, o.h + a[1] * big)
        upd(o.id, { w, h }, `keyr:${o.id}`)
        say(`Size ${Math.round(w)} by ${Math.round(h)}`)
      } else nudge(o, a[0] * big, a[1] * big)
    } else if (e.key === '[' || e.key === ']') {
      e.preventDefault()
      const rot = (((o.rot + (e.key === ']' ? 1 : -1) * (e.shiftKey ? 15 : 1)) % 360) + 360) % 360
      upd(o.id, { rot }, `keyrot:${o.id}`)
      say(`Rotation ${rot} degrees`)
    } else if (e.key === 'PageUp' || e.key === 'PageDown') {
      e.preventDefault()
      dispatch({
        type: 'order',
        id: o.id,
        to:
          e.key === 'PageUp'
            ? e.shiftKey
              ? 'front'
              : 'forward'
            : e.shiftKey
              ? 'back'
              : 'backward',
      })
      say(e.key === 'PageUp' ? 'Moved forward' : 'Moved backward')
    } else if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault()
      remove(o)
    } else if (mod && e.key.toLowerCase() === 'd') {
      e.preventDefault()
      dispatch({ type: 'duplicate', id: o.id })
      say('Duplicated')
    } else if (mod && e.key.toLowerCase() === 'c') {
      e.preventDefault()
      copy(o)
    } else if (e.key === 'Enter' && o.kind === 'text') {
      e.preventDefault()
      textRef.current?.focus()
    } else if (e.key === 'Escape') {
      setSelected(null)
      ;(e.currentTarget as HTMLElement).blur()
    } else return
    e.stopPropagation()
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (isTyping(e.target) || sigOpen) return
      const mod = e.ctrlKey || e.metaKey
      if (mod && e.key.toLowerCase() === 'z') {
        e.preventDefault()
        dispatch({ type: e.shiftKey ? 'redo' : 'undo' })
        say(e.shiftKey ? 'Redo' : 'Undo')
      } else if (mod && e.key.toLowerCase() === 'y') {
        e.preventDefault()
        dispatch({ type: 'redo' })
        say('Redo')
      } else if (mod && e.key.toLowerCase() === 'v') {
        e.preventDefault()
        paste()
      } else if (!mod && !e.altKey && e.key.length === 1) {
        const t = TOOLS.find((x) => x.key.toLowerCase() === e.key.toLowerCase())
        if (t && (e.target as HTMLElement).closest?.('[data-editor]')) {
          setTool(t.id)
          say(`${t.label} tool. ${t.help}`)
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  })

  const toolbarKey = (e: React.KeyboardEvent) => {
    const btns = [...e.currentTarget.querySelectorAll<HTMLButtonElement>('button[data-tool]')]
    const i = btns.indexOf(document.activeElement as HTMLButtonElement)
    const d =
      e.key === 'ArrowRight' || e.key === 'ArrowDown'
        ? 1
        : e.key === 'ArrowLeft' || e.key === 'ArrowUp'
          ? -1
          : 0
    if (d && i >= 0) {
      e.preventDefault()
      btns[(i + d + btns.length) % btns.length]!.focus()
    } else if (e.key === 'Home') btns[0]?.focus()
    else if (e.key === 'End') btns[btns.length - 1]?.focus()
  }

  const download = () =>
    job.run(async () => {
      const [{ exportAnnotated }, { getFontService }] = await Promise.all([
        import('../../lib/pdf/annotate/export'),
        import('../../lib/pdf/fonts/fontLoader'),
      ])
      const need = [...new Set(objs.map((o) => o.page))]
      const infos = await ensureSizes(need)
      const r = await exportAnnotated({
        bytes: props.bytes,
        objects: objs,
        assets: assets.current,
        fonts: getFontService(),
        viewer: (i) => infos.get(i)?.viewer ?? sizes[i]?.viewer,
      })
      const covers = objs.filter((o) => o.kind === 'cover').length
      const parts = [
        `Added ${r.objects} item${r.objects === 1 ? '' : 's'} to ${r.pagesTouched} page${r.pagesTouched === 1 ? '' : 's'}. The items are now part of the page and cannot be moved afterwards.`,
      ]
      if (covers)
        parts.push(
          'Covers hide content visually only: the text or picture under a cover is still in the file and can be copied or recovered. Use a redaction tool for sensitive information.',
        )
      parts.push(...r.notes)
      setResult({
        filename: `${baseName(props.fileName)}-edited.pdf`,
        bytes: r.bytes,
        mime: 'application/pdf',
        summary: parts.join(' '),
      })
    })

  const ordered = useMemo(() => [...objs].sort((a, b) => a.page - b.page), [objs])

  if (result)
    return (
      <div>
        <ResultPanel
          result={result}
          onReset={() => {
            setResult(null)
            props.onReset()
          }}
        />
        <button type="button" className={`${btnSecondary} mt-3`} onClick={() => setResult(null)}>
          Back to editing
        </button>
      </div>
    )

  const coarse = typeof matchMedia !== 'undefined' && matchMedia('(pointer: coarse)').matches
  return (
    <div className="mt-4" data-editor>
      {props.size !== undefined && (
        <FileInfo name={props.fileName} pages={pages} size={props.size} />
      )}
      <p className="mt-2 text-sm text-slate-800">
        Processed on your device. This tool adds text, pictures, shapes, drawings and signatures on
        top of the pages. It does not edit text or pictures that are already in the PDF. Added items
        become part of the page when you download.
      </p>
      <div
        role="toolbar"
        aria-label="Editing tools"
        aria-orientation="horizontal"
        onKeyDown={toolbarKey}
        className="sticky top-0 z-20 mt-3 flex flex-wrap items-center gap-2 border-b border-slate-300 bg-white py-2"
      >
        {TOOLS.map((t, i) => (
          <button
            key={t.id}
            data-tool={t.id}
            type="button"
            aria-pressed={tool === t.id}
            aria-keyshortcuts={t.key}
            title={`${t.label} (${t.key}): ${t.help}`}
            tabIndex={tool === t.id || (i === 0 && !TOOLS.some((x) => x.id === tool)) ? 0 : -1}
            className={`${btnSecondary} ${tool === t.id ? 'border-blue-800 bg-blue-50 font-semibold' : ''}`}
            onClick={() => {
              setTool(t.id)
              say(`${t.label} tool. ${t.help}`)
              if (coarse && t.id === 'signature') setSigOpen(true)
            }}
          >
            {t.label}
          </button>
        ))}
      </div>
      <div className="mt-2 flex flex-wrap items-end gap-3">
        <p className="w-full text-sm" id="tool-help">
          {TOOLS.find((t) => t.id === tool)?.help}.
        </p>
        <div>
          <label htmlFor="ed-page" className="block text-sm font-medium">
            Add to page
          </label>
          <input
            id="ed-page"
            type="number"
            min={1}
            max={Math.max(1, pages)}
            className="min-h-11 w-20 rounded-md border border-slate-500 px-2"
            value={page + 1}
            onChange={(e) =>
              setPage(
                Math.max(0, Math.min(Math.max(0, pages - 1), (e.target.valueAsNumber || 1) - 1)),
              )
            }
          />
        </div>
        {(tool === 'text' || tool === 'match') && (
          <button type="button" className={btnSecondary} onClick={() => void pickFromText()}>
            Pick from page text
          </button>
        )}
        {tool !== 'select' && tool !== 'match' && (
          <button type="button" className={btnPrimary} onClick={addAtCentre}>
            {tool === 'image'
              ? 'Choose a picture'
              : tool === 'signature'
                ? 'Make signature'
                : `Place ${TOOLS.find((t) => t.id === tool)!.label.toLowerCase()} on page ${page + 1}`}
          </button>
        )}
        <div>
          <label htmlFor="ed-color" className="block text-sm font-medium">
            Colour
          </label>
          <input
            id="ed-color"
            type="color"
            className="h-11 w-14 rounded border border-slate-500 bg-white p-0.5"
            value={style.color}
            onChange={(e) => setStyle({ ...style, color: e.target.value })}
          />
        </div>
        <div>
          <label htmlFor="ed-width" className="block text-sm font-medium">
            Line width
          </label>
          <input
            id="ed-width"
            type="number"
            min={0.5}
            max={30}
            step={0.5}
            className="min-h-11 w-20 rounded-md border border-slate-500 px-2"
            value={style.strokeWidth}
            onChange={(e) =>
              setStyle({ ...style, strokeWidth: Math.max(0.5, e.target.valueAsNumber || 2) })
            }
          />
        </div>
        <div>
          <label htmlFor="ed-size" className="block text-sm font-medium">
            Text size
          </label>
          <input
            id="ed-size"
            type="number"
            min={4}
            max={300}
            className="min-h-11 w-20 rounded-md border border-slate-500 px-2"
            value={style.fontSize}
            onChange={(e) =>
              setStyle({ ...style, fontSize: Math.max(4, e.target.valueAsNumber || 14) })
            }
          />
        </div>
        <button
          type="button"
          className={btnSecondary}
          disabled={state.past.length === 0}
          onClick={() => {
            dispatch({ type: 'undo' })
            say('Undo')
          }}
        >
          Undo
        </button>
        <button
          type="button"
          className={btnSecondary}
          disabled={state.future.length === 0}
          onClick={() => {
            dispatch({ type: 'redo' })
            say('Redo')
          }}
        >
          Redo
        </button>
        <label className="flex min-h-11 items-center gap-2 text-sm">
          <input type="checkbox" checked={snap} onChange={(e) => setSnap(e.target.checked)} /> Snap
          to page edges and centre
        </label>
        <ZoomBar zoom={z.zoom} onStep={z.step} onFit={() => z.setMode('fit')} />
      </div>
      <input
        ref={imageInput}
        type="file"
        accept="image/png,image/jpeg,image/webp,.png,.jpg,.jpeg,.webp"
        className="sr-only"
        tabIndex={-1}
        aria-label="Choose a picture to add"
        onChange={(e) => {
          const f = e.target.files?.[0]
          e.target.value = ''
          if (f) void addImage(f)
        }}
      />
      {shownNotice && (
        <p
          role="alert"
          className="mt-2 rounded border border-red-700 bg-red-50 p-2 text-sm text-red-900"
        >
          {shownNotice}{' '}
          <button
            type="button"
            className="underline"
            onClick={() => {
              setNotice(null)
              dispatch({ type: 'clearNotice' })
            }}
          >
            Dismiss
          </button>
        </p>
      )}
      <p className="sr-only" role="status" aria-live="polite">
        {announce}
      </p>
      <ErrorBox message={error} />
      <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,1fr)_22rem]">
        <div
          ref={attachBox}
          className="max-h-[78vh] overflow-auto rounded-lg border border-slate-300 bg-slate-100 p-1"
          tabIndex={-1}
        >
          {view && (
            <PdfPages
              view={view}
              sizes={sizes}
              zoom={z.zoom}
              mode="all"
              onNear={setPage}
              renderOverlay={(i, s) => (
                <>
                  <ObjectLayer
                    pageIndex={i}
                    width={s.geom.dispW}
                    height={s.geom.dispH}
                    zoom={z.zoom}
                    objects={objs.filter((o) => o.page === i)}
                    layouts={layouts}
                    imageUrls={imageUrls}
                    tool={tool}
                    style={style}
                    selectedId={selected}
                    snap={snap}
                    dispatch={dispatch}
                    onSelect={setSelected}
                    onTool={setTool}
                    onAnnounce={say}
                    onObjectKey={onObjectKey}
                    onCreated={(_id, kind) => {
                      setSelected(`o${state.nextId}`)
                      say(`${kind} added on page ${i + 1}`)
                      if (kind === 'text') setTimeout(() => textRef.current?.focus(), 50)
                      if (kind !== 'ink') setTool('select')
                    }}
                  />
                  <MatchLayer
                    pageIndex={i}
                    width={s.geom.dispW}
                    height={s.geom.dispH}
                    zoom={z.zoom}
                    active={tool === 'match'}
                    getRuns={getRuns}
                    onPickRun={(r, pi) => void pickRun(r, pi)}
                    onPickPoint={(x, y, pi) => void pickPoint(x, y, pi)}
                    onCancel={() => {
                      setTool('select')
                      say('Match style cancelled')
                    }}
                  />
                </>
              )}
            />
          )}
          {!view && !error && <Status>Opening the page view...</Status>}
        </div>
        <aside aria-label="Selected item and list" className="space-y-4">
          {sel ? (
            <>
              <Properties
                o={sel}
                pageW={0}
                pageH={0}
                pageCount={pages}
                update={(p, g) => upd(sel.id, p, g)}
                endGesture={() => dispatch({ type: 'endGesture' })}
                onDelete={() => remove(sel)}
                onDuplicate={() => dispatch({ type: 'duplicate', id: sel.id })}
                onDuplicateAll={() => {
                  for (let i = 0; i < pages; i++)
                    if (i !== sel.page)
                      dispatch({ type: 'duplicate', id: sel.id, page: i, dx: 0, dy: 0 })
                  say(`Copied to all ${pages} pages`)
                }}
                onOrder={(to) => dispatch({ type: 'order', id: sel.id, to })}
                registerText={(el) => (textRef.current = el)}
                onTextChange={(t) => upd(sel.id, { text: t }, `text:${sel.id}`)}
              />
              {unsupported(sel) && (
                <p role="alert" className="text-sm text-red-900">
                  {unsupportedMessage(layouts.get(sel.id)!.unsupported, 'This text')}
                  written with this font. Change the text or the font before downloading.
                </p>
              )}
            </>
          ) : (
            <p className="text-sm text-slate-800">
              Select an item on the page or in the list to change its text, colour, position, size
              and angle with exact numbers.
            </p>
          )}
          <StyleList
            view={view}
            pageIndex={page}
            size={pageSizeOf(page)}
            getRuns={getRuns}
            onApply={applyPicked}
          />
          {pickedInfo && pickedInfo.source === 'text' && (
            <section
              aria-label="Picked style"
              className="rounded-lg border border-slate-300 p-3 text-sm"
            >
              <h3 className="font-medium">Picked style</h3>
              <dl className="mt-1 grid grid-cols-[auto_1fr] gap-x-2">
                <dt>Original font</dt>
                <dd className="break-all">{pickedInfo.original || 'unnamed'} (read only)</dd>
                <dt>Closest match</dt>
                <dd>{closestLabel(pickedInfo.font)}</dd>
                <dt>Size</dt>
                <dd>{fmtSize(pickedInfo.size)} pt</dd>
                <dt>Colour</dt>
                <dd>
                  <span
                    aria-hidden="true"
                    className="mr-1 inline-block h-3 w-3 rounded-sm border border-slate-600 align-middle"
                    style={{ background: pickedInfo.color }}
                  />
                  {pickedInfo.color}
                </dd>
              </dl>
              <p className="mt-1 text-slate-800">
                {pickedInfo.colourNote ?? 'The colour is estimated from the rendered page.'} This is
                the closest font this tool can embed, not the original font.
              </p>
            </section>
          )}
          <section aria-label="Added items">
            <h3 className="font-medium">Added items ({objs.length})</h3>
            {objs.length === 0 ? (
              <p className="text-sm text-slate-800">
                Nothing added yet. Choose a tool, then {coarse ? 'tap' : 'click or drag'} on the
                page, or use &ldquo;Place&rdquo;.
              </p>
            ) : (
              <ul className="mt-1 max-h-60 space-y-1 overflow-auto">
                {ordered.map((o) => (
                  <li key={o.id}>
                    <button
                      type="button"
                      className={`${btnSecondary} w-full justify-start text-left ${o.id === selected ? 'border-blue-800 bg-blue-50' : ''}`}
                      aria-pressed={o.id === selected}
                      onClick={() => {
                        setSelected(o.id)
                        setTool('select')
                        document
                          .querySelector<SVGElement>(`[data-oid="${o.id}"]`)
                          ?.scrollIntoView({ block: 'center' })
                        say(`${describe(o)} selected`)
                      }}
                    >
                      Page {o.page + 1}: {describe(o)}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </aside>
      </div>
      <section
        aria-label="Download"
        className="mt-5 rounded-lg border border-slate-400 bg-white p-4"
      >
        {objs.some((o) => o.kind === 'cover') && (
          <p className="mb-3 rounded border border-amber-700 bg-amber-50 p-2 text-sm text-slate-900">
            You used Cover. It hides what is under it on screen and in print, but the original text
            or picture stays in the file. This is not redaction.
          </p>
        )}
        <div className="flex flex-wrap gap-3">
          <button
            type="button"
            className={btnPrimary}
            onClick={download}
            disabled={job.busy || objs.length === 0 || objs.some(unsupported)}
          >
            {job.busy ? 'Working...' : 'Apply and download'}
          </button>
          <button type="button" className={btnSecondary} onClick={props.onReset}>
            Choose another file
          </button>
        </div>
        <ErrorBox message={job.error} />
        <p className="mt-3 text-sm text-slate-800">
          Text can be Latin, Cyrillic, Greek or Vietnamese (Noto Sans) or built-in Western fonts.
          Chinese, Japanese, Korean, Arabic, Hebrew and Indian scripts are not supported yet.
          Signatures are pictures of your signature, not certificate-based digital signatures.
        </p>
      </section>
      <SignatureDialog
        open={sigOpen}
        onClose={() => setSigOpen(false)}
        onUse={(r) => void applySignature(r)}
      />
    </div>
  )
}
