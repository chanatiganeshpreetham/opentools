// @vitest-environment node
import { unzipSync, zipSync } from 'fflate'
import { readFileSync } from 'node:fs'
import { DevError } from '../dev/errors'
import { stringifyCsv } from '../dev/csv'
import { csvToWorkbook, isSafeNumber, workbookToCsvFiles } from './convert'
import { decodeText } from './encoding'
import { DEFAULT_LIMITS } from './limits'
import { cellText, dateText, sheetToCsv, type Workbook } from './table'
import { readWorkbook } from './xlsxRead'
import { sheetName, writeWorkbook } from './xlsxWrite'
import { guardZip, zipEntryCount } from './zipGuard'

const fx = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url))
const asU8 = (b: Buffer) => new Uint8Array(b)
const CSV = { delimiter: ',' as const, bom: false, protectFormulas: false }
const fail = async (p: Promise<unknown>): Promise<string> => {
  try {
    await p
  } catch (e) {
    if (e instanceof DevError) return e.message
    throw e
  }
  throw new Error('expected failure')
}

describe('XLSX -> CSV against fixtures written by an independent writer (openpyxl)', () => {
  it('every sheet equals the expected CSV byte for byte (strings, dates, 1900 leap bug, cached formula, hidden/merged/empty rows)', async () => {
    const wb = await readWorkbook(asU8(fx('adversarial.xlsx')))
    expect(wb.sheets.map((s) => s.name)).toEqual(['Data', 'Hidden', 'Proto', 'Second sheet'])
    for (const s of wb.sheets) {
      const expected = fx(`adversarial.${s.name}.csv`).toString('utf8')
      expect(sheetToCsv(s, CSV), s.name).toBe(expected)
    }
  })
  it('numbers keep exactly the text the file stores, including limits that come from the file itself', async () => {
    // openpyxl wrote these as doubles: 2**53+1 is stored as 9007199254740992 (the file already lost the last digit),
    // negative zero is stored as -0, large values in e-notation. We write the stored text; we neither add nor remove digits.
    const wb = await readWorkbook(asU8(fx('bignumbers.xlsx')))
    expect(sheetToCsv(wb.sheets[0]!, CSV)).toBe(
      '9007199254740992,-0,1.234567890123457e+19,1e+21,x,0.3,1e+20',
    )
  })
  it('1904 date system gives the same calendar dates as were written', async () => {
    const wb = await readWorkbook(asU8(fx('date1904.xlsx')))
    expect(sheetToCsv(wb.sheets[0]!, CSV)).toBe(fx('date1904.Mac.csv').toString('utf8'))
  })
  it('key facts called out explicitly', async () => {
    const [data] = (await readWorkbook(asU8(fx('adversarial.xlsx')))).sheets
    const rows = data!.rows
    expect(rows[3]![0]).toBe('007') // leading-zero text kept
    expect(rows[6]![0]).toBe('1234567890123456789') // 19-digit text kept
    expect(rows[4]![1]).toBe('=SUM(A1)') // formula-looking text is text
    expect(rows[1]![5]).toBe('3') // cached formula value, not recalculated
    expect(rows[3]![3]).toBeInstanceOf(Date)
    expect(dateText(rows[3]![3] as Date)).toBe('1900-03-01')
  })
  it('output options: BOM, semicolon, tab, formula protection', async () => {
    const wb = await readWorkbook(asU8(fx('adversarial.xlsx')))
    const sheet = wb.sheets[0]!
    expect(sheetToCsv(sheet, { ...CSV, bom: true }).charCodeAt(0)).toBe(0xfeff)
    expect(sheetToCsv(sheet, { ...CSV, delimiter: ';' }).split('\r\n')[0]).toBe(
      'id;text;amount;date;flag;',
    )
    expect(sheetToCsv(sheet, { ...CSV, delimiter: '\t' }).split('\r\n')[0]).toBe(
      'id\ttext\tamount\tdate\tflag\t',
    )
    expect(sheetToCsv(sheet, CSV)).toContain(',=SUM(A1),')
    expect(sheetToCsv(sheet, { ...CSV, protectFormulas: true })).toContain(",'=SUM(A1),")
    expect(sheetToCsv(sheet, { ...CSV, protectFormulas: true })).toContain(",'-0.5,") // a negative number is also protected
  })
})

