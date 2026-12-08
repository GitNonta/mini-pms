import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, vi } from 'vitest'
import type { Room } from '../../api/types'
import { addDays, formatDateLong, todayAtHotel } from '../../lib/date'
import { CreateBookingProvider, useCreateBooking } from '../../components/CreateBooking'
import CreateReservationWizard from './CreateReservationWizard'

const today = todayAtHotel()
const checkIn = addDays(today, 3)
const checkOut = addDays(checkIn, 2)

const roomMeta: Room[] = [
  { id: 5, roomNumber: '205', roomTypeId: 2, roomType: { code: 'DELUXE', name: 'Deluxe' }, basePrice: '1800.00', maxGuests: 3, isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'CLEAN' },
  { id: 1, roomNumber: '101', roomTypeId: 1, roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', maxGuests: 2, isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'CLEAN' },
  { id: 2, roomNumber: '102', roomTypeId: 1, roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', maxGuests: 2, isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'DIRTY' },
]

type Handler = (url: string, init: RequestInit) => Response

function stub(handler: Handler) {
  const calls: { url: string; method: string; body: unknown }[] = []
  const fn = vi.fn(async (url: string | URL, init: RequestInit = {} as RequestInit) => {
    const u = String(url)
    calls.push({ url: u, method: init.method ?? 'GET', body: typeof init.body === 'string' ? JSON.parse(init.body) : undefined })
    return handler(u, init)
  })
  vi.stubGlobal('fetch', fn)
  return calls
}

const ok = (data: unknown, status = 200) =>
  new Response(JSON.stringify({ data }), { status, headers: { 'Content-Type': 'application/json' } })
const fail = (code: string, message: string, status: number) =>
  new Response(JSON.stringify({ error: { code, message }, requestId: 'req_t' }), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })

const createdReservation = {
  id: 101,
  reservationCode: 'RSV-20261224-001',
  room: { id: 5, roomNumber: '205', roomType: 'DELUXE' },
  guest: { id: 1, fullName: 'สมชาย ใจดี', phone: null, email: null },
  guestName: 'สมชาย ใจดี',
  phone: null,
  email: null,
  checkIn,
  checkOut,
  nights: 2,
  guestCount: 2,
  nightlyRate: '1800.00',
  totalAmount: '3600.00',
  status: 'CONFIRMED',
  source: 'MANUAL',
  notes: null,
  checkinAt: null,
  checkoutAt: null,
  holdExpiresAt: null,
  createdAt: '',
  updatedAt: '',
}

const guestPayment = {
  id: 9,
  paymentNo: 'PAY-20261224-G1H2J',
  reservationId: 101,
  reservationCode: 'RSV-20261224-001',
  guestName: 'สมชาย ใจดี',
  roomNumber: '205',
  amount: '3600.00',
  method: 'CASH',
  paidAt: '2026-12-24T10:00:00.000Z',
  receiptIssued: false,
  receiptNo: null,
  receiptIssuedAt: null,
  createdAt: '2026-12-24T10:00:00.000Z',
}

function availableRooms() {
  return ok([
    { id: 5, roomNumber: '205', basePrice: '1800.00', housekeepingStatus: 'CLEAN' },
    { id: 1, roomNumber: '101', basePrice: '1200.00', housekeepingStatus: 'CLEAN' },
    { id: 2, roomNumber: '102', basePrice: '1200.00', housekeepingStatus: 'DIRTY' },
  ])
}

function apiHandler(opts: { reservation?: { status: string; source?: string }; payment?: () => Response } = {}): Handler {
  return (url, init) => {
    const method = init.method ?? 'GET'
    if (method === 'POST' && url === '/api/reservations')
      return ok({ ...createdReservation, status: opts.reservation?.status ?? 'CONFIRMED', source: opts.reservation?.source ?? 'MANUAL' }, 201)
    // โหมดแขก: ยืนยันการจอง + รับชำระพร้อมกัน — คืนการจอง CONFIRMED กับการชำระที่สร้างแล้ว
    if (method === 'POST' && url === '/api/reservations/101/confirm-and-pay')
      return ok({ reservation: { ...createdReservation, status: 'CONFIRMED' }, payment: guestPayment }, 200)
    if (method === 'POST' && url === '/api/payments') return (opts.payment ?? (() => ok({ id: 9 }, 201)))()
    // ออกใบเสร็จทันทีหลังชำระ (wizard คลิกเดียวจบ): คืน payment ที่มีเลขที่ใบเสร็จครบ สำหรับเด้งพรีวิวพิมพ์
    if (method === 'PATCH' && /^\/api\/payments\/\d+\/receipt$/.test(url))
      return ok({
        id: 9,
        paymentNo: 'PAY-20261224-A1B2C',
        reservationId: 101,
        reservationCode: 'RSV-20261224-001',
        guestName: 'สมชาย ใจดี',
        roomNumber: '101',
        amount: '3600.00',
        method: 'CASH',
        paidAt: '2026-12-24T10:00:00.000Z',
        receiptIssued: true,
        receiptNo: 'RCP-20261224-0001',
        receiptIssuedAt: '2026-12-24T10:00:01.000Z',
        createdAt: '2026-12-24T10:00:00.000Z',
      })
    if (url.startsWith('/api/rooms/available')) return availableRooms()
    if (url.startsWith('/api/rooms')) return ok(roomMeta)
    return ok({})
  }
}

type GuestConfig = { onHold: (reservation: unknown) => void; cancel: () => void }

function setup(handler: Handler | { handler: Handler; guest?: GuestConfig } = apiHandler()) {
  const opts = typeof handler === 'function' ? { handler } : handler
  const calls = stub(opts.handler)
  const onClose = vi.fn()
  const onSaved = vi.fn()
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  function TestHost() {
    const openCreate = useCreateBooking()
    return (
      <button type="button" onClick={() => openCreate()}>
        เปิด wizard
      </button>
    )
  }
  // หน้า /book mount wizard เองพร้อม guest props (ไม่ผ่านปุ่มไซด์บาร์) — cancel ถอด wizard ออกจากหน้าจอเหมือน setHoldType(null)
  function GuestHost({ guest }: { guest: GuestConfig }) {
    const [open, setOpen] = useState(true)
    if (!open) return null
    return (
      <CreateReservationWizard
        guest={{ onHold: guest.onHold, cancel: () => { setOpen(false); guest.cancel() } }}
        onClose={onClose}
        onSaved={onSaved}
      />
    )
  }
  render(
    <QueryClientProvider client={client}>
      <CreateBookingProvider onSaved={onSaved}>
        <TestHost />
        {opts.guest && <GuestHost guest={opts.guest} />}
      </CreateBookingProvider>
    </QueryClientProvider>,
  )
  return { calls, onClose, onSaved }
}

/** เปิด wizard ผ่าน provider เอง (เหมือนปุ่มบนไซด์บาร์) เพื่อให้การปิดท้ายการชำระเงินเป็น unmount ของ provider จริง */
async function openWizard() {
  await userEvent.click(screen.getByRole('button', { name: 'เปิด wizard' }))
}

async function pickStay() {
  await openWizard()
  await pickRange(checkIn, checkOut)
  await screen.findByText('Deluxe')
  await userEvent.click(screen.getByRole('button', { name: /Deluxe/ }))
}

/** เลือกช่วงวันบนปฏิทินเขียว (เลือกวันเข้า → วันออก → ยืนยัน) */
/** pick range on green calendar */
async function pickRange(start: string, end: string) {
  await userEvent.click(screen.getByLabelText('วันเช็คอิน'))
  await userEvent.click(screen.getByRole('button', { name: 'รีเซ็ต' }))
  await userEvent.click(screen.getByRole('button', { name: formatDateLong(start) }))
  await userEvent.click(screen.getByRole('button', { name: formatDateLong(end) }))
  await userEvent.click(screen.getByRole('button', { name: 'ยืนยัน' }))
}

async function goToPayment({ guest = false }: { guest?: boolean } = {}) {
  if (guest) {
    // โหมดแขก mount ไว้แล้วใน setup: เริ่มที่ขั้นที่พัก (seed ไม่มี) → เลือกวัน/ห้อง แล้วกด "จอง" เพื่อไปขั้นชำระเงิน
    await pickRange(checkIn, checkOut)
    await screen.findByText('Deluxe')
    await userEvent.click(screen.getByRole('button', { name: /Deluxe/ }))
    await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))
    await userEvent.type(screen.getByLabelText(/ชื่อแขก/), 'สมชาย ใจดี')
    await userEvent.type(screen.getByLabelText(/เบอร์โทร/), '0812345678') // §6: โหมดแขกบังคับเบอร์โทร
    await userEvent.click(screen.getByRole('button', { name: 'จอง' }))
    await screen.findByText('ยอดชำระ')
    return
  }
  await pickStay()
  await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))
  await userEvent.type(screen.getByLabelText(/ชื่อแขก/), 'สมชาย ใจดี')
  await userEvent.type(screen.getByLabelText(/เบอร์โทร/), '0812345678') // บังคับเบอร์ทุกโหมด (F3)
  await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))
  await screen.findByText('ยอดชำระ')
}

