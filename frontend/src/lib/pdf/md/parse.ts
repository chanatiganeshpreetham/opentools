import { Lexer, type Token, type Tokens } from 'marked'
import { MdError } from './errors'

/** Inline style of one run of text. Links carry the address so the layout can make them clickable. */
export interface Style {
  bold: boolean
  italic: boolean
  code: boolean
  del: boolean
  link: string | null
}
export type Span = { text: string; style: Style } | { br: true }

export type Block =
  | { t: 'heading'; level: number; spans: Span[] }
  | { t: 'para'; spans: Span[] }
  | { t: 'list'; ordered: boolean; start: number; loose: boolean; items: Block[][] }
  | { t: 'quote'; blocks: Block[] }
  | { t: 'code'; text: string }
  | { t: 'hr' }
  | { t: 'table'; head: Span[][]; rows: Span[][][] }

export interface Parsed {
  blocks: Block[]
  warnings: string[]
}

export const MAX_NESTING = 12
export const MAX_MD_CHARS = 500_000

const PLAIN: Style = { bold: false, italic: false, code: false, del: false, link: null }
const SAFE_LINK = /^(?:https?:\/\/|mailto:|tel:)/i

/** marked escapes text for HTML (and keeps entities); the PDF needs the real characters. Inert parse, never inserted. */
function decode(s: string): string {
  if (!s.includes('&')) return s
  const doc = new DOMParser().parseFromString(
    `<!doctype html><body>${s.replace(/</g, '&lt;')}`,
    'text/html',
  )
  return doc.body.textContent ?? s
}

class Ctx {
  warnings = new Map<string, number>()
  note(msg: string) {
    this.warnings.set(msg, (this.warnings.get(msg) ?? 0) + 1)
  }
  unsafeLinks = 0
  images = 0
  html = 0
  flattened = false
}

function squash(t: string): string {
  return t.replace(/[ \t\r\n]+/g, ' ')
}

function inline(tokens: Token[] | undefined, st: Style, cx: Ctx, out: Span[] = []): Span[] {
  for (const t of tokens ?? []) {
    switch (t.type) {
      case 'text':
      case 'escape': {
        const x = t as Tokens.Text
        if (x.tokens && x.tokens.length) inline(x.tokens, st, cx, out)
        else out.push({ text: squash(decode(x.text)), style: st })
        break
      }
      case 'strong':
        inline((t as Tokens.Strong).tokens, { ...st, bold: true }, cx, out)
        break
      case 'em':
        inline((t as Tokens.Em).tokens, { ...st, italic: true }, cx, out)
        break
      case 'del':
        inline((t as Tokens.Del).tokens, { ...st, del: true }, cx, out)
        break
      case 'codespan':
        out.push({
          text: squash(decode((t as Tokens.Codespan).text)),
          style: { ...st, code: true },
        })
        break
      case 'br':
        out.push({ br: true })
        break
      case 'checkbox':
        out.push({ text: (t as { checked?: boolean }).checked ? '[x] ' : '[ ] ', style: st })
        break
      case 'link': {
        const l = t as Tokens.Link
        const href = decode(l.href)
        const ok = SAFE_LINK.test(href)
        if (!ok) cx.unsafeLinks++
        const linkStyle = { ...st, link: ok ? href : null }
        const before = out.length
        inline(l.tokens, linkStyle, cx, out)
        const shown = out
          .slice(before)
          .map((s) => ('text' in s ? s.text : ' '))
          .join('')
        const bare = href.replace(/^mailto:/i, '')
        if (shown.trim() !== href && shown.trim() !== bare)
          out.push({ text: ` (${bare})`, style: linkStyle })
        break
      }
      case 'image': {
        cx.images++
        const alt = squash(decode((t as Tokens.Image).text || ''))
        out.push({ text: alt ? `[Image: ${alt}]` : '[Image]', style: { ...st, italic: true } })
        break
      }
      case 'html': {
        cx.html++
        out.push({ text: squash(decode((t as Tokens.HTML).raw)), style: st })
        break
      }
      default: {
        const raw = (t as { raw?: string }).raw
        cx.note(`Unsupported inline syntax "${t.type}" was shown as plain text.`)
        if (raw) out.push({ text: squash(raw), style: st })
      }
    }
  }
  return out
}

