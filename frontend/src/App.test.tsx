import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import App from './App'

function renderAt(path: string) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <App />
    </MemoryRouter>,
  )
}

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

  it('shows a not-found page for unknown routes', () => {
    renderAt('/nope')
    expect(screen.getByRole('heading', { level: 1, name: 'ไม่พบหน้านี้' })).toBeInTheDocument()
  })
})
