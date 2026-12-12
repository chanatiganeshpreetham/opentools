import { useMemo, useState } from 'react'
import { renderMarkdown, wrapDocument } from '../../lib/dev/markdown'
import { ErrorBox } from '../shared'
import { attempt, Field, Output } from './parts'

const SAMPLE =
  '# Hello\n\nSome **bold** text, a [link](https://example.com) and a list:\n\n- one\n- [x] two\n\n| a | b |\n|---|---|\n| 1 | 2 |\n'

export default function MarkdownPreview() {
  const [text, setText] = useState(SAMPLE)
  const r = useMemo(() => attempt(() => renderMarkdown(text)), [text])
  return (
    <div className="space-y-4">
      <Field
        label="Markdown"
        value={text}
        onChange={setText}
        rows={12}
        onFile
        accept=".md,.markdown,.txt,text/markdown,text/plain"
      />
      {!r.ok && <ErrorBox message={r.message} />}
      {r.ok && (
        <>
          <section aria-labelledby="mdp-h">
            <h2 id="mdp-h" className="font-medium">
              Preview
            </h2>
            {/* Sanitised by DOMPurify; scripts, event handlers, forms, styles and remote images are removed. */}
            <div
              className="markdown-preview mt-1 max-w-none overflow-x-auto rounded-md border border-slate-300 bg-white p-4"
              data-testid="md-preview"
              dangerouslySetInnerHTML={{ __html: r.value.html }}
            />
          </section>
          {r.value.blockedImages > 0 && (
            <p role="status" className="text-sm text-slate-700">
              {r.value.blockedImages} image(s) from other websites were not loaded, so that
              previewing never contacts other servers. Only images embedded as data: URLs are shown.
            </p>
          )}
          <Output
            label="HTML"
            value={r.value.exportHtml}
            filename="document.html"
            mime="text/html"
            rows={8}
          />
          <Output
            label="Standalone HTML file (no scripts, no external resources)"
            value={wrapDocument(r.value.exportHtml)}
            filename="document.html"
            mime="text/html"
            rows={4}
          />
        </>
      )}
      <p className="text-sm text-slate-700">
        GitHub-style Markdown (tables, strikethrough, task lists, autolinks). The preview is
        sanitised in your browser; raw HTML in the Markdown is kept only if it is safe. Nothing is
        uploaded.
      </p>
    </div>
  )
}
