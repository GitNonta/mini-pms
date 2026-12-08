import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, vi } from 'vitest'
import type { Reservation, Room, RoomTypeCode } from '../../api/types'
import { CreateBookingProvider } from '../../components/CreateBooking'
import { monthBounds } from '../../lib/dashboard'
import { addDays, todayAtHotel } from '../../lib/date'
import DashboardPage from './DashboardPage'

const ROOM_TYPE_NAME: Record<RoomTypeCode, string> = {
  STANDARD: 'Standard',
  DELUXE: 'Deluxe',
  SUITE: 'Suite',
}

function makeRoom(
  id: number,
  roomNumber: string,
  code: RoomTypeCode,
  basePrice: string,
  housekeepingStatus: Room['housekeepingStatus'],
  operationalStatus: Room['operationalStatus'] = 'ACTIVE',
): Room {
  return {
    id,
    roomNumber,
    roomTypeId: id,
    roomType: { code, name: ROOM_TYPE_NAME[code] },
    basePrice,
    maxGuests: 2,
    isActive: true,
    operationalStatus,
    housekeepingStatus,
  }
}

function makeReservation(overrides: {
  id: number
  roomId: number
  roomNumber: string
  roomType: RoomTypeCode
  guestName: string
  checkIn: string
  checkOut: string
  nights: number
  nightlyRate: string
  totalAmount: string
  status: Reservation['status']
}): Reservation {
  return {
    id: overrides.id,
    reservationCode: `RSV-${overrides.id}`,
    room: { id: overrides.roomId, roomNumber: overrides.roomNumber, roomType: overrides.roomType },
    guest: { id: overrides.id, fullName: overrides.guestName, phone: null, email: null },
    guestName: overrides.guestName,
    phone: null,
    email: null,
    checkIn: overrides.checkIn,
    checkOut: overrides.checkOut,
    nights: overrides.nights,
    guestCount: 2,
    nightlyRate: overrides.nightlyRate,
    totalAmount: overrides.totalAmount,
    status: overrides.status,
    source: 'MANUAL',
    notes: null,
    checkinAt: overrides.status === 'CHECKED_IN' ? '2026-12-01T07:00:00.000Z' : null,
    checkoutAt: null,
    holdExpiresAt: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    updatedAt: '2026-12-01T00:00:00.000Z',
  }
}

function renderDashboard(onSaved = vi.fn()) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <QueryClientProvider client={client}>
      <MemoryRouter initialEntries={['/dashboard']}>
        <CreateBookingProvider onSaved={onSaved}>
          <DashboardPage />
        </CreateBookingProvider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
}

function stubApi(rooms: Room[], reservations: Reservation[]) {
  const urls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: string | URL) => {
      const url = String(input)
      urls.push(url)
      if (url.startsWith('/api/rooms')) {
        return new Response(JSON.stringify({ data: rooms }), { status: 200 })
      }
      if (url.startsWith('/api/reservations')) {
        return new Response(
          JSON.stringify({
            data: reservations,
            meta: {
              page: 1,
              pageSize: 500,
              totalItems: reservations.length,
              totalPages: reservations.length > 0 ? 1 : 0,
            },
          }),
          { status: 200 },
        )
      }
      return new Response('{}', { status: 404 })
    }),
  )
  return urls
}

