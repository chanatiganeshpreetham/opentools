import { parse as parseToml, stringify as stringifyToml, TomlDate, TomlError } from 'smol-toml'
import { parse as parseYaml, stringify as stringifyYaml, YAMLParseError } from 'yaml'
import { assertTextSize, DevError } from '../dev/errors'

export type Format = 'json' | 'yaml' | 'toml' | 'xml'
export const FORMATS: { id: Format; label: string }[] = [
  { id: 'json', label: 'JSON' },
  { id: 'yaml', label: 'YAML' },
  { id: 'toml', label: 'TOML' },
  { id: 'xml', label: 'XML' },
]

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

export interface Converted {
  output: string
  warnings: string[]
}

const isObj = (v: unknown): v is { [k: string]: Json } =>
  typeof v === 'object' && v !== null && !Array.isArray(v)

// ---------- precision guard (JSON text) ----------
/** Integer literals outside the safe range lose digits in JSON.parse; detect them outside strings. */
export function hasUnsafeInteger(text: string): boolean {
  let i = 0
  while (i < text.length) {
    const ch = text.charAt(i)
    if (ch === '"') {
      i++
      while (i < text.length && text[i] !== '"') i += text[i] === '\\' ? 2 : 1
      i++
    } else if (ch === '-' || (ch >= '0' && ch <= '9')) {
      let j = i + 1
      while (j < text.length && /[0-9.eE+-]/.test(text.charAt(j))) j++
      const tok = text.slice(i, j)
      if (/^-?\d+$/.test(tok) && !Number.isSafeInteger(Number(tok))) return true
      i = j
    } else i++
  }
  return false
}

// ---------- parse ----------
/** Nesting deeper than this is refused so that deeply nested input cannot exhaust the call stack. */
export const MAX_DEPTH = 200
const tooDeep = () =>
  new DevError(`The data is nested more than ${MAX_DEPTH} levels deep, which is not supported.`)

function plain(v: unknown, depth = 0): Json {
  if (depth > MAX_DEPTH) throw tooDeep()
  if (v instanceof TomlDate) return v.toISOString()
  if (v instanceof Date) return v.toISOString()
  if (Array.isArray(v)) return v.map((x) => plain(x, depth + 1))
  if (isObj(v)) {
    const out: { [k: string]: Json } = {}
    for (const [k, x] of Object.entries(v))
      Object.defineProperty(out, k, {
        value: plain(x, depth + 1),
        enumerable: true,
        writable: true,
        configurable: true,
      })
    return out
  }
  if (typeof v === 'bigint')
    throw new DevError('A number is too large to be converted without losing digits.')
  if (typeof v === 'number' && !Number.isFinite(v))
    throw new DevError('Infinity and NaN cannot be written in JSON or XML.')
  if (v === undefined) return null
  return v as Json
}

export function parseInput(format: Format, text: string): { value: Json; warnings: string[] } {
  assertTextSize(text)
  if (text.trim() === '') throw new DevError('Paste or load some text first.')
  const warnings: string[] = []
  try {
    if (format === 'json') {
      if (hasUnsafeInteger(text))
        warnings.push(
          'Some whole numbers have more than 15 digits and may lose precision in conversion.',
        )
      return { value: plain(JSON.parse(text)), warnings }
    }
    if (format === 'yaml') {
      return {
        value: plain(parseYaml(text, { uniqueKeys: true, maxAliasCount: 100, intAsBigInt: false })),
        warnings,
      }
    }
    if (format === 'toml') return { value: plain(parseToml(text)), warnings }
    return { value: parseXml(text), warnings }
  } catch (e) {
    if (e instanceof DevError) throw e
    if (e instanceof YAMLParseError) {
      const p = e.linePos?.[0]
      throw new DevError(
        `YAML error${p ? ` at line ${p.line}, column ${p.col}` : ''}: ${e.message.split('\n')[0]}`,
      )
    }
    if (e instanceof TomlError)
      throw new DevError(
        `TOML error at line ${e.line}, column ${e.column}: ${e.message.split('\n')[0]}`,
      )
    if (e instanceof SyntaxError) throw new DevError(`Invalid JSON: ${e.message}`)
    const detail = e instanceof Error ? e.message.split(/\r?\n/)[0]?.slice(0, 160) : ''
    throw new DevError(`This is not valid ${format.toUpperCase()}${detail ? `: ${detail}` : '.'}`)
  }
}

