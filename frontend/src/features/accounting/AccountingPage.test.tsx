import { QueryClient } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, vi } from 'vitest'
import App from '../../App'
import type { DueRow, HousekeepingRoom, Payment, Reservation } from '../../api/types'

// ---------- fixtures ----------

const dueRow = (over: Partial<DueRow> = {}): DueRow => ({
  reservationId: 11,
  reservationCode: 'RSV-011',
  guestName: 'สมชาย ใจดี',
  roomNumber: '201',
  roomTypeCode: 'DELUXE',
  checkIn: '2026-12-24',
  checkOut: '2026-12-27',
  checkinAt: '2026-12-24T10:12:00+07:00',
  nights: 3,
  totalAmount: '5400.00',
  paidAmount: '0.00',
  balance: '5400.00',
  status: 'UNPAID',
  lastPaymentId: null,
  receiptIssued: false,
  receiptNo: null,
  ...over,
})

const payment = (over: Partial<Payment> = {}): Payment => ({
  id: 1,
  paymentNo: 'PAY-20261224-0001',
  reservationId: 11,
  reservationCode: 'RSV-011',
  guestName: 'สมชาย ใจดี',
  roomNumber: '201',
  amount: '5400.00',
  method: 'CASH',
  paidAt: '2026-12-24T10:30:00+07:00',
  receiptIssued: false,
  receiptNo: null,
  receiptIssuedAt: null,
  createdAt: '2026-12-24T10:30:00+07:00',
  ...over,
})

const summary = () => ({
  from: '2026-12-24',
  to: '2026-12-30',
  prevFrom: '2026-12-18',
  prevTo: '2026-12-23',
  currency: 'THB',
  totals: { collected: '185000.00', receiptsIssued: 12, paymentsCount: 9, uncollected: '22000.00' },
  deltas: { collectedPct: 12.5, receiptsPct: -4 },
  byMethod: [{ method: 'CASH', count: 9, total: '185000.00' }],
  byMonth: [
    { month: '2026-09', revenue: '120000.00', receipts: 30, bookings: 40, occupancyPct: 62 },
    { month: '2026-10', revenue: '150000.00', receipts: 33, bookings: 45, occupancyPct: 70 },
    { month: '2026-11', revenue: '160000.00', receipts: 35, bookings: 48, occupancyPct: 74 },
    { month: '2026-12', revenue: '185000.00', receipts: 41, bookings: 52, occupancyPct: 78.7 },
  ],
  recent: [],
})

const reservation = (id: number, checkIn: string, checkOut: string, status: Reservation['status']): Reservation => ({
  id,
  reservationCode: `RSV-${id}`,
  room: { id, roomNumber: '201', roomType: 'DELUXE' },
  guest: { id, fullName: 'สมชาย ใจดี', phone: null, email: null },
  guestName: 'สมชาย ใจดี',
  phone: null,
  email: null,
  checkIn,
  checkOut,
  nights: 3,
  guestCount: 2,
  nightlyRate: '1800.00',
  totalAmount: '5400.00',
  status,
  source: 'MANUAL',
  notes: null,
  checkinAt: null,
  checkoutAt: null,
  holdExpiresAt: null,
  createdAt: '',
  updatedAt: '',
})

const hkRoom = (id: number, roomNumber: string, housekeepingStatus: HousekeepingRoom['housekeepingStatus']): HousekeepingRoom => ({
  id,
  roomNumber,
  roomType: { code: 'STANDARD', name: 'Standard' },
  operationalStatus: 'ACTIVE',
  housekeepingStatus,
  statusChangedAt: null,
})

interface World {
  summary?: ReturnType<typeof summary>
  due: DueRow[]
  payments?: Payment[]
  rooms?: HousekeepingRoom[]
  reservations?: Reservation[]
  summaryDown?: boolean
}

// ---------- fake server ----------