afterEach(() => vi.unstubAllGlobals())

describe('CreateReservationWizard — step 1 Stay', () => {
  it('lists room types from the availability API once both dates are set, and enables Next after picking a room', async () => {
    const { calls } = setup(apiHandler())
    await openWizard()

    expect(screen.getByRole('button', { name: 'ถัดไป' })).toBeDisabled()

    await pickRange(checkIn, checkOut)

    expect(await screen.findByText('Deluxe')).toBeInTheDocument()
    expect(screen.getByText('Standard')).toBeInTheDocument()
    // ต่อประเภทจาก useAvailableRooms (DELUXE 1 ห้อง, STANDARD 2 ห้อง) — ไม่ใช้ยอดรวม
    expect(screen.getByText(/1 ห้องว่าง/)).toBeInTheDocument()
    expect(screen.getByText(/2 ห้องว่าง/)).toBeInTheDocument()
    expect(calls.some((c) => c.url.includes('/api/rooms/available'))).toBe(true)
    expect(screen.getByRole('button', { name: 'ถัดไป' })).toBeDisabled() // still no room picked

    await userEvent.click(screen.getByRole('button', { name: /Deluxe/ }))
    expect(screen.getByRole('button', { name: 'ถัดไป' })).toBeEnabled()
    expect(screen.getByText('Room only')).toBeInTheDocument() // the only rate plan; contract has no breakfast field
  })

  it('shows the empty state when the API returns no rooms for the range', async () => {
    setup((url) => {
      if (url.startsWith('/api/rooms/available')) return ok([])
      if (url.startsWith('/api/rooms')) return ok(roomMeta)
      return ok({})
    })
    await openWizard()
    await pickRange(checkIn, checkOut)

    expect(await screen.findByText(/ไม่มีห้องว่างในช่วงวันที่เลือก/, { exact: false })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ถัดไป' })).toBeDisabled()
  })
})

describe('CreateReservationWizard — step 2 Guest', () => {
  it('carries stay and guest data between steps with the summary footer', async () => {
    setup(apiHandler())
    await goToPayment()

    // Going back: the stay summary shows what was picked in step 1.
    await userEvent.click(screen.getByRole('button', { name: 'ย้อนกลับ' }))
    expect(screen.getByRole('button', { name: 'ถัดไป' })).toBeEnabled()
  })

  it('blocks Next with a field error when the guest name is missing', async () => {
    setup(apiHandler())
    await pickStay()
    await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))
    const nameField = await screen.findByLabelText(/ชื่อแขก/)
    await userEvent.type(nameField, 'x')
    await userEvent.clear(nameField) // touched but empty → validation error on Next
    await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))
    expect(await screen.findByText('กรุณากรอกชื่อแขก')).toBeInTheDocument()
    // The wizard stays on the guest step; fixing the name unblocks it.
    await userEvent.type(screen.getByLabelText(/ชื่อแขก/), 'สมชาย ใจดี')
    await userEvent.type(screen.getByLabelText(/เบอร์โทร/), '0812345678') // บังคับเบอร์ทุกโหมด (F3)
    await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))
    expect(screen.getByText('ยอดชำระ')).toBeInTheDocument()
  })
})

