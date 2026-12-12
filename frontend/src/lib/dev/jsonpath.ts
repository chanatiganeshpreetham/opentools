import { DevError } from './errors'

export type Json = null | boolean | number | string | Json[] | { [k: string]: Json }

export const isObj = (v: unknown): v is { [k: string]: Json } =>
  v !== null && typeof v === 'object' && !Array.isArray(v)
const hasOwn = (o: object, k: string) => Object.prototype.hasOwnProperty.call(o, k)

/** Own-property assignment that is safe for keys such as "__proto__". */
export function setOwn(o: { [k: string]: Json }, k: string, v: Json): void {
  Object.defineProperty(o, k, { value: v, enumerable: true, writable: true, configurable: true })
}

// ------------------------------------------------------------------ JSONPath (RFC 9535 subset)

type Selector =
  | { t: 'name'; name: string }
  | { t: 'index'; i: number }
  | { t: 'wild' }
  | { t: 'slice'; start: number | null; end: number | null; step: number | null }
interface Segment {
  desc: boolean
  sels: Selector[]
}

export interface Match {
  /** Normalised path such as $['a'][0]. */
  path: string
  value: Json
}

const MAX_INT = 2 ** 53 - 1

function parsePath(src: string): Segment[] {
  let i = 0
  const fail = (m: string): never => {
    throw new DevError(`Path error at position ${i + 1}: ${m}`)
  }
  const ws = () => {
    while (i < src.length && ' \t\n\r'.includes(src[i] as string)) i++
  }
  const intAt = (): number | null => {
    const m = /^-?(0|[1-9]\d*)/.exec(src.slice(i))
    if (!m) return null
    if (m[0] === '-0') fail('"-0" is not a valid index.')
    const n = Number(m[0])
    if (Math.abs(n) > MAX_INT) fail('The number is too large.')
    i += m[0].length
    return n
  }
  const quoted = (): string => {
    const q = src[i] as string
    i++
    let out = ''
    while (i < src.length && src[i] !== q) {
      const c = src[i] as string
      if (c === '\\') {
        const n = src[i + 1]
        i += 2
        if (n === undefined) fail('Unterminated string.')
        else if (n === q || n === '\\' || n === '/') out += n
        else if (n === 'b') out += '\b'
        else if (n === 'f') out += '\f'
        else if (n === 'n') out += '\n'
        else if (n === 'r') out += '\r'
        else if (n === 't') out += '\t'
        else if (n === 'u') {
          const h = src.slice(i, i + 4)
          if (!/^[0-9a-fA-F]{4}$/.test(h)) fail('Bad \\u escape.')
          out += String.fromCharCode(parseInt(h, 16))
          i += 4
        } else fail(`Unknown escape \\${n}.`)
      } else {
        if (c < ' ') fail('Control characters must be escaped in strings.')
        out += c
        i++
      }
    }
    if (src[i] !== q) fail('Unterminated string.')
    i++
    return out
  }
  const selector = (): Selector => {
    ws()
    const c = src[i]
    if (c === '*') {
      i++
      return { t: 'wild' }
    }
    if (c === "'" || c === '"') return { t: 'name', name: quoted() }
    if (c === '?') return fail('Filter expressions (?...) are not supported.')
    const a = intAt()
    ws()
    if (src[i] === ':') {
      i++
      ws()
      const b = intAt()
      ws()
      let step: number | null = null
      if (src[i] === ':') {
        i++
        ws()
        step = intAt()
        ws()
      }
      return { t: 'slice', start: a, end: b, step }
    }
    if (a === null) return fail('Expected a name, index, slice or *.')
    return { t: 'index', i: a }
  }
  if (src[0] !== '$') {
    i = 0
    fail('A path must start with $.')
  }
  i = 1
  const segs: Segment[] = []
  while (i < src.length) {
    let desc = false
    if (src.startsWith('..', i)) {
      desc = true
      i += 2
      if (src[i] === '[') {
        // handled below as a bracketed segment
      } else if (src[i] === '*') {
        i++
        segs.push({ desc, sels: [{ t: 'wild' }] })
        continue
      } else {
        const m = /^[A-Za-z_\u0080-\u{10FFFF}][A-Za-z0-9_\u0080-\u{10FFFF}]*/u.exec(src.slice(i))
        if (!m) fail('Expected a name after "..".')
        else {
          i += m[0].length
          segs.push({ desc, sels: [{ t: 'name', name: m[0] }] })
        }
        continue
      }
    } else if (src[i] === '.') {
      i++
      if (src[i] === '*') {
        i++
        segs.push({ desc, sels: [{ t: 'wild' }] })
        continue
      }
      const m = /^[A-Za-z_\u0080-\u{10FFFF}][A-Za-z0-9_\u0080-\u{10FFFF}]*/u.exec(src.slice(i))
      if (!m) fail('Expected a name after ".".')
      else {
        i += m[0].length
        segs.push({ desc, sels: [{ t: 'name', name: m[0] }] })
      }
      continue
    }
    if (src[i] === '[') {
      i++
      const sels: Selector[] = [selector()]
      ws()
      while (src[i] === ',') {
        i++
        sels.push(selector())
        ws()
      }
      if (src[i] !== ']') fail('Expected "]".')
      i++
      segs.push({ desc, sels })
    } else if (/\s/.test(src[i] ?? '')) {
      // trailing whitespace is allowed only at the very end
      if (src.slice(i).trim() !== '') fail('Unexpected whitespace.')
      i = src.length
    } else fail(`Unexpected "${src[i]}".`)
  }
  return segs
}

