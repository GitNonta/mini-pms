import { QueryClient } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, vi } from 'vitest'
import App from '../../App'
import type { Reservation, Room } from '../../api/types'

const rooms: Room[] = [
  { id: 1, roomNumber: '101', roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'DIRTY' },
  { id: 7, roomNumber: '107', roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', isActive: true, operationalStatus: 'OUT_OF_SERVICE', housekeepingStatus: 'CLEAN' },
  { id: 5, roomNumber: '205', roomType: { code: 'DELUXE', name: 'Deluxe' }, basePrice: '1800.00', isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'CLEAN' },
]

function reservation(over: Partial<Reservation>): Reservation {
  return {
    id: 1,
    reservationCode: 'RSV-1',
    room: { id: 5, roomNumber: '205', roomType: 'DELUXE' },
    guest: { id: 1, fullName: 'สมชาย ใจดี', phone: null, email: null },
    guestName: 'สมชาย ใจดี',
    phone: null,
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
    ...over,
  }
}

function stubApi(opts: { reservations?: Reservation[]; failRooms?: boolean }) {
  const urls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      urls.push(url)
      if (url.startsWith('/api/rooms')) {
        if (opts.failRooms) throw new TypeError('Failed to fetch')
        return new Response(JSON.stringify({ data: rooms }), { status: 200 })
      }
      const data = opts.reservations ?? []
      return new Response(JSON.stringify({ data, meta: { page: 1, pageSize: 500, totalItems: data.length, totalPages: 1 } }), { status: 200 })
    }),
  )
  return urls
}

function renderMatrix() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={['/']}>
      <App queryClient={client} />
    </MemoryRouter>,
  )
}

afterEach(() => vi.unstubAllGlobals())

describe('MatrixPage', () => {
  it('shows loading, then rooms grouped by type with housekeeping and out-of-service labels', async () => {
    stubApi({})
    renderMatrix()
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')

    const table = await screen.findByRole('table')
    expect(within(table).getByRole('rowheader', { name: /101.*ยังไม่ทำความสะอาด/ })).toBeInTheDocument()
    expect(within(table).getByRole('rowheader', { name: /107.*ปิดซ่อม/ })).toBeInTheDocument()
    expect(within(table).getByText('Standard (2 ห้อง)')).toBeInTheDocument()
    expect(within(table).getByText('Deluxe (1 ห้อง)')).toBeInTheDocument()
    expect(screen.getByText(/ไม่มีการจองในช่วงวันที่นี้/)).toBeInTheDocument()
  })

  it('asks the API for the visible window with overlap semantics and a wide page size', async () => {
    const urls = stubApi({})
    renderMatrix()
    await screen.findByRole('table')
    const resUrl = urls.find((u) => u.startsWith('/api/reservations'))!
    const params = new URL(resUrl, 'http://x').searchParams
    expect(params.get('pageSize')).toBe('500')
    expect(params.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(params.get('to')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })

  it('renders a booking with guest name and a text status, not colour alone', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    stubApi({ reservations: [reservation({ checkIn: today, checkOut: '2099-01-01', guestName: 'สมชาย ใจดี' })] })
    renderMatrix()
    const table = await screen.findByRole('table')
    expect(within(table).getByText(/สมชาย ใจดี/)).toBeInTheDocument()
    expect(within(table).getByText('จองแล้ว')).toBeInTheDocument()
  })

  // ทดสอบว่าการจองที่ยังไม่ยืนยันแสดงสถานะ “รอยืนยัน” พร้อมเวลาที่เหลือบนแถบปฏิทิน
  it('shows an unconfirmed booking as a hold with the time left', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    const holdExpiresAt = new Date(Date.now() + 12 * 60_000).toISOString()
    stubApi({
      reservations: [
        reservation({ checkIn: today, checkOut: '2099-01-01', guestName: 'รอยืนยัน ทดสอบ', status: 'PENDING', holdExpiresAt }),
      ],
    })
    renderMatrix()
    const table = await screen.findByRole('table')
    expect(within(table).getByText('รอยืนยัน')).toBeInTheDocument()
    expect(within(table).getByText(/เหลือ \d+ น\./)).toBeInTheDocument()
  })

  it('opens the edit dialog from a booking and the create dialog from the header button', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    stubApi({ reservations: [reservation({ checkIn: today, checkOut: '2099-01-01' })] })
    renderMatrix()

    await userEvent.click(await screen.findByRole('button', { name: /ห้อง 205 สมชาย ใจดี จองแล้ว.*เปิดรายละเอียด/ }))
    expect(await screen.findByRole('heading', { name: 'แก้ไขการจอง' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ปิดโดยไม่บันทึก' }))
    expect(screen.queryByRole('heading', { name: 'แก้ไขการจอง' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'สร้างการจอง' }))
    expect(await screen.findByRole('heading', { name: 'สร้างการจอง' })).toBeInTheDocument()
  })

  it('shows a Thai error with retry when the API is unreachable', async () => {
    stubApi({ failRooms: true })
    renderMatrix()
    expect(await screen.findByRole('alert')).toHaveTextContent('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
    expect(screen.getByRole('button', { name: 'ลองใหม่' })).toBeInTheDocument()
  })

  it('lets the user change the number of days shown', async () => {
    stubApi({})
    renderMatrix()
    const table = await screen.findByRole('table')
    expect(table.querySelectorAll('thead time')).toHaveLength(14)
    await userEvent.click(screen.getByRole('button', { name: '7 วัน' }))
    expect((await screen.findByRole('table')).querySelectorAll('thead time')).toHaveLength(7)
  })
})
