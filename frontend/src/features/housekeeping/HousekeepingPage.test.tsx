import { QueryClient } from '@tanstack/react-query'
import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, vi } from 'vitest'
import App from '../../App'
import type { HousekeepingRoom, HousekeepingStatus } from '../../api/types'

const hk = (id: number, roomNumber: string, housekeepingStatus: HousekeepingStatus, operationalStatus: HousekeepingRoom['operationalStatus'] = 'ACTIVE'): HousekeepingRoom => ({
  id,
  roomNumber,
  roomType: { code: 'STANDARD', name: 'Standard' },
  operationalStatus,
  housekeepingStatus,
  // "now" keeps the room inside the default (current week) period filter.
  statusChangedAt: new Date().toISOString(),
})

const ALLOWED: Record<HousekeepingStatus, HousekeepingStatus[]> = { DIRTY: ['CLEANING'], CLEANING: ['CLEAN', 'DIRTY'], CLEAN: ['DIRTY'] }

/** Fake server following API_CONTRACT 4.10 / 4.11, including INVALID_STATUS_TRANSITION. */
function stubServer(world: { rooms: HousekeepingRoom[]; down?: boolean }) {
  const calls: { url: string; method: string; body?: unknown }[] = []
  vi.stubGlobal(
    'fetch',
    vi.fn(async (url: string, init?: RequestInit) => {
      const method = init?.method ?? 'GET'
      calls.push({ url, method, body: typeof init?.body === 'string' ? JSON.parse(init.body) : undefined })
      if (world.down) throw new TypeError('Failed to fetch')
      if (url === '/api/housekeeping/rooms') return new Response(JSON.stringify({ data: world.rooms }))
      const m = /^\/api\/rooms\/(\d+)\/housekeeping$/.exec(url)
      if (m && method === 'PATCH') {
        const room = world.rooms.find((r) => r.id === Number(m[1]))!
        const { status } = JSON.parse(init!.body as string) as { status: HousekeepingStatus }
        if (!ALLOWED[room.housekeepingStatus].includes(status)) {
          return new Response(JSON.stringify({ error: { code: 'INVALID_STATUS_TRANSITION', message: 'no' }, requestId: 'r' }), { status: 409 })
        }
        room.housekeepingStatus = status
        return new Response(JSON.stringify({ data: { id: room.id, roomNumber: room.roomNumber, housekeepingStatus: status } }))
      }
      if (url.startsWith('/api/rooms')) return new Response(JSON.stringify({ data: [] }))
      return new Response('{}', { status: 404 })
    }),
  )
  return calls
}

function renderBoard() {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })
  return render(
    <MemoryRouter initialEntries={['/housekeeping']}>
      <App queryClient={client} />
    </MemoryRouter>,
  )
}

/** The work list: rooms that still need a housekeeper. */
const workTable = () => screen.getByRole('table', { name: 'ห้องที่ต้องทำความสะอาด' })
/** The map: every room with its current state. */
const map = () => screen.getByRole('region', { name: /สถานะห้องพัก/ })

afterEach(() => {
  vi.useRealTimers()
  vi.unstubAllGlobals()
})

