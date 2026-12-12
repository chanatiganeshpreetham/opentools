export interface DataLimits {
  maxFileBytes: number
  maxRows: number
  maxCols: number
  maxSheets: number
  maxZipEntries: number
  /** Total bytes the archive may expand to (measured while inflating, not taken from headers). */
  maxExpandedBytes: number
  /** Excel's limit for the text of one cell. */
  maxCellChars: number
}

export const DEFAULT_LIMITS: DataLimits = {
  maxFileBytes: 25 * 1024 * 1024,
  maxRows: 200_000,
  maxCols: 100,
  maxSheets: 20,
  maxZipEntries: 2000,
  maxExpandedBytes: 200 * 1024 * 1024,
  maxCellChars: 32_767,
}

export const mb = (n: number) => `${Math.round(n / 1024 / 1024)} MB`