describe('CreateReservationWizard — step 3 Payment', () => {
  it('เก็บเงินภายหลัง posts the reservation as CONFIRMED with no payment call', async () => {
    const { calls, onSaved } = setup(apiHandler())
    await goToPayment()

    await userEvent.click(screen.getByRole('button', { name: 'เก็บเงินภายหลัง' }))

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('สร้างการจอง RSV-20261224-001 แล้ว · ยืนยันการจองทันที'))
    const posts = calls.filter((c) => c.method === 'POST')
    expect(posts).toHaveLength(1)
    expect(posts[0]).toMatchObject({ url: '/api/reservations', body: { status: 'CONFIRMED', guestName: 'สมชาย ใจดี' } })
    // ปิดโดยไม่มีใบเสร็จ = ปิดปกติ (provider ถอด wizard ออกจากหน้าจอ)
    await vi.waitFor(() => expect(screen.queryByText('สร้างการจอง')).not.toBeInTheDocument())
  })

  it('ชำระเงิน & สร้างการจอง posts the reservation first, then the payment in order', async () => {
    const { calls, onSaved } = setup(apiHandler())
    await goToPayment()

    // The amount defaults to the full total (1800 x 2 nights).
    expect(screen.getByLabelText('ยอดชำระ')).toHaveValue('3600')
    await userEvent.click(screen.getByRole('button', { name: 'ชำระเงิน & สร้างการจอง' }))

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith('สร้างการจอง RSV-20261224-001 แล้ว · รับชำระ ฿3,600.00 เรียบร้อย'))
    const posts = calls.filter((c) => c.method === 'POST')
    expect(posts.map((c) => c.url)).toEqual(['/api/reservations', '/api/payments'])
    expect(posts[0].body).toMatchObject({ status: 'CONFIRMED' })
    expect(posts[1].body).toEqual({ reservationId: 101, amount: '3600.00', method: 'TRANSFER' })
  })

  it('หลังชำระเงินสำเร็จ เด้งพรีวิว���ิมพ์ใบเสร็จ (ออกใบเสร็จทันทีแบบ idempotent) และใบเสร็จอยู่รอดแม้ wizard ถูกปิด', async () => {
    const { calls } = setup(apiHandler())
    await goToPayment()

    await userEvent.click(screen.getByRole('button', { name: 'ชำระเงิน & สร้างการจอง' }))

    // PATCH /payments/:id/receipt ถูกเรียกหลังชำระ แล้วพรีวิวใบเสร็จเด้งขึ้นทันที (heading + สำเนา print-only ใน body)
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'PATCH' && c.url === '/api/payments/9/receipt')).toBe(true))
    const papers = await screen.findAllByText('ใบเสร็จรับเงิน')
    expect(papers.length).toBeGreaterThanOrEqual(2)
    expect(screen.getByRole('button', { name: 'พิมพ์ใบเสร็จ' })).toBeInTheDocument()

    // onSaved ปิด wizard ทันที แต่ใบเสร็จอยู่นอกต้นไม้ wizard จึงยังแสดงอยู่ (บั๊กเดิม: popup หายตาม wizard)
    await vi.waitFor(() => expect(screen.queryByText('สร้างการจอง')).not.toBeInTheDocument())
    expect(screen.getByRole('button', { name: 'พิมพ์ใบเสร็จ' })).toBeInTheDocument()

    // ปิดใบเสร็จ → กลับสู่หน้าหลัก (ข้อความสรุปถูกส่งที่ onSaved แล้ว)
    await userEvent.click(screen.getAllByRole('button', { name: 'ปิดหน้าต่าง' })[0])
    await vi.waitFor(() => expect(screen.queryByRole('button', { name: 'พิมพ์ใบเสร็จ' })).not.toBeInTheDocument())
  })

  it('counter flow has no รอยืนยันการจอง escape hatch — booking is always finalized from the payment step', async () => {
    const { calls, onSaved } = setup(
      apiHandler({
        reservation: { status: 'PENDING' },
        payment: () => fail('INVALID_STATUS_TRANSITION', 'Pending reservations cannot be paid.', 409),
      }),
    )
    await goToPayment()

    await userEvent.click(screen.getByRole('button', { name: 'ย้อนกลับ' }))
    // เคาน์เตอร์ไม่มีทางแยก PENDING อีกต่อไป: ไม่มี checkbox รอยืนยัน — กดถัดไปกลับมาแล้วจบที่ขั้นชำระเงินเสมอ
    expect(screen.queryByRole('checkbox', { name: 'รอยืนยันการจอง' })).not.toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))
    await userEvent.click(screen.getByRole('button', { name: 'ชำระเงิน & สร้างการจอง' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/การจองนี้ยังไม่ยืนยัน/)
    const post = calls.find((c) => c.method === 'POST' && c.url === '/api/reservations')!
    expect(post.body).toMatchObject({ status: 'CONFIRMED' })
    expect(calls.filter((c) => c.url === '/api/payments')).toHaveLength(1) // attempted once, refused

    // The booking was created (never delete it); the escape hatch closes with the booking kept.
    await userEvent.click(screen.getByRole('button', { name: 'ปิดโดยการจองยังอยู่' }))
    await vi.waitFor(() =>
      expect(onSaved).toHaveBeenCalledWith('สร้างการจอง RSV-20261224-001 แล้ว · ยืนยันการจองทันที'),
    )
  })

  it('sends the amount as a two-decimal string with the chosen method (no float)', async () => {
    const { calls, onSaved } = setup(apiHandler())
    await goToPayment()

    await userEvent.clear(screen.getByLabelText('ยอดชำระ'))
    await userEvent.type(screen.getByLabelText('ยอดชำระ'), '2000.5')
    await userEvent.click(screen.getByRole('radio', { name: 'โอนเงิน' }))
    await userEvent.click(screen.getByRole('button', { name: 'ชำระเงิน & สร้างการจอง' }))

    await vi.waitFor(() => expect(onSaved).toHaveBeenCalled())
    const pay = calls.find((c) => c.method === 'POST' && c.url === '/api/payments')!
    expect(pay.body).toEqual({ reservationId: 101, amount: '2000.50', method: 'TRANSFER' })
  })
})

