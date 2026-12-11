// Walks the production dependency tree (npm ls --omit=dev --all) and checks each package's declared
// license against an allowlist. Anything else fails and must be reviewed (see docs/DEPENDENCIES.md).
import { execSync } from 'node:child_process'
import { readFileSync, existsSync } from 'node:fs'
import { join } from 'node:path'

const ALLOW = new Set([
  'MIT',
  'ISC',
  'BSD-2-Clause',
  'BSD-3-Clause',
  'Apache-2.0',
  '0BSD',
  'CC0-1.0',
  'Unlicense',
  'BlueOak-1.0.0',
  'Python-2.0',
])
const tree = JSON.parse(
  execSync('npm ls --omit=dev --all --json --long', {
    maxBuffer: 1 << 26,
    stdio: ['ignore', 'pipe', 'ignore'],
  }).toString(),
)
const found = new Map()
;(function walk(deps) {
  for (const [name, info] of Object.entries(deps ?? {})) {
    const path = info.path
    if (path && existsSync(join(path, 'package.json'))) {
      const pkg = JSON.parse(readFileSync(join(path, 'package.json'), 'utf8'))
      const lic = typeof pkg.license === 'string' ? pkg.license : (pkg.license?.type ?? 'UNKNOWN')
      found.set(`${name}@${pkg.version}`, lic)
    }
    walk(info.dependencies)
  }
})(tree.dependencies)

const bad = []
for (const [pkg, lic] of found) {
  const parts = lic.replace(/[()]/g, '').split(/\s+(?:OR|AND)\s+/)
  const ok = lic.includes(' AND ')
    ? parts.every((p) => ALLOW.has(p))
    : parts.some((p) => ALLOW.has(p))
  if (!ok) bad.push(`${pkg}: ${lic}`)
}
const summary = {}
for (const lic of found.values()) summary[lic] = (summary[lic] ?? 0) + 1
console.log(`Checked ${found.size} production packages`, summary)
if (bad.length) {
  console.error('Non-allowlisted licenses:\n' + bad.join('\n'))
  process.exit(1)
}
