import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AvailableRoom, Reservation, Room } from '../../api/types'
import BookingSearchPage from './BookingSearchPage'

const ROOMS: Room[] = [
  {
    id: 5,
    roomNumber: '205',
    roomTypeId: 2,
    roomType: { code: 'DELUXE', name: 'Deluxe' },
    basePrice: '1800.00',
    maxGuests: 3,
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
  },
  {
    id: 9,
    roomNumber: '105',
    roomTypeId: 1,
    roomType: { code: 'STANDARD', name: 'Standard' },
    basePrice: '1200.00',
    maxGuests: 2,
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
  },
]

const AVAILABLE: AvailableRoom[] = [
  { id: 5, roomNumber: '205', basePrice: '1800.00', housekeepingStatus: 'CLEAN', maxGuests: 3 },
  { id: 9, roomNumber: '105', basePrice: '1200.00', housekeepingStatus: 'CLEAN', maxGuests: 2 },
]

const HOLD: Reservation = {
  id: 400,
  reservationCode: 'RSV-20261206-AB123',
  room: { id: 5, roomNumber: '205', roomType: 'Deluxe' },
  guest: { id: 9, fullName: 'Nok Somsri', phone: '0812345678', email: null },
  guestName: 'Nok Somsri',
  phone: '0812345678',
  email: null,
  checkIn: '2026-12-05',
  checkOut: '2026-12-07',
  nights: 2,
  guestCount: 2,
  nightlyRate: '1800.00',
  totalAmount: '3600.00',
  status: 'PENDING',
  source: 'DIRECT',
  notes: null,
  checkinAt: null,
  holdExpiresAt: '2026-12-04T10:15:00.000Z',
  checkoutAt: null,
  createdAt: '2026-12-04T10:00:00.000Z',
  updatedAt: '2026-12-04T10:00:00.000Z',
}

const PAYMENT = {
  id: 500,
  paymentNo: 'PAY-20261205-DE1A2',
  reservationId: 400,
  reservationCode: 'RSV-20261206-AB123',
  guestName: 'Nok Somsri',
  roomNumber: '205',
  amount: '3600.00',
  method: 'CASH',
  paidAt: '2026-12-04T10:00:00.000Z',
  receiptIssued: false,
  receiptNo: null,
  receiptIssuedAt: null,
  createdAt: '2026-12-04T10:00:00.000Z',
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } })
}

function conflict() {
  return json(
    {
      error: {
        code: 'RESERVATION_CONFLICT',
        message: 'Room 205 is not available for the selected dates.',
        details: { roomId: 5 },
      },
      requestId: 'req_test',
    },
    409,
  )
}