describe('CreateReservationWizard — guest mode (/book)', () => {
  it('renders the payment step in guest mode without the counter-only hold checkbox or เก็บเงินภายหลัง', async () => {
    const onHold = vi.fn()
    setup({ handler: apiHandler(), guest: { onHold, cancel: vi.fn() } })
    await goToPayment({ guest: true })

    // ขั้นผู้เข้าพัก (โหมดแขก): ไม่มี checkbox "รอยืนยันการจอง" ของหน้าเคาน์เตอร์
    expect(screen.queryByRole('checkbox', { name: 'รอยืนยันการจอง' })).not.toBeInTheDocument()
    // ขั้นชำระเงินใช้ปุ่มฝั่งแขก ไม่มีปุ่มของหน้าเคาน์เตอร์
    expect(screen.getByText('ยอดชำระ')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ชำระเงิน & ยืนยันการจอง' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'เก็บเงินภายหลัง' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'ชำระเงิน & สร้างการจอง' })).not.toBeInTheDocument()
    expect(onHold).not.toHaveBeenCalled()
  })

  it('ชำระเงิน & ยืนยันการจอง creates PENDING+DIRECT, confirms via confirm-and-pay, then hands the CONFIRMED reservation to the page', async () => {
    const onHold = vi.fn()
    const { calls } = setup({ handler: apiHandler({ reservation: { status: 'PENDING', source: 'DIRECT' } }), guest: { onHold, cancel: vi.fn() } })
    await goToPayment({ guest: true })

    await userEvent.click(screen.getByRole('button', { name: 'ชำระเงิน & ยืนยันการจอง' }))

    const posts = calls.filter((c) => c.method === 'POST')
    expect(posts.map((c) => c.url)).toEqual(['/api/reservations', '/api/reservations/101/confirm-and-pay'])
    expect(posts[0].body).toMatchObject({ status: 'PENDING', source: 'DIRECT' })
    expect(posts[1].body).toEqual({ amount: '3600.00', method: 'TRANSFER' })
    expect(calls.some((c) => c.method === 'PATCH' && c.url === '/api/payments/9/receipt')).toBe(true)
    expect(onHold).toHaveBeenCalledWith(expect.objectContaining({ id: 101, status: 'CONFIRMED' }))
    // ปิด wizard เองหลังชำระสำเร็จ (jsdom ไม่ซ่อน <dialog> ที่ปิดแล้ว จึงเช็ค attribute open)
    await vi.waitFor(() => expect(document.querySelector('dialog')).not.toHaveAttribute('open'))
  })

  it('keeps the created reservation alive when the payment is refused and returns to the guest step', async () => {
    const onHold = vi.fn()
    const { calls } = setup({
      handler: (url, init) => {
        const method = init.method ?? 'GET'
        if (method === 'POST' && url === '/api/reservations')
          return ok({ ...createdReservation, status: 'PENDING', source: 'DIRECT' }, 201)
        if (method === 'POST' && url === '/api/reservations/101/confirm-and-pay')
          return fail('INVALID_STATUS_TRANSITION', 'Pending reservations cannot be paid.', 409)
        return apiHandler()(url, init)
      },
      guest: { onHold, cancel: vi.fn() },
    })
    await goToPayment({ guest: true })

    await userEvent.click(screen.getByRole('button', { name: 'ชำระเงิน & ยืนยันการจอง' }))

    // การจองถูกสร้างแล้ว ห้ามลบ: กลับขั้นแขกพร้อมข้อผิดพลาด (serverError แสดงบนขั้นแขก) ปุ่มจองลองใหม่ได้
    expect(await screen.findByRole('alert')).toHaveTextContent('เปลี่ยนสถานะนี้ไม่ได้จากสถานะปัจจุบัน')
    expect(screen.getByRole('button', { name: 'จอง' })).toBeInTheDocument()
    expect(onHold).not.toHaveBeenCalled()
    expect(calls.filter((c) => c.method === 'POST' && c.url === '/api/reservations/101/confirm-and-pay')).toHaveLength(1)

    // แขกยอมแพ้และปิด popup เอง (cancel → หน้าถอด wizard ออก) — การจองที่สร้างไว้ยังอยู่ฝั่งเซิร์ฟเวอร์ (ไม่มีการ DELETE)
    expect(calls.filter((c) => c.method === 'DELETE')).toHaveLength(0)
    await userEvent.click(screen.getByRole('button', { name: 'ปิดหน้าต่าง' }))
    await vi.waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument())
  })
})

