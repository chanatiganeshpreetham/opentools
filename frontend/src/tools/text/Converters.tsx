import { useId, useMemo, useState, type ReactNode } from 'react'
import { bruteForce, caesar } from '../../lib/text/cipher'
import { binaryToText, hexToText, textToBinary, textToHex } from '../../lib/text/encodings'
import { escapeText, unescapeText, type EscapeKind } from '../../lib/text/escape'
import { lorem, LOREM_MAX, type LoremUnit } from '../../lib/text/lorem'
import { fromMorse, MORSE, toMorse } from '../../lib/text/morse'
import { romanAuto } from '../../lib/text/roman'
import { slugifyLines, type SlugOptions } from '../../lib/text/slug'
import {
  numberToOrdinalWords,
  numberToWords,
  ordinalSuffix,
  parseWholeNumber,
  type WordStyle,
} from '../../lib/text/words'
import { attempt, Check, Field, Output, Select, Valid, Warnings } from '../dev/parts'
import { ErrorBox, inputCls } from '../shared'

type Direction = 'encode' | 'decode'
const DIRECTIONS = (enc: string, dec: string): [Direction, string][] => [
  ['encode', enc],
  ['decode', dec],
]

const Note = ({ children }: { children: ReactNode }) => (
  <p className="text-sm text-slate-700">{children}</p>
)

/** Shows the error of a failed attempt, or nothing while the input is still empty. */
const Failure = ({ r }: { r: { ok: boolean; message?: string } | null }) =>
  r && !r.ok ? <ErrorBox message={r.message ?? null} /> : null

// ------------------------------------------------------------------ text <-> hex / binary

