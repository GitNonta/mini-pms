import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AvailableRoom, Reservation, Room } from '../../api/types'
import BookingSearchPage from './BookingSearchPage'

const ROOMS: Room[] = [
  {
    id: 5,
    roomNumber: '205',
    roomType: { code: 'DELUXE', name: 'Deluxe' },
    basePrice: '1800.00',
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
  },
  {
    id: 9,
    roomNumber: '105',
    roomType: { code: 'STANDARD', name: 'Standard' },
    basePrice: '1200.00',
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
  },
]

const AVAILABLE: AvailableRoom[] = [
  { id: 5, roomNumber: '205', basePrice: '1800.00', housekeepingStatus: 'CLEAN' },
  { id: 9, roomNumber: '105', basePrice: '1200.00', housekeepingStatus: 'CLEAN' },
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
    if (method === 'POST' && url.includes('/api/reservations')) return onPost()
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

  it('creates nothing until the guest asks for a hold', async () => {
    const fetchMock = mockFetch()
    renderPage()
    await screen.findByText('Deluxe')

    const methods = fetchMock.mock.calls.map((call) => (call[1] as RequestInit | undefined)?.method ?? 'GET')
    expect(methods.every((method) => method === 'GET')).toBe(true)
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('/api/reservations'))).toBe(false)
  })

  it('asks for a read-only availability check first, then creates a 15-minute DIRECT hold', async () => {
    const fetchMock = mockFetch()
    renderPage()

    const deluxeCard = (await screen.findByText('Deluxe')).closest('li')!
    fireEvent.click(within(deluxeCard).getByRole('button', { name: 'เลือกห้องนี้' }))

    fireEvent.change(screen.getByLabelText('ชื่อผู้เข้าพัก'), { target: { value: 'Nok Somsri' } })
    fireEvent.change(screen.getByLabelText('เบอร์โทรศัพท์'), { target: { value: '0812345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'ถือห้องไว้ 15 นาที' }))

    expect(await screen.findByText(/RSV-20261206-AB123/)).toBeInTheDocument()
    // 10:15Z = 17:15 ที่โรงแรม (Asia/Bangkok)
    expect(screen.getByText(/ถึงเวลา 17:15 น\./)).toBeInTheDocument()
    expect(screen.getByText(/ระบบถือห้องนี้ไว้ให้ 15 นาที/)).toBeInTheDocument()
    expect(screen.getByText(/รวม ฿3,600\.00/)).toBeInTheDocument()

    const holdCalls = posts(fetchMock)
    expect(holdCalls).toHaveLength(1)
    expect(String(holdCalls[0][0])).toContain('/api/reservations')
    expect(JSON.parse(String((holdCalls[0][1] as RequestInit).body))).toEqual({
      roomId: 5,
      guestName: 'Nok Somsri',
      phone: '0812345678',
      email: null,
      checkIn: (screen.getByLabelText('วันเช็คอิน') as HTMLInputElement).value,
      checkOut: (screen.getByLabelText('วันเช็คเอาท์') as HTMLInputElement).value,
      guestCount: 2,
      notes: null,
      status: 'PENDING',
      source: 'DIRECT',
    })
  })

  it('validates the guest form before sending anything', async () => {
    const fetchMock = mockFetch()
    renderPage()

    const deluxeCard = (await screen.findByText('Deluxe')).closest('li')!
    fireEvent.click(within(deluxeCard).getByRole('button', { name: 'เลือกห้องนี้' }))
    fireEvent.click(screen.getByRole('button', { name: 'ถือห้องไว้ 15 นาที' }))

    expect(await screen.findByText('กรุณากรอกชื่อผู้เข้าพัก')).toBeInTheDocument()
    expect(screen.getByText('กรุณากรอกเบอร์โทรศัพท์')).toBeInTheDocument()
    expect(posts(fetchMock)).toHaveLength(0)
  })

  it('tells the guest in plain Thai when the room was taken first', async () => {
    mockFetch(AVAILABLE, conflict)
    renderPage()

    const deluxeCard = (await screen.findByText('Deluxe')).closest('li')!
    fireEvent.click(within(deluxeCard).getByRole('button', { name: 'เลือกห้องนี้' }))
    fireEvent.change(screen.getByLabelText('ชื่อผู้เข้าพัก'), { target: { value: 'Nok Somsri' } })
    fireEvent.change(screen.getByLabelText('เบอร์โทรศัพท์'), { target: { value: '0812345678' } })
    fireEvent.click(screen.getByRole('button', { name: 'ถือห้องไว้ 15 นาที' }))

    expect(
      await screen.findByText('ห้องประเภทนี้เพิ่งถูกจองไปแล้ว กรุณาเลือกประเภทห้องอื่น'),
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
