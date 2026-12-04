import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, vi } from 'vitest'
import type { Reservation, Room } from '../../api/types'
import { addDays, todayAtHotel } from '../../lib/date'
import ReservationDialog from './ReservationDialog'

const rooms: Room[] = [
  { id: 5, roomNumber: '205', roomType: { code: 'DELUXE', name: 'Deluxe' }, basePrice: '1800.00', isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'CLEAN' },
  { id: 7, roomNumber: '107', roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', isActive: true, operationalStatus: 'OUT_OF_SERVICE', housekeepingStatus: 'CLEAN' },
]

const existing: Reservation = {
  id: 101,
  reservationCode: 'RSV-20261224-001',
  room: { id: 5, roomNumber: '205', roomType: 'DELUXE' },
  guest: { id: 1, fullName: 'สมชาย ใจดี', phone: null, email: null },
  guestName: 'สมชาย ใจดี',
  phone: '081-234-5678',
  email: null,
  checkIn: '2026-12-24',
  checkOut: '2026-12-27',
  nights: 3,
  guestCount: 2,
  nightlyRate: '1800.00',
  totalAmount: '5400.00',
  status: 'CONFIRMED',
  source: 'MANUAL',
  notes: null,
  checkinAt: null,
  checkoutAt: null,
  holdExpiresAt: null,
  createdAt: '',
  updatedAt: '',
}

type Handler = (url: string, init: RequestInit) => Response

function stub(handler: Handler) {
  const calls: { url: string; method: string; body: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, method: init.method ?? 'GET', body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined })
      return handler(url, init)
    }),
  )
  return calls
}

const ok = (data: unknown, status = 200) => new Response(JSON.stringify({ data }), { status })
const fail = (code: string, message: string, status: number, details?: unknown) =>
  new Response(JSON.stringify({ error: { code, message, details }, requestId: 'req_t' }), { status })

function setup(props: Partial<Parameters<typeof ReservationDialog>[0]> = {}) {
  const onClose = vi.fn()
  const onSaved = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  render(
    <QueryClientProvider client={client}>
      <ReservationDialog rooms={rooms} onClose={onClose} onSaved={onSaved} {...props} />
    </QueryClientProvider>,
  )
  return { onClose, onSaved }
}

function fillValid() {
  fireEvent.change(screen.getByLabelText(/^ห้อง/), { target: { value: '5' } })
  fireEvent.change(screen.getByLabelText(/ชื่อแขก/), { target: { value: 'สมชาย ใจดี' } })
  fireEvent.change(screen.getByLabelText(/วันเช็คอิน/), { target: { value: '2026-12-24' } })
  fireEvent.change(screen.getByLabelText(/วันเช็คเอาท์/), { target: { value: '2026-12-27' } })
  fireEvent.change(screen.getByLabelText(/จำนวนผู้เข้าพัก/), { target: { value: '2' } })
}

afterEach(() => vi.unstubAllGlobals())

