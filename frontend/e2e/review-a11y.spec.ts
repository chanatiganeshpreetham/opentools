// Reviewer (Phase 6) sweep: reflow at 320px, 200% zoom, dark/light text contrast, focus visibility,
// touch-target size, for every tool page. Findings are written to docs/TEST_REPORT_PHASE6.md.
import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const here = dirname(fileURLToPath(import.meta.url))
const tools = JSON.parse(readFileSync(join(here, '..', 'src', 'generated', 'tools.json'), 'utf8'))
const ids: string[] = (Array.isArray(tools) ? tools : tools.tools).map((t: { id: string }) => t.id)
const pages = ['/', ...ids.map((i) => `/tools/${i}`)]

async function setTheme(page: Page, theme: 'light' | 'dark') {
  await page.addInitScript((t) => localStorage.setItem('opentools.theme', t), theme)
}

// Contrast of every visible text node against its effective (opaque) background colour.
async function lowContrast(page: Page) {
  return page.evaluate(() => {
    const cv = document.createElement('canvas')
    cv.width = cv.height = 1
    const ctx = cv.getContext('2d', { willReadFrequently: true }) as CanvasRenderingContext2D
    // Any CSS colour (oklch, color-mix...) is converted to sRGB through a canvas.
    const parse = (c: string) => {
      ctx.clearRect(0, 0, 1, 1)
      ctx.fillStyle = '#000'
      ctx.fillStyle = c
      ctx.fillRect(0, 0, 1, 1)
      const d = ctx.getImageData(0, 0, 1, 1).data
      return { r: d[0] as number, g: d[1] as number, b: d[2] as number, a: (d[3] as number) / 255 }
    }
    const lum = (c: { r: number; g: number; b: number }) => {
      const f = (v: number) => {
        v /= 255
        return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4
      }
      return 0.2126 * f(c.r) + 0.7152 * f(c.g) + 0.0722 * f(c.b)
    }
    const bgOf = (el: Element) => {
      let acc = { r: 255, g: 255, b: 255 }
      const stack: { r: number; g: number; b: number; a: number }[] = []
      for (let e: Element | null = el; e; e = e.parentElement) {
        const c = parse(getComputedStyle(e).backgroundColor)
        if (c && c.a > 0) stack.push(c)
        if (c && c.a === 1) break
      }
      if (!stack.length || stack[stack.length - 1]!.a < 1)
        acc = document.documentElement.classList.contains('dark')
          ? { r: 15, g: 23, b: 42 }
          : { r: 255, g: 255, b: 255 }
      for (const c of stack.reverse())
        acc = {
          r: c.r * c.a + acc.r * (1 - c.a),
          g: c.g * c.a + acc.g * (1 - c.a),
          b: c.b * c.a + acc.b * (1 - c.a),
        }
      return acc
    }
    const out: string[] = []
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT)
    const seen = new Set<Element>()
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement
      if (!el || seen.has(el) || !n.textContent?.trim()) continue
      seen.add(el)
      const cs = getComputedStyle(el)
      const r = el.getBoundingClientRect()
      if (cs.visibility === 'hidden' || cs.display === 'none' || r.width === 0 || r.height === 0)
        continue
      if ((el as HTMLInputElement).disabled) continue
      const fg = parse(cs.color)
      if (!fg) continue
      const bg = bgOf(el)
      const L1 = lum({ r: fg.r, g: fg.g, b: fg.b })
      const L2 = lum(bg)
      const ratio = (Math.max(L1, L2) + 0.05) / (Math.min(L1, L2) + 0.05)
      const size = parseFloat(cs.fontSize)
      const bold = parseInt(cs.fontWeight) >= 700
      const need = size >= 24 || (size >= 18.66 && bold) ? 3 : 4.5
      if (ratio < need * 0.999 && fg.a === 1)
        out.push(
          `${ratio.toFixed(2)}<${need} "${(n.textContent as string).trim().slice(0, 30)}" <${el.tagName.toLowerCase()} class="${(el.getAttribute('class') ?? '').slice(0, 60)}">`,
        )
    }
    return out
  })
}

