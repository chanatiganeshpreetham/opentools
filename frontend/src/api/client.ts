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

async function request<T>(path: string, signal?: AbortSignal): Promise<T> {
  let res: Response
  try {
    res = await fetch(`${BASE}${path}`, { signal })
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
  return (await res.json()) as T
}

export const api = {
  listTools: (signal?: AbortSignal) => request<ToolDefinition[]>('/tools', signal),
}
