import { fireEvent, render, screen, waitFor } from '@testing-library/react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { AvailableRoom, Room } from '../../api/types'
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

function json(body: unknown) {
  return new Response(JSON.stringify(body), { headers: { 'Content-Type': 'application/json' } })
}

function mockFetch(available: AvailableRoom[] = AVAILABLE) {
  const fetchMock = vi.fn(async (...args: Parameters<typeof fetch>) => {
    const url = String(args[0])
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

afterEach(() => vi.unstubAllGlobals())

describe('BookingSearchPage', () => {
  it('lists available room types with the price per night and the stay total', async () => {
    mockFetch()
    renderPage()

    expect(await screen.findByText('Deluxe')).toBeInTheDocument()
    expect(screen.getByText('Standard')).toBeInTheDocument()
    expect(screen.getAllByText('เหลือ 1 ห้อง')).toHaveLength(2)
    // 2 คืน: 1800 x 2 = 3600, 1200 x 2 = 2400 (คิดด้วยจำนวนเต็มสตางค์)
    expect(screen.getByText(/รวม 2 คืน ฿3,600\.00/)).toBeInTheDocument()
    expect(screen.getByText(/รวม 2 คืน ฿2,400\.00/)).toBeInTheDocument()
    expect(screen.getByText('เหลือทั้งหมด 2 ห้อง')).toBeInTheDocument()
  })

  it('is read-only: it never sends anything but GET requests', async () => {
    const fetchMock = mockFetch()
    renderPage()
    await screen.findByText('Deluxe')

    const methods = fetchMock.mock.calls.map((call) => (call[1] as RequestInit | undefined)?.method ?? 'GET')
    expect(methods.every((method) => method === 'GET')).toBe(true)
    expect(fetchMock.mock.calls.some((call) => String(call[0]).includes('/api/reservations'))).toBe(false)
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
})
