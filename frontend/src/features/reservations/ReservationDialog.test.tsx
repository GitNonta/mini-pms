import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, vi } from 'vitest'
import type { Reservation, Room } from '../../api/types'
import { addDays, formatDate, formatDateLong, todayAtHotel } from '../../lib/date'
import ReservationDialog from './ReservationDialog'

const rooms: Room[] = [
  { id: 5, roomNumber: '205', roomTypeId: 2, roomType: { code: 'DELUXE', name: 'Deluxe' }, basePrice: '1800.00', maxGuests: 3, isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'CLEAN' },
  { id: 7, roomNumber: '107', roomTypeId: 1, roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', maxGuests: 2, isActive: true, operationalStatus: 'OUT_OF_SERVICE', housekeepingStatus: 'CLEAN' },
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

/** Check in three days from today for three nights, picked on the calendar the way the front desk does. */
function fillValid() {
  const checkIn = addDays(todayAtHotel(), 3)
  const checkOut = addDays(checkIn, 3)
  fireEvent.change(screen.getByLabelText(/^ห้อง/), { target: { value: '5' } })
  fireEvent.change(screen.getByLabelText(/ชื่อแขก/), { target: { value: 'สมชาย ใจดี' } })
  fireEvent.change(screen.getByLabelText(/เบอร์โทร/), { target: { value: '081-234-5678' } }) // เบอร์โทรบังคับกรอก
  fireEvent.click(screen.getByLabelText(/วันเช็คอิน/))
  fireEvent.click(screen.getByRole('button', { name: formatDateLong(checkIn) }))
  fireEvent.click(screen.getByRole('button', { name: formatDateLong(checkOut) }))
  fireEvent.click(screen.getByRole('button', { name: 'ยืนยัน' }))
  fireEvent.change(screen.getByLabelText(/จำนวนผู้เข้าพัก/), { target: { value: '2' } })
  return { checkIn, checkOut }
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
  })

  it('picks a stay range on the calendar and restarts it when a day before check-in is picked', () => {
    stub(() => ok({}))
    setup()
    const start = addDays(todayAtHotel(), 2)
    const end = addDays(start, 2)

    fireEvent.click(screen.getByLabelText(/วันเช็คอิน/))
    fireEvent.click(screen.getByRole('button', { name: formatDateLong(start) }))
    fireEvent.click(screen.getByRole('button', { name: formatDateLong(end) }))
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยัน' }))
    expect(screen.getByLabelText(/วันเช็คอิน/)).toHaveTextContent(formatDate(start))
    expect(screen.getByLabelText(/วันเช็คเอาท์/)).toHaveTextContent(formatDate(end))
    expect(screen.getByText('จำนวนคืน: 2')).toBeInTheDocument()

    fireEvent.click(screen.getByLabelText(/วันเช็คอิน/))
    fireEvent.click(screen.getByRole('button', { name: formatDateLong(addDays(start, -1)) }))
    fireEvent.click(screen.getByRole('button', { name: 'ยืนยัน' }))
    expect(screen.queryByRole('button', { name: 'ยืนยัน' })).not.toBeInTheDocument()
    expect(screen.getByLabelText(/วันเช็คอิน/)).toHaveTextContent(formatDate(addDays(start, -1)))
    expect(screen.getByLabelText(/วันเช็คเอาท์/)).toHaveTextContent('เลือกวันที่')
  })

  it('posts a CONFIRMED booking by default and reports instant confirmation', async () => {
    const calls = stub(() => ok({ ...existing }, 201))
    const { onSaved, onClose } = setup()
    const { checkIn, checkOut } = fillValid()
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('สร้างการจอง RSV-20261224-001 แล้ว · ยืนยันการจองทันที'))
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.url).toBe('/api/reservations')
    expect(post.body).toEqual({
      roomId: 5,
      guestName: 'สมชาย ใจดี',
      phone: '+66812345678',
      email: null,
      checkIn,
      checkOut,
      guestCount: 2,
      notes: null,
      status: 'CONFIRMED',
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('holds the room for 15 minutes only when รอยืนยันการจอง is ticked', async () => {
    const calls = stub(() => ok({ ...existing, status: 'PENDING', holdExpiresAt: '2026-12-24T04:00:00.000Z' }, 201))
    const { onSaved, onClose } = setup()
    const { checkIn, checkOut } = fillValid()
    await userEvent.click(screen.getByRole('checkbox', { name: 'รอยืนยันการจอง' }))
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('สร้างการจอง RSV-20261224-001 แล้ว · ถือห้องถึง 11:00 น.'))
    const post = calls.find((c) => c.method === 'POST')!
    expect(post.url).toBe('/api/reservations')
    expect(post.body).toEqual({
      roomId: 5,
      guestName: 'สมชาย ใจดี',
      phone: '+66812345678',
      email: null,
      checkIn,
      checkOut,
      guestCount: 2,
      notes: null,
      status: 'PENDING',
    })
    expect(onClose).toHaveBeenCalled()
  })

  it('keeps everything the user typed when the API answers 409 RESERVATION_CONFLICT', async () => {
    stub(() => fail('RESERVATION_CONFLICT', 'Room 205 is not available.', 409, { roomId: 5 }))
    const { onClose, onSaved } = setup()
    const { checkOut } = fillValid()
    fireEvent.change(screen.getByLabelText(/หมายเหตุ/), { target: { value: 'ขอเตียงเสริม' } })
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))

    const alert = await screen.findByText(/ห้องนี้ไม่ว่างในช่วงวันที่เลือก/)
    expect(alert).toBeInTheDocument()
    expect(screen.getByText(/ข้อมูลที่กรอกยังอยู่ครบ/)).toBeInTheDocument()
    expect(screen.getByLabelText(/ชื่อแขก/)).toHaveValue('สมชาย ใจดี')
    expect(screen.getByLabelText(/หมายเหตุ/)).toHaveValue('ขอเตียงเสริม')
    expect(screen.getByLabelText(/วันเช็คเอาท์/)).toHaveTextContent(formatDate(checkOut))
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
  it('shows the nights and price for an existing booking and PATCHes edits', async () => {
    const calls = stub(() => ok({ ...existing, guestName: 'สมหญิง' }))
    const { onSaved } = setup({ reservation: existing })
    expect(screen.getByText('จำนวนคืน: 3')).toBeInTheDocument()
    expect(screen.getByText('ยอดประมาณการ: ฿5,400.00')).toBeInTheDocument()
    expect(screen.getByLabelText(/ชื่อแขก/)).toHaveValue('สมชาย ใจดี')
    expect(screen.queryByRole('checkbox', { name: 'รอยืนยันการจอง' })).not.toBeInTheDocument() // create-only option

    fireEvent.change(screen.getByLabelText(/ชื่อแขก/), { target: { value: 'สมหญิง' } })
    await userEvent.click(screen.getByRole('button', { name: 'บันทึก' }))
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled())

    const patch = calls.find((c) => c.method === 'PATCH')!
    expect(patch.url).toBe('/api/reservations/101')
    expect(patch.body).toMatchObject({ roomId: 5, guestName: 'สมหญิง', phone: '+66812345678' })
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
    expect(screen.getByText(/ห้องนี้ถูกถือไว้ถึง/)).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'ยืนยันการจอง' }))
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('ยืนยันการจอง RSV-20261224-001 แล้ว'))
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