describe('HousekeepingPage', () => {
  it('lists the rooms that need cleaning and maps every room by state', async () => {
    stubServer({ rooms: [hk(1, '101', 'DIRTY'), hk(2, '102', 'DIRTY'), hk(3, '103', 'CLEANING'), hk(4, '104', 'CLEAN')] })
    renderBoard()
    await screen.findByRole('table', { name: 'ห้องที่ต้องทำความสะอาด' })

    // Only DIRTY / CLEANING rooms are work; a clean room is not in the list.
    expect(within(workTable()).getByText('101')).toBeInTheDocument()
    expect(within(workTable()).getByText('103')).toBeInTheDocument()
    expect(within(workTable()).queryByText('104')).not.toBeInTheDocument()
    expect(within(workTable()).getAllByRole('row')).toHaveLength(4) // header + 3 rooms
    expect(screen.getByText('(3 ห้อง)')).toBeInTheDocument()

    // The map still shows every room, with its state spelled out for screen readers.
    expect(within(map()).getByText('ห้อง 103 กำลังทำความสะอาด')).toBeInTheDocument()
    expect(within(map()).getByText('ห้อง 104 สะอาดพร้อมเข้าพัก')).toBeInTheDocument()
  })

  it('keeps out-of-service rooms out of the work list and gives them no action', async () => {
    stubServer({ rooms: [hk(1, '101', 'DIRTY'), hk(7, '107', 'DIRTY', 'OUT_OF_SERVICE')] })
    renderBoard()
    await screen.findByRole('table', { name: 'ห้องที่ต้องทำความสะอาด' })

    expect(within(workTable()).queryByText('107')).not.toBeInTheDocument()
    expect(within(map()).getByText('ห้อง 107 ปิดซ่อม')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ห้อง 107/ })).not.toBeInTheDocument()
  })

  it('moves a room DIRTY -> CLEANING -> CLEAN through the API and reloads the board', async () => {
    const calls = stubServer({ rooms: [hk(1, '101', 'DIRTY')] })
    renderBoard()
    await userEvent.click(await screen.findByRole('button', { name: 'เริ่มทำความสะอาด ห้อง 101' }))
    await vi.waitFor(() => expect(within(map()).getByText('ห้อง 101 กำลังทำความสะอาด')).toBeInTheDocument())
    expect(calls.find((c) => c.method === 'PATCH')).toMatchObject({ url: '/api/rooms/1/housekeeping', body: { status: 'CLEANING' } })

    await userEvent.click(await screen.findByRole('button', { name: 'ทำความสะอาดเสร็จ ห้อง 101' }))
    await vi.waitFor(() => expect(within(map()).getByText('ห้อง 101 สะอาดพร้อมเข้าพัก')).toBeInTheDocument())
    expect(within(workTable()).queryByText('101')).not.toBeInTheDocument() // a clean room leaves the work list
    expect(within(workTable()).getByText(/ไม่มีห้องที่ต้องทำความสะอาด/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /ห้อง 101/ })).not.toBeInTheDocument() // CLEAN has no action
  })

  it('lets staff stop an interrupted cleaning (CLEANING -> DIRTY)', async () => {
    stubServer({ rooms: [hk(3, '103', 'CLEANING')] })
    renderBoard()
    await userEvent.click(await screen.findByRole('button', { name: /หยุดทำ.*ห้อง 103/ }))
    await vi.waitFor(() => expect(within(map()).getByText('ห้อง 103 ยังไม่ทำความสะอาด')).toBeInTheDocument())
    expect(await screen.findByRole('button', { name: 'เริ่มทำความสะอาด ห้อง 103' })).toBeInTheDocument()
  })

  it('picks up a change made elsewhere (e.g. a check-out) within one 5 s poll, without user action', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const world = { rooms: [hk(1, '101', 'CLEAN')] }
    const calls = stubServer(world)
    renderBoard()
    await screen.findByRole('table', { name: 'ห้องที่ต้องทำความสะอาด' })
    expect(within(workTable()).queryByText('101')).not.toBeInTheDocument()

    world.rooms = [hk(1, '101', 'DIRTY')] // the room was checked out on another screen
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100)
    })
    await vi.waitFor(() => expect(within(workTable()).getByText('101')).toBeInTheDocument())
    expect(calls.filter((c) => c.url === '/api/housekeeping/rooms').length).toBeGreaterThanOrEqual(2)
  })

  it('shows the API message and reloads when the transition was already changed by someone else', async () => {
    const world = { rooms: [hk(1, '101', 'DIRTY')] }
    stubServer(world)
    renderBoard()
    const button = await screen.findByRole('button', { name: 'เริ่มทำความสะอาด ห้อง 101' })
    world.rooms[0].housekeepingStatus = 'CLEAN' // another housekeeper finished it first; this screen is stale
    await userEvent.click(button)
    expect(await screen.findByRole('alert')).toHaveTextContent('เปลี่ยนสถานะนี้ไม่ได้จากสถานะปัจจุบัน')
    await vi.waitFor(() => expect(within(map()).getByText('ห้อง 101 สะอาดพร้อมเข้าพัก')).toBeInTheDocument())
  })

  it('keeps showing the last board with a warning when polling fails, instead of blanking it', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true })
    const world = { rooms: [hk(1, '101', 'DIRTY')], down: false }
    stubServer(world)
    renderBoard()
    await screen.findByRole('table', { name: 'ห้องที่ต้องทำความสะอาด' })
    world.down = true
    await act(async () => {
      await vi.advanceTimersByTimeAsync(5100)
    })
    expect(await screen.findByText(/โหลดข้อมูลล่าสุดไม่สำเร็จ/)).toBeInTheDocument()
    expect(within(workTable()).getByText('101')).toBeInTheDocument()
    expect(within(map()).getByText('ห้อง 101 ยังไม่ทำความสะอาด')).toBeInTheDocument()
  })

  it('shows a retryable error when the first load fails', async () => {
    stubServer({ rooms: [], down: true })
    renderBoard()
    expect(await screen.findByRole('alert')).toHaveTextContent('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
    expect(screen.getByRole('button', { name: 'ลองใหม่' })).toBeInTheDocument()
  })
})