function blocks(tokens: Token[], cx: Ctx, depth: number, out: Block[] = []): Block[] {
  if (depth > MAX_NESTING) {
    cx.flattened = true
    depth = MAX_NESTING
  }
  for (const t of tokens) {
    switch (t.type) {
      case 'space':
      case 'def':
        break
      case 'heading': {
        const h = t as Tokens.Heading
        out.push({
          t: 'heading',
          level: Math.min(6, Math.max(1, h.depth)),
          spans: inline(h.tokens, PLAIN, cx),
        })
        break
      }
      case 'paragraph':
      case 'text': {
        const p = t as Tokens.Paragraph
        out.push({
          t: 'para',
          spans: inline(
            p.tokens ?? [{ type: 'text', raw: p.text, text: p.text } as Token],
            PLAIN,
            cx,
          ),
        })
        break
      }
      case 'hr':
        out.push({ t: 'hr' })
        break
      case 'code':
        out.push({ t: 'code', text: (t as Tokens.Code).text })
        break
      case 'blockquote':
        out.push({ t: 'quote', blocks: blocks((t as Tokens.Blockquote).tokens, cx, depth + 1) })
        break
      case 'list': {
        const l = t as Tokens.List
        out.push({
          t: 'list',
          ordered: l.ordered,
          start: typeof l.start === 'number' ? l.start : 1,
          loose: l.loose,
          items: l.items.map((it) => {
            const first = it.tokens[0] as { type: string; checked?: boolean } | undefined
            if (first?.type !== 'checkbox') return blocks(it.tokens, cx, depth + 1)
            const bs = blocks(it.tokens.slice(1), cx, depth + 1)
            const mark: Span = { text: first.checked ? '[x] ' : '[ ] ', style: PLAIN }
            const p = bs[0]
            if (p && p.t === 'para') p.spans.unshift(mark)
            else bs.unshift({ t: 'para', spans: [mark] })
            return bs
          }),
        })
        break
      }
      case 'table': {
        const tb = t as Tokens.Table
        if (tb.align.some((a) => a))
          cx.note(
            'Table column alignment (left, centre, right) is not applied; all columns are left aligned.',
          )
        out.push({
          t: 'table',
          head: tb.header.map((c) => inline(c.tokens, PLAIN, cx)),
          rows: tb.rows.map((r) => r.map((c) => inline(c.tokens, PLAIN, cx))),
        })
        break
      }
      case 'html': {
        cx.html++
        out.push({ t: 'code', text: (t as Tokens.HTML).text.replace(/\n+$/, '') })
        break
      }
      default: {
        const raw = (t as { raw?: string }).raw ?? ''
        cx.note(`Unsupported syntax "${t.type}" was shown as plain text.`)
        if (raw.trim()) out.push({ t: 'para', spans: [{ text: squash(raw), style: PLAIN }] })
      }
    }
  }
  return out
}

/** Markdown to a small block model. Uses marked's lexer only: nothing is rendered to HTML. */
export function parseMarkdown(md: string): Parsed {
  if (md.length > MAX_MD_CHARS)
    throw new MdError(
      `The text is ${md.length.toLocaleString('en-US')} characters. The limit for this tool is ${MAX_MD_CHARS.toLocaleString('en-US')}.`,
    )
  const cx = new Ctx()
  let out: Block[]
  try {
    out = blocks(new Lexer({ gfm: true, breaks: false }).lex(md), cx, 0)
  } catch (e) {
    if (e instanceof MdError) throw e
    throw new MdError('This Markdown could not be read. It may be nested too deeply.')
  }
  const w = [...cx.warnings.keys()]
  if (cx.images)
    w.push(
      `${cx.images} image${cx.images === 1 ? '' : 's'} not supported: each is shown as a bracketed "[Image: ...]" note with its description.`,
    )
  if (cx.html)
    w.push(
      `${cx.html} piece${cx.html === 1 ? '' : 's'} of HTML in the Markdown are not interpreted; the HTML is shown as text.`,
    )
  if (cx.unsafeLinks)
    w.push(
      `${cx.unsafeLinks} link${cx.unsafeLinks === 1 ? '' : 's'} with a relative or non-web address are shown as text without a clickable link (only http, https, mailto and tel links are clickable).`,
    )
  if (cx.flattened)
    w.push(
      `Nesting deeper than ${MAX_NESTING} levels was drawn at the ${MAX_NESTING}th level's indent.`,
    )
  return { blocks: out, warnings: w }
}
