import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { vi } from 'vitest'
import { ApiError } from '../api/client'
import { EmptyState, ErrorState, LoadingState } from './states'

describe('state components', () => {
  it('announces loading politely to assistive tech', () => {
    render(<LoadingState label="กำลังโหลดห้อง" />)
    expect(screen.getByRole('status')).toHaveAttribute('aria-busy', 'true')
    expect(screen.getByText('กำลังโหลดห้อง…')).toBeInTheDocument()
  })

  it('explains an empty list', () => {
    render(<EmptyState title="ไม่มีแขกมาถึงวันนี้">ลองเลือกวันอื่น</EmptyState>)
    expect(screen.getByText('ไม่มีแขกมาถึงวันนี้')).toBeInTheDocument()
    expect(screen.getByText('ลองเลือกวันอื่น')).toBeInTheDocument()
  })

  it('shows a Thai message for a known error code and retries on click', async () => {
    const onRetry = vi.fn()
    const err = new ApiError({ status: 0, code: 'NETWORK_ERROR', message: 'Cannot reach the server.' })
    render(<ErrorState error={err} onRetry={onRetry} />)
    expect(screen.getByRole('alert')).toHaveTextContent('เชื่อมต่อเซิร์ฟเวอร์ไม่ได้')
    await userEvent.click(screen.getByRole('button', { name: 'ลองใหม่' }))
    expect(onRetry).toHaveBeenCalledOnce()
  })

  it('falls back to the server message for unknown codes', () => {
    const err = new ApiError({ status: 418, code: 'TEAPOT', message: 'I am a teapot' })
    render(<ErrorState error={err} />)
    expect(screen.getByRole('alert')).toHaveTextContent('I am a teapot')
  })
})
