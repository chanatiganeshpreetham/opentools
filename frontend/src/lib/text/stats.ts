export interface TextStats {
  characters: number
  charactersNoSpaces: number
  words: number
  sentences: number
  paragraphs: number
  lines: number
  bytes: number
  readingSeconds: number
}

/** Average adult silent reading speed used for the estimate. It is a convention, not a measurement. */
export const WORDS_PER_MINUTE = 200

const NO_SPACE_SCRIPTS =
  /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Thai}\p{Script=Khmer}\p{Script=Lao}\p{Script=Myanmar}]/u

function segmenter(granularity: 'grapheme' | 'word' | 'sentence') {
  return new Intl.Segmenter(undefined, { granularity })
}

/** Counts user-perceived characters (grapheme clusters), so an emoji ZWJ sequence is one character. */
export function countGraphemes(text: string, ignoreWhitespace = false): number {
  let n = 0
  for (const { segment } of segmenter('grapheme').segment(text)) {
    if (ignoreWhitespace && /^\s+$/u.test(segment)) continue
    n++
  }
  return n
}

/**
 * Words: whitespace-separated tokens that contain a letter or digit (matches `wc -w` for ordinary
 * text; stand-alone punctuation such as "-" is not counted). Tokens containing Han, kana, Thai, Khmer,
 * Lao or Myanmar text are split with Intl.Segmenter because those scripts do not use spaces; that
 * count is approximate.
 */
export function countWords(text: string): number {
  let n = 0
  for (const token of text.split(/\s+/u)) {
    if (!token) continue
    if (NO_SPACE_SCRIPTS.test(token)) {
      for (const s of segmenter('word').segment(token)) if (s.isWordLike) n++
    } else if (/[\p{L}\p{N}]/u.test(token)) n++
  }
  return n
}

/** Sentences via Intl.Segmenter. A single line break inside a paragraph is treated as a space. */
export function countSentences(text: string): number {
  let n = 0
  const joined = text.replace(/([^\r\n])(?:\r\n|\r|\n)(?=[^\r\n])/gu, '$1 ')
  for (const { segment } of segmenter('sentence').segment(joined))
    if (/[\p{L}\p{N}]/u.test(segment)) n++
  return n
}

export function textStats(text: string): TextStats {
  const words = countWords(text)
  return {
    characters: countGraphemes(text),
    charactersNoSpaces: countGraphemes(text, true),
    words,
    sentences: countSentences(text),
    paragraphs: text.split(/(?:\r\n|\r|\n)[ \t]*(?:\r\n|\r|\n)+/u).filter((p) => /\S/u.test(p))
      .length,
    lines:
      text === '' ? 0 : text.split(/\r\n|\r|\n/u).length - (/(?:\r\n|\r|\n)$/u.test(text) ? 1 : 0),
    bytes: new TextEncoder().encode(text).length,
    readingSeconds: Math.round((words / WORDS_PER_MINUTE) * 60),
  }
}
