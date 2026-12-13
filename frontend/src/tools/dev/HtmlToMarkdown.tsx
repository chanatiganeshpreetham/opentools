import { useEffect, useState } from 'react'
import {
  DEFAULT_H2M,
  htmlToMarkdown,
  type HtmlToMdOptions,
  type HtmlToMdResult,
} from '../../lib/dev/htmlToMarkdown'
import { messageOf } from '../shared'
import { Check, Field, Output, Select, Warnings } from './parts'

const SAMPLE =
  '<h1>Meeting notes</h1>\n<p>Read the <a href="https://example.com/agenda">agenda</a>. It is <strong>short</strong>.</p>\n<ul><li>Budget</li><li>Hiring</li></ul>\n<table><thead><tr><th>Name</th><th>Task</th></tr></thead><tbody><tr><td>Ann</td><td>Slides</td></tr></tbody></table>\n'

type Done = { key: string; res: HtmlToMdResult | null; error: string | null }

export default function HtmlToMarkdown() {
  const [html, setHtml] = useState(SAMPLE)
  const [opts, setOpts] = useState<HtmlToMdOptions>(DEFAULT_H2M)
  const [done, setDone] = useState<Done | null>(null)
  const key = JSON.stringify([html, opts])

  useEffect(() => {
    let live = true
    htmlToMarkdown(html, opts).then(
      (res) => live && setDone({ key, res, error: null }),
      (e: unknown) => live && setDone({ key, res: null, error: messageOf(e) }),
    )
    return () => {
      live = false
    }
  }, [html, opts, key])

  const current = done?.key === key ? done : null
  return (
    <div className="space-y-4">
      <p
        className="rounded border border-slate-300 bg-slate-50 px-3 py-2 text-sm"
        data-testid="local-note"
      >
        Runs in your browser. Your HTML is never uploaded and is never run: scripts, styles and
        embedded pages are removed, and nothing is fetched.
      </p>
      <Field
        label="HTML"
        value={html}
        onChange={setHtml}
        rows={10}
        onFile
        accept=".html,.htm,.xhtml,text/html"
        placeholder="Paste HTML here, or load an .html file"
      />
      <fieldset className="flex flex-wrap items-end gap-4">
        <legend className="sr-only">Markdown style</legend>
        <Select
          label="Headings"
          value={opts.heading}
          onChange={(heading) => setOpts({ ...opts, heading })}
          options={[
            ['atx', '# Hash style'],
            ['setext', 'Underlined (h1 and h2 only)'],
          ]}
        />
        <Select
          label="Bullets"
          value={opts.bullet}
          onChange={(bullet) => setOpts({ ...opts, bullet })}
          options={[
            ['-', '- dash'],
            ['*', '* star'],
            ['+', '+ plus'],
          ]}
        />
        <Select
          label="Code blocks"
          value={opts.code}
          onChange={(code) => setOpts({ ...opts, code })}
          options={[
            ['fenced', 'Fenced (```)'],
            ['indented', 'Indented'],
          ]}
        />
        <Check
          label="Tables and strikethrough (GitHub style)"
          checked={opts.gfm}
          onChange={(gfm) => setOpts({ ...opts, gfm })}
        />
      </fieldset>
      {current?.error && (
        <p role="alert" className="rounded border border-red-700 bg-red-50 p-3 text-red-950">
          {current.error}
        </p>
      )}
      {current?.res && (
        <>
          <p role="status" className="text-sm text-slate-700">
            {current.res.warnings.length === 0
              ? 'Converted with nothing lost that Markdown can express.'
              : `Converted. ${current.res.warnings.length} note${current.res.warnings.length === 1 ? '' : 's'} about what could not be kept:`}
          </p>
          <Warnings list={current.res.warnings} />
          <Output
            label="Markdown"
            value={current.res.markdown}
            filename="converted.md"
            mime="text/markdown;charset=utf-8"
            rows={12}
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        Markdown cannot hold everything HTML can: colours, fonts, layout, scripts, forms and merged
        table cells are dropped or simplified, and the notes above say which. Images become
        references to their original address; the pictures are not included.
      </p>
    </div>
  )
}
