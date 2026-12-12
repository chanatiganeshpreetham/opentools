// @vitest-environment node
import { readFileSync } from 'node:fs'
import { RUNTIME_LICENCES } from './licences'

describe('About page licence list', () => {
  const pkg = JSON.parse(
    readFileSync(new URL('../../../package.json', import.meta.url), 'utf8'),
  ) as {
    dependencies: Record<string, string>
  }
  it('lists exactly the direct runtime dependencies in package.json', () => {
    expect(RUNTIME_LICENCES.map((l) => l.name).sort()).toEqual(Object.keys(pkg.dependencies).sort())
  })
  it('every licence matches the installed package metadata', () => {
    for (const l of RUNTIME_LICENCES) {
      const meta = JSON.parse(
        readFileSync(
          new URL(`../../../node_modules/${l.name}/package.json`, import.meta.url),
          'utf8',
        ),
      ) as { license: string }
      expect(meta.license, l.name).toBe(l.licence)
    }
  })
})