function stubServer(world: World) {
  const calls: { url: string; method: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })

      if (method === 'GET' && url.startsWith('/api/accounting/summary')) {
        if (world.summaryDown) {
          return new Response(JSON.stringify({ error: { code: 'INTERNAL_ERROR', message: 'boom' }, requestId: 'r' }), { status: 500 })
        }
        const base = world.summary ?? summary()
        return new Response(JSON.stringify({ data: { ...base, recent: world.payments ?? base.recent } }))
      }
      if (method === 'GET' && url.startsWith('/api/accounting/due')) {
        return new Response(JSON.stringify({ data: world.due }))
      }
      if (method === 'GET' && url.startsWith('/api/payments')) {
        const rows = world.payments ?? []
        return new Response(
          JSON.stringify({ data: rows, meta: { page: 1, pageSize: 500, totalItems: rows.length, totalPages: rows.length ? 1 : 0 } }),
        )
      }
      if (method === 'GET' && url.startsWith('/api/housekeeping/rooms')) {
        return new Response(JSON.stringify({ data: world.rooms ?? [] }))
      }
      if (method === 'GET' && url.startsWith('/api/reservations')) {
        const rows = world.reservations ?? []
        return new Response(
          JSON.stringify({ data: rows, meta: { page: 1, pageSize: 500, totalItems: rows.length, totalPages: rows.length ? 1 : 0 } }),
        )
      }
      const payMatch = /^\/api\/payments$/.exec(url)
      if (payMatch && method === 'POST') {
        const body = JSON.parse(init!.body as string) as { reservationId: number; amount: string; method: string }
        const row = world.due.find((r) => r.reservationId === body.reservationId)
        if (!row) {
          return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'no' }, requestId: 'r' }), { status: 404 })
        }
        if (row.status !== 'UNPAID') {
          return new Response(JSON.stringify({ error: { code: 'INVALID_STATUS_TRANSITION', message: 'no' }, requestId: 'r' }), { status: 409 })
        }
        const created = payment({
          id: 100 + body.reservationId,
          paymentNo: `PAY-20261224-00${body.reservationId}`,
          reservationId: row.reservationId,
          reservationCode: row.reservationCode,
          guestName: row.guestName,
          roomNumber: row.roomNumber,
          amount: body.amount,
          method: body.method as Payment['method'],
          receiptIssued: false,
        })
        // the stay is now fully paid; its receipt is still unissued
        row.status = 'PAID'
        row.paidAmount = row.totalAmount
        row.balance = '0.00'
        row.lastPaymentId = created.id
        row.receiptIssued = false
        world.payments = [...(world.payments ?? []), created]
        return new Response(JSON.stringify({ data: created }), { status: 201 })
      }
      const receiptMatch = /^\/api\/payments\/(\d+)\/receipt$/.exec(url)
      if (receiptMatch && method === 'PATCH') {
        const id = Number(receiptMatch[1])
        const target = (world.payments ?? []).find((p) => p.id === id)
        if (!target) {
          return new Response(JSON.stringify({ error: { code: 'NOT_FOUND', message: 'no' }, requestId: 'r' }), { status: 404 })
        }
        target.receiptIssued = true
        target.receiptNo = `RT-${target.id}`
        target.receiptIssuedAt = '2026-12-24T10:35:00+07:00'
        const row = world.due.find((r) => r.reservationId === target.reservationId)
        if (row) {
          row.receiptIssued = true
          row.receiptNo = target.receiptNo
        }
        return new Response(JSON.stringify({ data: { ...target } }))
      }
      return new Response('{}', { status: 404 })
    }),
  )
  return calls
}

function renderAccounting() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={['/accounting']}>
      <App queryClient={client} />
    </MemoryRouter>,
  )
}

