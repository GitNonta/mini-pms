import { QueryClient } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, vi } from 'vitest'
import App from '../../App'
import type { Reservation, Room, RoomTypeCode } from '../../api/types'

const TYPE_NAME: Record<RoomTypeCode, string> = { STANDARD: 'Standard', DELUXE: 'Deluxe', SUITE: 'Suite' }

function makeRoom(id: number, roomNumber: string, code: RoomTypeCode, extra: Partial<Room> = {}): Room {
  return {
    id,
    roomNumber,
    roomType: { code, name: TYPE_NAME[code] },
    basePrice: '1200.00',
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
    ...extra,
  }
}

/** 30 rooms like the seed data: 101-118 Standard, 201-210 Deluxe, 301-302 Suite. */
function makeRooms(): Room[] {
  const rooms: Room[] = []
  for (let i = 1; i <= 18; i += 1) {
    const n = 100 + i
    rooms.push(
      makeRoom(i, String(n), 'STANDARD', {
        ...(n === 101 ? { housekeepingStatus: 'DIRTY' as const } : {}),
        ...(n === 107 ? { operationalStatus: 'OUT_OF_SERVICE' as const } : {}),
      }),
    )
  }
  for (let i = 1; i <= 10; i += 1) rooms.push(makeRoom(20 + i, String(200 + i), 'DELUXE'))
  rooms.push(makeRoom(31, '301', 'SUITE'), makeRoom(32, '302', 'SUITE'))
  return rooms
}

function reservation(over: Partial<Reservation>): Reservation {
  return {
    id: 1,
    reservationCode: 'RSV-1',
    room: { id: 5, roomNumber: '105', roomType: 'STANDARD' },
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
    createdAt: '',
    updatedAt: '',
    ...over,
  }
}

