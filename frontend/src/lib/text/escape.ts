import { assertTextSize, DevError } from '../dev/errors'

export type EscapeKind = 'json' | 'js' | 'csv' | 'sql'

export interface EscapeOptions {
  /** json/js: write every non-ASCII character as \uXXXX. */
  ascii?: boolean
  /** js: which quote the string will sit in. */
  quote?: "'" | '"' | '`'
  /** csv: field delimiter. */
  delimiter?: ',' | ';' | '\t'
}

const hex = (n: number, w: number) => n.toString(16).toUpperCase().padStart(w, '0')
const u4 = (c: number) => `\\u${hex(c, 4)}`

function jsonEscape(text: string, o: EscapeOptions): string {
  let out = JSON.stringify(text).slice(1, -1)
  // JSON.stringify writes control characters as lower-case \u00xx; keep it as the engine's standard form.
  if (o.ascii)
    out = out.replace(/[^\x00-\x7f]/g, (c) => `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`) // eslint-disable-line no-control-regex
  return out
}

function jsonUnescape(text: string): string {
  try {
    const v: unknown = JSON.parse(`"${text}"`)
    if (typeof v === 'string') return v
  } catch {
    /* fall through */
  }
  throw new DevError(
    'This is not the inside of a valid JSON string. Quotes must be written \\", backslashes \\\\, and only \\n \\r \\t \\b \\f \\/ and \\uXXXX escapes are allowed. Real line breaks are not allowed.',
  )
}

const JS_SIMPLE: Record<string, string> = {
  '\\': '\\\\',
  '\n': '\\n',
  '\r': '\\r',
  '\t': '\\t',
  '\b': '\\b',
  '\f': '\\f',
  '\v': '\\v',
  ' ': '\\u2028',
  ' ': '\\u2029',
}

function jsEscape(text: string, o: EscapeOptions): string {
  const q = o.quote ?? "'"
  let out = ''
  const cps = Array.from(text)
  for (let i = 0; i < cps.length; i++) {
    const ch = cps[i] as string
    const cp = ch.codePointAt(0) as number
    const simple = JS_SIMPLE[ch]
    if (simple) out += simple
    else if (ch === q) out += `\\${q}`
    else if (q === '`' && ch === '$' && cps[i + 1] === '{') out += '\\$'
    else if (cp === 0) out += /[0-9]/.test(cps[i + 1] ?? '') ? '\\x00' : '\\0'
    else if (cp < 0x20 || cp === 0x7f) out += `\\x${hex(cp, 2)}`
    else if (o.ascii && cp > 0x7f) {
      if (cp > 0xffff) {
        const v = cp - 0x10000
        out += u4(0xd800 + (v >> 10)) + u4(0xdc00 + (v & 0x3ff))
      } else out += u4(cp)
    } else out += ch
  }
  return out
}

function jsUnescape(text: string): string {
  let out = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i] as string
    if (c !== '\\') {
      out += c
      continue
    }
    const n = text[++i]
    if (n === undefined) throw new DevError('The text ends with a lone backslash.')
    const simple: Record<string, string> = {
      n: '\n',
      r: '\r',
      t: '\t',
      b: '\b',
      f: '\f',
      v: '\v',
      '\\': '\\',
      "'": "'",
      '"': '"',
      '`': '`',
    }
    if (n in simple) out += simple[n]
    else if (n === '0' && !/[0-9]/.test(text[i + 1] ?? '')) out += '\0'
    else if (/[0-9]/.test(n))
      throw new DevError('Octal and \\8 \\9 escapes are not supported. Use \\xHH or \\uHHHH.')
    else if (n === 'x') {
      const h = text.slice(i + 1, i + 3)
      if (!/^[0-9a-fA-F]{2}$/.test(h)) throw new DevError('\\x must be followed by two hex digits.')
      out += String.fromCharCode(parseInt(h, 16))
      i += 2
    } else if (n === 'u') {
      if (text[i + 1] === '{') {
        const end = text.indexOf('}', i)
        const h = end < 0 ? '' : text.slice(i + 2, end)
        if (!/^[0-9a-fA-F]{1,6}$/.test(h) || parseInt(h, 16) > 0x10ffff)
          throw new DevError('\\u{…} must hold a valid code point (hex, up to 10FFFF).')
        out += String.fromCodePoint(parseInt(h, 16))
        i = end
      } else {
        const h = text.slice(i + 1, i + 5)
        if (!/^[0-9a-fA-F]{4}$/.test(h))
          throw new DevError('\\u must be followed by four hex digits.')
        out += String.fromCharCode(parseInt(h, 16))
        i += 4
      }
    } else if (n === '\n') {
      /* line continuation: backslash + newline produces nothing */
    } else if (n === '\r') {
      if (text[i + 1] === '\n') i++
    } else out += n
  }
  return out
}

function csvEscape(text: string, o: EscapeOptions): string {
  const d = o.delimiter ?? ','
  return text.includes(d) || /["\r\n]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text
}

function csvUnescape(text: string): string {
  if (!text.startsWith('"')) return text
  if (text.length < 2 || !text.endsWith('"'))
    throw new DevError('A quoted CSV field must end with a closing quote.')
  const inner = text.slice(1, -1)
  if (inner.replace(/""/g, '').includes('"'))
    throw new DevError('Inside a quoted CSV field every quote must be doubled ("").')
  return inner.replace(/""/g, '"')
}

function sqlEscape(text: string): string {
  if (text.includes('\0')) throw new DevError('SQL text literals cannot contain a NUL character.')
  return `'${text.replace(/'/g, "''")}'`
}

function sqlUnescape(text: string): string {
  const t = text.trim()
  if (t.length < 2 || !t.startsWith("'") || !t.endsWith("'"))
    throw new DevError('A SQL string literal starts and ends with a single quote.')
  const inner = t.slice(1, -1)
  if (inner.replace(/''/g, '').includes("'"))
    throw new DevError("Inside a SQL string literal every single quote must be doubled ('').")
  return inner.replace(/''/g, "'")
}

export function escapeText(kind: EscapeKind, text: string, o: EscapeOptions = {}): string {
  assertTextSize(text)
  switch (kind) {
    case 'json':
      return jsonEscape(text, o)
    case 'js':
      return jsEscape(text, o)
    case 'csv':
      return csvEscape(text, o)
    case 'sql':
      return sqlEscape(text)
  }
}

export function unescapeText(kind: EscapeKind, text: string): string {
  assertTextSize(text)
  switch (kind) {
    case 'json':
      return jsonUnescape(text)
    case 'js':
      return jsUnescape(text)
    case 'csv':
      return csvUnescape(text)
    case 'sql':
      return sqlUnescape(text)
  }
}
