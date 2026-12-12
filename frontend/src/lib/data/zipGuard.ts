import { Unzip, UnzipInflate } from 'fflate'
import { DevError } from '../dev/errors'
import { DEFAULT_LIMITS, mb, type DataLimits } from './limits'

/** Number of entries according to the ZIP end-of-central-directory record, or null if there is none. */
export function zipEntryCount(bytes: Uint8Array): number | null {
  const min = Math.max(0, bytes.length - 0x10000 - 22)
  const dv = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  for (let i = bytes.length - 22; i >= min; i--) {
    if (dv.getUint32(i, true) === 0x06054b50) return dv.getUint16(i + 10, true)
  }
  return null
}

/**
 * Rejects archives that are not ZIP files, have too many entries, or inflate beyond the limit.
 * The expanded size is MEASURED by inflating in streaming mode and stopping at the limit; the sizes
 * in the ZIP headers are attacker controlled and are not trusted.
 */
export function guardZip(bytes: Uint8Array, limits: DataLimits = DEFAULT_LIMITS): void {
  if (bytes.length < 22 || bytes[0] !== 0x50 || bytes[1] !== 0x4b)
    throw new DevError('This is not an .xlsx file (it is not a ZIP-based spreadsheet).')
  const count = zipEntryCount(bytes)
  if (count === null) throw new DevError('This file is damaged: the ZIP directory is missing.')
  if (count === 0xffff || count > limits.maxZipEntries)
    throw new DevError(
      `This file contains too many parts (more than ${limits.maxZipEntries}). It looks unsafe or is not a normal spreadsheet.`,
    )
  let total = 0
  let failure: DevError | null = null
  const unzip = new Unzip((file) => {
    if (failure) return
    file.ondata = (err, chunk) => {
      if (failure) return
      if (err) {
        failure = new DevError('This file is damaged and could not be unpacked.')
        return
      }
      total += chunk.length
      if (total > limits.maxExpandedBytes) {
        failure = new DevError(
          `This file expands to more than ${mb(limits.maxExpandedBytes)} when unpacked, so it was not opened. It may be a decompression bomb.`,
        )
        file.terminate()
      }
    }
    file.start()
  })
  unzip.register(UnzipInflate)
  try {
    // Push in slices so a bomb is stopped early instead of inflating everything first.
    const step = 1 << 20
    for (let i = 0; i < bytes.length && !failure; i += step)
      unzip.push(bytes.subarray(i, Math.min(i + step, bytes.length)), i + step >= bytes.length)
  } catch {
    failure ??= new DevError('This file is damaged and could not be unpacked.')
  }
  if (failure) throw failure
}