describe('ReservationDialog — create', () => {
  it('blocks an invalid form, shows field errors and focuses the first invalid field without calling the API', async () => {
    const calls = stub(() => ok({}))
    setup()
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(calls).toHaveLength(0)
    expect(screen.getByText('กรุณาเลือกห้อง')).toBeInTheDocument()
    expect(screen.getByText('กรุณากรอกชื่อแขก')).toBeInTheDocument()
    expect(screen.getByLabelText(/^ห้อง/)).toHaveFocus()
    expect(screen.getByLabelText(/ชื่อแขก/)).toHaveAttribute('aria-invalid', 'true')
  })

  it('shows nights and an estimate while typing, labelled as an estimate', () => {
    stub(() => ok({}))
    setup()
    fillValid()
    expect(screen.getByText('จำนวนคืน: 3')).toBeInTheDocument()
    expect(screen.getByText('ยอดประมาณการ: ฿5,400.00')).toBeInTheDocument()
    expect(screen.getByText(/เซิร์ฟเวอร์เป็นผู้คำนวณยอดจริง/)).toBeInTheDocument()
  })

  it('posts contract fields plus a PENDING hold request and reports success', async () => {
    const calls = stub(() => ok({ ...existing }, 201))
    const { onSaved, onClose } = setup()
    fillValid()
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('สร้างการจอง RSV-20261224-001 แล้ว · ถือห้องถึง 15 นาที'))
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.url).toBe('/api/reservations')
    expect(post.body).toEqual({
      roomId: 5,
      guestName: 'สมชาย ใจดี',
      phone: null,
      email: null,
      checkIn: '2026-12-24',
      checkOut: '2026-12-27',
      guestCount: 2,
      notes: null,
      status: 'PENDING',
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps everything the user typed when the API answers 409 RESERVATION_CONFLICT', async () => {
    stub(() => fail('RESERVATION_CONFLICT', 'Room 205 is not available.', 409, { roomId: 5 }))
    const { onClose, onSaved } = setup()
    fillValid()
    fireEvent.change(screen.getByLabelText(/หมายเหตุ/), { target: { value: 'ขอเตียงเสริม' } })
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    const alert = await screen.findByText(/ห้องนี้ไม่ว่างในช่วงวันที่เลือก/)
    expect(alert).toBeInTheDocument()
    expect(screen.getByText(/ข้อมูลที่กรอกยังอยู่ครบ/)).toBeInTheDocument()
    expect(screen.getByLabelText(/ชื่อแขก/)).toHaveValue('สมชาย ใจดี')
    expect(screen.getByLabelText(/หมายเหตุ/)).toHaveValue('ขอเตียงเสริม')
    expect(screen.getByLabelText(/วันเช็คเอาท์/)).toHaveValue('2026-12-27')
    expect(onClose).not.toHaveBeenCalled()
    expect(onSaved).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'บันทึก' })).toBeEnabled() // the user can fix and retry
  })

  it('explains a closed room (ROOM_NOT_BOOKABLE) from the API instead of blocking it in the UI', async () => {
    stub(() => fail('ROOM_NOT_BOOKABLE', 'Room is out of service.', 409))
    setup()
    fillValid()
    fireEvent.change(screen.getByLabelText(/^ห้อง/), { target: { value: '7' } })
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    expect(await screen.findByText(/ห้องนี้ปิดให้บริการหรือปิดซ่อม/)).toBeInTheDocument()
  })
})

