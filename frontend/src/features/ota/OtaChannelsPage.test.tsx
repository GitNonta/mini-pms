import { QueryClient } from '@tanstack/react-query'
import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../../App'
import type { OtaChannel, OtaSyncLog, Room } from '../../api/types'

const MOCK_CHANNELS: OtaChannel[] = [
  {
    id: 1,
    code: 'AGODA',
    name: 'Agoda',
    apiKeyConfigured: false,
    webhookSecretConfigured: false,
    mode: 'SANDBOX_SIMULATION',
    enabled: false,
    propertyId: 'AGD-1001',
    roomMappings: [{ roomTypeId: 1, externalRoomTypeId: 'AGD-STD', externalRatePlanId: null }],
    reservationCount: 3,
    lastSyncAt: null,
    lastSyncStatus: 'NEVER',
  },
  {
    id: 2,
    code: 'BOOKING_COM',
    name: 'Booking.com',
    apiKeyConfigured: false,
    webhookSecretConfigured: false,
    mode: 'SANDBOX_SIMULATION',
    enabled: true,
    propertyId: 'BDC-2002',
    roomMappings: [],
    reservationCount: 1,
    lastSyncAt: '2026-12-05T09:30:00.000Z',
    lastSyncStatus: 'SUCCESS',
  },
]

const MOCK_ROOMS: Room[] = [
  {
    id: 101,
    roomNumber: '101',
    roomTypeId: 1,
    roomType: { code: 'STANDARD', name: 'Standard' },
    basePrice: '1200.00',
    maxGuests: 2,
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
  },
  {
    id: 201,
    roomNumber: '201',
    roomTypeId: 2,
    roomType: { code: 'DELUXE', name: 'Deluxe' },
    basePrice: '1800.00',
    maxGuests: 3,
    isActive: true,
    operationalStatus: 'ACTIVE',
    housekeepingStatus: 'CLEAN',
  },
]

const MOCK_LOGS: OtaSyncLog[] = [
  {
    id: 11,
    channelCode: 'AGODA',
    channelName: 'Agoda',
    direction: 'INBOUND_BOOKING',
    status: 'SUCCESS',
    externalBookingId: 'AGD-EXT-500',
    reservationId: 42,
    summary: 'Created reservation RES-20261205-001 from Agoda',
    errorCode: null,
    createdAt: '2026-12-05T08:00:00.000Z',
  },
  {
    id: 12,
    channelCode: 'BOOKING_COM',
    channelName: 'Booking.com',
    direction: 'OUTBOUND_AVAILABILITY',
    status: 'CONFLICT',
    externalBookingId: 'BDC-EXT-999',
    reservationId: null,
    summary: 'Overbooking conflict prevented',
    errorCode: 'RESERVATION_CONFLICT',
    createdAt: '2026-12-05T09:15:00.000Z',
  },
]

