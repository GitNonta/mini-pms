import { afterEach, vi } from 'vitest'
import { api, ApiError } from './client'

function mockFetch(impl: (url: string, init?: RequestInit) => Promise<Response> | Response) {
  const fn = vi.fn(async (url: string, init?: RequestInit) => impl(url, init))
  vi.stubGlobal('fetch', fn)
  return fn
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

afterEach(() => vi.unstubAllGlobals())

describe('api client', () => {
  it('builds /api URLs with query params and skips empty values', async () => {
    const fetchMock = mockFetch(() => json({ data: [] }))
    await api.get('/reservations', { checkInOn: '2026-12-27', status: 'CONFIRMED', roomId: undefined, from: '' })
    expect(fetchMock.mock.calls[0][0]).toBe('/api/reservations?checkInOn=2026-12-27&status=CONFIRMED')
  })

  it('sends JSON bodies with a content type', async () => {
    const fetchMock = mockFetch(() => json({ data: {} }, 201))
    await api.post('/reservations', { guestName: 'สมชาย ใจดี' })
    const init = fetchMock.mock.calls[0][1]!
    expect(init.method).toBe('POST')
    expect((init.headers as Record<string, string>)['Content-Type']).toBe('application/json')
    expect(init.body).toBe(JSON.stringify({ guestName: 'สมชาย ใจดี' }))
  })

  it('does not set a content type for multipart uploads', async () => {
    const fetchMock = mockFetch(() => json({ data: {} }))
    const form = new FormData()
    form.append('file', new Blob(['a,b']), 'x.csv')
    await api.upload('/imports/reservations/preview', form)
    const init = fetchMock.mock.calls[0][1]!
    expect((init.headers as Record<string, string>)['Content-Type']).toBeUndefined()
    expect(init.body).toBe(form)
  })

  it('maps the contract error shape to ApiError, keeping details', async () => {
    mockFetch(() =>
      json(
        {
          error: {
            code: 'ROOM_NOT_READY',
            message: 'Room 206 is not ready.',
            details: { roomNumber: '206', housekeepingStatus: 'DIRTY' },
          },
          requestId: 'req_1',
        },
        409,
      ),
    )
    const err = await api.patch('/reservations/1/status', { status: 'CHECKED_IN' }).catch((e: unknown) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err).toMatchObject({
      status: 409,
      code: 'ROOM_NOT_READY',
      requestId: 'req_1',
      details: { roomNumber: '206', housekeepingStatus: 'DIRTY' },
    })
  })

  it('turns a non-JSON 500 into INTERNAL_ERROR', async () => {
    mockFetch(() => new Response('<html>oops</html>', { status: 500 }))
    await expect(api.get('/rooms')).rejects.toMatchObject({ status: 500, code: 'INTERNAL_ERROR' })
  })

  it('turns a network failure into NETWORK_ERROR with status 0', async () => {
    mockFetch(() => {
      throw new TypeError('Failed to fetch')
    })
    await expect(api.get('/rooms')).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
  })
})
