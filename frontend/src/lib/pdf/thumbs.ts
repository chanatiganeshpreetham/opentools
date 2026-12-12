import type * as PdfJs from 'pdfjs-dist'

/**
 * Lazy page thumbnails for the organiser, drawn with pdf.js (in its worker).
 *
 * - at most `concurrency` pages are rendered at once; the newest request runs first, because it is what
 *   the user is looking at;
 * - a request can be cancelled (page scrolled away); work nobody waits for any more is dropped, or the
 *   running render is cancelled;
 * - finished thumbnails are small encoded images kept in a byte-capped LRU cache, so scrolling back is instant
 *   and memory stays bounded; canvases are freed (width = 0) right after encoding and page.cleanup() is called;
 * - every document is destroyed on removeFile / dispose.
 */

export interface ThumbOptions {
  /** CSS pixels of the thumbnail's width. */
  cssWidth: number
  /** Device pixel ratio, capped at 2. */
  dpr: number
}

export interface DrawRequest {
  fileId: string
  pageIndex: number
  /** Output width in device pixels. */
  pxWidth: number
  /** Extra clockwise rotation on top of the page's own, only used for previews. */
  rotationDelta: number
  /** Largest allowed height in device pixels. */
  maxHeight: number
}

export type OpenDoc = (bytes: Uint8Array) => Promise<{ doc: unknown; destroy: () => Promise<void> }>
export type DrawPage = (doc: unknown, req: DrawRequest, signal: AbortSignal) => Promise<Blob>

export interface ThumbServiceOptions {
  concurrency?: number
  cacheBytes?: number
  open?: OpenDoc
  draw?: DrawPage
}

interface Task {
  key: string
  req: DrawRequest
  cacheable: boolean
  waiters: number
  controller: AbortController
  promise: Promise<Blob>
  resolve: (b: Blob) => void
  reject: (e: unknown) => void
  started: boolean
}

export const abortError = () => new DOMException('Cancelled', 'AbortError')

let sharedWorker: PdfJs.PDFWorker | undefined

async function defaultOpen(bytes: Uint8Array) {
  // Loaded on demand: pdf.js is large and only needed once a thumbnail is actually drawn.
  const [pdfjs, { openPdfJs }] = await Promise.all([import('pdfjs-dist'), import('./pdfjsDoc')])
  sharedWorker ??= new pdfjs.PDFWorker()
  return openPdfJs(bytes, sharedWorker)
}

/** Draw one page with pdf.js into a canvas, encode it, and free the canvas. */
const defaultDraw: DrawPage = async (docIn, req, signal) => {
  const doc = docIn as PdfJs.PDFDocumentProxy
  const page = await doc.getPage(req.pageIndex + 1)
  const canvas = document.createElement('canvas')
  try {
    if (signal.aborted) throw abortError()
    const rotation = (((page.rotate + req.rotationDelta) % 360) + 360) % 360
    const unit = page.getViewport({ scale: 1, rotation })
    const scale = Math.min(req.pxWidth / unit.width, req.maxHeight / unit.height)
    const viewport = page.getViewport({ scale, rotation })
    canvas.width = Math.max(1, Math.floor(viewport.width))
    canvas.height = Math.max(1, Math.floor(viewport.height))
    const ctx = canvas.getContext('2d')
    if (!ctx) throw new Error('no canvas')
    ctx.fillStyle = '#ffffff'
    ctx.fillRect(0, 0, canvas.width, canvas.height)
    const task = page.render({ canvas, canvasContext: ctx, viewport })
    const onAbort = () => task.cancel()
    signal.addEventListener('abort', onAbort, { once: true })
    try {
      await task.promise
    } catch (e) {
      if (signal.aborted) throw abortError()
      throw e
    } finally {
      signal.removeEventListener('abort', onAbort)
    }
    const blob = await new Promise<Blob | null>((res) => canvas.toBlob(res, 'image/webp', 0.82))
    if (!blob) throw new Error('encode failed')
    return blob
  } finally {
    canvas.width = 0
    canvas.height = 0
    page.cleanup()
  }
}

export class ThumbService {
  private readonly concurrency: number
  private readonly cacheLimit: number
  private readonly openDoc: OpenDoc
  private readonly drawPage: DrawPage
  private readonly sources = new Map<string, Uint8Array>()
  private readonly docs = new Map<string, Promise<{ doc: unknown; destroy: () => Promise<void> }>>()
  private readonly cache = new Map<string, { blob: Blob; url?: string }>() // insertion order = least recently used first
  private readonly strayUrls = new Set<string>()
  private cacheSize = 0
  private readonly queue: Task[] = []
  private readonly tasks = new Map<string, Task>()
  private running = 0
  private disposed = false
  /** Highest number of renders that ever ran at the same time (for tests and measurements). */
  peakRunning = 0

