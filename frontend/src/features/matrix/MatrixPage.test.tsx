import { QueryClient } from '@tanstack/react-query'
import { render, screen, within, fireEvent } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, vi } from 'vitest'
import App from '../../App'
import { addDays, formatDate } from '../../lib/date'
import type { Reservation, Room } from '../../api/types'

const rooms: Room[] = [
  { id: 1, roomNumber: '101', roomTypeId: 1, roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', maxGuests: 2, isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'DIRTY' },
  { id: 7, roomNumber: '107', roomTypeId: 1, roomType: { code: 'STANDARD', name: 'Standard' }, basePrice: '1200.00', maxGuests: 2, isActive: true, operationalStatus: 'OUT_OF_SERVICE', housekeepingStatus: 'CLEAN' },
  { id: 5, roomNumber: '205', roomTypeId: 2, roomType: { code: 'DELUXE', name: 'Deluxe' }, basePrice: '1800.00', maxGuests: 3, isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'CLEAN' },
  { id: 6, roomNumber: '206', roomTypeId: 2, roomType: { code: 'DELUXE', name: 'Deluxe' }, basePrice: '1800.00', maxGuests: 3, isActive: true, operationalStatus: 'ACTIVE', housekeepingStatus: 'CLEAN' },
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

function stubApi(opts: { reservations?: Reservation[]; failRooms?: boolean; onPatch?: (url: string) => Response | Promise<Response> }) {
  const urls: string[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      urls.push(url)
      if (init?.method === 'PATCH' && opts.onPatch) return opts.onPatch(url)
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
    expect(within(table).getByText('Deluxe (2 ห้อง)')).toBeInTheDocument()
    expect(screen.getByText(/ไม่มีการจองในช่วงวันที่นี้/)).toBeInTheDocument()
  })

  it('links to the room management page from the matrix header', async () => {
    stubApi({})
    renderMatrix()
    await screen.findByRole('table')

    // เมนูข้างมีลิงก์ชื่อเดียวกันอยู่แล้ว จึงเลือกลิงก์ในหัวหน้า (header actions) เป็นตัวที่สอง
    const links = screen.getAllByRole('link', { name: 'จัดการห้องพัก' })
    const link = links[links.length - 1]
    expect(link).toHaveAttribute('href', '/rooms')
    await userEvent.click(link)
    expect(await screen.findByRole('heading', { level: 1, name: 'จัดการห้องพัก' })).toBeInTheDocument()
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
    await userEvent.click(screen.getByRole('button', { name: /^ปิด/ }))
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
    expect(table.querySelectorAll('thead time')).toHaveLength(30)
    await userEvent.click(screen.getByRole('button', { name: '7 วัน' }))
    expect((await screen.findByRole('table')).querySelectorAll('thead time')).toHaveLength(7)
  })

  // ย้ายห้องด้วยการลาก: ลากแถบการจองไปวางบนช่องว่างของห้องอื่น ต้องเด้งป็อปอัปยืนยันก่อน แล้วจึง PATCH { roomId } เท่านั้น
  it('drags a booking to a free room, asks for confirmation, then PATCHes only the roomId', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    const patchBodies: string[] = []
    stubApi({
      reservations: [reservation({ checkIn: today, checkOut: '2099-01-01' })],
      onPatch: () => {
        return new Response(JSON.stringify({ data: reservation({ room: { id: 6, roomNumber: '206', roomType: 'DELUXE' } }) }), { status: 200 })
      },
    })
    const fetchSpy = vi.mocked(fetch)
    renderMatrix()
    const table = await screen.findByRole('table')

    // ก่อนลาก: ช่องว่างเป็นปุ่มเชิญสร้างการจอง (ยังไม่อยู่ในโหมดรับ drop)
    const freeCell = within(table).getByTestId(new RegExp(`free-cell-206-${today}`))
    expect(within(freeCell).getByRole('button', { name: new RegExp(`สร้างการจองห้อง 206 คืนวันที่ ${today}`) })).toBeInTheDocument()

    const bar = within(table).getByRole('button', { name: /ห้อง 205 สมชาย ใจดี จองแล้ว.*เปิดรายละเอียด/ })
    fireEvent.dragStart(bar)
    fireEvent.drop(freeCell)

    // ป็อปอัปยืนยันต้องแสดงห้องต้นทาง → ปลายทาง และยังไม่มีการเรียก PATCH
    const dialog = await screen.findByRole('dialog')
    expect(within(dialog).getByRole('heading', { name: 'ยืนยันการย้ายห้อง' })).toBeInTheDocument()
    expect(within(dialog).getByText('ห้อง 206')).toBeInTheDocument()
    expect(fetchSpy).not.toHaveBeenCalledWith(expect.stringContaining('/api/reservations/1'), expect.objectContaining({ method: 'PATCH' }))

    // กดยืนยัน → PATCH ตัวเดียว ด้วย body { roomId: 6 } เท่านั้น
    await userEvent.click(within(dialog).getByRole('button', { name: 'ยืนยันย้ายห้อง' }))
    const patchCall = fetchSpy.mock.calls.find(([, init]) => (init as RequestInit | undefined)?.method === 'PATCH')
    expect(patchCall).toBeDefined()
    const [patchUrl, patchInit] = patchCall!
    expect(patchUrl).toBe('/api/reservations/1')
    patchBodies.push(String(patchInit!.body))
    expect(JSON.parse(patchBodies[0])).toEqual({ roomId: 6 })

    // กล่องปิดลงหลังสำเร็จ
    expect(await screen.findByText('ย้าย RSV-1 จากห้อง 205 ไปห้อง 206 แล้ว')).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'ยืนยันการย้ายห้อง' })).not.toBeInTheDocument()
  })

  it('does not open the confirm dialog when the booking is dropped on a cell of its own room', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    // พักแค่ 1 คืน: ห้อง 205 จึงมีช่องว่างหลังเช็คเอาท์ให้ลองวางดู
    stubApi({ reservations: [reservation({ checkIn: today, checkOut: addDays(today, 1) })] })
    renderMatrix()
    const table = await screen.findByRole('table')

    const bar = within(table).getByRole('button', { name: /ห้อง 205 สมชาย ใจดี จองแล้ว.*เปิดรายละเอียด/ })
    fireEvent.dragStart(bar)
    const freeCells = within(table).getAllByTestId(/^free-cell-205-/)
    fireEvent.drop(freeCells[0])
    expect(screen.queryByRole('heading', { name: 'ยืนยันการย้ายห้อง' })).not.toBeInTheDocument()
  })

  it('does not allow dropping a booking on a room of a different type', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    // 205 = DELUXE, 101 = STANDARD — คนละประเภทห้องจึงลากวางไม่ได้
    stubApi({ reservations: [reservation({ checkIn: today, checkOut: '2099-01-01' })] })
    renderMatrix()
    const table = await screen.findByRole('table')

    const bar = within(table).getByRole('button', { name: /ห้อง 205 สมชาย ใจดี จองแล้ว.*เปิดรายละเอียด/ })
    fireEvent.dragStart(bar)
    // ห้อง 101 (Standard) ไม่อยู่ในโหมดรับ drop: ปุ่มสร้างการจองยังทำงานปกติ (ไม่ถูก disabled)
    const standardCell = within(table).getByTestId(new RegExp(`free-cell-101-${today}`))
    expect(within(standardCell).getByRole('button', { name: new RegExp(`สร้างการจองห้อง 101 คืนวันที่ ${today}`) })).toBeEnabled()
    fireEvent.drop(standardCell)
    expect(screen.queryByRole('heading', { name: 'ยืนยันการย้ายห้อง' })).not.toBeInTheDocument()
  })

  it('shows a Thai error in the dialog when the target room got booked first (409)', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    stubApi({
      reservations: [reservation({ checkIn: today, checkOut: '2099-01-01' })],
      onPatch: () =>
        new Response(
          JSON.stringify({ error: { code: 'RESERVATION_CONFLICT', message: 'Room 206 is already booked in this range.' }, requestId: 'req-1' }),
          { status: 409 },
        ),
    })
    renderMatrix()
    const table = await screen.findByRole('table')

    fireEvent.dragStart(within(table).getByRole('button', { name: /ห้อง 205 สมชาย ใจดี จองแล้ว.*เปิดรายละเอียด/ }))
    fireEvent.drop(within(table).getByTestId(new RegExp(`free-cell-206-${today}`)))

    const dialog = await screen.findByRole('dialog')
    await userEvent.click(within(dialog).getByRole('button', { name: 'ยืนยันย้ายห้อง' }))
    expect(await screen.findByRole('alert')).toHaveTextContent('ห้อง 206 มีการจองในช่วงวันนี้อยู่แล้ว ลองเลือกห้องอื่น')
    // กล่องยังเปิดให้เลือกห้องใหม่ได้ ไม่ปิดเอง
    expect(within(dialog).getByRole('heading', { name: 'ยืนยันการย้ายห้อง' })).toBeInTheDocument()
  })

  // คลิกช่องว่างในตาราง = เปิด wizard สร้างการจองโดยเติมห้อง+วันที่ของช่องนั้นให้ก่อน (fe-12)
  it('opens the create wizard with the clicked room and one night when a free cell is clicked', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    const urls = stubApi({ reservations: [] })
    renderMatrix()
    const table = await screen.findByRole('table')

    await userEvent.click(within(table).getByRole('button', { name: new RegExp(`สร้างการจองห้อง 101 คืนวันที่ ${today}`) }))

    const dialog = await screen.findByRole('dialog', { name: 'สร้างการจอง' })
    expect(within(dialog).getByLabelText('วันเช็คอิน')).toHaveTextContent(formatDate(today))
    expect(within(dialog).getByLabelText('วันเช็คเอาท์')).toHaveTextContent(formatDate(addDays(today, 1)))
    // ห้อง 101 ถูกเลือกไว้ก่อนแล้ว (การ์ดประเภท Standard ขยาย/ไฮไลต์) ไม่ต้องค้นหาห้องใหม่
    const standardCard = within(dialog).getByRole('button', { name: /Standard/ })
    expect(standardCard).toHaveAttribute('aria-pressed', 'true')
    // แต่ยังไม่มีการเรียกสร้างการจองจนกว่าจะกรอกข้อมูลและกดบันทึกเอง
    expect(urls.filter((u) => u === '/api/reservations')).toHaveLength(0)
  })

  it('closes the seeded wizard without a confirm prompt when nothing was typed', async () => {
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Bangkok' }).format(new Date())
    stubApi({ reservations: [] })
    renderMatrix()
    const table = await screen.findByRole('table')

    await userEvent.click(within(table).getByRole('button', { name: new RegExp(`สร้างการจองห้อง 205 คืนวันที่ ${today}`) }))
    await screen.findByRole('dialog', { name: 'สร้างการจอง' })

    await userEvent.click(screen.getByRole('button', { name: 'ปิดหน้าต่าง' }))
    expect(await screen.findByRole('table')).toBeInTheDocument()
    expect(screen.queryByRole('dialog', { name: 'สร้างการจอง' })).not.toBeInTheDocument()
    // ไม่มีป็อปอัป "จะทิ้งข้อมูลหรือไม่" เพราะยังไม่ได้กรอกอะไรเอง
    expect(screen.queryByText(/ทิ้งข้อมูล|ยืนยันการปิด|ไม่บันทึก/)).not.toBeInTheDocument()
  })
})
