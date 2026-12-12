import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vitest/config'
import { toolDescription, toolTitle } from './src/lib/site/meta.ts'

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

/**
 * Build-time head prerender: writes dist/tools/<id>.html (a copy of index.html with that tool's
 * title and description), robots.txt, and sitemap.xml when SITE_URL is set (sitemaps need absolute URLs).
 * Nginx serves /tools/<id> from <id>.html and falls back to the SPA shell.
 */
function seoPlugin(): Plugin {
  let outDir = 'dist'
  return {
    name: 'opentools-seo',
    apply: 'build',
    configResolved(c) {
      outDir = c.build.outDir
    },
    closeBundle() {
      const indexPath = join(outDir, 'index.html')
      if (!existsSync(indexPath)) return
      const shell = readFileSync(indexPath, 'utf8')
      const tools = JSON.parse(readFileSync('src/generated/tools.json', 'utf8')) as {
        id: string
        name: string
        description: string
        processing_mode: 'browser' | 'backend' | 'hybrid'
        availability: string
      }[]
      mkdirSync(join(outDir, 'tools'), { recursive: true })
      const site = (process.env.SITE_URL ?? '').replace(/\/+$/, '')
      const urls = ['/']
      for (const t of tools.filter((x) => x.availability === 'available')) {
        const title = esc(toolTitle(t))
        const desc = esc(toolDescription(t))
        const html = shell
          .replace(/<title>.*?<\/title>/s, `<title>${title}</title>`)
          .replace(/(<meta name="description" content=")[^"]*(")/, `$1${desc}$2`)
          .replace(/(<meta property="og:title" content=")[^"]*(")/, `$1${title}$2`)
          .replace(/(<meta property="og:description" content=")[^"]*(")/, `$1${desc}$2`)
        writeFileSync(join(outDir, 'tools', `${t.id}.html`), html)
        urls.push(`/tools/${t.id}`)
      }
      urls.push('/privacy')
      let robots = 'User-agent: *\nAllow: /\n'
      if (site) {
        const body = urls.map((u) => `  <url><loc>${esc(site + u)}</loc></url>`).join('\n')
        writeFileSync(
          join(outDir, 'sitemap.xml'),
          `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${body}\n</urlset>\n`,
        )
        robots += `Sitemap: ${site}/sitemap.xml\n`
      }
      writeFileSync(join(outDir, 'robots.txt'), robots)
    },
  }
}

export default defineConfig({
  plugins: [react(), tailwindcss(), seoPlugin()],
  server: { port: 5173, proxy: { '/api': 'http://localhost:8000' } },
  test: {
    environment: 'jsdom',
    globals: true,
    setupFiles: ['src/test/setup.ts'],
    include: ['src/**/*.test.{ts,tsx}'],
  },
})