function buildDataset() {
  const today = todayAtHotel()
  const tomorrow = addDays(today, 1)
  const yesterday = addDays(today, -1)
  const { monthStart } = monthBounds(today)

  const rooms: Room[] = [
    makeRoom(1, '101', 'STANDARD', '1200.00', 'CLEAN', 'ACTIVE'),
    makeRoom(2, '102', 'STANDARD', '1200.00', 'DIRTY', 'ACTIVE'),
    makeRoom(3, '201', 'DELUXE', '1800.00', 'CLEANING', 'ACTIVE'),
    makeRoom(4, '301', 'SUITE', '3200.00', 'CLEAN', 'ACTIVE'),
    makeRoom(5, '302', 'SUITE', '3200.00', 'DIRTY', 'OUT_OF_SERVICE'),
  ]

  const reservations: Reservation[] = [
    makeReservation({
      id: 10,
      roomId: 1,
      roomNumber: '101',
      roomType: 'STANDARD',
      guestName: 'สมชาย ใจดี',
      checkIn: today,
      checkOut: tomorrow,
      nights: 1,
      nightlyRate: '1200.00',
      totalAmount: '1200.00',
      status: 'CONFIRMED',
    }),
    makeReservation({
      id: 11,
      roomId: 2,
      roomNumber: '102',
      roomType: 'STANDARD',
      guestName: 'สมหญิง รักดี',
      checkIn: today,
      checkOut: tomorrow,
      nights: 1,
      nightlyRate: '1200.00',
      totalAmount: '1200.00',
      status: 'CONFIRMED',
    }),
    makeReservation({
      id: 12,
      roomId: 4,
      roomNumber: '301',
      roomType: 'SUITE',
      guestName: 'ประเสริฐ มั่งมี',
      checkIn: yesterday,
      checkOut: today,
      nights: 1,
      nightlyRate: '3200.00',
      totalAmount: '3200.00',
      status: 'CHECKED_IN',
    }),
  ]

  const yesterdayInMonth = yesterday >= monthStart
  const expectedMonthlyRevenue = yesterdayInMonth ? '฿5,600.00' : '฿2,400.00'
  const expectedMonthlyNights = yesterdayInMonth ? 3 : 2

  return { rooms, reservations, expectedMonthlyRevenue, expectedMonthlyNights }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('DashboardPage', () => {
  it('renders KPI cards, housekeeping readiness, 7-day forecast, room type breakdown, arrivals preview, and cleaning queue', async () => {
    const { rooms, reservations, expectedMonthlyRevenue, expectedMonthlyNights } = buildDataset()
    const urls = stubApi(rooms, reservations)

    renderDashboard()

    expect(await screen.findByText('อัตราเข้าพักคืนนี้')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'แดชบอร์ดรวม' })).toBeInTheDocument()

    // เรียกเฉพาะ endpoint ที่อยู่ในสัญญา
    expect(urls.some((u) => u.startsWith('/api/rooms'))).toBe(true)
    expect(urls.some((u) => u.startsWith('/api/reservations'))).toBe(true)

    // KPI 1: อัตราการเข้าพักคืนนี้ = 3 / 4 ห้องที่ขายได้ (75%)
    const occupancyCard = screen.getByText('อัตราเข้าพักคืนนี้').closest('article')!
    expect(occupancyCard).toHaveTextContent('75%')
    expect(occupancyCard).toHaveTextContent('เข้าพัก 3 / ว่าง 1 จาก 4 ห้องพร้อมขาย')
    expect(screen.getByRole('progressbar', { name: 'อัตราเข้าพักคืนนี้' })).toHaveAttribute('aria-valuenow', '75')

    // KPI 2: ผู้เข้าพักวันนี้ = 2 (พร้อม 1, ติดห้อง DIRTY 1)
    const arrivalsCard = screen.getByText('แขกมาถึงวันนี้').closest('article')!
    expect(arrivalsCard).toHaveTextContent('2')
    expect(arrivalsCard).toHaveTextContent('พร้อมเช็คอิน 1')
    expect(arrivalsCard).toHaveTextContent('รอทำความสะอาด/ไม่พร้อม 1')

    // KPI 3: ผู้จองออกวันนี้ = 1, พักอยู่ = 1
    const departuresCard = screen.getByText('แขกออกวันนี้').closest('article')!
    expect(departuresCard).toHaveTextContent('1')
    expect(departuresCard).toHaveTextContent('รอเช็คเอาท์วันนี้ · กำลังเข้าพักทั้งหมด 1 รายการ')

    // KPI 4: รายได้และจำนวนคืนที่จองในเดือน
    const monthlyCard = screen.getByText(/ยอดจองเดือนนี้/).closest('article')!
    expect(monthlyCard).toHaveTextContent(expectedMonthlyRevenue)
    expect(monthlyCard).toHaveTextContent(`${expectedMonthlyNights} คืน`)
    expect(monthlyCard).toHaveTextContent('ตามการจอง (Booked)')

    // การ์ดความพร้อมของแม่บ้าน
    const hkSection = screen.getByRole('region', { name: 'สถานะความพร้อมห้องพัก' })
    expect(within(hkSection).getByText('สะอาดพร้อมรับแขก (CLEAN)')).toBeInTheDocument()
    expect(within(hkSection).getByText('กำลังทำความสะอาด (CLEANING)')).toBeInTheDocument()
    expect(within(hkSection).getByText('รอทำความสะอาด (DIRTY)')).toBeInTheDocument()
    expect(within(hkSection).getByText('ปิดซ่อม (OUT_OF_SERVICE)')).toBeInTheDocument()

    // พยากรณ์ 7 วัน
    const forecastList = screen.getByRole('list', { name: 'แนวโน้มการเข้าพักรายวัน 7 วันข้างหน้า' })
    expect(within(forecastList).getAllByRole('listitem')).toHaveLength(7)
    expect(within(forecastList).getByText('วันนี้')).toBeInTheDocument()

    // แยกตามประเภทห้อง
    const roomTypeSection = screen.getByRole('region', { name: 'ภาพรวมแยกตามประเภทห้อง (คืนนี้)' })
    expect(within(roomTypeSection).getByText('Standard')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('Deluxe')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('Suite')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('฿1,200.00/คืน')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('฿1,800.00/คืน')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('฿3,200.00/คืน')).toBeInTheDocument()
    expect(within(roomTypeSection).getAllByText('รอทำความสะอาด 1')).toHaveLength(2)

    // พรีวิวผู้เข้าพัก (แสดงแขก + ห้อง + ป้ายสถานะแม่บ้าน)
    const arrivalsSection = screen.getByRole('region', { name: 'แขกที่มาถึงวันนี้' })
    expect(within(arrivalsSection).getByText('สมชาย ใจดี')).toBeInTheDocument()
    expect(within(arrivalsSection).getByText('สมหญิง รักดี')).toBeInTheDocument()
    expect(within(arrivalsSection).getByText('สะอาดพร้อมเข้าพัก')).toBeInTheDocument()
    expect(within(arrivalsSection).getByText('ยังไม่ทำความสะอาด')).toBeInTheDocument()

    // ห้องที่ต้องทำความสะอาด (เฉพาะห้องที่ขายได้และเป็น DIRTY/CLEANING: 102 & 201; ไม่รวม OUT_OF_SERVICE 302)
    const attentionSection = screen.getByRole('region', { name: 'ห้องที่ต้องดูแล & ทางลัดทำงาน' })
    expect(within(attentionSection).getByText('ห้อง 102')).toBeInTheDocument()
    expect(within(attentionSection).getByText('ห้อง 201')).toBeInTheDocument()
    expect(within(attentionSection).queryByText('ห้อง 302')).not.toBeInTheDocument()
  })

  it('shows loading state while queries are pending', () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => new Promise<Response>(() => {})),
    )

    renderDashboard()

    expect(screen.getByRole('status')).toHaveTextContent('กำลังโหลดข้อมูลภาพรวม…')
    expect(screen.getByRole('button', { name: 'รีเฟรช' })).toBeDisabled()
  })

  it('shows retryable error state when API fails and recovers after clicking retry', async () => {
    let fail = true
    const { rooms, reservations } = buildDataset()
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: string | URL) => {
        if (fail) {
          throw new TypeError('Failed to fetch')
        }
        const url = String(input)
        if (url.startsWith('/api/rooms')) {
          return new Response(JSON.stringify({ data: rooms }), { status: 200 })
        }
        return new Response(
          JSON.stringify({
            data: reservations,
            meta: { page: 1, pageSize: 500, totalItems: reservations.length, totalPages: 1 },
          }),
          { status: 200 },
        )
      }),
    )

    renderDashboard()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('โหลดข้อมูลไม่สำเร็จ')

    fail = false
    await userEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }))

    expect(await screen.findByText('อัตราเข้าพักคืนนี้')).toBeInTheDocument()
  })

  it('shows empty state when the property has no rooms configured', async () => {
    stubApi([], [])

    renderDashboard()

    expect(await screen.findByText('ยังไม่มีข้อมูลห้องพักในระบบ')).toBeInTheDocument()
  })

  it('opens the create booking dialog when clicking สร้างการจองใหม่', async () => {
    const { rooms, reservations } = buildDataset()
    stubApi(rooms, reservations)

    renderDashboard()

    const createButton = await screen.findByRole('button', { name: 'สร้างการจองใหม่' })
    await userEvent.click(createButton)

    expect(await screen.findByRole('heading', { name: 'สร้างการจอง' })).toBeInTheDocument()
  })
})