describe('ReservationDialog — edit and cancel', () => {
  it('shows server-calculated nights and total for an existing booking and PATCHes edits', async () => {
    const calls = stub(() => ok({ ...existing, guestName: 'สมหญิง' }))
    const { onSaved } = setup({ reservation: existing })
    expect(screen.getByText('฿5,400.00')).toBeInTheDocument()
    expect(screen.getByLabelText(/ชื่อแขก/)).toHaveValue('สมชาย ใจดี')

    fireEvent.change(screen.getByLabelText(/ชื่อแขก/), { target: { value: 'สมหญิง' } })
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled())

    const patch = calls.find((c) => c.method === 'PATCH')!
    expect(patch.url).toBe('/api/reservations/101')
    expect(patch.body).toMatchObject({ roomId: 5, guestName: 'สมหญิง', phone: '081-234-5678' })
  })

  it('asks for confirmation before cancelling, then PATCHes status CANCELLED', async () => {
    const calls = stub(() => ok({ ...existing, status: 'CANCELLED' }))
    const { onSaved } = setup({ reservation: existing })

    await userEvent.click(screen.getByRole('button', { name: 'ยกเลิกการจอง' }))
    expect(calls).toHaveLength(0) // nothing sent yet
    expect(screen.getByRole('group', { name: 'ยืนยันการยกเลิก' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันยกเลิกการจอง' }))
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('ยกเลิกการจอง RSV-20261224-001 แล้ว'))
    expect(calls[0]).toMatchObject({ url: '/api/reservations/101/status', method: 'PATCH', body: { status: 'CANCELLED' } })
  })

  it('lets the user back out of a cancellation', async () => {
    const calls = stub(() => ok({}))
    setup({ reservation: existing })
    await userEvent.click(screen.getByRole('button', { name: 'ยกเลิกการจอง' }))
    await userEvent.click(screen.getByRole('button', { name: 'ไม่ยกเลิก' }))
    expect(screen.queryByRole('group', { name: 'ยืนยันการยกเลิก' })).not.toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('confirms a pending hold and reports it', async () => {
    const calls = stub(() => ok({ ...existing, status: 'CONFIRMED', holdExpiresAt: null }))
    const { onSaved } = setup({
      reservation: { ...existing, status: 'PENDING', holdExpiresAt: new Date(Date.now() + 10 * 60_000).toISOString() },
    })
    expect(screen.getByText(/ยังไม่ยืนยัน · ถือห้องถึง/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันการจองห้อง 205 สมชาย ใจดี' }))
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('ยืนยันการจองห้อง 205 (สมชาย ใจดี) สำเร็จ'))
    expect(calls[0]).toMatchObject({ url: '/api/reservations/101/status', method: 'PATCH', body: { status: 'CONFIRMED' } })
  })

  it('opens a checked-in booking read-only: no save and no cancel', () => {
    stub(() => ok({}))
    setup({ reservation: { ...existing, status: 'CHECKED_IN' } })
    expect(screen.getByRole('heading', { name: 'รายละเอียดการจอง' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'บันทึก' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ยกเลิกการจอง' })).not.toBeInTheDocument()
    expect(screen.getByText('เข้าพักอยู่')).toBeInTheDocument()
  })
})

const TODAY = todayAtHotel()
const inHouse = (checkOut: string): Reservation => ({ ...existing, status: 'CHECKED_IN', checkIn: addDays(TODAY, -2), checkOut })

describe('ReservationDialog — check-in', () => {
  it('checks in a confirmed booking on any date: sends CHECKED_IN, closes and reports it', async () => {
    const calls = stub(() => ok({ ...existing, status: 'CHECKED_IN' }))
    const { onSaved } = setup({ reservation: { ...existing, checkIn: addDays(TODAY, 5), checkOut: addDays(TODAY, 7) } })
    await userEvent.click(screen.getByRole('button', { name: 'เช็คอินห้อง 205 สมชาย ใจดี' }))
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('เช็คอินห้อง 205 (สมชาย ใจดี) สำเร็จ'))
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ url: '/api/reservations/101/status', method: 'PATCH', body: { status: 'CHECKED_IN' } })
    expect(screen.getByRole('dialog', { hidden: true })).not.toHaveAttribute('open')
  })

  it('on a dirty room shows the room number and cleanliness, keeps the booking confirmed and the dialog open with typed values', async () => {
    stub(() => fail('ROOM_NOT_READY', 'not ready', 409, { roomNumber: '205', housekeepingStatus: 'DIRTY' }))
    const { onSaved, onClose } = setup({ reservation: existing })
    fireEvent.change(screen.getByLabelText(/หมายเหตุ/), { target: { value: 'ขอเตียงเสริม' } })
    await userEvent.click(screen.getByRole('button', { name: 'เช็คอินห้อง 205 สมชาย ใจดี' }))

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('ห้อง 205 ยังไม่พร้อม')
    expect(alert).toHaveTextContent('ความสะอาด: ยังไม่ทำความสะอาด')
    expect(alert).toHaveTextContent('การจองยังเป็น “จองแล้ว”')
    expect(screen.getByLabelText(/หมายเหตุ/)).toHaveValue('ขอเตียงเสริม')
    expect(onSaved).not.toHaveBeenCalled()
    expect(onClose).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'เช็คอินห้อง 205 สมชาย ใจดี' })).toBeEnabled()
  })

  it('shows the Thai stale-status message when someone else already changed the booking', async () => {
    stub(() => fail('INVALID_STATUS_TRANSITION', 'x', 409))
    const { onSaved } = setup({ reservation: existing })
    await userEvent.click(screen.getByRole('button', { name: 'เช็คอินห้อง 205 สมชาย ใจดี' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('เปลี่ยนสถานะนี้ไม่ได้จากสถานะปัจจุบัน')
    expect(onSaved).not.toHaveBeenCalled()
  })

  it('cannot send check-in twice while the request is pending', async () => {
    let release: () => void = () => {}
    const gate = new Promise<void>((r) => (release = r))
    const calls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        calls.push(url)
        await gate
        return ok({ ...existing, status: 'CHECKED_IN' })
      }),
    )
    const { onSaved } = setup({ reservation: existing })
    const button = screen.getByRole('button', { name: 'เช็คอินห้อง 205 สมชาย ใจดี' })
    await userEvent.click(button)
    await vi.waitFor(() => expect(button).toBeDisabled())
    await userEvent.click(button)
    release()
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledTimes(1))
    expect(calls).toHaveLength(1)
  })
})