for (const theme of ['light', 'dark'] as const) {
  test(`review: text contrast >= WCAG AA on every page, ${theme}`, async ({ page }, info) => {
    test.setTimeout(400_000)
    test.skip(info.project.name !== 'desktop')
    test.setTimeout(400_000)
    await setTheme(page, theme)
    const bad: Record<string, string[]> = {}
    for (const p of pages) {
      await page.goto(p)
      await page.waitForLoadState('load')
      const l = await lowContrast(page)
      if (l.length) bad[p] = [...new Set(l)].slice(0, 5)
    }
    expect(bad).toEqual({})
  })
}

test('review: no horizontal scroll at 320px and at 200% zoom (640px wide) on every page', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop')
  test.setTimeout(400_000)
  const bad: string[] = []
  for (const [w, h] of [
    [320, 640],
    [640, 480],
  ] as const) {
    await page.setViewportSize({ width: w, height: h })
    for (const p of pages) {
      await page.goto(p)
      await page.waitForLoadState('load')
      const over = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      )
      if (over > 0) bad.push(`${w}px ${p} +${over}`)
    }
  }
  expect(bad).toEqual([])
})

test('review: every focusable control on every page shows a visible focus indicator', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'desktop')
  test.setTimeout(400_000)
  const bad: string[] = []
  for (const p of pages) {
    await page.goto(p)
    await page.waitForLoadState('load')
    for (let i = 0; i < 40; i++) {
      await page.keyboard.press('Tab')
      const r = await page.evaluate(() => {
        const e = document.activeElement as HTMLElement | null
        if (!e || e === document.body) return null
        const cs = getComputedStyle(e)
        const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0
        const shadow = cs.boxShadow !== 'none'
        // Stretched-link cards draw the indicator on a pseudo-element or an ancestor: compare the
        // look of the element, its ::after and four ancestors with and without focus.
        const sig = () => {
          const parts: string[] = []
          let n: Element | null = e
          for (let k = 0; n && k < 5; k++, n = n.parentElement) {
            const s = getComputedStyle(n)
            parts.push(s.borderTopColor, s.boxShadow, s.outlineStyle, s.backgroundColor)
          }
          const a = getComputedStyle(e, '::after')
          parts.push(a.outlineStyle, a.boxShadow, a.borderTopWidth)
          return parts.join('|')
        }
        const focused = sig()
        e.blur()
        const blurred = sig()
        e.focus()
        return {
          ok: outline || shadow || focused !== blurred,
          id: `${e.tagName.toLowerCase()}[${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 25)}]`,
        }
      })
      if (r && !r.ok) bad.push(`${p} ${r.id}`)
    }
  }
  expect([...new Set(bad)]).toEqual([])
})

test('review: touch targets are at least 24x24 CSS px (WCAG 2.2 AA 2.5.8) on mobile', async ({
  page,
}, info) => {
  test.skip(info.project.name !== 'mobile')
  test.setTimeout(400_000)
  const bad: string[] = []
  for (const p of pages) {
    await page.goto(p)
    await page.waitForLoadState('load')
    const small = await page.evaluate(() =>
      [
        ...document.querySelectorAll(
          'button, a, input:not([type=hidden]), select, textarea, summary',
        ),
      ]
        .filter((e) => {
          const r = e.getBoundingClientRect()
          const cs = getComputedStyle(e)
          if (cs.display === 'none' || cs.visibility === 'hidden' || r.width === 0) return false
          if (
            e.tagName === 'A' &&
            (getComputedStyle(e).display === 'inline' || e.textContent?.startsWith('Skip to'))
          )
            return false
          if (
            (e as HTMLInputElement).type === 'file' ||
            (e as HTMLInputElement).type === 'checkbox' ||
            (e as HTMLInputElement).type === 'radio'
          )
            return false
          return r.width < 24 || r.height < 24
        })
        .map(
          (e) =>
            `${e.tagName.toLowerCase()}[${(e.getAttribute('aria-label') ?? e.textContent ?? '').trim().slice(0, 25)}] ${Math.round(e.getBoundingClientRect().width)}x${Math.round(e.getBoundingClientRect().height)}`,
        ),
    )
    for (const s of small) bad.push(`${p} ${s}`)
  }
  expect([...new Set(bad)]).toEqual([])
})
