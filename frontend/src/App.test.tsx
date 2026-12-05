import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { vi } from 'vitest'
import App from './App'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

beforeEach(() => {
  // หน้าเมทริกซ์โหลดที่ "/" จึงกันเทสต์เปลือกแอปไม่ให้แตะเน็ตเวิร์ก
  vi.stubGlobal('fetch', vi.fn(async () => new Response(JSON.stringify({ data: [], meta: { page: 1, pageSize: 500, totalItems: 0, totalPages: 0 } }))))
})
afterEach(() => vi.unstubAllGlobals())

describe('App shell', () => {
  it('shows the main navigation and the matrix page by default', () => {
    renderAt('/')
    expect(screen.getByRole('navigation', { name: 'เมนูหลัก' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 1, name: 'ตารางห้องว่าง' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ตารางห้อง' })).toHaveAttribute('aria-current', 'page')
  })

  it('navigates between pages with the keyboard-accessible links', async () => {
    renderAt('/')
    await userEvent.click(screen.getByRole('link', { name: 'แม่บ้าน' }))
    expect(screen.getByRole('heading', { level: 1, name: 'งานแม่บ้าน' })).toBeInTheDocument()
  })

  it('navigates to the dashboard page from the sidebar link', async () => {
    renderAt('/')
    await userEvent.click(screen.getByRole('link', { name: 'แดชบอร์ดรวม' }))
    expect(screen.getByRole('heading', { level: 1, name: 'แดชบอร์ดรวม' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'แดชบอร์ดรวม' })).toHaveAttribute('aria-current', 'page')
  })

  it('navigates to the monthly reports page from the sidebar link', async () => {
    renderAt('/')
    await userEvent.click(screen.getByRole('link', { name: 'รายงานรายเดือน' }))
    expect(screen.getByRole('heading', { level: 1, name: 'รายงานอัตราการเข้าพักและรายได้' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'รายงานรายเดือน' })).toHaveAttribute('aria-current', 'page')
  })

  it('navigates to the OTA channels page from the sidebar link', async () => {
    renderAt('/')
    await userEvent.click(screen.getByRole('link', { name: 'ช่องทาง OTA' }))
    expect(screen.getByRole('heading', { level: 1, name: 'ช่องทาง OTA (Agoda / Booking.com)' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'ช่องทาง OTA' })).toHaveAttribute('aria-current', 'page')
  })

  it('shows a not-found page for unknown routes', () => {
    renderAt('/nope')
    expect(screen.getByRole('heading', { level: 1, name: 'ไม่พบหน้านี้' })).toBeInTheDocument()
  })
})
