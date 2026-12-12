/* eslint-disable @typescript-eslint/no-non-null-assertion -- indexed access into number arrays and DOM refs checked just above; `noUncheckedIndexedAccess` makes `!` the least noisy form in this numeric code */
import { useEffect, useRef, useState } from 'react'
import {
  deleteSignature,
  loadSignature,
  saveSignature,
  type SavedSignature,
} from '../../lib/pdf/annotate/signatureStore'
import { btnPrimary, btnSecondary, inputCls } from '../shared'

export type SignatureResult =
  | { kind: 'draw'; strokes: number[][] }
  | { kind: 'type'; text: string }
  | { kind: 'image'; file: File }
  | { kind: 'saved'; saved: SavedSignature }

const W = 480
const H = 180

export const SIGNATURE_WORDING =
  'This adds a picture of your signature. It is not a certificate-based (digital) signature and has no timestamp or audit trail. Whether it is accepted depends on who receives it.'

export function SignatureDialog(props: {
  open: boolean
  onClose: () => void
  onUse: (r: SignatureResult) => void
}) {
  const dlg = useRef<HTMLDialogElement>(null)
  const canvas = useRef<HTMLCanvasElement>(null)
  const strokes = useRef<number[][]>([])
  const drawing = useRef(false)
  const [tab, setTab] = useState<'draw' | 'type' | 'upload'>('draw')
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [remember, setRemember] = useState(false)
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState<SavedSignature | null>(null)
  const [hasInk, setHasInk] = useState(false)

  useEffect(() => {
    const d = dlg.current
    if (!d) return
    if (props.open && !d.open) {
      setSaved(loadSignature())
      setNote('')
      d.showModal()
    } else if (!props.open && d.open) d.close()
  }, [props.open])

  const pos = (e: React.PointerEvent) => {
    const c = canvas.current!
    const r = c.getBoundingClientRect()
    return [((e.clientX - r.left) * W) / r.width, ((e.clientY - r.top) * H) / r.height] as const
  }
  const ctx = () => canvas.current!.getContext('2d')!
  const clear = () => {
    strokes.current = []
    setHasInk(false)
    const c = ctx()
    c.clearRect(0, 0, W, H)
  }
  const down = (e: React.PointerEvent<HTMLCanvasElement>) => {
    drawing.current = true
    e.currentTarget.setPointerCapture(e.pointerId)
    const [x, y] = pos(e)
    strokes.current.push([x, y])
    const c = ctx()
    c.beginPath()
    c.moveTo(x, y)
    c.arc(x, y, 0.1, 0, 7)
    c.lineWidth = 3
    c.lineCap = 'round'
    c.strokeStyle = '#0f172a'
    c.stroke()
    setHasInk(true)
  }
  const move = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!drawing.current) return
    const s = strokes.current[strokes.current.length - 1]!
    const c = ctx()
    for (const ev of (e.nativeEvent as PointerEvent).getCoalescedEvents?.() ?? [e.nativeEvent]) {
      const r = canvas.current!.getBoundingClientRect()
      const x = ((ev.clientX - r.left) * W) / r.width
      const y = ((ev.clientY - r.top) * H) / r.height
      c.beginPath()
      c.moveTo(s[s.length - 2]!, s[s.length - 1]!)
      c.lineTo(x, y)
      c.stroke()
      if (s.length < 20_000) s.push(x, y)
    }
  }
  const up = () => {
    drawing.current = false
  }

  const use = () => {
    let res: SignatureResult
    let toSave: SavedSignature | null = null
    if (tab === 'draw') {
      if (!hasInk) return setNote('Draw your signature in the box first.')
      res = { kind: 'draw', strokes: strokes.current.map((s) => s.slice()) }
      toSave = {
        v: 1,
        kind: 'draw',
        strokes: strokes.current.map((s) => s.map((v) => +v.toFixed(1))),
      }
    } else if (tab === 'type') {
      const t = text.trim()
      if (!t) return setNote('Type your name first.')
      res = { kind: 'type', text: t }
      toSave = { v: 1, kind: 'type', text: t }
    } else {
      if (!file) return setNote('Choose a PNG or JPEG picture of your signature first.')
      res = { kind: 'image', file }
    }
    if (remember && toSave) {
      const ok = saveSignature(toSave)
      setNote(
        ok
          ? ''
          : 'Your browser did not allow saving, so the signature was used but not remembered.',
      )
    }
    props.onUse(res)
  }

  return (
    <dialog
      ref={dlg}
      aria-labelledby="sig-title"
      onClose={props.onClose}
      onCancel={props.onClose}
      className="m-auto w-[min(34rem,calc(100vw-1rem))] rounded-lg border border-slate-500 bg-white p-4 text-slate-900 backdrop:bg-black/50"
    >
      <h2 id="sig-title" className="text-lg font-semibold">
        Add your signature
      </h2>
      <p className="mt-1 text-sm text-slate-800">{SIGNATURE_WORDING}</p>
      <div role="group" aria-label="How to make the signature" className="mt-3 flex gap-2">
        {(['draw', 'type', 'upload'] as const).map((t) => (
          <button
            key={t}
            type="button"
            aria-pressed={tab === t}
            className={`${btnSecondary} ${tab === t ? 'border-blue-800 bg-blue-50' : ''}`}
            onClick={() => {
              setTab(t)
              setNote('')
            }}
          >
            {t === 'draw' ? 'Draw' : t === 'type' ? 'Type' : 'Upload'}
          </button>
        ))}
      </div>
      {tab === 'draw' && (
        <div className="mt-3">
          <canvas
            ref={canvas}
            width={W}
            height={H}
            className="w-full rounded border border-slate-600 bg-white"
            style={{ touchAction: 'none', aspectRatio: `${W}/${H}` }}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={up}
            aria-label="Signature drawing area. Drawing needs a mouse, finger or pen; use Type or Upload instead if you cannot draw."
            role="img"
          />
          <button type="button" className={`${btnSecondary} mt-2`} onClick={clear}>
            Clear
          </button>
        </div>
      )}
      {tab === 'type' && (
        <div className="mt-3">
          <label htmlFor="sig-text" className="block font-medium">
            Your name
          </label>
          <input
            id="sig-text"
            className={`${inputCls} mt-1 w-full`}
            value={text}
            maxLength={60}
            onChange={(e) => setText(e.target.value)}
            autoComplete="off"
          />
          <p
            className="mt-2 rounded border border-slate-300 p-3 text-center text-3xl"
            style={{ fontFamily: "'Noto Sans OT', 'Noto Sans', sans-serif", fontStyle: 'italic' }}
            aria-hidden="true"
          >
            {text || ' '}
          </p>
          <p className="mt-1 text-sm text-slate-800">
            Written in Noto Sans Italic. Latin, Cyrillic, Greek and Vietnamese letters are
            supported.
          </p>
        </div>
      )}
      {tab === 'upload' && (
        <div className="mt-3">
          <label htmlFor="sig-file" className="block font-medium">
            Picture of your signature (PNG or JPEG)
          </label>
          <input
            id="sig-file"
            type="file"
            accept="image/png,image/jpeg,.png,.jpg,.jpeg"
            className="mt-1 block min-h-11 w-full"
            onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          />
          <p className="mt-1 text-sm text-slate-800">
            The picture stays on your device. A transparent PNG works best on coloured pages.
          </p>
        </div>
      )}
      <label className="mt-4 flex items-start gap-2">
        <input
          type="checkbox"
          className="mt-1.5"
          checked={remember}
          onChange={(e) => setRemember(e.target.checked)}
          disabled={tab === 'upload'}
        />
        <span className="text-sm">
          Remember this signature on this device. Stored only in this browser and never sent
          anywhere. Anyone using this browser profile could use it.
          {tab === 'upload' && ' (Not available for uploaded pictures.)'}
        </span>
      </label>
      {saved && (
        <div className="mt-3 rounded border border-slate-400 p-2 text-sm">
          <p>A signature is saved on this device.</p>
          <div className="mt-1 flex flex-wrap gap-2">
            <button
              type="button"
              className={btnSecondary}
              onClick={() => props.onUse({ kind: 'saved', saved })}
            >
              Use saved signature
            </button>
            <button
              type="button"
              className={btnSecondary}
              onClick={() => {
                deleteSignature()
                setSaved(null)
                setNote('Saved signature deleted from this device.')
              }}
            >
              Delete saved signature
            </button>
          </div>
        </div>
      )}
      <p role="status" className="mt-2 min-h-5 text-sm text-slate-900">
        {note}
      </p>
      <div className="mt-2 flex flex-wrap justify-end gap-3">
        <button type="button" className={btnSecondary} onClick={props.onClose}>
          Cancel
        </button>
        <button type="button" className={btnPrimary} onClick={use}>
          Add to page
        </button>
      </div>
    </dialog>
  )
}
