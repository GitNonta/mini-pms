import { act, fireEvent, render, screen, within } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import RoomPhotoStrip from './RoomPhotoStrip'

afterEach(() => {
  vi.useRealTimers()
})

describe('RoomPhotoStrip', () => {
  it('shows the first photo of the room type with its position and dots', () => {
    render(<RoomPhotoStrip code="DELUXE" name="Deluxe" />)

    expect(screen.getByAltText('ห้อง Deluxe เตียงคิงและมุมนั่งเล่นสองเก้าอี้')).toBeInTheDocument()
    expect(screen.getByText('1 / 3')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'ไปรูปที่ 3 ของ Deluxe' })).toBeInTheDocument()
  })

  it('cycles to the next photo on its own and stops while hovered', () => {
    vi.useFakeTimers()
    render(<RoomPhotoStrip code="STANDARD" name="Standard" />)
    const strip = screen.getByRole('button', { name: 'ดูรูป Standard ขนาดเต็ม' }).parentElement!

    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(screen.getByText('2 / 3')).toBeInTheDocument()

    fireEvent.mouseEnter(strip)
    act(() => {
      vi.advanceTimersByTime(8000)
    })
    expect(screen.getByText('2 / 3')).toBeInTheDocument()

    fireEvent.mouseLeave(strip)
    act(() => {
      vi.advanceTimersByTime(4000)
    })
    expect(screen.getByText('3 / 3')).toBeInTheDocument()
  })

  it('opens the clicked photo full size and closes it with Escape', () => {
    render(<RoomPhotoStrip code="SUITE" name="Suite" />)

    fireEvent.click(screen.getByRole('button', { name: 'ดูรูป Suite ขนาดเต็ม' }))

    const dialog = screen.getByRole('dialog', { name: 'รูป Suite' })
    expect(within(dialog).getByRole('img', { name: 'ห้องนั่งเล่น Suite โซฟาผ้าลินินและเก้าอี้หวาย' })).toBeInTheDocument()
    expect(document.body.style.overflow).toBe('hidden')

    fireEvent.click(within(dialog).getByRole('button', { name: 'รูปถัดไป' }))
    expect(within(dialog).getByRole('img', { name: 'ห้องนอน Suite เตียงคิงพร้อมโคมไฟทองเหลือง' })).toBeInTheDocument()

    fireEvent.keyDown(document, { key: 'Escape' })
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(document.body.style.overflow).toBe('')
  })
})