// ---------- stringify ----------
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b)
/** Equality that ignores key order (TOML writes plain values before tables). */
function sameData(a: unknown, b: unknown): boolean {
  if (Array.isArray(a) || Array.isArray(b))
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((x, i) => sameData(x, b[i]))
    )
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a)
    return (
      ka.length === Object.keys(b).length &&
      ka.every((k) => Object.hasOwn(b, k) && sameData(a[k], b[k]))
    )
  }
  return a === b
}

/** "=" and "<<" are special in YAML 1.1 (value and merge tags); PyYAML cannot read them unquoted. */
function hasYaml11Special(v: Json): boolean {
  if (typeof v === 'string') return v === '=' || v === '<<'
  if (Array.isArray(v)) return v.some(hasYaml11Special)
  if (isObj(v))
    return Object.entries(v).some(([k, x]) => k === '=' || k === '<<' || hasYaml11Special(x))
  return false
}

/** YAML that reads back to the same value under YAML 1.1 AND 1.2 rules (yes/no/on/off, dates, octals are quoted). */
export function toYaml(value: Json): string {
  const quoteAll = () =>
    stringifyYaml(value, {
      defaultStringType: 'QUOTE_DOUBLE',
      defaultKeyType: 'QUOTE_DOUBLE',
      lineWidth: 0,
    })
  const candidates = hasYaml11Special(value)
    ? [quoteAll]
    : [() => stringifyYaml(value, { version: '1.1', lineWidth: 0 }), quoteAll]
  for (const make of candidates) {
    const out = make()
    try {
      if (same(parseYaml(out, { version: '1.1' }), value) && same(parseYaml(out), value)) return out
    } catch {
      /* try the next candidate */
    }
  }
  throw new DevError('This data could not be written as YAML that reads back identically.')
}

function stripNullsError(v: Json, path = ''): void {
  if (v === null)
    throw new DevError(
      `TOML has no null value${path ? ` (at ${path})` : ''}. Remove it or use another format.`,
    )
  if (Array.isArray(v)) v.forEach((x, i) => stripNullsError(x, `${path}[${i}]`))
  else if (isObj(v))
    for (const [k, x] of Object.entries(v)) stripNullsError(x, path ? `${path}.${k}` : k)
}

export function toToml(value: Json): string {
  if (!isObj(value)) throw new DevError('TOML must be a table (an object) at the top level.')
  stripNullsError(value)
  const out = stringifyToml(value)
  if (!sameData(plain(parseToml(out)), value))
    throw new DevError('This data could not be written as TOML that reads back identically.')
  return out
}

export function stringifyOutput(format: Format, value: Json): string {
  if (format === 'json') return JSON.stringify(value, null, 2)
  if (format === 'yaml') return toYaml(value)
  if (format === 'toml') return toToml(value)
  return toXml(value)
}

export function convert(from: Format, to: Format, text: string): Converted {
  const { value, warnings } = parseInput(from, text)
  const output = stringifyOutput(to, value)
  if (
    from !== to &&
    (from === 'yaml' || from === 'toml') &&
    /\d{4}-\d{2}-\d{2}/.test(output) &&
    to === 'json'
  )
    warnings.push('Dates and times become plain text strings in JSON.')
  return { output, warnings }
}

// ---------- XML <-> JSON ----------
// Mapping: <a x="1">t</a> becomes {"a": {"@x": "1", "#text": "t"}}; text-only elements become strings;
// repeated child names become arrays; <a/> becomes ""; comments and processing instructions are dropped.

const NAME = /^[A-Za-z_][\w.-]*(:[A-Za-z_][\w.-]*)?$/

