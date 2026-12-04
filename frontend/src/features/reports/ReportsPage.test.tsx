import { QueryClient } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import type { MonthlyReport, ReportMode } from '../../api/types'
import { currentMonthAtHotel, shiftMonth } from './reportCsv'

function makeReport(month: string, mode: ReportMode): MonthlyReport {
  const isBooked = mode === 'BOOKED'
  return {
    month,
    monthStart: `${month}-01`,
    nextMonthStart: `${shiftMonth(month, 1)}-01`,
    daysInMonth: 31,
    mode,
    summary: {
      sellableRooms: 30,
      capacityRoomNights: 930,
      roomNightsSold: isBooked ? 186 : 124,
      occupancyPct: isBooked ? 20.0 : 13.33,
      revenue: isBooked ? '334800.00' : '223200.00',
      adr: '1800.00',
      revpar: isBooked ? '360.00' : '240.00',
      reservationCount: isBooked ? 55 : 38,
      cancelledCount: 4,
    },
    byRoomType: [
      {
        code: 'STANDARD',
        name: 'Standard',
        basePrice: '1200.00',
        sellableRooms: 15,
        capacityRoomNights: 465,
        roomNightsSold: isBooked ? 60 : 40,
        occupancyPct: isBooked ? 12.9 : 8.6,
        revenue: isBooked ? '72000.00' : '48000.00',
        adr: '1200.00',
      },
      {
        code: 'DELUXE',
        name: 'Deluxe',
        basePrice: '1800.00',
        sellableRooms: 10,
        capacityRoomNights: 310,
        roomNightsSold: isBooked ? 96 : 64,
        occupancyPct: isBooked ? 30.97 : 20.65,
        revenue: isBooked ? '172800.00' : '115200.00',
        adr: '1800.00',
      },
      {
        code: 'SUITE',
        name: 'Suite',
        basePrice: '3000.00',
        sellableRooms: 5,
        capacityRoomNights: 155,
        roomNightsSold: isBooked ? 30 : 20,
        occupancyPct: isBooked ? 19.35 : 12.9,
        revenue: isBooked ? '90000.00' : '60000.00',
        adr: '3000.00',
      },
    ],
    daily: [
      {
        date: `${month}-01`,
        occupiedRooms: isBooked ? 8 : 5,
        sellableRooms: 30,
        occupancyPct: isBooked ? 26.67 : 16.67,
        revenue: isBooked ? '14400.00' : '9000.00',
        arrivals: 4,
        departures: 1,
      },
      {
        date: `${month}-02`,
        occupiedRooms: isBooked ? 10 : 7,
        sellableRooms: 30,
        occupancyPct: isBooked ? 33.33 : 23.33,
        revenue: isBooked ? '18000.00' : '12600.00',
        arrivals: 3,
        departures: 2,
      },
    ],
  }
}

