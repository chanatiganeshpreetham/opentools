/** Browser-side limits. They protect the tab from running out of memory; they are not security limits. */
export const LIMITS = {
  maxFileBytes: 100 * 1024 * 1024,
  maxTotalBytes: 300 * 1024 * 1024,
  maxFiles: 50,
  maxPages: 2000,
  maxImagePixels: 100_000_000,
  maxRenderPixels: 40_000_000,
} as const

export function formatBytes(n: number): string {
  if (n < 1024) return `${n} B`
  if (n < 1024 * 1024) return `${(n / 1024).toFixed(1)} KB`
  return `${(n / 1024 / 1024).toFixed(1)} MB`
}