const SHORT: Record<string, string> = { '\b': 'b', '\f': 'f', '\n': 'n', '\r': 'r', '\t': 't' }
const quote = (k: string) =>
  `'${[...k]
    .map((c) => {
      if (c === '\\' || c === "'") return `\\${c}`
      if (c < ' ')
        return SHORT[c] ? `\\${SHORT[c]}` : `\\u${c.charCodeAt(0).toString(16).padStart(4, '0')}`
      return c
    })
    .join('')}'`

function sliceIndices(
  len: number,
  start: number | null,
  end: number | null,
  step: number | null,
): number[] {
  const st = step ?? 1
  if (st === 0) return []
  const norm = (n: number) => (n >= 0 ? n : len + n)
  const out: number[] = []
  if (st > 0) {
    const lo = Math.min(Math.max(norm(start ?? 0), 0), len)
    const hi = Math.min(Math.max(norm(end ?? len), 0), len)
    for (let k = lo; k < hi; k += st) out.push(k)
  } else {
    const upper = Math.min(Math.max(norm(start ?? len - 1), -1), len - 1)
    const lower = Math.min(Math.max(norm(end ?? -len - 1), -1), len - 1)
    for (let k = upper; k > lower; k += st) out.push(k)
  }
  return out
}

function children(node: Match, sel: Selector): Match[] {
  const { value: v, path } = node
  const out: Match[] = []
  if (sel.t === 'name') {
    if (isObj(v) && hasOwn(v, sel.name))
      out.push({ path: `${path}[${quote(sel.name)}]`, value: v[sel.name] as Json })
  } else if (sel.t === 'index') {
    if (Array.isArray(v)) {
      const k = sel.i >= 0 ? sel.i : v.length + sel.i
      if (k >= 0 && k < v.length) out.push({ path: `${path}[${k}]`, value: v[k] as Json })
    }
  } else if (sel.t === 'wild') {
    if (Array.isArray(v)) v.forEach((x, k) => out.push({ path: `${path}[${k}]`, value: x }))
    else if (isObj(v))
      for (const [k, x] of Object.entries(v)) out.push({ path: `${path}[${quote(k)}]`, value: x })
  } else if (Array.isArray(v)) {
    for (const k of sliceIndices(v.length, sel.start, sel.end, sel.step))
      out.push({ path: `${path}[${k}]`, value: v[k] as Json })
  }
  return out
}

const MAX_RESULTS = 100_000

