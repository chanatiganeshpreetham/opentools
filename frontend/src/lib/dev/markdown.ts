import DOMPurify, { type Config } from 'dompurify'
import { marked } from 'marked'
import { assertTextSize } from './errors'

const CHECKBOX = 'checkbox'
const SAFE_IMG = /^data:image\/(?:png|jpe?g|gif|webp);base64,[a-z0-9+/=]+$/i
const SAFE_HREF = /^(?!\/\/)(?:https?:|mailto:|tel:|#|\/|\.{0,2}\/|[^:/?#]*(?:[/?#]|$))/i

let ready = false
function setup(): void {
  if (ready) return
  ready = true
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A') {
      const href = node.getAttribute('href')
      if (href !== null && !SAFE_HREF.test(href.trim())) node.removeAttribute('href')
      node.removeAttribute('target')
      if (node.hasAttribute('href')) node.setAttribute('rel', 'noopener noreferrer')
      else node.removeAttribute('rel')
    }
    if (node.tagName === 'IMG') {
      const src = node.getAttribute('src') ?? ''
      // Remote images would make the browser contact other servers when the preview is shown.
      if (!SAFE_IMG.test(src)) {
        node.removeAttribute('src')
        node.setAttribute('data-blocked-image', 'true')
      }
    }
    if (node.tagName === 'INPUT') {
      if (node.getAttribute('type') !== CHECKBOX) node.parentNode?.removeChild(node)
      else {
        node.setAttribute('disabled', '')
        // Accessible name (set after sanitising, so it does not depend on ALLOW_ARIA_ATTR): the task text.
        const own = Array.from(node.parentElement?.childNodes ?? [])
          .filter(
            (c) =>
              c.nodeType === 3 ||
              (c.nodeType === 1 && !/^(UL|OL|INPUT)$/.test((c as Element).tagName)),
          )
          .map((c) => c.textContent ?? '')
          .join(' ')
          .replace(/\s+/g, ' ')
          .trim()
        const state = node.hasAttribute('checked') ? 'Completed' : 'Not completed'
        node.setAttribute('aria-label', own ? `${state}: ${own.slice(0, 80)}` : `${state} task`)
      }
    }
  })
}

const PURIFY: Config = {
  USE_PROFILES: { html: true }, // no svg, no MathML
  FORBID_TAGS: [
    'style',
    'form',
    'button',
    'textarea',
    'select',
    'option',
    'iframe',
    'object',
    'embed',
    'link',
    'meta',
    'base',
  ],
  FORBID_ATTR: ['style', 'srcset', 'formaction', 'action', 'ping', 'background'],
  ALLOW_DATA_ATTR: false,
  ALLOW_ARIA_ATTR: false,
}

/**
 * The page already has its own h1 and h2. Headings written by the user are moved down two levels (h1 becomes h3,
 * h5 and h6 stay h6) so that the page keeps one h1 and a sensible outline. Done on an inert template, never a live DOM.
 */
function demoteHeadings(html: string): string {
  const t = document.createElement('template')
  t.innerHTML = html
  for (const h of Array.from(t.content.querySelectorAll('h1,h2,h3,h4,h5,h6'))) {
    const level = Math.min(6, Number(h.tagName[1]) + 2)
    const n = document.createElement(`h${level}`)
    for (const a of Array.from(h.attributes)) n.setAttribute(a.name, a.value)
    while (h.firstChild) n.appendChild(h.firstChild)
    h.replaceWith(n)
  }
  return t.innerHTML
}

export interface Rendered {
  /** Sanitised HTML for the on-page preview (headings moved down two levels under the page's own h1/h2). */
  html: string
  /** The same sanitised HTML with the author's own heading levels, for copy and download (a standalone document). */
  exportHtml: string
  /** Remote or non-data images that were removed. */
  blockedImages: number
}

/** Markdown (GitHub-flavoured: tables, strikethrough, task lists, autolinks) to sanitised HTML. */
export function renderMarkdown(source: string): Rendered {
  assertTextSize(source)
  setup()
  const raw = marked.parse(source, { gfm: true, breaks: false, async: false })
  const exportHtml = DOMPurify.sanitize(raw, PURIFY)
  const html = demoteHeadings(exportHtml)
  const blockedImages = (html.match(/data-blocked-image="true"/g) ?? []).length
  return { html, exportHtml, blockedImages }
}

/** The raw (unsanitised) parser output; only for tests that compare the parser with a reference implementation. */
export const parseOnly = (source: string): string =>
  marked.parse(source, { gfm: true, async: false })

/** Standalone HTML document (no scripts, no external resources) for download. */
export function wrapDocument(fragment: string, title = 'Document'): string {
  const esc = title.replace(
    /[&<>"]/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c] as string,
  )
  return `<!doctype html>\n<html lang="en">\n<head>\n<meta charset="utf-8">\n<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src data:; style-src 'unsafe-inline'">\n<title>${esc}</title>\n</head>\n<body>\n${fragment}\n</body>\n</html>\n`
}