  constructor(o: ThumbServiceOptions = {}) {
    this.concurrency = o.concurrency ?? 3
    this.cacheLimit = o.cacheBytes ?? 16 * 1024 * 1024
    this.openDoc = o.open ?? defaultOpen
    this.drawPage = o.draw ?? defaultDraw
  }

  addFile(fileId: string, bytes: Uint8Array): void {
    this.sources.set(fileId, bytes)
  }

  async removeFile(fileId: string): Promise<void> {
    this.sources.delete(fileId)
    for (const t of [...this.tasks.values()]) if (t.req.fileId === fileId) this.abortTask(t)
    for (const k of [...this.cache.keys()]) if (k.startsWith(`${fileId}\u0000`)) this.dropCached(k)
    const d = this.docs.get(fileId)
    this.docs.delete(fileId)
    if (d) await (await d.catch(() => null))?.destroy()
  }

  /** Cached thumbnail, if any (touches it as most recently used). */
  peek(fileId: string, pageIndex: number, pxWidth: number): Blob | undefined {
    const key = this.keyOf(fileId, pageIndex, pxWidth)
    const e = this.cache.get(key)
    if (e) {
      this.cache.delete(key)
      this.cache.set(key, e)
    }
    return e?.blob
  }

  /**
   * Like thumbnail(), but gives an object URL for an <img>. One URL is kept per cached thumbnail (and revoked
   * when the thumbnail is evicted), so showing the same page again reuses the browser's already decoded image
   * instead of decoding a new blob every time it scrolls into view.
   */
  async thumbnailUrl(
    fileId: string,
    pageIndex: number,
    o: ThumbOptions,
    signal?: AbortSignal,
  ): Promise<string> {
    const blob = await this.thumbnail(fileId, pageIndex, o, signal)
    const pxWidth = Math.round(o.cssWidth * Math.min(2, Math.max(1, o.dpr)))
    const entry = this.cache.get(this.keyOf(fileId, pageIndex, pxWidth))
    if (entry && entry.blob === blob) return (entry.url ??= URL.createObjectURL(blob))
    const url = URL.createObjectURL(blob) // evicted straight away (tiny cache): revoked in dispose/release
    this.strayUrls.add(url)
    return url
  }

  /** A thumbnail of the page as stored (no extra rotation: the UI rotates it with CSS). */
  thumbnail(
    fileId: string,
    pageIndex: number,
    o: ThumbOptions,
    signal?: AbortSignal,
  ): Promise<Blob> {
    const pxWidth = Math.round(o.cssWidth * Math.min(2, Math.max(1, o.dpr)))
    const key = this.keyOf(fileId, pageIndex, pxWidth)
    const hit = this.peek(fileId, pageIndex, pxWidth)
    if (hit) return Promise.resolve(hit)
    return this.enqueue(
      key,
      { fileId, pageIndex, pxWidth, rotationDelta: 0, maxHeight: Math.round(pxWidth * 2.2) },
      true,
      signal,
    )
  }

  /** A larger render for the preview dialog, with the extra rotation applied by pdf.js. Not cached. */
  preview(
    fileId: string,
    pageIndex: number,
    rotationDelta: number,
    pxWidth: number,
    maxHeight: number,
    signal?: AbortSignal,
  ): Promise<Blob> {
    const key = `preview\u0000${fileId}\u0000${pageIndex}\u0000${rotationDelta}\u0000${pxWidth}\u0000${maxHeight}`
    return this.enqueue(
      key,
      { fileId, pageIndex, pxWidth, rotationDelta, maxHeight },
      false,
      signal,
    )
  }

  stats() {
    return {
      running: this.running,
      queued: this.queue.length,
      cacheEntries: this.cache.size,
      cacheBytes: this.cacheSize,
      openDocs: this.docs.size,
    }
  }

  /** Cancel all work, empty the cache and destroy every open document. The files stay registered, so the
   *  service can be used again (documents are re-opened on demand). */
  async release(): Promise<void> {
    for (const t of [...this.tasks.values()]) this.abortTask(t)
    for (const k of [...this.cache.keys()]) this.dropCached(k)
    for (const u of this.strayUrls) URL.revokeObjectURL(u)
    this.strayUrls.clear()
    const docs = [...this.docs.values()]
    this.docs.clear()
    await Promise.all(docs.map(async (d) => (await d.catch(() => null))?.destroy()))
  }