/** Evaluate a JSONPath (RFC 9535 subset: names, indexes, slices, wildcards, unions and ".."; no filters or functions). */
export function queryPath(doc: Json, path: string): Match[] {
  if (path.length > 10_000) throw new DevError('The path is too long.')
  const segs = parsePath(path.trim())
  let nodes: Match[] = [{ path: '$', value: doc }]
  for (const seg of segs) {
    const next: Match[] = []
    const visit = (n: Match) => {
      for (const s of seg.sels) for (const c of children(n, s)) next.push(c)
      if (next.length > MAX_RESULTS)
        throw new DevError(
          `More than ${MAX_RESULTS.toLocaleString('en-US')} results. Use a narrower path.`,
        )
    }
    for (const n of nodes) {
      if (!seg.desc) visit(n)
      else {
        const stack: Match[] = [n]
        while (stack.length) {
          const cur = stack.shift() as Match
          visit(cur)
          const kids: Match[] = []
          if (Array.isArray(cur.value))
            cur.value.forEach((x, k) => kids.push({ path: `${cur.path}[${k}]`, value: x }))
          else if (isObj(cur.value))
            for (const [k, x] of Object.entries(cur.value))
              kids.push({ path: `${cur.path}[${quote(k)}]`, value: x })
          stack.unshift(...kids)
        }
      }
    }
    nodes = next
  }
  return nodes
}

// ------------------------------------------------------------------ JSON Pointer and Patch (RFC 6901 / 6902)

export type PatchOp =
  | { op: 'add' | 'replace' | 'test'; path: string; value: Json }
  | { op: 'remove'; path: string }
  | { op: 'move' | 'copy'; from: string; path: string }

