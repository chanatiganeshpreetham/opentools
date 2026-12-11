import { api, ApiError } from './client'

afterEach(() => vi.unstubAllGlobals())

describe('api client', () => {
  it('returns tools on success', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('[]', { status: 200 })))
    await expect(api.listTools()).resolves.toEqual([])
  })

  it('maps the error envelope to ApiError', async () => {
    const body = { error: { code: 'not_found', message: 'Nope.', request_id: 'abc' } }
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status: 404 })),
    )
    await expect(api.listTools()).rejects.toMatchObject({
      code: 'not_found',
      status: 404,
      requestId: 'abc',
    })
  })

  it('handles non-JSON error bodies', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('<html>', { status: 502 })))
    await expect(api.listTools()).rejects.toMatchObject({ code: 'http_error', status: 502 })
  })

  it('maps network failure', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('fail')))
    const err = await api.listTools().catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({ code: 'network_error' })
  })
})
