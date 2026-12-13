import type TurndownService from 'turndown'
import { assertTextSize, DevError } from './errors'

export interface HtmlToMdOptions {
  /** Tables, strikethrough and task lists (GitHub Flavoured Markdown). */
  gfm: boolean
  heading: 'atx' | 'setext'
  bullet: '-' | '*' | '+'
  code: 'fenced' | 'indented'
}

export const DEFAULT_H2M: HtmlToMdOptions = {
  gfm: true,
  heading: 'atx',
  bullet: '-',
  code: 'fenced',
}

export interface HtmlToMdResult {
  markdown: string
  warnings: string[]
}

/** Elements that are removed with their content: they can run code, load things or are not content. */
const DROP = 'script,style,iframe,object,embed,applet,noscript,template'
const QUIET = 'link,meta,base,title'
/** Form controls and similar: the text around them is kept, the controls are not. */
const CONTROLS = 'input:not([type=checkbox]),button,select,textarea,option,datalist,form > label'
const SAFE_URL = /^(?:https?:|mailto:|tel:|#|\/(?!\/)|\.{0,2}\/|[^:/?#]*(?:[/?#]|$))/i

const plural = (n: number, one: string, many = `${one}s`) => `${n} ${n === 1 ? one : many}`

/** Things Markdown cannot say. Counted on the cleaned tree so each note is specific. */
const LOSSY: [string, (n: number) => string][] = [
  [
    'svg,canvas',
    (n) => `Left out: ${plural(n, 'drawing')} (svg or canvas), which Markdown cannot express.`,
  ],
  ['video,audio,source,track', (n) => `Left out: ${plural(n, 'audio or video element')}.`],
  ['u,ins', (n) => `Underline (${n}) has no Markdown form; the text was kept without it.`],
  [
    'sup,sub',
    (n) =>
      `Superscript or subscript text (${n}) was kept as plain text, so "x2" may read differently from the original.`,
  ],
  [
    'mark,kbd,abbr,small,cite,q,dfn,samp,var',
    (n) =>
      `Formatting lost on ${plural(n, 'inline element')} (mark, kbd, abbr, small and similar); the text was kept.`,
  ],
  [
    'details,summary',
    (n) =>
      `Flattened: ${plural(n, 'collapsible section')} (details); the hidden part is now always visible.`,
  ],
  ['dl', (n) => `Turned into plain paragraphs: ${plural(n, 'definition list')}.`],
  ['font,center', (n) => `Styling lost on ${plural(n, 'font or centring element')}.`],
  [
    '[style],[class],[color],:not(th):not(td)[align]',
    () => 'Colours, fonts, alignment and other styling are not part of Markdown and were dropped.',
  ],
  [
    'table [colspan],table [rowspan]',
    (n) =>
      `${plural(n, 'table cell')} span${n === 1 ? 's' : ''} several columns or rows; Markdown tables cannot, so the layout is approximate.`,
  ],
  ['table table', (n) => `Nested tables found (${n}); they cannot be written in Markdown.`],
  ['figure', (n) => `Reduced to its image and caption text: ${plural(n, 'figure')}.`],
  ['map,area', () => 'Image maps were dropped.'],
]

/**
 * Makes a table fit what a Markdown (GFM) table can be: a header row, and a header at least as wide as every row, with
 * colspan expanded into empty cells so no cell is cut off. Returns true when a header row had to be made from the first row.
 */
function normaliseTable(doc: Document, table: Element): boolean {
  const rows = Array.from(table.querySelectorAll('tr')).filter((r) => r.closest('table') === table)
  if (rows.length === 0) return false
  let cols = 0
  for (const r of rows) {
    for (const c of Array.from(r.children)) {
      if (c.tagName !== 'TD' && c.tagName !== 'TH') continue
      const span = Math.min(50, Math.max(1, parseInt(c.getAttribute('colspan') ?? '1', 10) || 1))
      for (let i = 1; i < span; i++) c.after(doc.createElement(c.tagName))
      c.removeAttribute('colspan')
    }
    cols = Math.max(
      cols,
      Array.from(r.children).filter((c) => c.tagName === 'TD' || c.tagName === 'TH').length,
    )
  }
  const first = rows[0]
  if (!first) return false
  const inHead = first.parentElement?.tagName === 'THEAD'
  const allTh = Array.from(first.children).every((c) => c.tagName === 'TH')
  let promoted = false
  if (!inHead && !allTh) {
    for (const c of Array.from(first.children)) {
      if (c.tagName !== 'TD') continue
      const th = doc.createElement('th')
      th.innerHTML = c.innerHTML
      c.replaceWith(th)
    }
    promoted = true
  }
  const have = Array.from(first.children).filter(
    (c) => c.tagName === 'TD' || c.tagName === 'TH',
  ).length
  for (let i = have; i < cols; i++) first.append(doc.createElement('th'))
  return promoted
}

/**
 * Converts HTML to Markdown in the browser. The HTML is parsed with DOMParser into an inert document (no scripts run,
 * nothing is fetched, nothing is inserted into this page), cleaned, then handed to turndown. turndown is loaded on demand.
 */
export async function htmlToMarkdown(
  html: string,
  opts: HtmlToMdOptions = DEFAULT_H2M,
): Promise<HtmlToMdResult> {
  assertTextSize(html)
  if (!html.trim()) return { markdown: '', warnings: [] }
  const warnings: string[] = []
  const doc = new DOMParser().parseFromString(html, 'text/html')
  const body = doc.body

  const dropped = new Map<string, number>()
  // DOMParser moves a leading <script> or <style> into <head>, so the whole document is searched.
  for (const el of Array.from(doc.querySelectorAll(QUIET))) el.remove()
  for (const el of Array.from(doc.querySelectorAll(DROP))) {
    const t = el.tagName.toLowerCase()
    dropped.set(t, (dropped.get(t) ?? 0) + 1)
    el.remove()
  }
  if (dropped.size)
    warnings.push(
      `Removed for safety (not Markdown content): ${[...dropped].map(([t, n]) => `${n} ${t}`).join(', ')}.`,
    )
  const controls = body.querySelectorAll(CONTROLS).length
  for (const el of Array.from(body.querySelectorAll(CONTROLS))) {
    // keep the visible label text of a button, not form inputs
    if (el.tagName === 'BUTTON') el.replaceWith(doc.createTextNode(el.textContent ?? ''))
    else el.remove()
  }
  if (controls)
    warnings.push(
      `${plural(controls, 'form control')} (inputs, buttons, menus) cannot be written in Markdown.`,
    )

  // Unsafe or unusable URLs: the Markdown must not carry javascript: or data: links.
  let badLinks = 0
  for (const a of Array.from(body.querySelectorAll('a[href]'))) {
    const href = (a.getAttribute('href') ?? '').trim()
    if (!SAFE_URL.test(href)) {
      a.removeAttribute('href')
      badLinks++
    }
  }
  if (badLinks)
    warnings.push(
      `${plural(badLinks, 'link')} with an unsafe address (javascript:, data: and similar) kept only its text.`,
    )
  for (const a of Array.from(body.querySelectorAll('a[href]'))) {
    const h = a.getAttribute('href') ?? ''
    if (/[\s<>]/.test(h))
      a.setAttribute(
        'href',
        h.trim().replace(/ /g, '%20').replace(/</g, '%3C').replace(/>/g, '%3E'),
      )
  }
  let bigData = 0
  let images = 0
  for (const img of Array.from(body.querySelectorAll('img'))) {
    images++
    const src = img.getAttribute('src') ?? ''
    if (/^data:/i.test(src) && src.length > 200) {
      img.setAttribute('src', '')
      bigData++
    }
  }
  if (images)
    warnings.push(
      `${plural(images, 'image')} became Markdown image references to the original address; the pictures themselves are not included and are never loaded here.`,
    )
  if (bigData)
    warnings.push(
      `${plural(bigData, 'embedded picture')} (data: address) was too long and was left empty.`,
    )

  for (const [sel, msg] of LOSSY) {
    const n = body.querySelectorAll(sel).length
    if (n) warnings.push(msg(n))
  }
  if (!opts.gfm) {
    const t = body.querySelectorAll('table').length
    if (t)
      warnings.push(
        `${plural(t, 'table')} turned into plain text because tables (GFM) are switched off.`,
      )
    if (body.querySelector('del,s,strike'))
      warnings.push('Strikethrough text lost its formatting because GFM is switched off.')
  } else {
    let promoted = 0
    for (const t of Array.from(body.querySelectorAll('table')))
      if (normaliseTable(doc, t)) promoted++
    if (promoted)
      warnings.push(
        `${plural(promoted, 'table')} had no header row; the first row was used as the header because Markdown tables need one.`,
      )
    if (body.querySelector('td p, td ul, td ol, td pre, td blockquote, td br, th p, th ul, th ol'))
      warnings.push(
        'Table cells with paragraphs, lists or line breaks are squeezed onto one line in Markdown.',
      )
  }

  const [{ default: Turndown }, { gfm }] = await Promise.all([
    import('turndown'),
    opts.gfm ? import('turndown-plugin-gfm') : Promise.resolve({ gfm: null }),
  ])
  const td = new Turndown({
    headingStyle: opts.heading === 'atx' ? 'atx' : 'setext',
    bulletListMarker: opts.bullet,
    codeBlockStyle: opts.code === 'fenced' ? 'fenced' : 'indented',
    hr: '---',
    emDelimiter: '*',
    strongDelimiter: '**',
    linkStyle: 'inlined',
  })
  if (gfm) td.use(gfm)
  // Plain "- item" and "1. item" (turndown's default pads with three spaces) and nested content indented to the item text.
  td.addRule('compactListItem', {
    filter: 'li',
    replacement(content, node, o) {
      const parent = node.parentNode as HTMLElement
      let prefix = `${o.bulletListMarker} `
      if (parent.nodeName === 'OL') {
        const start = parent.getAttribute('start')
        const index = Array.prototype.indexOf.call(parent.children, node)
        const n = start && /^-?\d+$/.test(start) ? Number(start) : 1
        prefix = `${Math.max(0, n + index)}. `
      }
      const body = content
        .replace(/^\n+/, '')
        .replace(/\n+$/, '\n')
        .replace(/\n(?=[^\n])/g, `\n${' '.repeat(prefix.length)}`)
      return prefix + body + (node.nextSibling && !/\n$/.test(body) ? '\n' : '')
    },
  })
  // Same output as turndown-plugin-gfm for cells, but a pipe in the text is escaped and line breaks become spaces (a cell is one line).
  if (gfm)
    td.addRule('safeTableCell', {
      filter: ['th', 'td'],
      replacement(content, node) {
        const index = Array.prototype.indexOf.call(node.parentNode?.childNodes ?? [], node)
        const text = content
          .trim()
          .replace(/\s*\n\s*/g, ' ')
          .replace(/\|/g, '\\|')
        return `${index === 0 ? '| ' : ' '}${text} |`
      },
    })
  // `~~x~~` is understood everywhere; the plugin's single tilde is not.
  if (gfm)
    td.addRule('doubleTildeStrike', {
      filter: ['del', 's', 'strike'] as unknown as TurndownService.Filter,
      replacement: (content) => (content.trim() ? `~~${content}~~` : ''),
    })
  // Text that would read as raw HTML or an entity once converted back must stay text.
  const baseEscape = td.escape.bind(td)
  td.escape = (s: string) =>
    baseEscape(s)
      .replace(/<(?=[A-Za-z!?/])/g, '\\<')
      .replace(/&(?=#?[A-Za-z0-9]+;)/g, '\\&')
  // Elements with no Markdown form are replaced by their text by turndown; images keep alt text and address.
  let markdown: string
  try {
    markdown = td.turndown(body)
  } catch {
    throw new DevError('This HTML could not be converted. It may be damaged or too deeply nested.')
  }
  markdown = markdown
    .replace(/^(\s*(?:[-*+]|\d+\.) \[[ x]\]) {2,}/gm, '$1 ')
    .replace(/^\n+/, '')
    .replace(/\s+$/, '')
  return { markdown: markdown ? `${markdown}\n` : '', warnings }
}