function elementToJson(el: Element, depth = 0): Json {
  if (depth > MAX_DEPTH) throw tooDeep()
  const obj: { [k: string]: Json } = {}
  for (const a of Array.from(el.attributes)) obj['@' + a.name] = a.value
  let text = ''
  const kids = Array.from(el.childNodes)
  for (const n of kids) {
    if (n.nodeType === 3 || n.nodeType === 4) text += n.nodeValue ?? ''
    else if (n.nodeType === 1) {
      const c = n as Element
      const v = elementToJson(c, depth + 1)
      const name = c.tagName
      const prev = Object.getOwnPropertyDescriptor(obj, name)
      if (prev) {
        const cur = prev.value as Json
        obj[name] = Array.isArray(cur) ? [...cur, v] : [cur, v] // elements are never arrays themselves
      } else
        Object.defineProperty(obj, name, {
          value: v,
          enumerable: true,
          writable: true,
          configurable: true,
        })
    }
  }
  const hasKeys = Object.keys(obj).length > 0
  if (!hasKeys) return text
  const trimmed = text.trim()
  if (trimmed !== '') obj['#text'] = hasKeys && kids.some((k) => k.nodeType === 1) ? trimmed : text
  return obj
}

export function parseXml(text: string): Json {
  if (/<!ENTITY/i.test(text))
    throw new DevError(
      'XML with custom entity definitions (<!ENTITY>) is not accepted, because it can be used to attack parsers.',
    )
  const doc = new DOMParser().parseFromString(text, 'application/xml')
  const err = doc.getElementsByTagName('parsererror')[0]
  if (err || !doc.documentElement) {
    const msg = (err?.textContent ?? '').split('\n').find((l) => l.trim() !== '') ?? ''
    throw new DevError(`This is not well-formed XML${msg ? `: ${msg.trim().slice(0, 160)}` : '.'}`)
  }
  const root = doc.documentElement
  return { [root.tagName]: elementToJson(root) }
}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const escAttr = (s: string) =>
  esc(s)
    .replace(/"/g, '&quot;')
    .replace(/\n/g, '&#10;')
    .replace(/\r/g, '&#13;')
    .replace(/\t/g, '&#9;')
// eslint-disable-next-line no-control-regex
const XML_BAD = /[\x00-\x08\x0b\x0c\x0e-\x1f￾￿]/

function scalarText(v: Json): string {
  const s = v === null ? '' : String(v)
  if (XML_BAD.test(s))
    throw new DevError('The text contains control characters that XML cannot hold.')
  return s
}

function writeElement(name: string, v: Json, depth: number): string {
  if (!NAME.test(name) || /^xml/i.test(name))
    throw new DevError(`"${name}" cannot be used as an XML element name.`)
  const pad = '  '.repeat(depth)
  if (Array.isArray(v)) return v.map((x) => writeElement(name, x, depth)).join('\n')
  if (!isObj(v)) {
    const t = scalarText(v)
    return t === '' ? `${pad}<${name}/>` : `${pad}<${name}>${esc(t)}</${name}>`
  }
  let attrs = ''
  let text: string | null = null
  const kids: string[] = []
  for (const [k, x] of Object.entries(v)) {
    if (k.startsWith('@')) {
      const an = k.slice(1)
      if (!NAME.test(an) || Array.isArray(x) || isObj(x))
        throw new DevError(`"${k}" cannot be written as an XML attribute.`)
      attrs += ` ${an}="${escAttr(scalarText(x))}"`
    } else if (k === '#text') {
      if (Array.isArray(x) || isObj(x)) throw new DevError('"#text" must be plain text.')
      text = scalarText(x)
    } else kids.push(writeElement(k, x, depth + 1))
  }
  if (kids.length === 0)
    return text ? `${pad}<${name}${attrs}>${esc(text)}</${name}>` : `${pad}<${name}${attrs}/>`
  const inner = (text ? `${'  '.repeat(depth + 1)}${esc(text)}\n` : '') + kids.join('\n')
  return `${pad}<${name}${attrs}>\n${inner}\n${pad}</${name}>`
}

export function toXml(value: Json): string {
  if (!isObj(value) || Object.keys(value).length !== 1)
    throw new DevError(
      'XML needs exactly one root element: use an object with a single key at the top level.',
    )
  const [name = '', v = null] = Object.entries(value)[0] ?? []
  if (Array.isArray(v)) throw new DevError('The root element cannot be a list.')
  return `<?xml version="1.0" encoding="UTF-8"?>\n${writeElement(name, v, 0)}\n`
}
