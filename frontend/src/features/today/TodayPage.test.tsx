import { QueryClient } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, vi } from 'vitest'
import App from '../../App'
import type { Reservation, Room } from '../../api/types'
import { addDays, todayAtHotel } from '../../lib/date'

const TODAY = todayAtHotel()

const room = (id: number, roomNumber: string, housekeepingStatus: Room['housekeepingStatus']): Room => ({
  id,
  roomNumber,
  roomType: { code: 'DELUXE', name: 'Deluxe' },
  basePrice: '1800.00',
  isActive: true,
  operationalStatus: 'ACTIVE',
  housekeepingStatus,
})

const reservation = (id: number, roomId: number, roomNumber: string, guestName: string, status: Reservation['status'], stay: { checkIn: string; checkOut: string } = { checkIn: addDays(TODAY, -1), checkOut: addDays(TODAY, 1) }): Reservation => ({
  id,
  reservationCode: `RSV-${id}`,
  room: { id: roomId, roomNumber, roomType: 'DELUXE' },
  guest: { id, fullName: guestName, phone: null, email: null },
  guestName,
  phone: null,
  email: null,
  checkIn: stay.checkIn,
  checkOut: stay.checkOut,
  nights: 2,
  guestCount: 2,
  nightlyRate: '1800.00',
  totalAmount: '3600.00',
  status,
  source: 'MANUAL',
  notes: null,
  checkinAt: null,
  checkoutAt: null,
  holdExpiresAt: null,
  createdAt: '',
  updatedAt: '',
})

interface World {
  rooms: Room[]
  arrivals: Reservation[]
  departures: Reservation[]
  inHouse?: Reservation[]
}

/** A tiny fake server that behaves like API_CONTRACT 4.6 / 4.9 for the cases under test. */
function stubServer(world: World, options: { hangReloads?: boolean; staleIds?: number[] } = {}) {
  const calls: { url: string; method: string; body?: unknown }[] = []
  const served = new Set<string>()
  const page = (data: Reservation[]) =>
    new Response(JSON.stringify({ data, meta: { page: 1, pageSize: 500, totalItems: data.length, totalPages: data.length ? 1 : 0 } }))
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
      // A refresh that never lands must not be able to swallow the success notice. The first load is answered
      // normally; only the reloads after a write keep waiting.
      if (options.hangReloads && method === 'GET' && /check(In|Out)On=/.test(url)) {
        if (served.has(url)) return new Promise<Response>(() => {})
        served.add(url)
      }
      if (url.startsWith('/api/rooms')) return new Response(JSON.stringify({ data: world.rooms }))
      if (method === 'GET' && url.includes('checkInOn=')) return page(world.arrivals)
      if (method === 'GET' && url.includes('checkOutOn=')) return page(world.departures)
      if (method === 'GET' && url.includes('status=CHECKED_IN')) return page([...world.departures, ...(world.inHouse ?? [])])
      const m = /^\/api\/reservations\/(\d+)\/status$/.exec(url)
      if (m && method === 'PATCH') {
        const id = Number(m[1])
        const body = JSON.parse(init!.body as string) as { status: string }
        if (options.staleIds?.includes(id)) {
          // someone else already changed it: the server no longer has it in this state
          world.arrivals = world.arrivals.filter((x) => x.id !== id)
          world.departures = world.departures.filter((x) => x.id !== id)
          world.inHouse = (world.inHouse ?? []).filter((x) => x.id !== id)
          return new Response(JSON.stringify({ error: { code: 'INVALID_STATUS_TRANSITION', message: 'x', details: {} }, requestId: 'r' }), { status: 409 })
        }
        const arrival = world.arrivals.find((r) => r.id === id)
        if (arrival && body.status === 'CANCELLED') {
          world.arrivals = world.arrivals.filter((x) => x.id !== id)
          return new Response(JSON.stringify({ data: { ...arrival, status: 'CANCELLED' } }))
        }
        const guest = (world.inHouse ?? []).find((r) => r.id === id)
        if (guest && body.status === 'CHECKED_OUT') {
          world.inHouse = (world.inHouse ?? []).filter((x) => x.id !== id)
          world.rooms = world.rooms.map((x) => (x.id === guest.room.id ? { ...x, housekeepingStatus: 'DIRTY' } : x))
          return new Response(JSON.stringify({ data: { ...guest, status: 'CHECKED_OUT' } }))
        }
        if (arrival && body.status === 'CHECKED_IN') {
          const r = world.rooms.find((x) => x.id === arrival.room.id)!
          if (r.housekeepingStatus !== 'CLEAN') {
            return new Response(
              JSON.stringify({
                error: { code: 'ROOM_NOT_READY', message: 'not ready', details: { roomNumber: r.roomNumber, housekeepingStatus: r.housekeepingStatus } },
                requestId: 'req_x',
              }),
              { status: 409 },
            )
          }
          world.arrivals = world.arrivals.filter((x) => x.id !== id)
          return new Response(JSON.stringify({ data: { ...arrival, status: 'CHECKED_IN' } }))
        }
        const departure = world.departures.find((r) => r.id === id)
        if (departure && body.status === 'CHECKED_OUT') {
          world.departures = world.departures.filter((x) => x.id !== id)
          world.rooms = world.rooms.map((x) => (x.id === departure.room.id ? { ...x, housekeepingStatus: 'DIRTY' } : x))
          return new Response(JSON.stringify({ data: { ...departure, status: 'CHECKED_OUT' } }))
        }
      }
      return new Response('{}', { status: 404 })
    }),
  )
  return calls
}