function stubApi(opts: { reservations?: Reservation[]; rooms?: Room[]; failRooms?: boolean }) {
  const urls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string) => {
      urls.push(url)
      if (url.startsWith('/api/rooms')) {
        if (opts.failRooms) throw new TypeError('Failed to fetch')
        return new Response(JSON.stringify({ data: opts.rooms ?? makeRooms() }), { status: 200 })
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

const dayHeaders = (table: HTMLElement) => table.querySelectorAll('thead th time')
const roomRows = (table: HTMLElement) => within(table).getAllByRole('rowheader').map((h) => h.textContent ?? '')

beforeEach(() => {
  // Noon at the hotel on 4 Dec 2026 (UTC+7); only Date is faked so timers and promises stay real.
  vi.useFakeTimers({ toFake: ['Date'], now: new Date('2026-12-04T05:00:00Z') })
})

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('MatrixPage', () => {
  it('shows loading, then every room (30) on one page with housekeeping and out-of-service labels', async () => {
    stubApi({})
    renderMatrix()
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')

    const table = await screen.findByRole('table')
    expect(table.querySelector('caption')).toBeInTheDocument()
    expect(within(table).getAllByRole('rowheader')).toHaveLength(30)
    expect(within(table).getByRole('rowheader', { name: /ห้อง 101.*ยังไม่ทำความสะอาด/ })).toBeInTheDocument()
    expect(within(table).getByRole('rowheader', { name: /ห้อง 107.*ปิดซ่อม/ })).toBeInTheDocument()
    expect(screen.getByText(/ไม่มีการจองในเดือนนี้/)).toBeInTheDocument()
    expect(screen.getByText('อัปเดตอัตโนมัติทุก 2 นาที')).toBeInTheDocument()
  })

  it('renders one column per day of the month, with no 7/14/30 selector', async () => {
    stubApi({})
    renderMatrix()
    const table = await screen.findByRole('table')
    expect(dayHeaders(table)).toHaveLength(31)
    expect(screen.getByText('31 วัน ของเดือน ธันวาคม 2569')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /^\d+ วัน$/ })).not.toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'จำนวนวัน' })).not.toBeInTheDocument()
  })

  it('asks the API for exactly the viewed month with a wide page size', async () => {
    const urls = stubApi({})
    renderMatrix()
    await screen.findByRole('table')
    const params = new URL(urls.find((u) => u.startsWith('/api/reservations'))!, 'http://x').searchParams
    expect(params.get('pageSize')).toBe('500')
    expect(params.get('from')).toBe('2026-12-01')
    expect(params.get('to')).toBe('2027-01-01')
  })

  it('marks today with aria-current and a TODAY caption', async () => {
    stubApi({})
    renderMatrix()
    const table = await screen.findByRole('table')
    const current = table.querySelectorAll('thead th[aria-current="date"]')
    expect(current).toHaveLength(1)
    expect(current[0].querySelector('time')).toHaveAttribute('datetime', '2026-12-04')
    expect(current[0]).toHaveTextContent('วันนี้')
  })

  it('moves month by month with the right number of days, and can jump back to this month', async () => {
    vi.setSystemTime(new Date('2027-02-10T05:00:00Z'))
    stubApi({})
    renderMatrix()
    const table = await screen.findByRole('table')
    expect(dayHeaders(table)).toHaveLength(28)
    expect(screen.getByText('28 วัน ของเดือน กุมภาพันธ์ 2570')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'เดือนนี้' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'เดือนถัดไป' }))
    expect(await screen.findByText('31 วัน ของเดือน มีนาคม 2570')).toBeInTheDocument()
    expect(dayHeaders(screen.getByRole('table'))).toHaveLength(31)

    await userEvent.click(screen.getByRole('button', { name: 'เดือนถัดไป' }))
    expect(await screen.findByText('30 วัน ของเดือน เมษายน 2570')).toBeInTheDocument()
    expect(dayHeaders(screen.getByRole('table'))).toHaveLength(30)
    expect(screen.getByRole('table').querySelector('th[aria-current="date"]')).toBeNull()

    await userEvent.click(screen.getByRole('button', { name: 'เดือนก่อนหน้า' }))
    expect(await screen.findByText('31 วัน ของเดือน มีนาคม 2570')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'เดือนนี้' }))
    expect(await screen.findByText('28 วัน ของเดือน กุมภาพันธ์ 2570')).toBeInTheDocument()
  })

  it('draws bars across the right columns, with same-day turnover side by side and cancelled stays hidden', async () => {
    stubApi({
      reservations: [
        reservation({ id: 1, guestName: 'สมชาย ใจดี', checkIn: '2026-12-24', checkOut: '2026-12-27' }),
        reservation({ id: 2, guestName: 'มาลี รักดี', checkIn: '2026-12-27', checkOut: '2026-12-29', status: 'CHECKED_IN' }),
        reservation({ id: 3, guestName: 'ผู้ยกเลิก คนหนึ่ง', checkIn: '2026-12-10', checkOut: '2026-12-12', status: 'CANCELLED' }),
      ],
    })
    renderMatrix()
    const table = await screen.findByRole('table')
    const first = within(table).getByRole('button', { name: /ห้อง 105 สมชาย ใจดี จองแล้ว/ })
    const second = within(table).getByRole('button', { name: /ห้อง 105 มาลี รักดี เข้าพักอยู่/ })
    const firstCell = first.closest('td')!
    expect(firstCell).toHaveAttribute('colspan', '3')
    expect(second.closest('td')).toHaveAttribute('colspan', '2')
    expect(firstCell.nextElementSibling).toBe(second.closest('td'))
    // 23 free nights before the first stay + 2 after the second: 1-23 and 29-31
    const lane = firstCell.parentElement!
    expect([...lane.children].map((c) => c.getAttribute('colspan') ?? '1')).toEqual(['23', '3', '2', '3'])
    expect(within(table).queryByText(/ผู้ยกเลิก/)).not.toBeInTheDocument()
  })

  it('shows the guest name, the status as text, the dates and recorded clock times on a bar', async () => {
    stubApi({
      reservations: [
        reservation({
          guestName: 'สมชาย ใจดี',
          status: 'CHECKED_IN',
          checkIn: '2026-12-02',
          checkOut: '2026-12-06',
          checkinAt: '2026-12-02T13:10:00Z',
        }),
      ],
    })
    renderMatrix()
    const table = await screen.findByRole('table')
    const bar = within(table).getByRole('button', { name: /สมชาย ใจดี เข้าพักอยู่/ })
    expect(within(bar).getByText('สมชาย ใจดี')).toBeInTheDocument()
    expect(within(bar).getByText('เข้าพักอยู่')).toBeInTheDocument()
    expect(bar).toHaveTextContent(/2 ธ\.ค\. – 6 ธ\.ค\./)
    expect(bar).toHaveTextContent('เช็คอิน 20:10')
  })

  it('shows one dashed "+" box per free stretch and opens the create dialog with room and check-in prefilled', async () => {
    stubApi({ reservations: [reservation({ checkIn: '2026-12-24', checkOut: '2026-12-27' })] })
    renderMatrix()
    const table = await screen.findByRole('table')

    // room 105 has two free stretches (1-23 and 27-31); every other room has one whole-month stretch
    expect(within(table).getAllByRole('button', { name: /เพิ่มการจอง ห้อง 105 / })).toHaveLength(2)
    expect(within(table).getAllByRole('button', { name: /เพิ่มการจอง/ })).toHaveLength(2 + 28)

    await userEvent.click(within(table).getByRole('button', { name: /เพิ่มการจอง ห้อง 105 เริ่ม 27 ธ\.ค\. 2569/ }))
    expect(await screen.findByRole('heading', { name: 'สร้างการจอง' })).toBeInTheDocument()
    expect(document.getElementById('rf-roomId')).toHaveValue('5')
    expect(screen.getByLabelText(/วันเช็คอิน/)).toHaveValue('2026-12-27')
    expect(screen.getByLabelText(/วันเช็คเอาท์/)).toHaveValue('2026-12-28')
  })

  it('hatches out-of-service rooms across the month with a text label instead of a "+" box', async () => {
    stubApi({})
    renderMatrix()
    const table = await screen.findByRole('table')
    const lane = within(table).getByRole('rowheader', { name: /ห้อง 107/ }).closest('tbody')!.querySelectorAll('tr')[1]
    expect(lane).toHaveTextContent('ปิดซ่อม')
    expect(lane.querySelector('button')).toBeNull()
    expect(lane.querySelector('td')).toHaveAttribute('colspan', '31')
    expect(lane.querySelector('[style*="repeating-linear-gradient"]')).not.toBeNull()
  })

  it('filters by room type tab with counts from the data', async () => {
    stubApi({})
    renderMatrix()
    const table = await screen.findByRole('table')
    expect(screen.getByRole('button', { name: 'ทั้งหมด (30)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Standard (18)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Deluxe (10)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Suite (2)' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Suite (2)' }))
    expect(roomRows(screen.getByRole('table')).map((t) => t.slice(0, 8))).toEqual(['ห้อง 301', 'ห้อง 302'])
    expect(table).toBeInTheDocument()
  })

  it('filters by room range built from the real room numbers, and combines with the type tab', async () => {
    stubApi({})
    renderMatrix()
    await screen.findByRole('table')
    const select = screen.getByRole('combobox', { name: 'ช่วงห้อง' })
    expect([...select.querySelectorAll('option')].map((o) => o.textContent)).toEqual(['ทุกห้อง', 'ห้อง 101–118', 'ห้อง 201–210', 'ห้อง 301–302'])

    await userEvent.selectOptions(select, 'ห้อง 201–210')
    expect(within(screen.getByRole('table')).getAllByRole('rowheader')).toHaveLength(10)
    // counts follow the chosen range
    expect(screen.getByRole('button', { name: 'ทั้งหมด (10)' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Standard (0)' })).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Deluxe (10)' }))
    expect(within(screen.getByRole('table')).getAllByRole('rowheader')).toHaveLength(10)

    await userEvent.click(screen.getByRole('button', { name: 'Standard (0)' }))
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    expect(screen.getByText('ไม่พบห้องที่ตรงกับตัวกรอง')).toBeInTheDocument()

    await userEvent.selectOptions(select, 'ห้อง 101–118')
    expect(within(screen.getByRole('table')).getAllByRole('rowheader')).toHaveLength(18)
  })

  it('opens the edit dialog from a bar and the create dialog from the header button', async () => {
    stubApi({ reservations: [reservation({})] })
    renderMatrix()

    await userEvent.click(await screen.findByRole('button', { name: /ห้อง 105 สมชาย ใจดี จองแล้ว.*เปิดรายละเอียด/ }))
    expect(await screen.findByRole('heading', { name: 'แก้ไขการจอง' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'ปิดโดยไม่บันทึก' }))
    expect(screen.queryByRole('heading', { name: 'แก้ไขการจอง' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'เพิ่มการจอง' }))
    expect(await screen.findByRole('heading', { name: 'สร้างการจอง' })).toBeInTheDocument()
  })

  it('shows a Thai error with retry when the API is unreachable', async () => {
    stubApi({ failRooms: true })
    renderMatrix()
    expect(await screen.findByRole('alert')).toHaveTextContent('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
    expect(screen.getByRole('button', { name: 'ลองใหม่' })).toBeInTheDocument()
  })

  it('shows an empty state when there are no rooms', async () => {
    stubApi({ rooms: [] })
    renderMatrix()
    expect(await screen.findByText('ยังไม่มีข้อมูลห้อง')).toBeInTheDocument()
  })
})

describe('MatrixPage auto refresh', () => {
  it('reloads rooms and reservations every 2 minutes', async () => {
    vi.useRealTimers()
    vi.useFakeTimers({ now: new Date('2026-12-04T05:00:00Z'), shouldAdvanceTime: true })
    const urls = stubApi({})
    renderMatrix()
    await screen.findByRole('table')
    const count = (prefix: string) => urls.filter((u) => u.startsWith(prefix)).length
    expect([count('/api/rooms'), count('/api/reservations')]).toEqual([1, 1])

    await act(async () => {
      await vi.advanceTimersByTimeAsync(119_000)
    })
    expect([count('/api/rooms'), count('/api/reservations')]).toEqual([1, 1])

    await act(async () => {
      await vi.advanceTimersByTimeAsync(2_000)
    })
    expect(count('/api/rooms')).toBe(2)
    expect(count('/api/reservations')).toBe(2)
  })
})
