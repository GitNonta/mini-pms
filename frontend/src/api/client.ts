import type { ApiErrorBody } from './types'
import type { QueryClient } from '@tanstack/react-query'

let queryClient: QueryClient | null = null

/** ใช้ queryClient จาก bindQueryClient (ถ้ายังไม่ bind = null) */
export function getQueryClient(): QueryClient | null {
  return queryClient
}

/** ข้อผิดพลาดที่โยนให้ทุกคำขอ API ที่ล้มเหลว รวมถึงกรณีเน็ตเวิร์กพัง (status 0) */
export class ApiError extends Error {
  readonly status: number
  readonly code: string
  readonly details: Record<string, unknown>
  readonly requestId?: string

  constructor(init: { status: number; code: string; message: string; details?: Record<string, unknown>; requestId?: string }) {
    super(init.message)
    this.name = 'ApiError'
    this.status = init.status
    this.code = init.code
    this.details = init.details ?? {}
    this.requestId = init.requestId
  }
}

type Query = Record<string, string | number | undefined>

function buildUrl(path: string, query?: Query): string {
  const params = new URLSearchParams()
  for (const [key, value] of Object.entries(query ?? {})) {
    if (value !== undefined && value !== '') params.set(key, String(value))
  }
  const qs = params.toString()
  return `/api${path}${qs ? `?${qs}` : ''}`
}

function isErrorBody(value: unknown): value is ApiErrorBody {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false
  const err = (value as { error: unknown }).error
  return typeof err === 'object' && err !== null && typeof (err as { code?: unknown }).code === 'string'
}

async function parseJson(res: Response): Promise<unknown> {
  try {
    return await res.json()
  } catch {
    return undefined
  }
}

async function request<T>(method: string, path: string, opts: { query?: Query; body?: unknown; form?: FormData } = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  let body: BodyInit | undefined
  if (opts.form) {
    body = opts.form // เบราว์เซอร์ตั้ง multipart boundary เอง
  } else if (opts.body !== undefined) {
    headers['Content-Type'] = 'application/json'
    body = JSON.stringify(opts.body)
  }

  let res: Response
  try {
    res = await fetch(buildUrl(path, opts.query), { method, headers, body })
  } catch {
    throw new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Cannot reach the server.' })
  }

  const json = await parseJson(res)
  if (!res.ok) {
    if (isErrorBody(json)) {
      throw new ApiError({ status: res.status, ...json.error, requestId: json.requestId })
    }
    throw new ApiError({
      status: res.status,
      code: res.status >= 500 ? 'INTERNAL_ERROR' : 'UNKNOWN_ERROR',
      message: `Request failed (${res.status}).`,
    })
  }
  return json as T
}

export const api = {
  get: <T>(path: string, query?: Query) => request<T>('GET', path, { query }),
  post: <T>(path: string, body?: unknown) => request<T>('POST', path, { body }),
  patch: <T>(path: string, body: unknown) => request<T>('PATCH', path, { body }),
  delete: <T>(path: string) => request<T>('DELETE', path),
  upload: <T>(path: string, form: FormData) => request<T>('POST', path, { form }),
}

/** เชื่อม queryClient เข้ากับ module นี้ (เรียกครั้งเดียวจากจุด mount แอป) */
export function bindQueryClient(client: QueryClient): void {
  queryClient = client
}