const esc = (k: string) => k.replace(/~/g, '~0').replace(/\//g, '~1')
const unesc = (k: string) => k.replace(/~1/g, '/').replace(/~0/g, '~')

function parsePointer(p: string): string[] {
  if (p === '') return []
  if (p[0] !== '/')
    throw new DevError(`"${p}" is not a valid JSON Pointer (it must be empty or start with "/").`)
  return p
    .slice(1)
    .split('/')
    .map((s) => {
      if (/~(?![01])/.test(s)) throw new DevError(`"${p}" contains an invalid "~" escape.`)
      return unesc(s)
    })
}

export const deepEqual = (a: Json, b: Json): boolean => {
  if (a === b) return true
  if (Array.isArray(a))
    return (
      Array.isArray(b) && a.length === b.length && a.every((x, i) => deepEqual(x, b[i] as Json))
    )
  if (isObj(a) && isObj(b)) {
    const ka = Object.keys(a)
    return (
      ka.length === Object.keys(b).length &&
      ka.every((k) => hasOwn(b, k) && deepEqual(a[k] as Json, b[k] as Json))
    )
  }
  return false
}

const clone = (v: Json): Json => JSON.parse(JSON.stringify(v)) as Json

function arrayIndex(tok: string, len: number, allowEnd: boolean): number {
  if (allowEnd && tok === '-') return len
  if (!/^(0|[1-9]\d*)$/.test(tok)) throw new DevError(`"${tok}" is not a valid array index.`)
  const k = Number(tok)
  if (k > len || (!allowEnd && k === len)) throw new DevError(`Array index ${k} is out of range.`)
  return k
}

function parentOf(doc: Json, toks: string[]): { parent: Json; last: string } {
  let cur = doc
  for (const t of toks.slice(0, -1)) {
    if (Array.isArray(cur)) cur = cur[arrayIndex(t, cur.length, false)] as Json
    else if (isObj(cur) && hasOwn(cur, t)) cur = cur[t] as Json
    else throw new DevError(`The path "/${toks.map(esc).join('/')}" does not exist.`)
  }
  return { parent: cur, last: toks[toks.length - 1] as string }
}

function getAt(doc: Json, pointer: string): Json {
  const toks = parsePointer(pointer)
  let cur = doc
  for (const t of toks) {
    if (Array.isArray(cur)) cur = cur[arrayIndex(t, cur.length, false)] as Json
    else if (isObj(cur) && hasOwn(cur, t)) cur = cur[t] as Json
    else throw new DevError(`The path "${pointer}" does not exist.`)
  }
  return cur
}

function addAt(doc: Json, pointer: string, value: Json): Json {
  const toks = parsePointer(pointer)
  if (toks.length === 0) return value
  const { parent, last } = parentOf(doc, toks)
  if (Array.isArray(parent)) parent.splice(arrayIndex(last, parent.length, true), 0, value)
  else if (isObj(parent)) setOwn(parent, last, value)
  else throw new DevError(`The path "${pointer}" does not exist.`)
  return doc
}

function removeAt(doc: Json, pointer: string): Json {
  const toks = parsePointer(pointer)
  if (toks.length === 0) throw new DevError('The whole document cannot be removed.')
  const { parent, last } = parentOf(doc, toks)
  if (Array.isArray(parent)) parent.splice(arrayIndex(last, parent.length, false), 1)
  else if (isObj(parent) && hasOwn(parent, last)) Reflect.deleteProperty(parent, last)
  else throw new DevError(`The path "${pointer}" does not exist.`)
  return doc
}

/** Apply an RFC 6902 patch to a copy of `doc`. Throws DevError at the first operation that cannot be applied. */
export function applyPatch(doc: Json, patch: PatchOp[]): Json {
  if (!Array.isArray(patch)) throw new DevError('A patch must be an array of operations.')
  let cur = clone(doc)
  patch.forEach((raw, n) => {
    const op = raw as PatchOp & Record<string, unknown>
    const where = `Operation ${n + 1}`
    try {
      if (!isObj(op as never) || typeof op.path !== 'string')
        throw new DevError('Each operation needs an "op" and a "path".')
      switch (op.op) {
        case 'add':
          if (!('value' in op)) throw new DevError('"add" needs a "value".')
          cur = addAt(cur, op.path, clone(op.value as Json))
          break
        case 'remove':
          cur = removeAt(cur, op.path)
          break
        case 'replace': {
          if (!('value' in op)) throw new DevError('"replace" needs a "value".')
          getAt(cur, op.path)
          if (parsePointer(op.path).length === 0) cur = clone(op.value as Json)
          else {
            cur = removeAt(cur, op.path)
            cur = addAt(cur, op.path, clone(op.value as Json))
          }
          break
        }
        case 'move': {
          if (typeof op.from !== 'string') throw new DevError('"move" needs a "from".')
          if (op.path !== op.from && op.path.startsWith(`${op.from}/`))
            throw new DevError('Cannot move a value into itself.')
          const v = clone(getAt(cur, op.from))
          if (op.from === op.path) break // moving a value onto itself changes nothing
          cur = removeAt(cur, op.from)
          cur = addAt(cur, op.path, v)
          break
        }
        case 'copy': {
          if (typeof op.from !== 'string') throw new DevError('"copy" needs a "from".')
          cur = addAt(cur, op.path, clone(getAt(cur, op.from)))
          break
        }
        case 'test':
          if (!('value' in op)) throw new DevError('"test" needs a "value".')
          if (!deepEqual(getAt(cur, op.path), op.value as Json))
            throw new DevError('The value does not match.')
          break
        default:
          throw new DevError(`Unknown operation "${String((op as { op?: unknown }).op)}".`)
      }
    } catch (e) {
      if (e instanceof DevError)
        throw new DevError(`${where} (${String(op.op)} ${String(op.path)}): ${e.message}`)
      throw e
    }
  })
  return cur
}

/**
 * RFC 6902 patch that turns `a` into `b`. Objects are compared key by key; arrays position by position (no move
 * detection), so the patch is valid and exact but not always the shortest possible.
 */
export function diffJson(a: Json, b: Json): PatchOp[] {
  const ops: PatchOp[] = []
  const walk = (x: Json, y: Json, path: string) => {
    if (deepEqual(x, y)) return
    if (isObj(x) && isObj(y)) {
      for (const k of Object.keys(x))
        if (!hasOwn(y, k)) ops.push({ op: 'remove', path: `${path}/${esc(k)}` })
      for (const k of Object.keys(y)) {
        if (!hasOwn(x, k)) ops.push({ op: 'add', path: `${path}/${esc(k)}`, value: y[k] as Json })
        else walk(x[k] as Json, y[k] as Json, `${path}/${esc(k)}`)
      }
    } else if (Array.isArray(x) && Array.isArray(y)) {
      const m = Math.min(x.length, y.length)
      for (let i = 0; i < m; i++) walk(x[i] as Json, y[i] as Json, `${path}/${i}`)
      for (let i = x.length - 1; i >= m; i--) ops.push({ op: 'remove', path: `${path}/${i}` })
      for (let i = m; i < y.length; i++)
        ops.push({ op: 'add', path: `${path}/-`, value: y[i] as Json })
    } else ops.push({ op: 'replace', path, value: y })
  }
  walk(a, b, '')
  return ops
}
