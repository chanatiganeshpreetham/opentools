// @vitest-environment node
import { readFileSync } from 'node:fs'
import { runDataJob } from './jobs'
import { readWorkbook } from './xlsxRead'
import { sheetToCsv } from './table'

const enc = (s: string) => new TextEncoder().encode(s)
const dec = (b: Uint8Array) => new TextDecoder().decode(b)
const opts = {
  columns: [] as number[],
  caseInsensitive: false,
  trim: false,
  normalizeUnicode: false,
  keep: 'first' as const,
  hasHeader: true,
}

describe('dedupe jobs', () => {
  it('CSV in, CSV out: duplicates dropped, delimiter kept, report names the removed rows', async () => {
    const src = { kind: 'csv' as const, bytes: enc('id;name\n1;Ann\n2;Bob\n1;Ann\n3;"C; D"\n') }
    const open = await runDataJob({ op: 'table-open', source: src })
    expect(open).toMatchObject({ ok: true, firstRow: ['id', 'name'], rowCount: 5 })
    const r = await runDataJob({
      op: 'dedupe',
      source: src,
      options: opts,
      output: 'same',
      baseName: 'in',
    })
    if (!r.ok || !r.file) throw new Error('failed')
    expect(dec(r.file.bytes)).toBe('id;name\r\n1;Ann\r\n2;Bob\r\n3;"C; D"')
    expect(r.file.name).toBe('in-deduplicated.csv')
    expect(r.summary).toBe('1 duplicate row removed; 3 rows kept.')
    expect(r.notes[0]).toBe('Removed input rows: 4.')
  })
  it('XLSX in, XLSX out keeps types and untouched values; CSV output option', async () => {
    const bytes = new Uint8Array(
      readFileSync(new URL('./fixtures/adversarial.xlsx', import.meta.url)),
    )
    const src = { kind: 'xlsx' as const, bytes, sheet: 'Data' }
    const r = await runDataJob({
      op: 'dedupe',
      source: src,
      options: { ...opts, hasHeader: true, columns: [4] },
      output: 'same',
      baseName: 'adv',
    })
    if (!r.ok || !r.file) throw new Error('failed')
    const back = (await readWorkbook(r.file.bytes)).sheets[0]!
    expect(back.name).toBe('Data')
    // flag column has values true/false/empty: only the first row of each distinct value is kept
    expect(back.rows.map((x) => x[0])).toEqual(['id', '1', '2', '4'])
    expect(back.rows[1]![3]).toBeInstanceOf(Date)
    expect(back.rows[3]![1]).toBe('=SUM(A1)')
    const csv = await runDataJob({
      op: 'dedupe',
      source: src,
      options: opts,
      output: 'csv',
      baseName: 'adv',
    })
    if (!csv.ok || !csv.file) throw new Error('failed')
    expect(csv.file.name).toBe('adv-deduplicated.csv')
    const all = sheetToCsv((await readWorkbook(bytes)).sheets[0]!, {
      delimiter: ',',
      bom: false,
      protectFormulas: false,
    })
    const lines = all.split('\r\n')
    const blank = lines.lastIndexOf(',,,,,')
    expect(blank).toBeGreaterThan(lines.indexOf(',,,,,')) // two blank rows in the fixture
    lines.splice(blank, 1) // the second blank row is an exact duplicate and is removed
    expect(dec(csv.file.bytes)).toBe(lines.join('\r\n'))
  })
  it('no duplicates says so; bad inputs give messages, not exceptions', async () => {
    const ok = await runDataJob({
      op: 'dedupe',
      source: { kind: 'csv', bytes: enc('a\nb') },
      options: opts,
      output: 'same',
      baseName: 'x',
    })
    expect(ok).toMatchObject({
      ok: true,
      notes: ['No duplicates were found, so the file is unchanged.'],
    })
    expect(
      await runDataJob({ op: 'table-open', source: { kind: 'csv', bytes: enc('') } }),
    ).toMatchObject({ ok: false, message: 'The file is empty.' })
    expect(
      await runDataJob({ op: 'table-open', source: { kind: 'xlsx', bytes: enc('nope') } }),
    ).toMatchObject({ ok: false })
    const bad = await runDataJob({
      op: 'dedupe',
      source: { kind: 'csv', bytes: enc('a\nb') },
      options: { ...opts, columns: [5] },
      output: 'same',
      baseName: 'x',
    })
    expect(bad).toMatchObject({ ok: false })
  })
})
