// Copies the Noto Sans files (SIL OFL-1.1) from the pinned dev dependency @fontsource/noto-sans into
// public/fonts/noto-sans, together with the licence text (OFL.txt). Every file is checked against
// scripts/font-manifest.json (SHA-256), so a changed or swapped file fails the build.
// Usage: node scripts/copy-fonts.mjs            copy and verify
//        node scripts/copy-fonts.mjs --write    regenerate the manifest after a deliberate version bump (review the diff!)
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'

export const SUBSETS = [
  'latin',
  'latin-ext',
  'cyrillic',
  'cyrillic-ext',
  'greek',
  'greek-ext',
  'vietnamese',
]
export const STYLES = [
  ['400', 'normal'],
  ['700', 'normal'],
  ['400', 'italic'],
  ['700', 'italic'],
]
const pkgDir = 'node_modules/@fontsource/noto-sans'
const dest = 'public/fonts/noto-sans'
const manifestPath = 'scripts/font-manifest.json'
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')

const pkg = JSON.parse(readFileSync(join(pkgDir, 'package.json'), 'utf8'))
const files = [{ src: join(pkgDir, 'LICENSE'), name: 'OFL.txt' }]
for (const s of SUBSETS)
  for (const [w, st] of STYLES) {
    const name = `noto-sans-${s}-${w}-${st}.woff`
    files.push({ src: join(pkgDir, 'files', name), name })
  }
const entries = files.map((f) => ({
  file: f.name,
  bytes: readFileSync(f.src).length,
  sha256: sha(f.src),
}))

if (process.argv.includes('--write')) {
  writeFileSync(
    manifestPath,
    JSON.stringify(
      {
        package: '@fontsource/noto-sans',
        version: pkg.version,
        license: pkg.license,
        copyright:
          'Copyright 2022 The Noto Project Authors (https://github.com/notofonts/latin-greek-cyrillic)',
        files: entries,
      },
      null,
      2,
    ) + '\n',
  )
  console.log('Wrote', manifestPath, entries.length, 'files')
  process.exit(0)
}

if (!existsSync(manifestPath)) throw new Error('font-manifest.json is missing')
const manifest = JSON.parse(readFileSync(manifestPath, 'utf8'))
if (manifest.version !== pkg.version)
  throw new Error(`font manifest is for ${manifest.version}, installed ${pkg.version}`)
const want = new Map(manifest.files.map((f) => [f.file, f]))
for (const e of entries) {
  const m = want.get(e.file)
  if (!m || m.sha256 !== e.sha256 || m.bytes !== e.bytes)
    throw new Error(`font file ${e.file} does not match the manifest`)
}
if (want.size !== entries.length) throw new Error('font manifest lists a different set of files')

rmSync(dest, { recursive: true, force: true })
mkdirSync(dest, { recursive: true })
for (const f of files) cpSync(f.src, join(dest, f.name))
console.log(`Copied ${files.length} font files (Noto Sans ${pkg.version}) to ${dest}`)