describe('ReservationDialog — front desk action', () => {
  it('keeps check-in closed until the check-in date and says when it opens', () => {
    stub(() => ok({}))
    const checkIn = addDays(todayAtHotel(), 3)
    setup({ reservation: { ...existing, checkIn, checkOut: addDays(checkIn, 3) } })

    expect(screen.getByRole('button', { name: 'เช็คอิน' })).toBeDisabled()
    expect(screen.getByText(new RegExp(`เปิดให้เช็คอินเมื่อถึงวันที่`))).toBeInTheDocument()
  })

  it('checks the guest in and turns the same action into check-out', async () => {
    const today = todayAtHotel()
    const calls = stub(() => ok({ ...existing, status: 'CHECKED_IN', checkIn: today, checkinAt: '2026-12-03T05:10:00.000Z' }))
    setup({ reservation: { ...existing, checkIn: today } })

    await userEvent.click(screen.getByRole('button', { name: 'เช็คอิน' }))
    expect(await screen.findByRole('button', { name: 'เช็คเอาต์' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('เช็คอินห้อง 205 แล้ว')
    expect(screen.queryByRole('button', { name: 'เช็คอิน' })).not.toBeInTheDocument()
    expect(calls[0]).toMatchObject({ url: '/api/reservations/101/status', method: 'PATCH', body: { status: 'CHECKED_IN' } })
  })

  it('checks out, tells the user housekeeping was notified, and offers no further action', async () => {
    const calls = stub(() => ok({ ...existing, status: 'CHECKED_OUT', checkoutAt: '2026-12-03T09:40:00.000Z' }))
    setup({ reservation: { ...existing, status: 'CHECKED_IN' } })

    await userEvent.click(screen.getByRole('button', { name: 'เช็คเอาต์' }))
    expect(await screen.findByText(/แจ้งแม่บ้านเข้าคิวทำความสะอาดห้อง 205 แล้ว/)).toBeInTheDocument()
    expect(screen.getByText(/สะอาดพร้อมเข้าพัก/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'เช็คเอาต์' })).not.toBeInTheDocument()
    expect(calls[0]).toMatchObject({ url: '/api/reservations/101/status', body: { status: 'CHECKED_OUT' } })
  })

  it('explains a dirty room when check-in is refused, using the details the API sent', async () => {
    stub(() => fail('ROOM_NOT_READY', 'Room is not ready.', 409, { roomNumber: '205', housekeepingStatus: 'DIRTY' }))
    setup({ reservation: { ...existing, checkIn: todayAtHotel() } })

    await userEvent.click(screen.getByRole('button', { name: 'เช็คอิน' }))
    expect(await screen.findByText(/ห้อง 205 ยังไม่พร้อม \(ความสะอาด: ยังไม่ทำความสะอาด\)/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'เช็คอิน' })).toBeEnabled()
  })
})