export function TextHexBinary() {
  const [format, setFormat] = useState<'hex' | 'binary'>('hex')
  const [dir, setDir] = useState<Direction>('encode')
  const [text, setText] = useState('')
  const [sep, setSep] = useState<' ' | ',' | ''>(' ')
  const [upper, setUpper] = useState(false)
  const [prefix, setPrefix] = useState(false)

  const r = useMemo(
    () =>
      text === ''
        ? null
        : attempt(() => {
            if (dir === 'encode')
              return format === 'hex'
                ? textToHex(text, { separator: sep === ',' ? ', ' : sep, upper, prefix })
                : textToBinary(text, sep === ',' ? ', ' : sep)
            return format === 'hex' ? hexToText(text) : binaryToText(text)
          }),
    [text, format, dir, sep, upper, prefix],
  )
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <Select
          label="Format"
          value={format}
          onChange={setFormat}
          options={[
            ['hex', 'Hexadecimal'],
            ['binary', 'Binary (8 bits per byte)'],
          ]}
        />
        <Select
          label="Direction"
          value={dir}
          onChange={setDir}
          options={DIRECTIONS('Text → bytes', 'Bytes → text')}
        />
        {dir === 'encode' && (
          <Select
            label="Between bytes"
            value={sep}
            onChange={setSep}
            options={[
              [' ', 'Space'],
              [',', 'Comma and space'],
              ['', 'Nothing'],
            ]}
          />
        )}
      </div>
      {dir === 'encode' && format === 'hex' && (
        <div className="flex flex-wrap gap-6">
          <Check label="Upper-case letters (4A)" checked={upper} onChange={setUpper} />
          <Check label="Add 0x before each byte" checked={prefix} onChange={setPrefix} />
        </div>
      )}
      <Field
        label={dir === 'encode' ? 'Text' : format === 'hex' ? 'Hex bytes' : 'Binary bytes'}
        value={text}
        onChange={setText}
        rows={6}
      />
      <Failure r={r} />
      {r?.ok && (
        <Output
          label={dir === 'encode' ? 'Result' : 'Text'}
          value={r.value}
          filename="converted.txt"
          rows={6}
        />
      )}
      <Note>
        Text is converted as UTF-8, so a letter such as é is two bytes and an emoji is four. Hex
        input may use spaces, commas, colons, new lines or 0x prefixes. Decoding fails, with a
        message, when the bytes are not valid UTF-8 text. Runs in your browser.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ Morse

export function MorseCode() {
  const [dir, setDir] = useState<Direction>('encode')
  const [text, setText] = useState('')
  const r = useMemo(
    () =>
      text === ''
        ? null
        : attempt(() =>
            dir === 'encode'
              ? toMorse(text)
              : { morse: fromMorse(text), unsupported: [] as string[] },
          ),
    [text, dir],
  )
  return (
    <div className="space-y-4">
      <Select
        label="Direction"
        value={dir}
        onChange={setDir}
        options={DIRECTIONS('Text → Morse', 'Morse → text')}
      />
      <Field
        label={dir === 'encode' ? 'Text' : 'Morse code'}
        value={text}
        onChange={setText}
        rows={5}
        help={
          dir === 'decode'
            ? 'Use . and - with a space between letters and / between words.'
            : undefined
        }
      />
      <Failure r={r} />
      {r?.ok && (
        <>
          <Warnings
            list={
              r.value.unsupported.length
                ? [
                    `Left out because Morse has no code for them: ${r.value.unsupported.map((c) => `"${c}"`).join(' ')}.`,
                  ]
                : []
            }
          />
          <Output label="Result" value={r.value.morse} filename="morse.txt" rows={5} />
        </>
      )}
      <details className="rounded border border-slate-300 bg-white p-3">
        <summary className="cursor-pointer font-medium">Supported characters and codes</summary>
        <p className="mt-2 font-mono text-sm break-words" data-testid="morse-table">
          {Object.entries(MORSE)
            .map(([c, m]) => `${c} ${m}`)
            .join('   ')}
        </p>
      </details>
      <Note>
        International Morse code as listed in ITU-R M.1677-1: the letters A to Z (accents are not
        converted), digits, and . , : ? &apos; - / ( ) &quot; @ =. Other characters, including &amp;
        ! $ + _ and non-Latin letters, are reported and left out. The standard gives ( and ) the
        same code, so decoding returns (. Upper and lower case are not distinguished. Letters are
        separated by one space and words by /.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ Caesar / ROT13

export function CaesarCipher() {
  const [text, setText] = useState('')
  const [shift, setShift] = useState('13')
  const [dir, setDir] = useState<Direction>('encode')
  const [all, setAll] = useState(false)
  const n = shift.trim() === '' ? NaN : Number(shift)
  const r = useMemo(
    () =>
      text === ''
        ? null
        : attempt(() => {
            if (!Number.isInteger(n)) throw new Error()
            return caesar(text, dir === 'encode' ? n : -n)
          }),
    [text, n, dir],
  )
  const shiftErr = !Number.isInteger(n)
  const brute = useMemo(() => (all && text !== '' ? bruteForce(text) : []), [all, text])
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <Select
          label="Direction"
          value={dir}
          onChange={setDir}
          options={DIRECTIONS('Encode (shift forward)', 'Decode (shift back)')}
        />
        <div>
          <label htmlFor="shift" className="block font-medium">
            Shift (any whole number)
          </label>
          <input
            id="shift"
            className={`${inputCls} mt-1 w-28`}
            value={shift}
            inputMode="numeric"
            aria-invalid={shiftErr}
            onChange={(e) => setShift(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="min-h-11 rounded-md border border-slate-500 bg-white px-4 text-sm font-medium hover:bg-slate-100"
          onClick={() => setShift('13')}
        >
          Use ROT13
        </button>
      </div>
      {shiftErr && <ErrorBox message="The shift must be a whole number, for example 3 or 13." />}
      <Field label="Text" value={text} onChange={setText} rows={6} />
      {r?.ok && <Output label="Result" value={r.value} filename="cipher.txt" rows={6} />}
      <Check
        label="Show all 25 shifts (to read a message with an unknown shift)"
        checked={all}
        onChange={setAll}
      />
      {brute.length > 0 && (
        <table className="w-full text-left text-sm" aria-label="All shifts">
          <thead>
            <tr className="border-b border-slate-400">
              <th scope="col" className="py-1 pr-3">
                Shift
              </th>
              <th scope="col">Text</th>
            </tr>
          </thead>
          <tbody>
            {brute.map((b) => (
              <tr key={b.shift} className="border-b border-slate-200 align-top">
                <th scope="row" className="py-1 pr-3 font-normal">
                  {b.shift}
                </th>
                <td className="font-mono break-all">{b.text.slice(0, 200)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
      <Note>
        Shifts the 26 letters A to Z (and a to z); everything else, including accented letters,
        digits and punctuation, stays as it is. This is a puzzle cipher, not encryption: anyone can
        break it in seconds. Do not use it to protect anything. ROT13 is a shift of 13 and is its
        own reverse.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ Roman numerals

export function RomanNumerals() {
  const [text, setText] = useState('')
  const r = useMemo(() => (text.trim() === '' ? null : attempt(() => romanAuto(text))), [text])
  const id = useId()
  return (
    <div className="space-y-4">
      <div>
        <label htmlFor={id} className="block font-medium">
          A number (1 to 3999) or a Roman numeral
        </label>
        <input
          id={id}
          className={`${inputCls} mt-1 w-full max-w-sm font-mono`}
          value={text}
          onChange={(e) => setText(e.target.value)}
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck={false}
          placeholder="1994 or MCMXCIV"
        />
      </div>
      <Failure r={r} />
      {r?.ok && (
        <p role="status" className="text-xl font-medium" data-testid="roman-result">
          {r.value.kind === 'to-roman' ? 'Roman numeral: ' : 'Number: '}
          <span className="font-mono">{r.value.value}</span>
        </p>
      )}
      <Note>
        Digits become a Roman numeral and Roman numerals become digits; the direction is detected.
        Only the standard form is accepted (4 is IV, not IIII; 90 is XC, not LXXXX), upper or lower
        case. The range is 1 to 3999 because the usual letters cannot write larger numbers; there is
        no zero.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ number to words

export function NumberToWords() {
  const [text, setText] = useState('')
  const [style, setStyle] = useState<WordStyle>('american')
  const r = useMemo(
    () =>
      text.trim() === ''
        ? null
        : attempt(() => {
            const n = parseWholeNumber(text)
            return {
              cardinal: numberToWords(n, style),
              ordinal: numberToOrdinalWords(n, style),
              digits: ordinalSuffix(n),
            }
          }),
    [text, style],
  )
  const id = useId()
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <div>
          <label htmlFor={id} className="block font-medium">
            Whole number
          </label>
          <input
            id={id}
            className={`${inputCls} mt-1 w-72 max-w-full font-mono`}
            value={text}
            inputMode="numeric"
            onChange={(e) => setText(e.target.value)}
            placeholder="1234567"
          />
        </div>
        <Select
          label="Style"
          value={style}
          onChange={setStyle}
          options={[
            ['american', 'American (no "and")'],
            ['british', 'British ("and" after hundreds)'],
          ]}
        />
      </div>
      <Failure r={r} />
      {r?.ok && (
        <dl className="space-y-2" data-testid="words-result">
          <div>
            <dt className="text-sm text-slate-700">In words</dt>
            <dd className="text-lg font-medium break-words" data-testid="words-cardinal">
              {r.value.cardinal}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-slate-700">As an ordinal</dt>
            <dd className="text-lg font-medium break-words" data-testid="words-ordinal">
              {r.value.ordinal} ({r.value.digits})
            </dd>
          </div>
        </dl>
      )}
      <Note>
        English only. Whole numbers up to 24 digits, positive or negative (the largest is 999
        sextillion and so on; short scale, so a billion is 10^9). Commas and spaces in the number
        are ignored. Decimals, fractions and currency wording are not supported.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ slug

export function SlugGenerator() {
  const [text, setText] = useState('')
  const [separator, setSeparator] = useState<SlugOptions['separator']>('-')
  const [charset, setCharset] = useState<SlugOptions['charset']>('ascii')
  const [max, setMax] = useState('0')
  const maxLength = /^\d+$/.test(max) ? Number(max) : NaN
  const r = useMemo(
    () =>
      text.trim() === '' || Number.isNaN(maxLength)
        ? null
        : attempt(() => slugifyLines(text, { separator, charset, maxLength })),
    [text, separator, charset, maxLength],
  )
  return (
    <div className="space-y-4">
      <Field
        label="Title or text (one slug per line)"
        value={text}
        onChange={setText}
        rows={5}
        placeholder="Crème Brûlée: 5 Tips & Tricks"
      />
      <div className="flex flex-wrap items-end gap-4">
        <Select
          label="Separator"
          value={separator}
          onChange={setSeparator}
          options={[
            ['-', 'Hyphen (-)'],
            ['_', 'Underscore (_)'],
            ['', 'None'],
          ]}
        />
        <Select
          label="Characters"
          value={charset}
          onChange={setCharset}
          options={[
            ['ascii', 'Latin letters and digits only (é becomes e)'],
            ['unicode', 'Keep letters of any script'],
          ]}
        />
        <div>
          <label htmlFor="slug-max" className="block font-medium">
            Longest slug (0 = no limit)
          </label>
          <input
            id="slug-max"
            className={`${inputCls} mt-1 w-28`}
            value={max}
            inputMode="numeric"
            onChange={(e) => setMax(e.target.value)}
          />
        </div>
      </div>
      {Number.isNaN(maxLength) && (
        <ErrorBox message="The length limit must be a whole number, 0 or more." />
      )}
      <Failure r={r} />
      {r?.ok && (
        <>
          {r.value.empty > 0 && (
            <Warnings
              list={[
                `${r.value.empty} line${r.value.empty === 1 ? '' : 's'} had nothing left to make a slug from.`,
              ]}
            />
          )}
          <Output label="Slug" value={r.value.out} filename="slugs.txt" rows={5} />
        </>
      )}
      <Note>
        Rules, in order: lower-case; apostrophes are deleted; &amp; becomes &quot;and&quot;; in the
        Latin mode accents are removed (é to e) and ß æ œ ø đ ð þ ł are spelled out; every other run
        of characters becomes one separator; separators at the ends are trimmed. A length limit cuts
        at a separator when it can. Characters from other scripts disappear in the Latin mode;
        choose &quot;Keep letters of any script&quot; for those.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ escape / unescape

const ESCAPE_LABELS: [EscapeKind, string][] = [
  ['json', 'JSON string'],
  ['js', 'JavaScript string'],
  ['csv', 'CSV field'],
  ['sql', 'SQL text literal (formatting only)'],
]

export function StringEscape() {
  const [kind, setKind] = useState<EscapeKind>('json')
  const [dir, setDir] = useState<Direction>('encode')
  const [text, setText] = useState('')
  const [ascii, setAscii] = useState(false)
  const [quote, setQuote] = useState<"'" | '"' | '`'>("'")
  const [delimiter, setDelimiter] = useState<',' | ';' | '\t'>(',')
  const r = useMemo(
    () =>
      text === ''
        ? null
        : attempt(() =>
            dir === 'encode'
              ? escapeText(kind, text, { ascii, quote, delimiter })
              : unescapeText(kind, text),
          ),
    [text, kind, dir, ascii, quote, delimiter],
  )
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-4">
        <Select label="Kind" value={kind} onChange={setKind} options={ESCAPE_LABELS} />
        <Select
          label="Direction"
          value={dir}
          onChange={setDir}
          options={DIRECTIONS('Escape', 'Unescape')}
        />
        {dir === 'encode' && kind === 'js' && (
          <Select
            label="Quote around the string"
            value={quote}
            onChange={setQuote}
            options={[
              ["'", "Single quote '"],
              ['"', 'Double quote "'],
              ['`', 'Backtick `'],
            ]}
          />
        )}
        {dir === 'encode' && kind === 'csv' && (
          <Select
            label="Delimiter"
            value={delimiter}
            onChange={setDelimiter}
            options={[
              [',', 'Comma'],
              [';', 'Semicolon'],
              ['\t', 'Tab'],
            ]}
          />
        )}
      </div>
      {dir === 'encode' && (kind === 'json' || kind === 'js') && (
        <Check label="Write non-ASCII characters as \\uXXXX" checked={ascii} onChange={setAscii} />
      )}
      <Field
        label={dir === 'encode' ? 'Text' : 'Escaped text'}
        value={text}
        onChange={setText}
        rows={6}
      />
      <Failure r={r} />
      {r?.ok && <Output label="Result" value={r.value} filename="escaped.txt" rows={6} />}
      {kind === 'sql' && (
        <p
          role="note"
          className="rounded border border-amber-600 bg-amber-50 p-3 text-sm text-amber-950"
        >
          This is formatting only, not a security feature. Doubling single quotes is not enough to
          make text safe to put into a query: backslash rules differ between databases. Use
          parameterised queries (prepared statements) in real code.
        </p>
      )}
      <Note>
        JSON and JavaScript results go between the quotes, and the result does not include them.
        JSON follows RFC 8259; JavaScript escapes are the ones the language reads (\n \t \xHH \uHHHH
        and so on). CSV follows RFC 4180: a field is quoted only when it contains the delimiter, a
        quote or a line break, and quotes are doubled. Runs in your browser.
      </Note>
    </div>
  )
}

// ------------------------------------------------------------------ lorem ipsum

export function LoremIpsum() {
  const [unit, setUnit] = useState<LoremUnit>('paragraphs')
  const [count, setCount] = useState('3')
  const [seed, setSeed] = useState('1')
  const [classic, setClassic] = useState(true)
  const n = /^\d+$/.test(count.trim()) ? Number(count) : NaN
  const s = /^\d+$/.test(seed.trim()) ? Number(seed) : NaN
  const r = useMemo(
    () => attempt(() => lorem({ unit, count: n, seed: s, classicStart: classic })),
    [unit, n, s, classic],
  )
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-4">
        <Select
          label="Unit"
          value={unit}
          onChange={setUnit}
          options={[
            ['paragraphs', 'Paragraphs'],
            ['sentences', 'Sentences'],
            ['words', 'Words'],
          ]}
        />
        <div>
          <label htmlFor="lorem-count" className="block font-medium">
            How many (1 to {LOREM_MAX[unit].toLocaleString('en-US')})
          </label>
          <input
            id="lorem-count"
            className={`${inputCls} mt-1 w-28`}
            value={count}
            inputMode="numeric"
            onChange={(e) => setCount(e.target.value)}
          />
        </div>
        <div>
          <label htmlFor="lorem-seed" className="block font-medium">
            Seed (same seed, same text)
          </label>
          <input
            id="lorem-seed"
            className={`${inputCls} mt-1 w-40 font-mono`}
            value={seed}
            inputMode="numeric"
            onChange={(e) => setSeed(e.target.value)}
          />
        </div>
        <button
          type="button"
          className="min-h-11 rounded-md border border-slate-500 bg-white px-4 text-sm font-medium hover:bg-slate-100"
          onClick={() => setSeed(String(Math.floor(Math.random() * 4294967296)))}
        >
          New random seed
        </button>
      </div>
      <Check
        label="Start with “Lorem ipsum dolor sit amet…”"
        checked={classic}
        onChange={setClassic}
      />
      <Failure r={r} />
      {r.ok && (
        <>
          <Valid>Generated with seed {s}.</Valid>
          <Output label="Placeholder text" value={r.value} filename="lorem-ipsum.txt" rows={10} />
        </>
      )}
      <Note>
        Placeholder text made from the traditional Latin word list; it means nothing. It is
        generated in your browser from the seed, so the same settings always give the same text,
        which helps when you need repeatable mock-ups.
      </Note>
    </div>
  )
}
