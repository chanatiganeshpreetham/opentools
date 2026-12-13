import { useState } from 'react'
import { downloadBytes } from '../lib/download'
import {
  DEFAULT_MD_OPTIONS,
  MARGINS,
  MAX_FONT,
  MIN_FONT,
  PAGE_SIZES,
  type MarginId,
  type MdOptions,
  type PageSizeId,
} from '../lib/pdf/md/options'
import { formatBytes } from '../lib/pdf/limits'
import { btnPrimary, ErrorBox, inputCls, useJob } from './shared'
import { Field, Select, Warnings } from './dev/parts'

const SAMPLE =
  '# Weekly update\n\nThis PDF is made **in your browser** from Markdown. Text stays *selectable*.\n\n## To do\n\n- Send the [report](https://example.com/report)\n- Book the room\n  - Room 4B\n\n| Name | Task |\n|------|------|\n| Ann  | Slides |\n| Raj  | Budget |\n\n> A quote is drawn with a bar.\n\n```\ncode keeps its spaces\n```\n'

interface Made {
  bytes: Uint8Array
  pages: number
  warnings: string[]
}

export default function MarkdownToPdf() {
  const [md, setMd] = useState(SAMPLE)
  const [opts, setOpts] = useState<MdOptions>(DEFAULT_MD_OPTIONS)
  const [made, setMade] = useState<Made | null>(null)
  const { busy, error, run } = useJob()

  const make = async () => {
    setMade(null)
    const r = await run(async () => {
      const { markdownToPdf } = await import('../lib/pdf/md/render')
      return markdownToPdf(md, opts)
    })
    if (r) setMade({ bytes: r.bytes, pages: r.pages, warnings: r.warnings })
  }

  return (
    <div className="space-y-4">
      <p
        className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
        data-testid="local-note"
      >
        Runs in your browser. Your text is never uploaded. The PDF has real, selectable text.
      </p>
      <Field
        label="Markdown"
        value={md}
        onChange={(v) => {
          setMd(v)
          setMade(null)
        }}
        rows={14}
        onFile
        accept=".md,.markdown,.txt,text/markdown,text/plain"
        placeholder="Type or paste Markdown, or load a .md file"
      />
      <fieldset className="flex flex-wrap items-end gap-4">
        <legend className="sr-only">PDF options</legend>
        <Select<PageSizeId>
          label="Page size"
          value={opts.page}
          onChange={(page) => setOpts({ ...opts, page })}
          options={(Object.keys(PAGE_SIZES) as PageSizeId[]).map((k) => [k, PAGE_SIZES[k].label])}
        />
        <Select<MarginId>
          label="Margins"
          value={opts.margin}
          onChange={(margin) => setOpts({ ...opts, margin })}
          options={(Object.keys(MARGINS) as MarginId[]).map((k) => [k, MARGINS[k].label])}
        />
        <div>
          <label htmlFor="md-size" className="block font-medium">
            Text size (points)
          </label>
          <input
            id="md-size"
            type="number"
            inputMode="numeric"
            min={MIN_FONT}
            max={MAX_FONT}
            step={1}
            className={`${inputCls} mt-1 w-24`}
            value={opts.fontSize}
            onChange={(e) => setOpts({ ...opts, fontSize: Number(e.target.value) })}
          />
        </div>
      </fieldset>
      <div>
        <button type="button" className={btnPrimary} disabled={busy} onClick={() => void make()}>
          {busy ? 'Making PDF...' : 'Make PDF'}
        </button>
      </div>
      <ErrorBox message={error} />
      {made && (
        <section
          aria-label="Result"
          className="rounded-lg border border-green-800 bg-green-50 p-4"
          data-testid="md-result"
        >
          <p role="status" className="font-medium text-green-900">
            Done. {made.pages} page{made.pages === 1 ? '' : 's'}, {formatBytes(made.bytes.length)}.
          </p>
          <Warnings list={made.warnings} />
          <button
            type="button"
            className={`${btnPrimary} mt-3`}
            onClick={() => downloadBytes(made.bytes, 'document.pdf', 'application/pdf')}
          >
            Download document.pdf ({formatBytes(made.bytes.length)})
          </button>
        </section>
      )}
      <p className="text-sm text-slate-700">
        Supported: headings, paragraphs, bold, italic, strikethrough, inline code, links, lists
        (including nested and task lists), quotes, code blocks, rules and simple tables. Not
        supported: images (shown as a note), HTML (shown as text), maths, and languages written
        right to left or with Chinese, Japanese, Korean or Indian scripts: the tool names the
        character it cannot draw and stops. Tables repeat no header on later pages.
      </p>
    </div>
  )
}