describe('cell text rules', () => {
  it('dates: midnight is date-only, otherwise date and time (UTC, no zone shifts)', () => {
    expect(dateText(new Date(Date.UTC(2024, 2, 10)))).toBe('2024-03-10')
    expect(dateText(new Date(Date.UTC(2024, 2, 10, 14, 30, 5)))).toBe('2024-03-10 14:30:05')
    expect(dateText(new Date(Date.UTC(2024, 2, 10, 0, 0, 0, 250)))).toBe('2024-03-10 00:00:00.250')
    expect(dateText(new Date(NaN))).toBe('')
  })
  it('booleans, null, numbers and line-break normalisation', () => {
    expect(cellText(true)).toBe('TRUE')
    expect(cellText(null)).toBe('')
    expect(cellText(12.5)).toBe('12.5')
    expect(cellText('a\r\nb\rc')).toBe('a\nb\nc')
  })
})

describe('CSV -> XLSX', () => {
  const adversarial = [
    'id,text,amount',
    '007,"comma, ""quote"" and\nnewline",0.1',
    '1234567890123456789,=SUM(A1),1.50',
    '+5,@cmd,-0',
    '1e3,"  padded  ",12345678901234567',
    '5,日本語 😀,-7.25',
    '"",__proto__,constructor',
  ].join('\r\n')

  it('text mode: every cell is stored as a string, read back identical (independent reader)', async () => {
    const r = csvToWorkbook([{ name: 'in.csv', text: adversarial }], {
      numbers: 'text',
      delimiter: ',',
    })
    expect(r.numericCells).toBe(0)
    const out = await writeWorkbook(r.workbook)
    const back = await readWorkbook(out.bytes)
    expect(sheetToCsv(back.sheets[0]!, CSV)).toBe(
      stringifyCsv(
        r.workbook.sheets[0]!.rows.map((row) => row.map((c) => cellText(c))),
        { eol: '\r\n' },
      ),
    )
  })
  it('auto mode: only numbers that print back unchanged become numbers; the rest stay text', async () => {
    const r = csvToWorkbook([{ name: 'in.csv', text: adversarial }], {
      numbers: 'auto',
      delimiter: ',',
    })
    const rows = r.workbook.sheets[0]!.rows
    expect(rows[1]).toEqual(['007', 'comma, "quote" and\nnewline', 0.1])
    expect(rows[2]).toEqual(['1234567890123456789', '=SUM(A1)', '1.50'])
    expect(rows[3]).toEqual(['+5', '@cmd', '-0'])
    expect(rows[4]).toEqual(['1e3', '  padded  ', '12345678901234567'])
    expect(rows[5]).toEqual([5, '日本語 😀', -7.25])
    const back = (await readWorkbook((await writeWorkbook(r.workbook)).bytes)).sheets[0]!.rows
    // numbers come back as their stored text; text cells come back unchanged
    expect(back[1]![2]).toBe('0.1')
    expect(back[5]![0]).toBe('5')
    expect(back[5]![2]).toBe('-7.25')
    expect(back[2]![0]).toBe('1234567890123456789')
    expect(back[3]![0]).toBe('+5')
  })
  it('a text cell that looks like a formula is stored as a string, not a formula (checked in the XML)', async () => {
    const r = csvToWorkbook([{ name: 'f.csv', text: 'a\n=SUM(A1)\n+1+1\n@SUM(1)\n-2+3' }], {
      numbers: 'auto',
      delimiter: ',',
    })
    const { bytes } = await writeWorkbook(r.workbook)
    const files = unzipSync(bytes)
    const sheetXml = new TextDecoder().decode(files['xl/worksheets/sheet1.xml'])
    expect(sheetXml).not.toContain('<f>')
    expect(sheetXml).not.toContain('<f ')
    const back = await readWorkbook(bytes)
    expect(back.sheets[0]!.rows.map((x) => x[0])).toEqual([
      'a',
      '=SUM(A1)',
      '+1+1',
      '@SUM(1)',
      '-2+3',
    ])
  })
  it('detects delimiters and reports them; ragged rows are padded; blank lines are skipped', () => {
    const r = csvToWorkbook([{ name: 'semi.csv', text: 'a;b;c\n1;2\n\n3;4;5' }], {
      numbers: 'text',
      delimiter: 'auto',
    })
    expect(r.notes[0]).toContain('semi.csv: delimiter detected as ";"')
    expect(r.workbook.sheets[0]!.rows).toEqual([
      ['a', 'b', 'c'],
      ['1', '2'],
      ['3', '4', '5'],
    ])
    const t = csvToWorkbook([{ name: 't.tsv', text: 'a\tb\n1\t2' }], {
      numbers: 'text',
      delimiter: 'auto',
    })
    expect(t.notes[0]).toContain('tab')
  })
  it('multiple CSVs become sheets named after the files, made valid and unique', () => {
    const r = csvToWorkbook(
      [
        { name: 'a.csv', text: 'x' },
        { name: 'A.CSV', text: 'x' },
        { name: 'sales: Q1/Q2 [final]?.csv', text: 'x' },
        { name: 'a-very-long-sheet-name-that-exceeds-thirty-one-characters.csv', text: 'x' },
        { name: 'History.csv', text: 'x' },
      ],
      { numbers: 'text', delimiter: ',' },
    )
    const used = new Set<string>()
    const names = r.workbook.sheets.map((s) => sheetName(s.name, used))
    expect(names).toEqual([
      'a',
      'A-2',
      'sales_ Q1_Q2 _final__',
      'a-very-long-sheet-name-that-exc',
      'History-2',
    ])
    for (const n of names) expect(n.length).toBeLessThanOrEqual(31)
  })
  it('reads sheet names back from a written workbook', async () => {
    const r = csvToWorkbook(
      [
        { name: 'one.csv', text: 'a' },
        { name: 'two.csv', text: 'b' },
      ],
      { numbers: 'text', delimiter: ',' },
    )
    const back = await readWorkbook((await writeWorkbook(r.workbook)).bytes)
    expect(back.sheets.map((s) => s.name)).toEqual(['one', 'two'])
  })
  it('text equal to an Object.prototype member name is kept (write-excel-file 4.1.1 drops it and corrupts the file; we work around it)', async () => {
    const names = Object.getOwnPropertyNames(Object.prototype)
    const wb: Workbook = {
      sheets: [{ name: 's', rows: [names, ['normal', ...names.map((n) => n + ' ')]] }],
    }
    const back = await readWorkbook((await writeWorkbook(wb)).bytes)
    expect(back.sheets[0]!.rows[0]!.slice(0, names.length)).toEqual(names)
    expect(back.sheets[0]!.rows[1]!.slice(1)).toEqual(names.map((n) => n + ' '))
    // the original library really does fail on this input (guards the workaround's reason to exist)
    const { default: raw } = await import('write-excel-file/universal')
    const blob = await raw([
      [
        { value: '__proto__', type: String },
        { value: 'b', type: String },
      ],
    ]).toBlob()
    const unpacked = unzipSync(new Uint8Array(await blob.arrayBuffer()))
    expect(new TextDecoder().decode(unpacked['xl/sharedStrings.xml'])).not.toContain('__proto__')
  })
  it('removes control characters Excel cannot store, and says how many cells it changed', async () => {
    const wb: Workbook = {
      sheets: [{ name: 's', rows: [['ok', 'a\u0001b', 'c\u0000', 'tab\tkept']] }],
    }
    const { bytes, cleanedCells } = await writeWorkbook(wb)
    expect(cleanedCells).toBe(2)
    const back = await readWorkbook(bytes)
    expect(back.sheets[0]!.rows[0]).toEqual(['ok', 'ab', 'c', 'tab\tkept'])
  })
  it("refuses cells over Excel's 32,767-character limit instead of truncating", async () => {
    const msg = await fail(writeWorkbook({ sheets: [{ name: 's', rows: [['x'.repeat(32_768)]] }] }))
    expect(msg).toContain('32,767')
    await writeWorkbook({ sheets: [{ name: 's', rows: [['x'.repeat(32_767)]] }] })
  })
  it('empty input and limits', async () => {
    expect(() => csvToWorkbook([], { numbers: 'text', delimiter: ',' })).toThrow(DevError)
    expect(() =>
      csvToWorkbook([{ name: 'e.csv', text: '' }], { numbers: 'text', delimiter: ',' }),
    ).toThrow('no rows')
    const small = { ...DEFAULT_LIMITS, maxRows: 3, maxCols: 2 }
    expect(() =>
      csvToWorkbook(
        [{ name: 'r.csv', text: 'a\nb\nc\nd' }],
        { numbers: 'text', delimiter: ',' },
        small,
      ),
    ).toThrow('rows')
    expect(() =>
      csvToWorkbook([{ name: 'c.csv', text: 'a,b,c' }], { numbers: 'text', delimiter: ',' }, small),
    ).toThrow('3 columns')
    expect(await fail(writeWorkbook({ sheets: [] }))).toContain('nothing')
  })
  it('stores booleans, numbers and dates as such when written from a workbook model', async () => {
    const wb: Workbook = {
      sheets: [{ name: 's', rows: [[true, 3.5, new Date(Date.UTC(2024, 2, 10, 14, 30)), 'x']] }],
    }
    const back = (await readWorkbook((await writeWorkbook(wb)).bytes)).sheets[0]!.rows[0]!
    expect(back[0]).toBe(true)
    expect(back[1]).toBe('3.5')
    expect(back[2]).toBeInstanceOf(Date)
    expect(dateText(back[2] as Date)).toBe('2024-03-10 14:30:00')
  })
  it('property: 300 seeded random CSV tables survive CSV -> XLSX (text) -> CSV unchanged', async () => {
    let seed = 99
    const rnd = () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff
    const alphabet = ['a', 'B', '0', '7', ' ', ',', '"', '\n', '=', '-', '日', '😀', 'é', '.', ';']
    for (let t = 0; t < 300; t++) {
      const cols = 1 + Math.floor(rnd() * 5)
      const rows = Array.from({ length: 1 + Math.floor(rnd() * 6) }, () =>
        Array.from({ length: cols }, () =>
          Array.from(
            { length: Math.floor(rnd() * 8) },
            () => alphabet[Math.floor(rnd() * alphabet.length)],
          ).join(''),
        ),
      )
      // A sentinel last column: trailing empty columns are not stored in an .xlsx (documented).
      for (const r of rows) r.push('END')
      // avoid fully blank lines, which CSV parsing skips by design
      if (rows.some((r) => r.every((c) => c === ''))) continue
      const text = stringifyCsv(rows, { eol: '\r\n' })
      const r = csvToWorkbook([{ name: 't.csv', text }], { numbers: 'text', delimiter: ',' })
      const back = await readWorkbook((await writeWorkbook(r.workbook)).bytes)
      expect(sheetToCsv(back.sheets[0]!, CSV).replace(/\r\n/g, '\n')).toBe(
        text.replace(/\r\n/g, '\n').replace(/\r/g, '\n'),
      )
    }
  })
})

