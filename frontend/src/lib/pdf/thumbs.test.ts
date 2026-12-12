// @vitest-environment node
import { ThumbService, type DrawPage, type OpenDoc } from './thumbs'

const O = { cssWidth: 160, dpr: 1 }

/** A draw function whose renders finish only when the test says so. */
function harness(opts: { concurrency?: number; cacheBytes?: number; size?: number } = {}) {
  const pending: { page: number; finish: () => void; aborted: boolean }[] = []
  const opened: string[] = []
  const destroyed: string[] = []
  let n = 0
  const open: OpenDoc = async () => {
    const id = `doc${n++}`
    opened.push(id)
    return { doc: id, destroy: async () => void destroyed.push(id) }
  }
  const draw: DrawPage = (_doc, req, signal) =>
    new Promise<Blob>((resolve, reject) => {
      const rec = {
        page: req.pageIndex,
        aborted: false,
        finish: () => resolve(new Blob([new Uint8Array(opts.size ?? 10)])),
      }
      pending.push(rec)
      signal.addEventListener('abort', () => {
        rec.aborted = true
        reject(new DOMException('x', 'AbortError'))
      })
    })
  const svc = new ThumbService({
    concurrency: opts.concurrency ?? 3,
    cacheBytes: opts.cacheBytes,
    open,
    draw,
  })
  return { svc, pending, opened, destroyed }
}
const tick = () => new Promise((r) => setTimeout(r, 0))
const isAbort = (e: unknown) => e instanceof DOMException && e.name === 'AbortError'

