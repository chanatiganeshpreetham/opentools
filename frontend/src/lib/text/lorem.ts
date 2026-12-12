import { DevError } from '../dev/errors'

const WORDS = (
  'lorem ipsum dolor sit amet consectetur adipiscing elit sed do eiusmod tempor incididunt ut ' +
  'labore et dolore magna aliqua enim ad minim veniam quis nostrud exercitation ullamco laboris ' +
  'nisi aliquip ex ea commodo consequat duis aute irure in reprehenderit voluptate velit esse ' +
  'cillum eu fugiat nulla pariatur excepteur sint occaecat cupidatat non proident sunt culpa qui ' +
  'officia deserunt mollit anim id est laborum'
).split(' ')

/** mulberry32: a small 32-bit seeded generator. The same seed always gives the same text. */
export function mulberry32(seed: number): () => number {
  let a = seed >>> 0
  return () => {
    a = (a + 0x6d2b79f5) >>> 0
    let t = a
    t = Math.imul(t ^ (t >>> 15), t | 1)
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61)
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296
  }
}

export type LoremUnit = 'paragraphs' | 'sentences' | 'words'
export const LOREM_MAX: Record<LoremUnit, number> = {
  paragraphs: 200,
  sentences: 1000,
  words: 20000,
}

export interface LoremOptions {
  unit: LoremUnit
  count: number
  seed: number
  /** Begin with "Lorem ipsum dolor sit amet, consectetur adipiscing elit". */
  classicStart: boolean
}

const START = ['lorem', 'ipsum', 'dolor', 'sit', 'amet', 'consectetur', 'adipiscing', 'elit']
const START_COMMA = 4 // the comma in "amet, consectetur"

const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1)

export function lorem(o: LoremOptions): string {
  if (!Number.isInteger(o.count) || o.count < 1 || o.count > LOREM_MAX[o.unit])
    throw new DevError(`Choose 1 to ${LOREM_MAX[o.unit]} ${o.unit}.`)
  if (!Number.isInteger(o.seed) || o.seed < 0 || o.seed > 0xffffffff)
    throw new DevError('The seed must be a whole number from 0 to 4294967295.')
  const rnd = mulberry32(o.seed)
  const pick = (n: number) => Math.floor(rnd() * n)
  const word = () => WORDS[pick(WORDS.length)] as string
  let first = o.classicStart

  const sentence = (): string => {
    const len = 5 + pick(10) // 5..14 words
    const w: string[] = []
    const classic = first
    if (first) {
      first = false
      w.push(...START)
      w[START_COMMA] = `${w[START_COMMA]},`
    }
    while (w.length < len) w.push(word())
    // one comma in longer sentences, never next to the ends
    if (!classic && w.length >= 8 && pick(2) === 0) {
      const at = 2 + pick(w.length - 4)
      w[at] = `${w[at]},`
    }
    return `${cap(w.join(' '))}.`
  }

  if (o.unit === 'words') {
    const out: string[] = []
    if (first) out.push(...START.slice(0, Math.min(START.length, o.count)))
    while (out.length < o.count) out.push(word())
    return out.join(' ')
  }
  if (o.unit === 'sentences') return Array.from({ length: o.count }, sentence).join(' ')
  return Array.from({ length: o.count }, () => {
    const n = 3 + pick(4) // 3..6 sentences
    return Array.from({ length: n }, sentence).join(' ')
  }).join('\n\n')
}
