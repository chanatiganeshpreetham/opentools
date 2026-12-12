import { useEffect, useRef } from 'react'

const ROWS: [string, string][] = [
  ['/', 'Focus the tool search (on the Tools page)'],
  ['?', 'Show this list'],
  ['g then h', 'Go to the Tools page'],
  ['Esc', 'Close this list or the menu'],
]

export default function ShortcutsDialog({ onClose }: { onClose: () => void }) {
  const close = useRef<HTMLButtonElement>(null)
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null
    close.current?.focus()
    return () => previous?.focus?.()
  }, [])
  return (
    <div className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-4">
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="shortcuts-h"
        className="w-full max-w-md rounded border border-slate-400 bg-white p-4"
      >
        <h2 id="shortcuts-h" className="text-lg font-semibold">
          Keyboard shortcuts
        </h2>
        <dl className="mt-3 space-y-2">
          {ROWS.map(([k, d]) => (
            <div key={k} className="flex gap-3">
              <dt className="w-24 shrink-0 font-mono">{k}</dt>
              <dd>{d}</dd>
            </div>
          ))}
        </dl>
        <p className="mt-3 text-sm text-slate-700">
          Shortcuts without Ctrl, Alt or Cmd do not work while you are typing in a field.
        </p>
        <button
          ref={close}
          type="button"
          className="mt-4 min-h-11 rounded border border-slate-500 px-4 py-2"
          onClick={onClose}
        >
          Close
        </button>
      </div>
    </div>
  )
}