function renderChannelsPage() {
  const client = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  })
  return render(
    <MemoryRouter initialEntries={['/channels']}>
      <App queryClient={client} />
    </MemoryRouter>,
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

describe('OtaChannelsPage', () => {
  it('renders both Agoda and Booking.com cards with honest readiness badges and iCal feed URL', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/ota/channels')) {
          return new Response(JSON.stringify({ data: MOCK_CHANNELS }))
        }
        if (url.includes('/api/ota/logs')) {
          return new Response(JSON.stringify({ data: MOCK_LOGS }))
        }
        if (url.includes('/api/rooms')) {
          return new Response(JSON.stringify({ data: MOCK_ROOMS }))
        }
        return new Response(JSON.stringify({ data: [] }))
      }),
    )

    renderChannelsPage()

    expect(
      screen.getByRole('heading', { level: 1, name: 'ช่องทาง OTA (Agoda / Booking.com)' }),
    ).toBeInTheDocument()

    const agodaCard = await screen.findByRole('region', { name: 'ช่องทาง Agoda' })
    const bookingCard = screen.getByRole('region', { name: 'ช่องทาง Booking.com' })

    expect(within(agodaCard).getByText('รอตั้งค่า API Key (โหมดเตรียมพร้อม)')).toBeInTheDocument()
    expect(within(bookingCard).getByText('รอตั้งค่า API Key (โหมดเตรียมพร้อม)')).toBeInTheDocument()
    expect(within(agodaCard).getByText('3 รายการ')).toBeInTheDocument()
    expect(within(agodaCard).getByText('AGODA_API_KEY')).toBeInTheDocument()
    expect(within(bookingCard).getByText('BOOKING_COM_API_KEY')).toBeInTheDocument()

    // iCal URL shows selected room id
    const icalInput = await screen.findByLabelText('ลิงก์ปฏิทิน iCal (.ics)')
    expect(icalInput).toHaveValue(`${window.location.origin}/api/ota/ical/101.ics`)
  })

  it('saves channel configuration via PATCH /api/ota/channels/AGODA', async () => {
    const calls: Array<{ url: string; method: string; body?: string }> = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        const method = init?.method ?? 'GET'
        calls.push({ url, method, body: typeof init?.body === 'string' ? init.body : undefined })

        if (method === 'PATCH' && url.includes('/api/ota/channels/AGODA')) {
          const parsed = JSON.parse(String(init?.body ?? '{}'))
          return new Response(
            JSON.stringify({
              data: {
                ...MOCK_CHANNELS[0],
                enabled: parsed.enabled,
                propertyId: parsed.propertyId,
                roomMappings: parsed.roomMappings,
              },
            }),
          )
        }
        if (url.includes('/api/ota/channels')) {
          return new Response(JSON.stringify({ data: MOCK_CHANNELS }))
        }
        if (url.includes('/api/ota/logs')) {
          return new Response(JSON.stringify({ data: [] }))
        }
        if (url.includes('/api/rooms')) {
          return new Response(JSON.stringify({ data: MOCK_ROOMS }))
        }
        return new Response(JSON.stringify({ data: [] }))
      }),
    )

    renderChannelsPage()
    const agodaCard = await screen.findByRole('region', { name: 'ช่องทาง Agoda' })

    await userEvent.click(within(agodaCard).getByLabelText('เปิดใช้งานช่องทาง Agoda'))
    const propertyInput = within(agodaCard).getByLabelText('Property ID (Agoda)')
    await userEvent.clear(propertyInput)
    await userEvent.type(propertyInput, 'AGD-9988')

    const deluxeInput = within(agodaCard).getByLabelText('Deluxe')
    await userEvent.type(deluxeInput, 'AGD-DLX')

    await userEvent.click(within(agodaCard).getByRole('button', { name: 'บันทึกการตั้งค่า' }))

    expect(
      await within(agodaCard).findByText('บันทึกการตั้งค่า Agoda เรียบร้อยแล้ว'),
    ).toBeInTheDocument()

    const patchCall = calls.find((c) => c.method === 'PATCH' && c.url.includes('/api/ota/channels/AGODA'))
    expect(patchCall).toBeDefined()
    const payload = JSON.parse(patchCall!.body!)
    expect(payload.enabled).toBe(true)
    expect(payload.propertyId).toBe('AGD-9988')
    expect(payload.roomMappings).toEqual([
      { roomTypeId: 1, externalRoomTypeId: 'AGD-STD', externalRatePlanId: null },
      { roomTypeId: 2, externalRoomTypeId: 'AGD-DLX', externalRatePlanId: null },
    ])
  })

  it('triggers outbound availability sync via POST /api/ota/channels/AGODA/sync', async () => {
    let syncCalled = false
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'POST' && url.includes('/api/ota/channels/AGODA/sync')) {
          syncCalled = true
          return new Response(
            JSON.stringify({
              data: {
                channel: 'AGODA',
                mode: 'SIMULATED',
                status: 'SUCCESS',
                daysSynced: 30,
                summary: 'Synced 30 days in simulation mode',
                syncedAt: '2026-12-05T10:00:00.000Z',
              },
            }),
          )
        }
        if (url.includes('/api/ota/channels')) {
          return new Response(JSON.stringify({ data: MOCK_CHANNELS }))
        }
        if (url.includes('/api/ota/logs')) {
          return new Response(JSON.stringify({ data: MOCK_LOGS }))
        }
        if (url.includes('/api/rooms')) {
          return new Response(JSON.stringify({ data: MOCK_ROOMS }))
        }
        return new Response(JSON.stringify({ data: [] }))
      }),
    )

    renderChannelsPage()
    const agodaCard = await screen.findByRole('region', { name: 'ช่องทาง Agoda' })

    await userEvent.click(within(agodaCard).getByRole('button', { name: 'ซิงก์ห้องว่างตอนนี้' }))

    expect(
      await within(agodaCard).findByText(/โหมดจำลอง · SIMULATED\) — Synced 30 days in simulation mode/),
    ).toBeInTheDocument()
    expect(syncCalled).toBe(true)
  })

  it('runs inbound webhook simulator for booking creation and displays 409 conflict error', async () => {
    let attempt = 0
    const webhookBodies: Array<Record<string, unknown>> = []

    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string, init?: RequestInit) => {
        if (init?.method === 'POST' && url.includes('/api/ota/channels/AGODA/webhook')) {
          attempt += 1
          webhookBodies.push(JSON.parse(String(init.body ?? '{}')))
          if (attempt === 1) {
            return new Response(
              JSON.stringify({
                data: {
                  event: 'BOOKING_CREATED',
                  deduplicated: false,
                  reservation: { reservationCode: 'RES-OTA-001' },
                },
              }),
            )
          }
          return new Response(
            JSON.stringify({
              error: { code: 'RESERVATION_CONFLICT', message: 'No available room for date range' },
            }),
            { status: 409 },
          )
        }
        if (url.includes('/api/ota/channels')) {
          return new Response(JSON.stringify({ data: MOCK_CHANNELS }))
        }
        if (url.includes('/api/ota/logs')) {
          return new Response(JSON.stringify({ data: MOCK_LOGS }))
        }
        if (url.includes('/api/rooms')) {
          return new Response(JSON.stringify({ data: MOCK_ROOMS }))
        }
        return new Response(JSON.stringify({ data: [] }))
      }),
    )

    renderChannelsPage()
    const simSection = await screen.findByRole('region', { name: 'จำลองรับจองหรือยกเลิกจาก OTA' })

    await userEvent.click(within(simSection).getByRole('button', { name: 'ส่งทดสอบ Webhook' }))

    expect(
      await within(simSection).findByText(/รับการจองจาก Agoda สำเร็จ — รหัสการจองใหม่: RES-OTA-001/),
    ).toBeInTheDocument()
    expect(webhookBodies[0]?.event).toBe('BOOKING_CREATED')

    // Second submit triggers 409 overbooking conflict
    await userEvent.click(within(simSection).getByRole('button', { name: 'ส่งทดสอบ Webhook' }))
    expect(
      await within(simSection).findByText(/ป้องกันการจองซ้อน \(Overbooking 409\)/),
    ).toBeInTheDocument()
  })

  it('displays sync logs table and filters by channel', async () => {
    const requestedLogUrls: string[] = []
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/ota/logs')) {
          requestedLogUrls.push(url)
          if (url.includes('channel=BOOKING_COM')) {
            return new Response(JSON.stringify({ data: [MOCK_LOGS[1]] }))
          }
          return new Response(JSON.stringify({ data: MOCK_LOGS }))
        }
        if (url.includes('/api/ota/channels')) {
          return new Response(JSON.stringify({ data: MOCK_CHANNELS }))
        }
        if (url.includes('/api/rooms')) {
          return new Response(JSON.stringify({ data: MOCK_ROOMS }))
        }
        return new Response(JSON.stringify({ data: [] }))
      }),
    )

    renderChannelsPage()
    const logsSection = await screen.findByRole('region', { name: 'ประวัติการซิงก์ OTA' })

    expect(await within(logsSection).findByText('AGD-EXT-500')).toBeInTheDocument()
    expect(within(logsSection).getByText('BDC-EXT-999')).toBeInTheDocument()
    expect(within(logsSection).getByText('รับจองเข้า')).toBeInTheDocument()
    expect(within(logsSection).getByText('ชนกัน (Overbooking)')).toBeInTheDocument()

    await userEvent.click(within(logsSection).getByRole('button', { name: 'Booking.com' }))

    await vi.waitFor(() => {
      expect(requestedLogUrls.some((u) => u.includes('channel=BOOKING_COM'))).toBe(true)
    })
  })

  it('shows retryable error state when loading channels fails', async () => {
    let shouldFail = true
    vi.stubGlobal(
      'fetch',
      vi.fn(async (url: string) => {
        if (url.includes('/api/ota/channels')) {
          if (shouldFail) throw new TypeError('Network failure')
          return new Response(JSON.stringify({ data: MOCK_CHANNELS }))
        }
        if (url.includes('/api/ota/logs')) {
          return new Response(JSON.stringify({ data: [] }))
        }
        if (url.includes('/api/rooms')) {
          return new Response(JSON.stringify({ data: MOCK_ROOMS }))
        }
        return new Response(JSON.stringify({ data: [] }))
      }),
    )

    renderChannelsPage()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('โหลดข้อมูลไม่สำเร็จ')

    shouldFail = false
    await userEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }))

    expect(await screen.findByRole('region', { name: 'ช่องทาง Agoda' })).toBeInTheDocument()
  })
})
