export type Encoding = 'utf-8' | 'utf-16le' | 'utf-16be' | 'windows-1252'

export interface Decoded {
  text: string
  encoding: Encoding
  /** Plain-language note when the encoding was not plain UTF-8, else ''. */
  note: string
}

/**
 * Decode CSV bytes: UTF-16 by byte-order mark; UTF-8 when valid (a UTF-8 BOM is dropped); otherwise
 * Windows-1252 (the usual encoding of "CSV" exported from older Excel on Windows), with a note.
 */
export function decodeText(bytes: Uint8Array): Decoded {
  if (bytes[0] === 0xff && bytes[1] === 0xfe)
    return {
      text: new TextDecoder('utf-16le').decode(bytes.subarray(2)),
      encoding: 'utf-16le',
      note: 'Read as UTF-16 (little-endian) because of the byte-order mark.',
    }
  if (bytes[0] === 0xfe && bytes[1] === 0xff)
    return {
      text: new TextDecoder('utf-16be').decode(bytes.subarray(2)),
      encoding: 'utf-16be',
      note: 'Read as UTF-16 (big-endian) because of the byte-order mark.',
    }
  try {
    return {
      text: new TextDecoder('utf-8', { fatal: true }).decode(bytes),
      encoding: 'utf-8',
      note: '',
    }
  } catch {
    return {
      text: new TextDecoder('windows-1252').decode(bytes),
      encoding: 'windows-1252',
      note: 'The file is not valid UTF-8, so it was read as Windows-1252. Check accented letters in the result.',
    }
  }
}
