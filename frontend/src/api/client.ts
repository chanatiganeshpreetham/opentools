import type { components } from './schema'

export type ToolDefinition = components['schemas']['ToolDefinition']
export type ErrorResponse = components['schemas']['ErrorResponse']

const BASE = import.meta.env.VITE_API_BASE_URL ?? '/api/v1'

export class ApiError extends Error {
  constructor(
    message: string,
    readonly code: string,
    readonly status: number,
    readonly requestId?: string | null,
  ) {
    super(message)
  }
}

export async function send(path: string, init: RequestInit): Promise<Response> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, init)
  } catch (e) {
    if (e instanceof DOMException && e.name === 'AbortError') throw e
    throw new ApiError('Cannot reach the server.', 'network_error', 0)
  }
  if (!res.ok) {
    let body: ErrorResponse | undefined
    try {
      body = (await res.json()) as ErrorResponse
    } catch {
      /* non-JSON error body */
    }
    throw new ApiError(
      body?.error.message ?? 'Request failed.',
      body?.error.code ?? 'http_error',
      res.status,
      body?.error.request_id,
    )
  }
  return res
}

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  return (await (await send(path, { signal })).json()) as T
}

export interface OptimizeResult {
  bytes: Uint8Array
  originalSize: number
  optimizedSize: number
  reduced: boolean
}

export const api = {
  listTools: (signal?: AbortSignal) => request<ToolDefinition[]>('/tools', signal),
  /** Uploads the PDF to the server (raw body). The server deletes it right after processing. */
  async optimizePdf(data: Uint8Array, signal?: AbortSignal): Promise<OptimizeResult> {
    const res = await send('/tools/optimize-pdf', {
      method: 'POST',
      headers: { 'Content-Type': 'application/pdf' },
      body: data as BodyInit,
      signal,
    })
    const bytes = new Uint8Array(await res.arrayBuffer())
    return {
      bytes,
      originalSize: Number(res.headers.get('X-Original-Size') ?? data.length),
      optimizedSize: Number(res.headers.get('X-Optimized-Size') ?? bytes.length),
      reduced: res.headers.get('X-Optimization-Result') === 'reduced',
    }
  },
}
