/**
 * Case conversion. Plain case changes use the JS built-ins (full Unicode mappings, optional locale);
 * identifier styles split text into words first. Symbols and emoji act as word separators for the
 * identifier styles; the plain styles leave them untouched.
 */

export type CaseStyle =
  'upper' | 'lower' | 'title' | 'sentence' | 'camel' | 'pascal' | 'snake' | 'kebab' | 'constant'

export const CASE_STYLES: [CaseStyle, string][] = [
  ['upper', 'UPPER CASE'],
  ['lower', 'lower case'],
  ['title', 'Title Case'],
  ['sentence', 'Sentence case'],
  ['camel', 'camelCase'],
  ['pascal', 'PascalCase'],
  ['snake', 'snake_case'],
  ['kebab', 'kebab-case'],
  ['constant', 'CONSTANT_CASE'],
]

/** Split into words at separators, lower->upper boundaries ("fooBar") and acronym ends ("HTTPServer"). */
export function splitWords(text: string): string[] {
  return text
    .replace(/([\p{Ll}\p{N}])(\p{Lu})/gu, '$1 $2')
    .replace(/(\p{Lu})(\p{Lu}\p{Ll})/gu, '$1 $2')
    .split(/[^\p{L}\p{N}\p{M}]+/u)
    .filter(Boolean)
}

function validLocale(locale: string | undefined): string | undefined {
  if (!locale) return undefined
  try {
    return Intl.getCanonicalLocales(locale)[0]
  } catch {
    return undefined
  }
}

/** Upper-case the first letter (code point) of a string and lower-case the rest. */
function capitalize(word: string, locale?: string): string {
  const [first = '', ...rest] = Array.from(word)
  return first.toLocaleUpperCase(locale) + rest.join('').toLocaleLowerCase(locale)
}

export function convertCase(text: string, style: CaseStyle, localeInput?: string): string {
  const locale = validLocale(localeInput)
  switch (style) {
    case 'upper':
      return text.toLocaleUpperCase(locale)
    case 'lower':
      return text.toLocaleLowerCase(locale)
    case 'title':
      return text
        .toLocaleLowerCase(locale)
        .replace(
          /(^|[^\p{L}\p{N}\p{M}'’])(\p{L})/gu,
          (_, pre: string, ch: string) => pre + ch.toLocaleUpperCase(locale),
        )
    case 'sentence':
      return text
        .toLocaleLowerCase(locale)
        .replace(
          /(^|[.!?]\s+|\n\s*)(\p{L})/gu,
          (_, pre: string, ch: string) => pre + ch.toLocaleUpperCase(locale),
        )
    case 'camel': {
      const w = splitWords(text)
      return w
        .map((x, i) => (i === 0 ? x.toLocaleLowerCase(locale) : capitalize(x, locale)))
        .join('')
    }
    case 'pascal':
      return splitWords(text)
        .map((x) => capitalize(x, locale))
        .join('')
    case 'snake':
      return splitWords(text)
        .map((x) => x.toLocaleLowerCase(locale))
        .join('_')
    case 'kebab':
      return splitWords(text)
        .map((x) => x.toLocaleLowerCase(locale))
        .join('-')
    case 'constant':
      return splitWords(text)
        .map((x) => x.toLocaleUpperCase(locale))
        .join('_')
  }
}
