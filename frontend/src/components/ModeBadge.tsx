import type { ToolDefinition } from '../api/client'
import { CloudIcon, LockIcon } from './Icons'

const LABELS: Record<ToolDefinition['processing_mode'], { text: string; hint: string }> = {
  browser: { text: 'On your device', hint: 'Runs in your browser. Files are not uploaded.' },
  backend: {
    text: 'Uploads to our server',
    hint: 'Files are uploaded and deleted after processing.',
  },
  hybrid: { text: 'Device or server', hint: 'Local where possible; server only when you choose.' },
}

/** Mode is always shown as text plus an icon, never by colour alone. */
export default function ModeBadge({ mode }: { mode: ToolDefinition['processing_mode'] }) {
  const { text, hint } = LABELS[mode]
  const local = mode === 'browser'
  return (
    <span
      title={hint}
      className={`inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs font-medium ${local ? 'border-green-800 bg-green-50 text-green-900' : 'border-slate-400 bg-white text-slate-800'}`}
    >
      <span className="[&>svg]:h-3.5 [&>svg]:w-3.5">{local ? <LockIcon /> : <CloudIcon />}</span>
      <span className="sr-only">Processing mode: </span>
      {text}
    </span>
  )
}