function mockFetch(available: AvailableRoom[] = AVAILABLE, onPost: () => Response = () => json({ data: HOLD }, 201)) {
  const fetchMock = vi.fn(async (...args: Parameters<typeof fetch>) => {
    const url = String(args[0])
    const method = (args[1] as RequestInit | undefined)?.method ?? 'GET'
    // ยืนยันการจอง + รับชำระพร้อมกัน (confirm-and-pay): ต้องแยกจาก POST /api/reservations ธรรมดา
    if (method === 'POST' && /\/api\/reservations\/\d+\/confirm-and-pay$/.test(url))
      return json({ data: { reservation: { ...HOLD, status: 'CONFIRMED', holdExpiresAt: null }, payment: PAYMENT } }, 200)
    if (method === 'POST' && url.includes('/api/reservations')) return onPost()
    if (method === 'PATCH' && url.includes('/api/reservations/') && url.includes('/status')) return json({ data: { ...HOLD, status: 'CONFIRMED' } })
    if (method === 'PATCH' && /\/api\/payments\/\d+\/receipt$/.test(url))
      return json({
        data: {
          ...PAYMENT,
          receiptIssued: true,
          receiptNo: 'RCP-20261205-0001',
          receiptIssuedAt: '2026-12-04T10:00:01.000Z',
        },
      })
    if (url.includes('/rooms/available')) return json({ data: available })
    if (url.includes('/api/rooms')) return json({ data: ROOMS })
    return json({ data: [] })
  })
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

function renderPage() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/book']}>
        <BookingSearchPage />
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function posts(fetchMock: ReturnType<typeof mockFetch>) {
  return fetchMock.mock.calls.filter(
    (call) => ((call[1] as RequestInit | undefined)?.method ?? 'GET') === 'POST',
  )
}

/** เปิดป็อปอัป wizard จากการ์ดประเภทห้อง (flow ใหม่หลัง fe-13: ฟอร์มเดียวกับหน้าเคาน์เตอร์) */
async function openBookingPopup(name: string) {
  const user = userEvent.setup()
  const card = (await screen.findByText(name)).closest('li')!
  await user.click(within(card).getByRole('button', { name: 'เลือกห้องนี้' }))
  // wizard เปิดเป็น <dialog> พร้อมขั้น "ที่พัก" (seed ห้อง+วันที่เติมแล้ว) → ไปขั้นผู้เข้าพัก
  await user.click(await screen.findByRole('button', { name: 'ถัดไป' }))
  return user
}

afterEach(() => vi.unstubAllGlobals())

describe('BookingSearchPage', () => {
  it('lists available room types with the price per night and the stay total', async () => {
    mockFetch()
    renderPage()

    expect(await screen.findByText('Deluxe')).toBeInTheDocument()
    expect(screen.getByText('Standard')).toBeInTheDocument()
    expect(screen.getAllByText('เหลือ 1 ห้อง')).toHaveLength(2)
    // การ์ดห้องมีรูปห้องให้เปิดดูเต็มได้
    const deluxeCard = screen.getByText('Deluxe').closest('li')!
    expect(within(deluxeCard).getByRole('button', { name: 'ดูรูป Deluxe ขนาดเต็ม' })).toBeInTheDocument()
    // 2 คืน: 1800 x 2 = 3600, 1200 x 2 = 2400 (คิดด้วยจำนวนเต็มสตางค์)
    expect(screen.getByText(/รวม 2 คืน ฿3,600\.00/)).toBeInTheDocument()
    expect(screen.getByText(/รวม 2 คืน ฿2,400\.00/)).toBeInTheDocument()
    expect(screen.getByText('เหลือทั้งหมด 2 ห้อง')).toBeInTheDocument()
    // รูปพรีวิวโรงแรมอยู่เหนือแบบฟอร์มจอง
    expect(screen.getByRole('region', { name: 'ภาพโรงแรม' })).toBeInTheDocument()
  })

  it('creates nothing until the guest books', async () => {
    const fetchMock = mockFetch()
    renderPage()
    await screen.findByText('Deluxe')

    const methods = fetchMock.mock.calls.map((call) => (call[1] as RequestInit | undefined)?.method ?? 'GET')
    expect(methods.every((method) => method === 'GET')).toBe(true)
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('/api/reservations'))).toBe(false)
  })

  it('asks for a read-only availability check first, then books a DIRECT PENDING reservation through the admin wizard popup and requires payment within 15 minutes', async () => {
    const fetchMock = mockFetch()
    renderPage()

    const user = await openBookingPopup('Deluxe')

    await user.type(screen.getByLabelText(/ชื่อแขก/), 'Nok Somsri')
    await user.type(screen.getByLabelText(/เบอร์โทร/), '0812345678')
    await user.click(screen.getByRole('button', { name: 'จอง' }))

    // ปุ่ม "จอง" ยังไม่สร้างการจองเลย แต่เปิดขั้นชำระเงินภายในป็อปอัปเดิม
    expect(posts(fetchMock)).toHaveLength(0)
    expect(await screen.findByText('ชำระเงิน & ยืนยันการจอง')).toBeInTheDocument()
    expect(screen.getByLabelText('ยอดชำระ')).toHaveValue('3600') // เติมยอดรวม (1800 x 2 คืน) ให้อัตโนมัติ
    expect(screen.getByRole('radio', { name: 'โอนเงิน' })).toBeChecked() // โหมดแขก: โอนเงิน/บัตรเครดิตเท่านั้น (F3)

    await user.click(screen.getByRole('button', { name: 'ชำระเงิน & ยืนยันการจอง' }))

    // ลำดับการยิง API: สร้างการจอง PENDING+DIRECT → ยืนยัน-รับชำระ (confirm-and-pay) → ออกใบเสร็จ
    await waitFor(() => expect(String(fetchMock.mock.calls.at(-1)?.[0])).toContain('/receipt'))
    const writes = fetchMock.mock.calls.filter((call) => ((call[1] as RequestInit | undefined)?.method ?? 'GET') !== 'GET')
    expect(writes.map((call) => `${(call[1] as RequestInit).method} ${String(call[0])}`)).toEqual([
      expect.stringMatching(/^POST \/api\/reservations$/),
      expect.stringMatching(/^POST \/api\/reservations\/\d+\/confirm-and-pay$/),
      expect.stringMatching(/^PATCH \/api\/payments\/\d+\/receipt$/),
    ])
    expect(JSON.parse(String((writes[0][1] as RequestInit).body))).toEqual({
      roomId: 5,
      guestName: 'Nok Somsri',
      phone: '+66812345678', // F3: แปลงเป็น E.164 ก่อนส่ง
      email: null,
      checkIn: (screen.getByLabelText('วันเช็คอิน') as HTMLInputElement).value,
      checkOut: (screen.getByLabelText('วันเช็คเอาท์') as HTMLInputElement).value,
      guestCount: 1, // ค่าเริ่มของ wizard (ผู้ใหญ่ 1) เหมือนฟอร์มหน้าเคาน์เตอร์ แขกเพิ่มจำนวนเองในขั้นที่พัก
      notes: null,
      status: 'PENDING',
      source: 'DIRECT',
    })
    expect(JSON.parse(String((writes[1][1] as RequestInit).body))).toEqual({ amount: '3600.00', method: 'TRANSFER' })
    expect(JSON.parse(String((writes[2][1] as RequestInit).body))).toEqual({})

    // แถบสรุปบนหน้า: ชำระแล้ว การจองยืนยันแล้ว จึงต้องไม่เหลือคำเตือนให้ชำระภายใน 15 นาที
    // รหัสปรากฏทั้งแถบสรุปและใบเสร็จที่เด้งพรีวิวพิมพ์ทันที
    expect(await screen.findAllByText(/RSV-20261206-AB123/).then((all) => all.length)).toBeGreaterThanOrEqual(1)
    expect(screen.getByText('ชำระเงินเรียบร้อย การจองได้รับการยืนยันแล้ว')).toBeInTheDocument()
    expect(screen.queryByText(/ชำระเงินภายใน 15 นาที/)).not.toBeInTheDocument()
    expect(screen.getByText(/รวม ฿3,600\.00/)).toBeInTheDocument()
    // ใบเสร็จรอดจากการปิด wizard (อยู่นอกต้นไม้ wizard ผ่าน context)
    expect(screen.getByRole('button', { name: 'พิมพ์ใบเสร็จ' })).toBeInTheDocument()
    // ป็อปอัป wizard ปิดตัวเองหลังชำระเงินสำเร็จ (ใบเสร็จยังเปิดอยู่ต่างหาก)
    await waitFor(() => expect(screen.queryByText('สร้างการจอง')).not.toBeInTheDocument())
  })

  it('validates the guest form inside the popup before sending anything', async () => {
    const fetchMock = mockFetch()
    renderPage()

    const user = await openBookingPopup('Deluxe')
    await user.click(screen.getByRole('button', { name: 'จอง' }))

    // ข้อกำหนดหน้าจองตรง §6: ต้องมีเบอร์โทรเพื่อให้เจ้าหน้าที่โทรยืนยันได้
    expect(await screen.findByText('กรุณากรอกชื่อแขก')).toBeInTheDocument()
    expect(screen.getByText('กรุณากรอกเบอร์โทรศัพท์')).toBeInTheDocument()
    expect(screen.getByRole('dialog')).toBeInTheDocument() // ป็อปอัปยังเปิดให้แก้
    expect(posts(fetchMock)).toHaveLength(0)
  })

  it('tells the guest in plain Thai when the room was taken first', async () => {
    mockFetch(AVAILABLE, conflict)
    renderPage()

    const user = await openBookingPopup('Deluxe')
    await user.type(screen.getByLabelText(/ชื่อแขก/), 'Nok Somsri')
    await user.type(screen.getByLabelText(/เบอร์โทร/), '0812345678')
    await user.click(screen.getByRole('button', { name: 'จอง' }))
    // "จอง" ยังไม่สร้างการจอง จึงยังไม่เจอความขัดแย้ง — การชำระเงินคือจุดที่สร้างจริง
    await screen.findByText('ชำระเงิน & ยืนยันการจอง')

    await user.click(screen.getByRole('button', { name: 'ชำระเงิน & ยืนยันการจอง' }))

    expect(
      await screen.findByText('ห้องนี้ไม่ว่างในช่วงวันที่เลือก กรุณาเลือกห้องหรือวันใหม่'),
    ).toBeInTheDocument()
    expect(screen.queryByText(/RSV-/)).not.toBeInTheDocument()
  })

  it('rejects a checkout date that is not after the check-in date without refetching', async () => {
    const fetchMock = mockFetch()
    renderPage()
    await screen.findByText('Deluxe')
    const callsBefore = fetchMock.mock.calls.length

    fireEvent.change(screen.getByLabelText('วันเช็คอิน'), { target: { value: '2027-01-10' } })
    fireEvent.change(screen.getByLabelText('วันเช็คเอาท์'), { target: { value: '2027-01-10' } })
    fireEvent.click(screen.getByRole('button', { name: 'ดูห้องว่าง' }))

    expect(await screen.findByText('วันเช็คเอาท์ต้องหลังวันเช็คอิน')).toBeInTheDocument()
    expect(fetchMock.mock.calls.length).toBe(callsBefore)
  })

  it('shows the empty state when every room is taken for the chosen dates', async () => {
    mockFetch([])
    renderPage()

    expect(await screen.findByText('ไม่มีห้องว่างในช่วงวันที่เลือก')).toBeInTheDocument()
    await waitFor(() => expect(screen.queryByText('Deluxe')).not.toBeInTheDocument())
  })

  it('scrolls to the available rooms section when submitted with valid dates and skips scrolling on invalid dates', async () => {
    const scrollIntoView = vi.fn()
    const originalScrollIntoView = HTMLElement.prototype.scrollIntoView
    HTMLElement.prototype.scrollIntoView = scrollIntoView

    try {
      mockFetch()
      renderPage()
      await screen.findByText('Deluxe')

      fireEvent.change(screen.getByLabelText('วันเช็คอิน'), { target: { value: '2027-01-10' } })
      fireEvent.change(screen.getByLabelText('วันเช็คเอาท์'), { target: { value: '2027-01-10' } })
      fireEvent.click(screen.getByRole('button', { name: 'ดูห้องว่าง' }))

      expect(await screen.findByText('วันเช็คเอาท์ต้องหลังวันเช็คอิน')).toBeInTheDocument()
      expect(scrollIntoView).not.toHaveBeenCalled()

      fireEvent.change(screen.getByLabelText('วันเช็คเอาท์'), { target: { value: '2027-01-12' } })
      fireEvent.click(screen.getByRole('button', { name: 'ดูห้องว่าง' }))

      expect(scrollIntoView).toHaveBeenCalledTimes(1)
      expect(scrollIntoView).toHaveBeenCalledWith({ behavior: 'smooth', block: 'start' })
    } finally {
      HTMLElement.prototype.scrollIntoView = originalScrollIntoView
    }
  })
})
