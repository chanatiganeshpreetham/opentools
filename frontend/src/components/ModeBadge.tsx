import type { ToolDefinition } from '../api/client'

const LABELS: Record<ToolDefinition['processing_mode'], { text: string; hint: string }> = {
  browser: { text: 'Local', hint: 'Runs in your browser. Files are not uploaded.' },
  backend: { text: 'Server', hint: 'Files are uploaded and deleted after processing.' },
  hybrid: { text: 'Hybrid', hint: 'Local where possible; server only when you choose.' },
}

export default function ModeBadge({ mode }: { mode: ToolDefinition['processing_mode'] }) {
  const { text, hint } = LABELS[mode]
  return (
    <span
      title={hint}
      className="inline-flex items-center rounded border border-slate-400 bg-white px-2 py-0.5 text-xs font-medium text-slate-800"
    >
      <span className="sr-only">Processing mode: </span>
      {text}
    </span>
  )
}