  /** release(), and forget the files; the service refuses new work afterwards. */
  async dispose(): Promise<void> {
    this.disposed = true
    this.sources.clear()
    await this.release()
  }

  // -----------------------------------------------------------------------------------------

  private keyOf(fileId: string, pageIndex: number, pxWidth: number) {
    return `${fileId}\u0000${pageIndex}\u0000${pxWidth}`
  }

  private enqueue(
    key: string,
    req: DrawRequest,
    cacheable: boolean,
    signal?: AbortSignal,
  ): Promise<Blob> {
    if (this.disposed) return Promise.reject(abortError())
    if (signal?.aborted) return Promise.reject(abortError())
    let task = this.tasks.get(key)
    if (!task) {
      let resolve!: (b: Blob) => void
      let reject!: (e: unknown) => void
      const promise = new Promise<Blob>((res, rej) => {
        resolve = res
        reject = rej
      })
      promise.catch(() => undefined) // callers handle their own copy; avoid unhandled rejections
      task = {
        key,
        req,
        cacheable,
        waiters: 0,
        controller: new AbortController(),
        promise,
        resolve,
        reject,
        started: false,
      }
      this.tasks.set(key, task)
      this.queue.push(task)
    } else if (!task.started) {
      // Asked for again while waiting: it is the newest interest, so it moves to the front of the line.
      const at = this.queue.indexOf(task)
      if (at >= 0) {
        this.queue.splice(at, 1)
        this.queue.push(task)
      }
    }
    task.waiters++
    const t = task
    const result = new Promise<Blob>((resolve, reject) => {
      let done = false
      const onAbort = () => {
        if (done) return
        done = true
        t.waiters--
        if (t.waiters <= 0) this.abortTask(t)
        reject(abortError())
      }
      signal?.addEventListener('abort', onAbort, { once: true })
      t.promise.then(
        (b) => {
          if (done) return
          done = true
          signal?.removeEventListener('abort', onAbort)
          resolve(b)
        },
        (e) => {
          if (done) return
          done = true
          signal?.removeEventListener('abort', onAbort)
          reject(e)
        },
      )
    })
    queueMicrotask(() => this.pump())
    return result
  }

  private abortTask(t: Task) {
    this.tasks.delete(t.key)
    const at = this.queue.indexOf(t)
    if (at >= 0) this.queue.splice(at, 1)
    t.controller.abort()
    if (!t.started) t.reject(abortError())
  }

  private pump() {
    while (this.running < this.concurrency && this.queue.length > 0) {
      const t = this.queue.pop() as Task
      t.started = true
      this.running++
      this.peakRunning = Math.max(this.peakRunning, this.running)
      void this.runTask(t).finally(() => {
        this.running--
        this.tasks.delete(t.key)
        this.pump()
      })
    }
  }

  private async runTask(t: Task) {
    try {
      const doc = await this.docFor(t.req.fileId)
      if (t.controller.signal.aborted) throw abortError()
      const blob = await this.drawPage(doc, t.req, t.controller.signal)
      if (t.controller.signal.aborted) throw abortError()
      if (t.cacheable && this.sources.has(t.req.fileId))
        this.store(this.keyOf(t.req.fileId, t.req.pageIndex, t.req.pxWidth), blob)
      t.resolve(blob)
    } catch (e) {
      t.reject(e)
    }
  }

  private docFor(fileId: string): Promise<unknown> {
    let d = this.docs.get(fileId)
    if (!d) {
      const bytes = this.sources.get(fileId)
      if (!bytes) return Promise.reject(new Error('unknown file'))
      d = this.openDoc(bytes)
      this.docs.set(fileId, d)
      d.catch(() => this.docs.delete(fileId))
    }
    return d.then((x) => x.doc)
  }

  private store(key: string, blob: Blob) {
    this.dropCached(key)
    this.cache.set(key, { blob })
    this.cacheSize += blob.size
    for (const k of this.cache.keys()) {
      if (this.cacheSize <= this.cacheLimit || this.cache.size <= 1) break
      this.dropCached(k)
    }
  }

  private dropCached(key: string) {
    const e = this.cache.get(key)
    if (e) {
      this.cacheSize -= e.blob.size
      this.cache.delete(key)
      if (e.url) URL.revokeObjectURL(e.url)
    }
  }
}