describe('isSafeNumber', () => {
  it.each(['0', '5', '-5', '12.5', '-0.5', '0.1', '123456789012345', '1.25'])('accepts %s', (s) =>
    expect(isSafeNumber(s)).toBe(true),
  )
  it.each([
    '007',
    '1.50',
    '+5',
    '1e3',
    '-0',
    '',
    '.5',
    '5.',
    '1,5',
    '1234567890123456',
    '12345678901234567',
    '0x10',
    'NaN',
    'Infinity',
    '1_000',
    ' 5',
    '5 ',
  ])('rejects %j', (s) => expect(isSafeNumber(s)).toBe(false))
})

describe('workbookToCsvFiles', () => {
  const wb: Workbook = {
    sheets: [
      { name: 'A/B', rows: [['1']] },
      { name: 'a/b', rows: [['2']] },
      { name: '..', rows: [['3']] },
    ],
  }
  it('one file per sheet with safe, unique names', () => {
    const files = workbookToCsvFiles(wb, { ...CSV, sheet: 'all', baseName: 'book' })
    expect(files.map((f) => f.name)).toEqual(['book-A_B.csv', 'book-a_b-2.csv', 'book-sheet.csv'])
    expect(new TextDecoder().decode(files[1]!.bytes)).toBe('2')
  })
  it('a single chosen sheet uses the plain base name; unknown sheet is an error', () => {
    expect(workbookToCsvFiles(wb, { ...CSV, sheet: '..', baseName: 'book' })[0]!.name).toBe(
      'book.csv',
    )
    expect(() => workbookToCsvFiles(wb, { ...CSV, sheet: 'nope', baseName: 'book' })).toThrow(
      'not found',
    )
  })
})