const baseWorld = (): World => ({
  due: [
    dueRow({ reservationId: 11, status: 'UNPAID' }),
    dueRow({
      reservationId: 12,
      reservationCode: 'RSV-012',
      guestName: 'สมหญิง รักดี',
      roomNumber: '301',
      totalAmount: '7000.00',
      paidAmount: '7000.00',
      balance: '0.00',
      status: 'PAID',
      receiptIssued: true,
      receiptNo: 'RT-9',
    }),
  ],
  payments: [
    payment({
      id: 9,
      paymentNo: 'PAY-20261224-0009',
      reservationId: 12,
      reservationCode: 'RSV-012',
      guestName: 'สมหญิง รักดี',
      roomNumber: '301',
      amount: '7000.00',
      receiptIssued: true,
      receiptNo: 'RT-9',
      receiptIssuedAt: '2026-12-24T11:00:00+07:00',
    }),
  ],
  rooms: [hkRoom(1, '101', 'DIRTY'), hkRoom(9, '901', 'CLEAN')],
  reservations: [reservation(11, '2026-12-24', '2026-12-27', 'CHECKED_IN'), reservation(12, '2026-12-25', '2026-12-28', 'CHECKED_IN')],
})

afterEach(() => vi.unstubAllGlobals())

/** Choose RSV-011 in the payment panel once the due rows have loaded into the select. */
async function pickReservation11() {
  const select = (await screen.findByLabelText(/เลือกการจอง/)) as HTMLSelectElement
  await vi.waitFor(() => expect(within(select).getAllByRole('option').length).toBeGreaterThan(1))
  await userEvent.selectOptions(select, '11')
}

// ---------- tests ----------