describe('ReservationDialog — check-out', () => {
  it('early check-out needs confirmation, warns that dates and total stay, and sends CHECKED_OUT only after confirming', async () => {
    const calls = stub(() => ok({ ...existing, status: 'CHECKED_OUT' }))
    const { onSaved } = setup({ reservation: inHouse(addDays(TODAY, 2)) })
    expect(screen.queryByRole('button', { name: 'บันทึก' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'เช็คเอาท์ก่อนกำหนดห้อง 205 สมชาย ใจดี' }))
    expect(calls).toHaveLength(0)
    const group = screen.getByRole('group', { name: 'ยืนยันเช็คเอาท์ก่อนกำหนด ห้อง 205 สมชาย ใจดี' })
    expect(group).toHaveTextContent('จะคงเดิมตามที่จองไว้')
    expect(group).toHaveTextContent('ไม่ถูกปล่อยให้ขายและไม่มีการคืนเงินอัตโนมัติ')
    expect(group).toHaveTextContent('ยังไม่ทำความสะอาด')

    await userEvent.click(within(group).getByRole('button', { name: /ยืนยันเช็คเอาท์ก่อนกำหนด/ }))
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('เช็คเอาท์ห้อง 205 (สมชาย ใจดี) สำเร็จ'))
    expect(calls).toHaveLength(1)
    expect(calls[0]).toMatchObject({ url: '/api/reservations/101/status', method: 'PATCH', body: { status: 'CHECKED_OUT' } })
  })

  it('lets the user back out of an early check-out', async () => {
    const calls = stub(() => ok({}))
    setup({ reservation: inHouse(addDays(TODAY, 2)) })
    await userEvent.click(screen.getByRole('button', { name: 'เช็คเอาท์ก่อนกำหนดห้อง 205 สมชาย ใจดี' }))
    await userEvent.click(screen.getByRole('button', { name: 'ไม่เช็คเอาท์' }))
    expect(screen.queryByRole('group', { name: /ยืนยันเช็คเอาท์ก่อนกำหนด/ })).not.toBeInTheDocument()
    expect(calls).toHaveLength(0)
  })

  it('normal check-out (check-out date is today) sends at once with no extra confirmation', async () => {
    const calls = stub(() => ok({ ...existing, status: 'CHECKED_OUT' }))
    const { onSaved } = setup({ reservation: inHouse(TODAY) })
    await userEvent.click(screen.getByRole('button', { name: 'เช็คเอาท์ห้อง 205 สมชาย ใจดี' }))
    expect(screen.queryByRole('group', { name: /ยืนยัน/ })).not.toBeInTheDocument()
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('เช็คเอาท์ห้อง 205 (สมชาย ใจดี) สำเร็จ'))
    expect(calls[0]).toMatchObject({ method: 'PATCH', body: { status: 'CHECKED_OUT' } })
  })

  it.each(['CHECKED_OUT', 'CANCELLED'] as const)('opens a %s booking read-only with no actions', (status) => {
    stub(() => ok({}))
    setup({ reservation: { ...existing, status } })
    expect(screen.getByRole('heading', { name: 'รายละเอียดการจอง' })).toBeInTheDocument()
    for (const name of [/บันทึก/, /เช็คอิน/, /เช็คเอาท์/, /ยกเลิกการจอง/]) {
      expect(screen.queryByRole('button', { name })).not.toBeInTheDocument()
    }
    expect(screen.getByRole('button', { name: 'ปิด' })).toBeInTheDocument()
  })
})
