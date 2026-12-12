import { useMemo, useState } from 'react'
import {
  addAffix,
  dedupeLines,
  joinLines,
  joinWith,
  numberLines,
  removeEmptyLines,
  reverseLines,
  shuffleLines,
  sortLines,
  splitBy,
  splitLines,
  trimLines,
  type SortMode,
} from '../../lib/text/lines'
import { btnSecondary, inputCls } from '../shared'
import { Check, Field, Output, Select } from '../dev/parts'

type Op =
  | 'sort'
  | 'reverse'
  | 'shuffle'
  | 'dedupe'
  | 'empty'
  | 'trim'
  | 'affix'
  | 'number'
  | 'join'
  | 'split'

const OPS: [Op, string][] = [
  ['sort', 'Sort'],
  ['reverse', 'Reverse order'],
  ['shuffle', 'Shuffle (random)'],
  ['dedupe', 'Remove duplicate lines'],
  ['empty', 'Remove empty lines'],
  ['trim', 'Trim spaces'],
  ['affix', 'Add prefix / suffix'],
  ['number', 'Number the lines'],
  ['join', 'Join lines into one'],
  ['split', 'Split text into lines'],
]

export default function LineTools() {
  const [text, setText] = useState('')
  const [op, setOp] = useState<Op>('sort')
  const [mode, setMode] = useState<SortMode>('alpha')
  const [desc, setDesc] = useState(false)
  const [ignoreCase, setIgnoreCase] = useState(false)
  const [codeUnits, setCodeUnits] = useState(false)
  const [trim, setTrim] = useState(false)
  const [keepLast, setKeepLast] = useState(false)
  const [prefix, setPrefix] = useState('')
  const [suffix, setSuffix] = useState('')
  const [delimiter, setDelimiter] = useState(', ')
  const [start, setStart] = useState(1)
  const [seed, setSeed] = useState(0)

  const { output, note } = useMemo(() => {
    void seed // changing the seed reshuffles
    const lines = splitLines(text)
    switch (op) {
      case 'sort':
        return {
          output: joinLines(sortLines(lines, { mode, descending: desc, ignoreCase, codeUnits })),
          note: '',
        }
      case 'reverse':
        return { output: joinLines(reverseLines(lines)), note: '' }
      case 'shuffle':
        return { output: joinLines(shuffleLines(lines)), note: '' }
      case 'dedupe': {
        const r = dedupeLines(lines, { ignoreCase, trim, keep: keepLast ? 'last' : 'first' })
        return {
          output: joinLines(r.lines),
          note: `${r.removed} duplicate ${r.removed === 1 ? 'line' : 'lines'} removed; ${r.lines.length} kept.`,
        }
      }
      case 'empty': {
        const kept = removeEmptyLines(lines)
        return {
          output: joinLines(kept),
          note: `${lines.length - kept.length} empty lines removed.`,
        }
      }
      case 'trim':
        return { output: joinLines(trimLines(lines)), note: '' }
      case 'affix':
        return { output: joinLines(addAffix(lines, prefix, suffix)), note: '' }
      case 'number':
        return {
          output: joinLines(numberLines(lines, Number.isFinite(start) ? start : 1)),
          note: '',
        }
      case 'join':
        return { output: joinWith(lines, delimiter), note: '' }
      case 'split':
        return { output: joinLines(splitBy(text, delimiter)), note: '' }
    }
  }, [
    text,
    op,
    mode,
    desc,
    ignoreCase,
    codeUnits,
    trim,
    keepLast,
    prefix,
    suffix,
    delimiter,
    start,
    seed,
  ])

  const lineCount = splitLines(text).length
  return (
    <div className="space-y-4">
      <Field
        label="Text (one item per line)"
        value={text}
        onChange={setText}
        rows={10}
        onFile
        accept=".txt,.csv,text/plain"
      />
      <div className="flex flex-wrap items-end gap-6">
        <Select<Op> label="Action" value={op} onChange={setOp} options={OPS} />
        {op === 'sort' && (
          <>
            <Select<SortMode>
              label="Sort by"
              value={mode}
              onChange={setMode}
              options={[
                ['alpha', 'Alphabetical'],
                ['natural', 'Natural (file2 before file10)'],
                ['numeric', 'Number at line start'],
                ['length', 'Line length'],
              ]}
            />
            <Check label="Descending" checked={desc} onChange={setDesc} />
          </>
        )}
        {op === 'sort' && mode === 'alpha' && (
          <Check
            label="Compare raw characters (like LC_ALL=C sort)"
            checked={codeUnits}
            onChange={setCodeUnits}
          />
        )}
        {(op === 'sort' || op === 'dedupe') && (
          <Check label="Ignore upper/lower case" checked={ignoreCase} onChange={setIgnoreCase} />
        )}
        {op === 'dedupe' && (
          <>
            <Check label="Ignore spaces at both ends" checked={trim} onChange={setTrim} />
            <Check label="Keep the last occurrence" checked={keepLast} onChange={setKeepLast} />
          </>
        )}
        {op === 'shuffle' && (
          <button type="button" className={btnSecondary} onClick={() => setSeed((s) => s + 1)}>
            Shuffle again
          </button>
        )}
        {op === 'affix' && (
          <>
            <TextInput label="Prefix" value={prefix} onChange={setPrefix} />
            <TextInput label="Suffix" value={suffix} onChange={setSuffix} />
          </>
        )}
        {(op === 'join' || op === 'split') && (
          <TextInput label="Delimiter" value={delimiter} onChange={setDelimiter} />
        )}
        {op === 'number' && (
          <div>
            <label htmlFor="start" className="block font-medium">
              Start at
            </label>
            <input
              id="start"
              type="number"
              className={`${inputCls} mt-1 w-28`}
              value={start}
              onChange={(e) => setStart(Number(e.target.value))}
            />
          </div>
        )}
      </div>
      <p role="status" className="text-sm text-slate-700">
        {lineCount} {lineCount === 1 ? 'line' : 'lines'} in. {note}
      </p>
      <Output label="Result" value={output} filename="lines.txt" rows={10} />
      <p className="text-sm text-slate-700">
        Alphabetical sorting uses your browser's language rules unless raw-character comparison is
        chosen. Number sorting reads the number at the start of each line; lines without one go
        last. Duplicates are compared after Unicode normalisation (NFC).
      </p>
    </div>
  )
}

function TextInput(props: { label: string; value: string; onChange: (v: string) => void }) {
  const id = `ti-${props.label}`
  return (
    <div>
      <label htmlFor={id} className="block font-medium">
        {props.label}
      </label>
      <input
        id={id}
        className={`${inputCls} mt-1 w-40 font-mono`}
        value={props.value}
        spellCheck={false}
        onChange={(e) => props.onChange(e.target.value)}
      />
    </div>
  )
}