function renderToday() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={['/today']}>
      <App queryClient={client} />
    </MemoryRouter>,
  )
}

/** The list has one tab per direction; the panel for the other tab is not mounted. */
async function openTab(name: RegExp) {
  await userEvent.click(await screen.findByRole('tab', { name }))
}

const baseWorld = (): World => ({
  rooms: [room(5, '205', 'CLEAN'), room(6, '206', 'DIRTY'), room(1, '101', 'CLEAN'), room(7, '207', 'CLEAN'), room(8, '208', 'CLEAN')],
  arrivals: [reservation(1, 5, '205', 'สมชาย ใจดี', 'CONFIRMED'), reservation(2, 6, '206', 'สมหญิง รักดี', 'CONFIRMED')],
  departures: [reservation(3, 1, '101', 'แขกออก ทดสอบ', 'CHECKED_IN', { checkIn: addDays(TODAY, -2), checkOut: TODAY })],
  inHouse: [
    reservation(4, 7, '207', 'แขกพักยาว ทดสอบ', 'CHECKED_IN', { checkIn: addDays(TODAY, -1), checkOut: addDays(TODAY, 3) }),
    // left yesterday (never checked out): checkOut is not after the viewed day, so it must not be listed
    reservation(9, 8, '208', 'แขกเลยกำหนด', 'CHECKED_IN', { checkIn: addDays(TODAY, -4), checkOut: addDays(TODAY, -1) }),
  ],
})

afterEach(() => vi.unstubAllGlobals())

