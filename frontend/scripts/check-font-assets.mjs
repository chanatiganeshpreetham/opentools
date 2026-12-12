// Gate for the bundled Noto Sans files (SIL OFL-1.1). Fails when: a served file differs from the manifest (SHA-256),
// the licence text is missing, THIRD_PARTY_NOTICES.md lacks the notice, a file in dist/fonts is not in the manifest, or the
// total exceeds the recorded size. The font package is a dev dependency, so scripts/check-licenses.mjs (production only) cannot see it.
import { createHash } from 'node:crypto'
import { existsSync, readdirSync, readFileSync } from 'node:fs'
import { join } from 'node:path'

const manifest = JSON.parse(readFileSync('scripts/font-manifest.json', 'utf8'))
const problems = []
const sha = (p) => createHash('sha256').update(readFileSync(p)).digest('hex')
const wanted = new Map(manifest.files.map((f) => [f.file, f]))
let total = 0
for (const dir of ['public/fonts/noto-sans', 'dist/fonts/noto-sans']) {
  if (!existsSync(dir)) {
    if (dir.startsWith('public')) problems.push(`${dir} missing: run node scripts/copy-fonts.mjs`)
    continue
  }
  for (const f of readdirSync(dir)) {
    const m = wanted.get(f)
    if (!m) problems.push(`${dir}/${f} is not in the manifest`)
    else if (sha(join(dir, f)) !== m.sha256)
      problems.push(`${dir}/${f}: SHA-256 differs from the manifest`)
  }
  for (const f of wanted.keys()) if (!existsSync(join(dir, f))) problems.push(`${dir}/${f} missing`)
  if (dir.startsWith('public')) total = manifest.files.reduce((a, f) => a + f.bytes, 0)
}
const ofl = existsSync('public/fonts/noto-sans/OFL.txt')
  ? readFileSync('public/fonts/noto-sans/OFL.txt', 'utf8')
  : ''
if (!/SIL OPEN FONT LICENSE Version 1\.1/i.test(ofl))
  problems.push('OFL.txt does not contain the OFL 1.1 text')
if (!ofl.includes('Copyright 2022 The Noto Project Authors'))
  problems.push('OFL.txt lacks the copyright line')
if (/Reserved Font Name\s+["“]/.test(ofl.split('PREAMBLE')[0]))
  problems.push('a Reserved Font Name appears in the header: review the licence')
const notices = readFileSync('../THIRD_PARTY_NOTICES.md', 'utf8')
if (
  !notices.includes('Noto Sans') ||
  !notices.includes('SIL Open Font License') ||
  !notices.includes('/fonts/noto-sans/OFL.txt')
)
  problems.push('THIRD_PARTY_NOTICES.md lacks the Noto Sans notice')
const deps = readFileSync('../docs/DEPENDENCIES.md', 'utf8')
if (!deps.includes('@fontsource/noto-sans'))
  problems.push('docs/DEPENDENCIES.md lacks the font package row')
const LIMIT = 700_000
if (total > LIMIT) problems.push(`font assets are ${total} bytes, above the ${LIMIT} byte budget`)
if (problems.length) {
  console.error('Font asset check FAILED:\n- ' + problems.join('\n- '))
  process.exit(1)
}
console.log(
  `Font assets OK: ${manifest.files.length} files, ${total} bytes, ${manifest.package}@${manifest.version} (${manifest.license})`,
)