describe('ThumbService', () => {
  it('never runs more renders than the limit, newest request first', async () => {
    const h = harness({ concurrency: 2 })
    h.svc.addFile('a', new Uint8Array(1))
    const ps = Array.from({ length: 6 }, (_, i) => h.svc.thumbnail('a', i, O))
    await tick()
    await tick()
    expect(h.pending.map((p) => p.page)).toEqual([5, 4]) // the last two requested
    expect(h.svc.stats().running).toBe(2)
    expect(h.svc.stats().queued).toBe(4)
    h.pending[0]!.finish()
    await tick()
    await tick()
    expect(h.pending.map((p) => p.page)).toEqual([5, 4, 3])
    expect(h.svc.stats().running).toBe(2)
    for (let i = 0; i < 6; i++) {
      for (const p of h.pending) p.finish()
      await tick()
    }
    await Promise.all(ps.map((p) => p.catch(() => undefined)))
    expect(h.svc.peakRunning).toBe(2)
  })

  it('opens each file once and shares one render between callers of the same page', async () => {
    const h = harness()
    h.svc.addFile('a', new Uint8Array(1))
    const p1 = h.svc.thumbnail('a', 0, O)
    const p2 = h.svc.thumbnail('a', 0, O)
    await tick()
    await tick()
    expect(h.pending).toHaveLength(1)
    h.pending[0]!.finish()
    expect(await p1).toBe(await p2)
    h.svc.thumbnail('a', 1, O)
    await tick()
    expect(h.opened).toHaveLength(1)
  })

  it('a cancelled request that is still queued never starts', async () => {
    const h = harness({ concurrency: 1 })
    h.svc.addFile('a', new Uint8Array(1))
    const c = new AbortController()
    h.svc.thumbnail('a', 0, O)
    const queued = h.svc.thumbnail('a', 1, O, c.signal)
    await tick()
    await tick()
    expect(h.pending.map((p) => p.page)).toEqual([1]) // newest first: page 1 runs, page 0 waits
    c.abort()
    await expect(queued).rejects.toSatisfy(isAbort)
    expect(h.pending[0]!.aborted).toBe(true) // it was running: the render was cancelled
    await tick()
    await tick()
    expect(h.pending.map((p) => p.page)).toEqual([1, 0])
    expect(h.svc.stats().running).toBe(1)
  })

  it('cancelling the only waiter of a queued job removes it from the queue', async () => {
    const h = harness({ concurrency: 1 })
    h.svc.addFile('a', new Uint8Array(1))
    const running = h.svc.thumbnail('a', 0, O)
    await tick()
    await tick()
    const c = new AbortController()
    const queued = h.svc.thumbnail('a', 1, O, c.signal)
    expect(h.svc.stats().queued).toBe(1)
    c.abort()
    await expect(queued).rejects.toSatisfy(isAbort)
    expect(h.svc.stats().queued).toBe(0)
    h.pending[0]!.finish()
    await running
    await tick()
    expect(h.pending).toHaveLength(1)
  })

  it('a render shared by two callers survives one of them cancelling', async () => {
    const h = harness()
    h.svc.addFile('a', new Uint8Array(1))
    const c = new AbortController()
    const a = h.svc.thumbnail('a', 0, O, c.signal)
    const b = h.svc.thumbnail('a', 0, O)
    await tick()
    await tick()
    c.abort()
    await expect(a).rejects.toSatisfy(isAbort)
    expect(h.pending[0]!.aborted).toBe(false)
    h.pending[0]!.finish()
    await expect(b).resolves.toBeInstanceOf(Blob)
  })

  it('caches thumbnails under a byte cap, least recently used first', async () => {
    const h = harness({ cacheBytes: 25, size: 10 })
    h.svc.addFile('a', new Uint8Array(1))
    const get = async (i: number) => {
      const p = h.svc.thumbnail('a', i, O)
      await tick()
      await tick()
      h.pending.at(-1)!.finish()
      return p
    }
    await get(0)
    await get(1)
    expect(h.svc.stats()).toMatchObject({ cacheEntries: 2, cacheBytes: 20 })
    expect(h.svc.peek('a', 0, 160)).toBeDefined() // touch page 0: page 1 is now the oldest
    await get(2)
    expect(h.svc.stats()).toMatchObject({ cacheEntries: 2, cacheBytes: 20 })
    expect(h.svc.peek('a', 1, 160)).toBeUndefined()
    expect(h.svc.peek('a', 0, 160)).toBeDefined()
    const before = h.pending.length
    await h.svc.thumbnail('a', 0, O) // served from cache, no new render
    expect(h.pending.length).toBe(before)
  })

  it('thumbnailUrl keeps one object URL per cached thumbnail and revokes it on eviction', async () => {
    const created: string[] = []
    const revoked: string[] = []
    const realCreate = URL.createObjectURL
    const realRevoke = URL.revokeObjectURL
    URL.createObjectURL = () => {
      const u = `blob:test/${created.length}`
      created.push(u)
      return u
    }
    URL.revokeObjectURL = (u: string) => void revoked.push(u)
    try {
      const svc = new ThumbService({
        cacheBytes: 15,
        open: async () => ({ doc: 1, destroy: async () => undefined }),
        draw: async () => new Blob([new Uint8Array(10)]),
      })
      svc.addFile('a', new Uint8Array(1))
      const u0 = await svc.thumbnailUrl('a', 0, O)
      expect(await svc.thumbnailUrl('a', 0, O)).toBe(u0) // same URL, no second createObjectURL
      expect(created).toHaveLength(1)
      await svc.thumbnailUrl('a', 1, O) // 20 bytes > 15: page 0 is evicted and its URL revoked
      expect(revoked).toEqual([u0])
      await svc.dispose()
      expect(revoked).toHaveLength(2)
    } finally {
      URL.createObjectURL = realCreate
      URL.revokeObjectURL = realRevoke
    }
  })

  it('removeFile cancels its work, empties its cache and destroys the document', async () => {
    const h = harness()
    h.svc.addFile('a', new Uint8Array(1))
    h.svc.addFile('b', new Uint8Array(1))
    const done = h.svc.thumbnail('a', 0, O)
    await tick()
    await tick()
    h.pending[0]!.finish()
    await done
    const inflight = h.svc.thumbnail('a', 1, O)
    await tick()
    await tick()
    h.svc.thumbnail('b', 0, O)
    await tick()
    await tick()
    await h.svc.removeFile('a')
    await expect(inflight).rejects.toSatisfy(isAbort)
    expect(h.svc.peek('a', 0, 160)).toBeUndefined()
    expect(h.destroyed).toEqual(['doc0'])
    expect(h.svc.stats().openDocs).toBe(1)
  })

  it('dispose destroys every document, drops the cache and refuses new work', async () => {
    const h = harness()
    h.svc.addFile('a', new Uint8Array(1))
    const p = h.svc.thumbnail('a', 0, O)
    await tick()
    await tick()
    h.pending[0]!.finish()
    await p
    await h.svc.dispose()
    expect(h.destroyed).toEqual(['doc0'])
    expect(h.svc.stats()).toMatchObject({ cacheEntries: 0, cacheBytes: 0, openDocs: 0 })
    await expect(h.svc.thumbnail('a', 0, O)).rejects.toSatisfy(isAbort)
  })

  it('a failed document open rejects the page and is retried next time', async () => {
    let calls = 0
    const svc = new ThumbService({
      open: async () => {
        if (calls++ === 0) throw new Error('boom')
        return { doc: 1, destroy: async () => undefined }
      },
      draw: async () => new Blob([new Uint8Array(1)]),
    })
    svc.addFile('a', new Uint8Array(1))
    await expect(svc.thumbnail('a', 0, O)).rejects.toThrow('boom')
    await tick()
    await expect(svc.thumbnail('a', 0, O)).resolves.toBeInstanceOf(Blob)
  })

  it('preview renders are not cached and carry the rotation', async () => {
    const seen: number[] = []
    const svc = new ThumbService({
      open: async () => ({ doc: 1, destroy: async () => undefined }),
      draw: async (_d, req) => {
        seen.push(req.rotationDelta)
        return new Blob([new Uint8Array(5)])
      },
    })
    svc.addFile('a', new Uint8Array(1))
    await svc.preview('a', 0, 90, 800, 1000)
    expect(seen).toEqual([90])
    expect(svc.stats().cacheEntries).toBe(0)
  })
})