describe('CreateReservationWizard — navigation', () => {
  it('opens with a step indicator showing all three steps', async () => {
    setup(apiHandler())
    await openWizard()
    expect(screen.getByText('ที่พัก')).toBeInTheDocument()
    expect(screen.getByText('ผู้เข้าพัก')).toBeInTheDocument()
    expect(screen.getByText('ชำระเงิน')).toBeInTheDocument()
  })

  it('displays the selected room type photo in step 1 (RoomTypeList), step 2 (guest), and step 3 (payment)', async () => {
    setup(apiHandler())
    await openWizard()
    await pickRange(checkIn, checkOut)
    await screen.findByText('Deluxe')

    // Step 1: RoomTypeList renders lead photos for available room types
    const step1Images = screen.getAllByRole('img')
    expect(step1Images.length).toBeGreaterThanOrEqual(2)
    expect(step1Images.some((img) => img.getAttribute('src')?.startsWith('/hotel/rooms/deluxe-'))).toBe(true)
    expect(step1Images.some((img) => img.getAttribute('src')?.startsWith('/hotel/rooms/standard-'))).toBe(true)

    // Select Deluxe and advance to Step 2 (guest)
    await userEvent.click(screen.getByRole('button', { name: /Deluxe/ }))
    await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))

    const step2Img = await screen.findByRole('img')
    expect(step2Img.getAttribute('src')).toMatch(/^\/hotel\/rooms\/deluxe-/)
    expect(screen.getByText(/Deluxe · ห้อง 205/)).toBeInTheDocument()

    // Fill guest name and advance to Step 3 (payment)
    await userEvent.type(screen.getByLabelText(/ชื่อแขก/), 'สมชาย ใจดี')
    await userEvent.type(screen.getByLabelText(/เบอร์โทร/), '0812345678') // บังคับเบอร์ทุกโหมด (F3)
    await userEvent.click(screen.getByRole('button', { name: 'ถัดไป' }))
    await screen.findByText('ยอดชำระ')

    const step3Img = screen.getByRole('img')
    expect(step3Img.getAttribute('src')).toMatch(/^\/hotel\/rooms\/deluxe-/)
  })
})
