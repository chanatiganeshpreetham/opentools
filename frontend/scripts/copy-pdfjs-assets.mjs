// Copies pdf.js runtime assets (CJK cmaps, standard fonts, wasm decoders) next to the app so rendering
// works offline and under a strict CSP (no CDN). Output dir is generated and git-ignored.
import { cpSync, mkdirSync, rmSync } from 'node:fs'

const dest = 'public/pdfjs'
rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
for (const d of ['cmaps', 'standard_fonts', 'wasm', 'iccs']) {
  cpSync(`node_modules/pdfjs-dist/${d}`, `${dest}/${d}`, { recursive: true })
}
console.log('Copied pdf.js assets to', dest)