describe('AccountingPage', () => {
  it('renders the header and the four KPI values from the stubbed summary', async () => {
    stubServer(baseWorld())
    renderAccounting()

    expect(await screen.findByRole('heading', { name: 'รายงานรับชำระในเช็คอินวันนี้' })).toBeInTheDocument()
    expect(screen.getByText('จัดการโอนเงิน รับชำระเงิน และออกใบเสร็จ')).toBeInTheDocument()
    expect(await screen.findByText('฿185,000.00')).toBeInTheDocument() // รายได้รวม (7 วัน)
    expect(screen.getByText('ใบเสร็จออกแล้ว')).toBeInTheDocument()
    expect(screen.getByText('12 ใบ')).toBeInTheDocument()
    expect(screen.getByText('↑')).toBeInTheDocument()
    expect(screen.getByText('+12.5%')).toBeInTheDocument()
  })

  it('shows the 7/30/90 period tabs with 7 วัน active and a Thai Buddhist date range', async () => {
    stubServer(baseWorld())
    renderAccounting()
    await screen.findByRole('heading', { name: 'รายงานรับชำระในเช็คอินวันนี้' })

    const tablist = screen.getByRole('tablist', { name: 'เลือกช่วงเวลา' })
    const tabs = within(tablist).getAllByRole('tab')
    expect(tabs.map((t) => t.textContent)).toEqual(['7 วัน', '30 วัน', '90 วัน'])
    expect(tabs[0]).toHaveAttribute('aria-selected', 'true')
    expect(tabs[1]).toHaveAttribute('aria-selected', 'false')
    // 7-day range ending today; today at the hotel is whatever the machine says,
    // so only assert the Buddhist-era shape "d เดือน yyyy" on both ends.
    const chip = screen.getByText(/–/)
    expect(chip.textContent).toMatch(/^\d{1,2} .+\. \d{4} – \d{1,2} .+\. \d{4}$/)
  })

  it('lists the latest receipts from the summary, and ดูรายการทั้งหมด loads the full period', async () => {
    const world = baseWorld()
    world.payments = [...world.payments!, payment({ id: 10, reservationCode: 'RSV-013', receiptIssued: false })]
    const calls = stubServer(world)
    renderAccounting()

    const table = await screen.findByRole('table', { name: 'รายการใบเสร็จล่าสุด' })
    expect(within(table).getByText('RT-9')).toBeInTheDocument()
    expect(within(table).getByText('ออกใบเสร็จแล้ว')).toBeInTheDocument()
    expect(within(table).getByText('รอออกใบเสร็จ')).toBeInTheDocument()
    expect(within(table).getByText('฿7,000.00')).toBeInTheDocument()
    expect(calls.some((c) => c.url.startsWith('/api/payments'))).toBe(false)

    await userEvent.click(screen.getByRole('button', { name: 'ดูรายการทั้งหมด →' }))
    await vi.waitFor(() => expect(calls.some((c) => c.method === 'GET' && c.url.startsWith('/api/payments'))).toBe(true))
    expect(screen.getByRole('button', { name: /แสดงเฉพาะล่าสุด/ })).toHaveAttribute('aria-expanded', 'true')
  })

  it('ดูรายละเอียด on a receipt row selects its stay in the panel; rows outside today are disabled', async () => {
    const world = baseWorld()
    world.payments = [...world.payments!, payment({ id: 10, reservationId: 99, reservationCode: 'RSV-099' })]
    stubServer(world)
    renderAccounting()
    const select = (await screen.findByLabelText(/เลือกการจอง/)) as HTMLSelectElement
    expect(select).toHaveValue('')

    const open12 = await screen.findByRole('button', { name: 'ดูรายละเอียดการจอง RSV-012' })
    await vi.waitFor(() => expect(open12).toBeEnabled())
    expect(screen.getByRole('button', { name: 'ดูรายละเอียดการจอง RSV-099' })).toBeDisabled()
    await userEvent.click(open12)
    expect(select).toHaveValue('12')

    await pickReservation11()
    expect(select).toHaveValue('11')
    expect(screen.getAllByText('฿5,400.00').length).toBeGreaterThanOrEqual(1) // ยอดรวม = selected balance
    expect(screen.getByRole('button', { name: 'บันทึกการชำระ' })).toBeEnabled()
  })

  it('บันทึกการชำระ POSTs the balance and method, shows the toast and refreshes', async () => {
    const world = baseWorld()
    const calls = stubServer(world)
    renderAccounting()
    await pickReservation11()
    await userEvent.click(screen.getByRole('radio', { name: 'โอนเงิน' }))
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการชำระ' }))

    expect(await screen.findByText('บันทึกการชำระแล้ว')).toBeInTheDocument()
    const post = calls.find((c) => c.method === 'POST')!
    expect(post).toMatchObject({ url: '/api/payments', body: { reservationId: 11, amount: '5400.00', method: 'TRANSFER' } })
    // due + summary are refetched after the write
    const gets = calls.filter((c) => c.method === 'GET')
    expect(gets.filter((c) => c.url.startsWith('/api/accounting/due')).length).toBeGreaterThanOrEqual(2)
    expect(gets.filter((c) => c.url.startsWith('/api/accounting/summary')).length).toBeGreaterThanOrEqual(2)
  })

  it('ออกใบเสร็จ PATCHes the newest payment and announces the receipt number', async () => {
    const world = baseWorld()
    const calls = stubServer(world)
    renderAccounting()
    await pickReservation11()
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการชำระ' }))
    await screen.findByText('บันทึกการชำระแล้ว')

    await userEvent.click(await screen.findByRole('button', { name: 'ออกใบเสร็จ' }))
    expect(await screen.findByText('ออกใบเสร็จแล้ว RT-111')).toBeInTheDocument()
    const patch = calls.find((c) => c.method === 'PATCH')!
    expect(patch.url).toBe('/api/payments/111/receipt')
  })

  it('keeps the panel usable and shows the API reason on a 409', async () => {
    const world = baseWorld()
    world.due = [dueRow({ status: 'PAID', paidAmount: '5400.00', balance: '0.00' })]
    stubServer(world)
    renderAccounting()
    await pickReservation11()
    await userEvent.click(screen.getByRole('button', { name: 'บันทึกการชำระ' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('เปลี่ยนสถานะนี้ไม่ได้จากสถานะปัจจุบัน')
    expect(screen.getByRole('button', { name: 'บันทึกการชำระ' })).toBeEnabled()
  })

  it('shows the empty state when there are no receipts in the period', async () => {
    stubServer({ ...baseWorld(), payments: [] })
    renderAccounting()
    expect(await screen.findByText('ยังไม่มีรายการ')).toBeInTheDocument()
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
  })

  it('shows a retryable error state when the summary API fails', async () => {
    stubServer({ ...baseWorld(), summaryDown: true })
    renderAccounting()
    expect(await screen.findByRole('alert')).toHaveTextContent('โหลดข้อมูลไม่สำเร็จ')
    expect(screen.getByRole('button', { name: 'ลองใหม่' })).toBeInTheDocument()
  })

  it('renders the จางชางสรุป chart with its three tabs and month labels', async () => {
    stubServer(baseWorld())
    renderAccounting()
    await screen.findByRole('heading', { name: 'รายงานรับชำระในเช็คอินวันนี้' })

    const chartTabs = screen.getByRole('tablist', { name: 'เลือกชุดข้อมูลกราฟ' })
    expect(within(chartTabs).getByRole('tab', { name: 'รายได้รับเงิน' })).toHaveAttribute('aria-selected', 'true')
    expect(within(chartTabs).getByRole('tab', { name: 'อัตราการเข้าพัก' })).toBeInTheDocument()
    expect(within(chartTabs).getByRole('tab', { name: 'จำนวนการจอง' })).toBeInTheDocument()

    // bars carry the reference-style value labels and Thai Buddhist month ticks (revenue tab)
    expect(await screen.findByText('185K')).toBeInTheDocument()
    expect(screen.getByText('ธ.ค. 2569')).toBeInTheDocument()

    // switching to the occupancy tab shows occupancy bars on the same dual-axis frame
    await userEvent.click(within(chartTabs).getByRole('tab', { name: 'อัตราการเข้าพัก' }))
    expect(await screen.findByText('78.7%')).toBeInTheDocument()
  })

  it('builds the แจ้งเตือนล่าสุด list from real data only', async () => {
    stubServer(baseWorld())
    renderAccounting()
    const card = await screen.findByRole('region', { name: /แจ้งเตือนล่าสุด/ })
    expect(await within(card).findByText('ห้อง 101 รอทำความสะอาด')).toBeInTheDocument()
    expect(within(card).getByText('มีการจองทั้งหมด 2 รายการในสัปดาห์นี้')).toBeInTheDocument()
    expect(within(card).queryByText(/ปิดปรับปรุง/)).not.toBeInTheDocument()
  })

  it('downloads the payments CSV for the selected range', async () => {
    const world = baseWorld()
    world.payments = [payment()]
    const calls = stubServer(world)
    const download = vi.fn()
    Object.defineProperty(HTMLAnchorElement.prototype, 'click', { configurable: true, value: download })

    renderAccounting()
    await userEvent.click(await screen.findByRole('button', { name: 'ดาวน์โหลดรายงาน' }))

    await vi.waitFor(() => expect(download).toHaveBeenCalled())
    const anchor = download.mock.instances[0] as HTMLAnchorElement
    expect(anchor.download).toMatch(/^accounting-\d{4}-\d{2}-\d{2}_\d{4}-\d{2}-\d{2}\.csv$/)
    const paymentsGet = calls.find((c) => c.method === 'GET' && c.url.startsWith('/api/payments'))!
    expect(new URL(paymentsGet.url, 'http://x').searchParams.get('from')).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    vi.restoreAllMocks()
  })
})

describe('AccountingPage sidebar', () => {
  it('contains the บัญชี (Accounting) link that navigates to /accounting', async () => {
    stubServer(baseWorld())
    render(
      <MemoryRouter initialEntries={['/']}>
        <App queryClient={new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })} />
      </MemoryRouter>,
    )

    const link = await screen.findByRole('link', { name: 'บัญชี (Accounting)' })
    await userEvent.click(link)
    expect(await screen.findByRole('heading', { name: 'รายงานรับชำระในเช็คอินวันนี้' })).toBeInTheDocument()
  })
})