function renderReports() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <MemoryRouter initialEntries={['/reports']}>
      <App queryClient={client} />
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('ReportsPage', () => {
  it('renders KPI summary cards, room-type breakdown rows, and daily rows for BOOKED mode', async () => {
    const requestedUrls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requestedUrls.push(url)
        const parsed = new URL(url, 'http://localhost')
        const month = parsed.searchParams.get('month') ?? currentMonthAtHotel()
        const mode = (parsed.searchParams.get('mode') ?? 'BOOKED') as ReportMode
        return new Response(JSON.stringify({ data: makeReport(month, mode) }))
      }),
    )

    renderReports()

    expect(
      screen.getByRole('heading', { level: 1, name: 'รายงานอัตราการเข้าพักและรายได้' }),
    ).toBeInTheDocument()

    // Wait for BOOKED summary KPIs
    expect((await screen.findAllByText('20.00%')).length).toBeGreaterThan(0)
    expect(screen.getAllByText('฿334,800.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('฿1,800.00').length).toBeGreaterThan(0)
    expect(screen.getByText('฿360.00')).toBeInTheDocument()
    expect(screen.getByText(/จาก 55 รายการ · ยกเลิกในเดือนนี้ 4 รายการ/)).toBeInTheDocument()

    // Verify request query string
    const thisMonth = currentMonthAtHotel()
    expect(requestedUrls[0]).toContain(`/api/reports/monthly`)
    expect(requestedUrls[0]).toContain(`month=${thisMonth}`)
    expect(requestedUrls[0]).toContain(`mode=BOOKED`)

    // Room-type breakdown section
    const roomTypeSection = screen.getByRole('region', { name: 'สรุปแยกตามประเภทห้องพัก' })
    expect(within(roomTypeSection).getByText('Standard')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('Deluxe')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('Suite')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('฿172,800.00')).toBeInTheDocument()
    expect(within(roomTypeSection).getByText('รวมทั้งโรงแรม')).toBeInTheDocument()

    // Daily breakdown section
    const dailySection = screen.getByRole('region', { name: 'แนวโน้มและรายละเอียดรายวัน' })
    expect(within(dailySection).getByText('฿14,400.00')).toBeInTheDocument()
    expect(within(dailySection).getByText('฿18,000.00')).toBeInTheDocument()
    expect(within(dailySection).getByText(/รวมทั้งเดือน/)).toBeInTheDocument()
  })

  it('switches calculation mode to STAYED and updates displayed metrics', async () => {
    const requestedUrls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requestedUrls.push(url)
        const parsed = new URL(url, 'http://localhost')
        const month = parsed.searchParams.get('month') ?? currentMonthAtHotel()
        const mode = (parsed.searchParams.get('mode') ?? 'BOOKED') as ReportMode
        return new Response(JSON.stringify({ data: makeReport(month, mode) }))
      }),
    )

    renderReports()
    await screen.findByText('฿360.00')

    await userEvent.click(screen.getByRole('button', { name: 'เข้าพักจริง (Stayed)' }))

    expect(await screen.findByText('฿240.00')).toBeInTheDocument()
    expect(screen.getAllByText('฿223,200.00').length).toBeGreaterThan(0)
    expect(screen.getAllByText('13.33%').length).toBeGreaterThan(0)
    expect(requestedUrls.some((u) => u.includes('mode=STAYED'))).toBe(true)
  })

  it('navigates to previous and next months using month controls', async () => {
    const requestedUrls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        requestedUrls.push(url)
        const parsed = new URL(url, 'http://localhost')
        const month = parsed.searchParams.get('month') ?? currentMonthAtHotel()
        const mode = (parsed.searchParams.get('mode') ?? 'BOOKED') as ReportMode
        return new Response(JSON.stringify({ data: makeReport(month, mode) }))
      }),
    )

    const thisMonth = currentMonthAtHotel()
    const nextMonth = shiftMonth(thisMonth, 1)
    const prevMonth = shiftMonth(thisMonth, -1)

    renderReports()
    await screen.findByText('฿360.00')

    await userEvent.click(screen.getByRole('button', { name: 'เดือนถัดไป' }))
    await vi.waitFor(() => {
      expect(requestedUrls.some((u) => u.includes(`month=${nextMonth}`))).toBe(true)
    })

    await userEvent.click(screen.getByRole('button', { name: 'เดือนก่อนหน้า' }))
    await userEvent.click(screen.getByRole('button', { name: 'เดือนก่อนหน้า' }))
    await vi.waitFor(() => {
      expect(requestedUrls.some((u) => u.includes(`month=${prevMonth}`))).toBe(true)
    })
  })

  it('downloads CSV when clicking the export button', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        const parsed = new URL(url, 'http://localhost')
        const month = parsed.searchParams.get('month') ?? currentMonthAtHotel()
        const mode = (parsed.searchParams.get('mode') ?? 'BOOKED') as ReportMode
        return new Response(JSON.stringify({ data: makeReport(month, mode) }))
      }),
    )

    const createObjectURL = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:monthly-csv')
    const revokeObjectURL = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {})
    const clickSpy = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {})

    renderReports()
    const downloadBtn = screen.getByRole('button', { name: 'ดาวน์โหลด CSV' })
    expect(downloadBtn).toBeDisabled()

    await screen.findByText('฿360.00')
    expect(downloadBtn).toBeEnabled()

    await userEvent.click(downloadBtn)

    expect(createObjectURL).toHaveBeenCalledTimes(1)
    expect(clickSpy).toHaveBeenCalledTimes(1)
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:monthly-csv')
  })

  it('shows loading state while pending and retryable error state on failure', async () => {
    let shouldFail = true
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (shouldFail) {
          throw new TypeError('Failed to fetch')
        }
        const parsed = new URL(url, 'http://localhost')
        const month = parsed.searchParams.get('month') ?? currentMonthAtHotel()
        return new Response(JSON.stringify({ data: makeReport(month, 'BOOKED') }))
      }),
    )

    renderReports()
    expect(screen.getByText(/กำลังคำนวณรายงานประจำเดือน/)).toBeInTheDocument()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('โหลดข้อมูลไม่สำเร็จ')

    shouldFail = false
    await userEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }))

    expect(await screen.findByText('฿360.00')).toBeInTheDocument()
  })
})
