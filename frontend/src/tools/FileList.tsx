import { btnSecondary } from './shared'

export interface ListItem {
  id: string
  name: string
  detail: string
  thumb?: string | null
}

/** Ordered list with keyboard-operable move/remove buttons (no drag-only reordering). */
export default function FileList({
  items,
  onMove,
  onRemove,
  disabled,
}: {
  items: ListItem[]
  onMove: (from: number, to: number) => void
  onRemove: (index: number) => void
  disabled?: boolean
}) {
  return (
    <ol className="mt-4 space-y-2" aria-label="Files, in output order">
      {items.map((it, i) => (
        <li
          key={it.id}
          className="flex flex-wrap items-center gap-3 rounded border border-slate-300 bg-white p-2"
        >
          <span className="w-6 text-right text-sm text-slate-600">{i + 1}.</span>
          {it.thumb && <img src={it.thumb} alt="" className="h-10 w-10 rounded object-cover" />}
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium">{it.name}</span>
            <span className="text-sm text-slate-700">{it.detail}</span>
          </span>
          <span className="flex gap-2">
            <button
              type="button"
              className={btnSecondary}
              disabled={disabled || i === 0}
              onClick={() => onMove(i, i - 1)}
              aria-label={`Move ${it.name} up`}
            >
              Up
            </button>
            <button
              type="button"
              className={btnSecondary}
              disabled={disabled || i === items.length - 1}
              onClick={() => onMove(i, i + 1)}
              aria-label={`Move ${it.name} down`}
            >
              Down
            </button>
            <button
              type="button"
              className={btnSecondary}
              disabled={disabled}
              onClick={() => onRemove(i)}
              aria-label={`Remove ${it.name}`}
            >
              Remove
            </button>
          </span>
        </li>
      ))}
    </ol>
  )
}

export function move<T>(arr: T[], from: number, to: number): T[] {
  const next = arr.slice()
  const [item] = next.splice(from, 1)
  if (item === undefined) return arr
  next.splice(to, 0, item)
  return next
}
