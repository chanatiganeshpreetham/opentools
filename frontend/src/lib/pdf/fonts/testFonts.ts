import { readFileSync } from 'node:fs'
import { FontService } from './fontService'

/** Test loader: reads the pinned @fontsource files directly (the same bytes the manifest hashes). */
export const testFonts = () =>
  new FontService({
    load: async (f) =>
      new Uint8Array(readFileSync(`node_modules/@fontsource/noto-sans/files/${f}`)),
  })