describe('text decoding', () => {
  it('UTF-8 (with BOM), UTF-16 by BOM, and Windows-1252 fallback with a note', () => {
    expect(decodeText(new Uint8Array([0xef, 0xbb, 0xbf, 0x61]))).toMatchObject({
      text: 'a',
      encoding: 'utf-8',
      note: '',
    })
    expect(decodeText(new Uint8Array([0xff, 0xfe, 0x61, 0x00, 0xe9, 0x00])).text).toBe('aé')
    expect(decodeText(new Uint8Array([0xfe, 0xff, 0x00, 0x61, 0x00, 0xe9])).text).toBe('aé')
    const win = decodeText(new Uint8Array([0x63, 0x61, 0x66, 0xe9])) // "café" in cp1252
    expect(win).toMatchObject({ text: 'café', encoding: 'windows-1252' })
    expect(win.note).toContain('Windows-1252')
    expect(decodeText(new TextEncoder().encode('日本語')).text).toBe('日本語')
  })
})

describe('hostile and malformed files', () => {
  it('rejects empty, non-ZIP, legacy .xls, truncated and ZIP-without-workbook inputs with plain messages', async () => {
    expect(await fail(readWorkbook(new Uint8Array()))).toContain('empty')
    expect(await fail(readWorkbook(new TextEncoder().encode('a,b\n1,2')))).toContain('not an .xlsx')
    const xls = new Uint8Array(2048)
    xls.set([0xd0, 0xcf, 0x11, 0xe0, 0xa1, 0xb1, 0x1a, 0xe1])
    expect(await fail(readWorkbook(xls))).toContain('not an .xlsx')
    const good = asU8(fx('adversarial.xlsx'))
    expect(await fail(readWorkbook(good.subarray(0, good.length - 40)))).toMatch(
      /damaged|could not be read/,
    )
    const bogus = zipSync({ 'hello.txt': new TextEncoder().encode('hi') })
    expect(await fail(readWorkbook(bogus))).toContain('could not be read')
  })
  it('enforces the file-size, sheet, row and column limits with their numbers in the message', async () => {
    const good = asU8(fx('adversarial.xlsx'))
    expect(await fail(readWorkbook(good, { ...DEFAULT_LIMITS, maxFileBytes: 1000 }))).toContain(
      'browser limit',
    )
    expect(await fail(readWorkbook(good, { ...DEFAULT_LIMITS, maxSheets: 2 }))).toContain(
      'limit is 2',
    )
    expect(await fail(readWorkbook(good, { ...DEFAULT_LIMITS, maxRows: 5 }))).toContain(
      'rows. The limit is 5',
    )
    expect(await fail(readWorkbook(good, { ...DEFAULT_LIMITS, maxCols: 3 }))).toContain(
      'columns. The limit is 3',
    )
  })
  it('stops a decompression bomb by measuring real expansion (not trusting headers)', () => {
    const bomb = zipSync({ 'xl/big.xml': new Uint8Array(5 * 1024 * 1024) }, { level: 9 })
    expect(bomb.length).toBeLessThan(50_000) // 5 MB of zeros compresses to a few KB
    expect(() => guardZip(bomb, { ...DEFAULT_LIMITS, maxExpandedBytes: 1024 * 1024 })).toThrow(
      'decompression bomb',
    )
    expect(() =>
      guardZip(bomb, { ...DEFAULT_LIMITS, maxExpandedBytes: 10 * 1024 * 1024 }),
    ).not.toThrow()
  })
  it('rejects archives with too many entries', () => {
    const many: Record<string, Uint8Array> = {}
    for (let i = 0; i < 6; i++) many[`f${i}.xml`] = new Uint8Array([i])
    const z = zipSync(many)
    expect(zipEntryCount(z)).toBe(6)
    expect(() => guardZip(z, { ...DEFAULT_LIMITS, maxZipEntries: 5 })).toThrow('too many parts')
  })
  it('a lying header (declared size small, real size large) is still caught', () => {
    const bomb = zipSync({ 'a.xml': new Uint8Array(3 * 1024 * 1024) }, { level: 9 })
    // Zero the declared uncompressed size in the central directory and the local header.
    const dv = new DataView(bomb.buffer, bomb.byteOffset, bomb.byteLength)
    for (let i = 0; i < bomb.length - 4; i++) {
      const sig = dv.getUint32(i, true)
      if (sig === 0x02014b50) dv.setUint32(i + 24, 10, true)
      if (sig === 0x04034b50) dv.setUint32(i + 22, 10, true)
    }
    let threw = false
    try {
      guardZip(bomb, { ...DEFAULT_LIMITS, maxExpandedBytes: 1024 * 1024 })
    } catch {
      threw = true
    }
    expect(threw).toBe(true)
  })
  it('keeps "__proto__" sheet and header text as data', async () => {
    const wb: Workbook = { sheets: [{ name: '__proto__', rows: [['__proto__', 'constructor']] }] }
    const back = await readWorkbook((await writeWorkbook(wb)).bytes)
    expect(back.sheets[0]!.name).toBe('__proto__')
    expect(back.sheets[0]!.rows[0]).toEqual(['__proto__', 'constructor'])
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
  })
})