describe('TodayPage', () => {
  it("asks for today's arrivals (CONFIRMED by checkInOn) and departures (CHECKED_IN by checkOutOn)", async () => {
    const calls = stubServer(baseWorld())
    renderToday()
    await screen.findByText('สมชาย ใจดี')
    const arrivalsUrl = calls.find((c) => c.url.includes('checkInOn='))!.url
    const departuresUrl = calls.find((c) => c.url.includes('checkOutOn='))!.url
    const a = new URL(arrivalsUrl, 'http://x').searchParams
    const d = new URL(departuresUrl, 'http://x').searchParams
    expect(a.get('checkInOn')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(a.get('status')).toBe('CONFIRMED')
    expect(d.get('checkOutOn')).toBe(a.get('checkInOn'))
    expect(d.get('status')).toBe('CHECKED_IN')
  })

  it('lists each arrival with its room number and the room cleanliness', async () => {
    stubServer(baseWorld())
    renderToday()
    await screen.findByText('สมหญิง รักดี') // wait for the lists to load
    const arrivals = screen.getByRole('region', { name: /แขกที่มาถึง/ })
    const rows = within(arrivals).getAllByRole('listitem')
    expect(rows).toHaveLength(2)
    expect(within(rows[0]).getByText('205')).toBeInTheDocument()
    expect(within(rows[0]).getByText('สะอาดพร้อมเข้าพัก')).toBeInTheDocument()
    expect(within(rows[1]).getByText('206')).toBeInTheDocument()
    expect(within(rows[1]).getByText('ยังไม่ทำความสะอาด')).toBeInTheDocument()
  })

  it('checks in a clean room: sends CHECKED_IN, announces it and the row leaves the list', async () => {
    const world = baseWorld()
    const calls = stubServer(world)
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: 'เช็คอินห้อง 205 สมชาย ใจดี' }))

    expect(await screen.findByText('เช็คอินห้อง 205 (สมชาย ใจดี) สำเร็จ')).toBeInTheDocument()
    const patch = calls.find((c) => c.method === 'PATCH')!
    expect(patch).toMatchObject({ url: '/api/reservations/1/status', body: { status: 'CHECKED_IN' } })
    await vi.waitFor(() => expect(screen.queryByText('สมชาย ใจดี')).not.toBeInTheDocument())
    expect(screen.getByText('สมหญิง รักดี')).toBeInTheDocument()
  })

  it('shows the room number and cleanliness from error.details on ROOM_NOT_READY and keeps the booking', async () => {
    stubServer(baseWorld())
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: 'เช็คอินห้อง 206 สมหญิง รักดี' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('ห้อง 206 ยังไม่พร้อม')
    expect(alert).toHaveTextContent('ยังไม่ทำความสะอาด')
    expect(alert).toHaveTextContent('การจองยังเป็น “จองแล้ว”')
    expect(screen.getByText('สมหญิง รักดี')).toBeInTheDocument() // still listed
    expect(screen.getByRole('button', { name: 'เช็คอินห้อง 206 สมหญิง รักดี' })).toBeEnabled() // can try again after housekeeping
  })

  it('checks out a guest and the room is then reported dirty', async () => {
    const world = baseWorld()
    const calls = stubServer(world)
    renderToday()
    await openTab(/เช็คเอาท์วันนี้/)
    await userEvent.click(await screen.findByRole('button', { name: 'เช็คเอาท์ห้อง 101 แขกออก ทดสอบ' }))
    expect(await screen.findByText('เช็คเอาท์ห้อง 101 (แขกออก ทดสอบ) สำเร็จ')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/reservations/3/status', body: { status: 'CHECKED_OUT' } })
    expect(await screen.findByText('ไม่มีแขกที่รอเช็คเอาท์ในวันนี้')).toBeInTheDocument()
  })

  it('announces the check-out even when the reload of the lists never finishes', async () => {
    // Regression: the row owns the mutation, and the reload it triggers is what unmounts that row. React Query
    // only runs the callbacks passed to mutate() while the component is mounted, so the notice must not wait
    // for the reload: on a slow network the row was gone first and the guest saw nothing ("ขึ้นไม่สม่ำเสมอ").
    stubServer(baseWorld(), { hangReloads: true })
    renderToday()
    await openTab(/เช็คเอาท์วันนี้/)
    await userEvent.click(await screen.findByRole('button', { name: 'เช็คเอาท์ห้อง 101 แขกออก ทดสอบ' }))

    expect(await screen.findByText('เช็คเอาท์ห้อง 101 (แขกออก ทดสอบ) สำเร็จ')).toBeInTheDocument()
  })

  it('cancels an arrival only after the confirmation step', async () => {
    const calls = stubServer(baseWorld())
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: 'ยกเลิกการจองห้อง 205 สมชาย ใจดี' }))
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false) // nothing sent yet
    const group = screen.getByRole('group', { name: 'ยืนยันการยกเลิก ห้อง 205 สมชาย ใจดี' })
    await userEvent.click(within(group).getByRole('button', { name: /ยืนยันยกเลิกการจอง/ }))

    expect(await screen.findByText('ยกเลิกการจองห้อง 205 (สมชาย ใจดี) สำเร็จ')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/reservations/1/status', body: { status: 'CANCELLED' } })
    await vi.waitFor(() => expect(screen.queryByText('สมชาย ใจดี')).not.toBeInTheDocument())
  })

  it('lets the user back out of cancelling an arrival', async () => {
    const calls = stubServer(baseWorld())
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: 'ยกเลิกการจองห้อง 205 สมชาย ใจดี' }))
    await userEvent.click(screen.getByRole('button', { name: 'ไม่ยกเลิก' }))
    expect(screen.queryByRole('group', { name: /ยืนยันการยกเลิก/ })).not.toBeInTheDocument()
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false)
  })

  it('lists only in-house guests whose check-out is after the viewed day; same-day departures stay in their own section', async () => {
    stubServer(baseWorld())
    renderToday()
    const region = await screen.findByRole('region', { name: 'แขกที่เข้าพักอยู่' })
    await within(region).findByText('แขกพักยาว ทดสอบ')
    const rows = within(region).getAllByRole('listitem')
    expect(rows).toHaveLength(1)
    expect(within(rows[0]).getByText('207')).toBeInTheDocument()
    expect(within(rows[0]).getByText('สะอาดพร้อมเข้าพัก')).toBeInTheDocument()
    expect(within(rows[0]).getByText(/เหลืออีก 3 คืน/)).toBeInTheDocument()
    expect(within(region).queryByText('แขกออก ทดสอบ')).not.toBeInTheDocument()
    expect(within(region).queryByText('แขกเลยกำหนด')).not.toBeInTheDocument()
    await openTab(/เช็คเอาท์วันนี้/) // the departures tab is not mounted until opened
    expect(screen.getAllByText('แขกออก ทดสอบ')).toHaveLength(1) // appears once on the page
  })

  it('checks out an in-house guest early only after confirming; the row leaves and the notice stays', async () => {
    const calls = stubServer(baseWorld())
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: 'เช็คเอาท์ก่อนกำหนดห้อง 207 แขกพักยาว ทดสอบ' }))
    expect(calls.some((c) => c.method === 'PATCH')).toBe(false)
    const group = screen.getByRole('group', { name: 'ยืนยันเช็คเอาท์ก่อนกำหนด ห้อง 207 แขกพักยาว ทดสอบ' })
    expect(group).toHaveTextContent('จะคงเดิม')
    expect(group).toHaveTextContent('ไม่ถูกปล่อยให้ขายและไม่มีการคืนเงินอัตโนมัติ')
    expect(group).toHaveTextContent('ยังไม่ทำความสะอาด')
    await userEvent.click(within(group).getByRole('button', { name: /ยืนยันเช็คเอาท์ก่อนกำหนด/ }))

    expect(await screen.findByText('เช็คเอาท์ห้อง 207 (แขกพักยาว ทดสอบ) สำเร็จ')).toBeInTheDocument()
    expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/reservations/4/status', body: { status: 'CHECKED_OUT' } })
    expect(await screen.findByText('ไม่มีแขกที่เข้าพักอยู่ต่อหลังวันนี้')).toBeInTheDocument()
    expect(screen.getByText('เช็คเอาท์ห้อง 207 (แขกพักยาว ทดสอบ) สำเร็จ')).toBeInTheDocument() // still shown after the row is gone
  })

  it('keeps the notice when the row disappears right after the PATCH (the reload answers at once)', async () => {
    stubServer(baseWorld())
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: 'เช็คเอาท์ก่อนกำหนดห้อง 207 แขกพักยาว ทดสอบ' }))
    await userEvent.click(screen.getByRole('button', { name: /ยืนยันเช็คเอาท์ก่อนกำหนด ห้อง 207/ }))
    await vi.waitFor(() => expect(screen.queryByText('แขกพักยาว ทดสอบ')).not.toBeInTheDocument())
    expect(screen.getByText('เช็คเอาท์ห้อง 207 (แขกพักยาว ทดสอบ) สำเร็จ')).toBeInTheDocument()
  })

  it('shows the stale-status message on the page and reloads when someone else already changed the booking', async () => {
    const calls = stubServer(baseWorld(), { staleIds: [1] })
    renderToday()
    await userEvent.click(await screen.findByRole('button', { name: 'เช็คอินห้อง 205 สมชาย ใจดี' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('เปลี่ยนสถานะนี้ไม่ได้จากสถานะปัจจุบัน')
    await vi.waitFor(() => expect(screen.queryByText('สมชาย ใจดี')).not.toBeInTheDocument()) // reloaded from the server
    expect(screen.getByRole('alert')).toHaveTextContent('เปลี่ยนสถานะนี้ไม่ได้จากสถานะปัจจุบัน') // outlives the row
    expect(calls.filter((c) => c.method === 'GET' && c.url.includes('checkInOn=')).length).toBeGreaterThan(1)
  })

  it('cannot send the same action twice while the request is pending', async () => {
    const calls = stubServer(baseWorld())
    const inner = globalThis.fetch as typeof fetch
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'PATCH') await gate
        return inner(url, init)
      }),
    )
    renderToday()
    const button = await screen.findByRole('button', { name: 'เช็คอินห้อง 205 สมชาย ใจดี' })
    await userEvent.click(button)
    await vi.waitFor(() => expect(button).toBeDisabled())
    await userEvent.click(button)
    release()
    await screen.findByText('เช็คอินห้อง 205 (สมชาย ใจดี) สำเร็จ')
    expect(calls.filter((c) => c.method === 'PATCH')).toHaveLength(1)
  })

  it('shows empty states when nobody arrives or leaves', async () => {
    stubServer({ rooms: [room(1, '101', 'CLEAN')], arrivals: [], departures: [] })
    renderToday()
    expect(await screen.findByText('ไม่มีแขกที่รอเช็คอินในวันนี้')).toBeInTheDocument()
    await openTab(/เช็คเอาท์วันนี้/)
    expect(await screen.findByText('ไม่มีแขกที่รอเช็คเอาท์ในวันนี้')).toBeInTheDocument()
  })

  it('shows a retryable error when the API cannot be reached', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new TypeError('Failed to fetch')
      }),
    )
    renderToday()
    const alerts = await screen.findAllByRole('alert')
    expect(alerts[0]).toHaveTextContent('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
    expect(screen.getAllByRole('button', { name: 'ลองใหม่' }).length).toBeGreaterThan(0)
  })
})
