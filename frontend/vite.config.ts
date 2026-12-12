import tailwindcss from '@tailwindcss/vite'
import react from '@vitejs/plugin-react'
import { existsSync } from 'node:fs'
import { join } from 'node:path'
import { defineConfig, type Plugin } from 'vitest/config'
import { generateSeo } from './scripts/seo.ts'

/**
 * Build-time SEO output (see scripts/seo.ts): one HTML file per real client route (dist/index.html,
 * dist/about.html, dist/tools/<id>.html, ...) with its own head and a noscript summary, dist/404.html (noindex),
 * robots.txt, and sitemap.xml when SITE_URL is set (sitemaps need absolute URLs; no domain is invented).
 * Runs in both `build` and `build:image` because both call `vite build`.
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
      if (!existsSync(join(outDir, 'index.html'))) return
      generateSeo({ outDir, root: process.cwd(), site: process.env.SITE_URL })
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
    include: ['src/**/*.test.{ts,tsx}', 'scripts/**/*.test.ts'],
  },
})
