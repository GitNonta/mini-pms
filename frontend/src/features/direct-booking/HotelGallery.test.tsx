import { fireEvent, render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import HotelGallery from './HotelGallery'

describe('HotelGallery', () => {
  it('opens on the first hotel photo with its caption and position', () => {
    render(<HotelGallery />)

    expect(screen.getByRole('region', { name: 'ภาพโรงแรม' })).toBeInTheDocument()
    expect(screen.getByAltText('อาคาร Mini Hotel ยามเย็น มองจากถนน')).toBeInTheDocument()
    expect(screen.getByText('อาคารหลักยามเย็น · เดินถึงตลาดกลางคืน')).toBeInTheDocument()
    expect(screen.getByText('1 / 4')).toBeInTheDocument()
  })

  it('advances with the next button and wraps backwards from the first photo', () => {
    render(<HotelGallery />)

    fireEvent.click(screen.getByRole('button', { name: 'ภาพถัดไป' }))
    expect(screen.getByAltText('ล็อบบี้พร้อมเคาน์เตอร์ไม้เต็งและเก้าอี้หวาย')).toBeInTheDocument()
    expect(screen.getByText('2 / 4')).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'ภาพก่อนหน้า' }))
    fireEvent.click(screen.getByRole('button', { name: 'ภาพก่อนหน้า' }))
    expect(screen.getByAltText('สระว่ายน้ำกลางโรงแรมพร้อมเตียงอาบแดด')).toBeInTheDocument()
    expect(screen.getByText('4 / 4')).toBeInTheDocument()
  })

  it('jumps straight to a photo with the dot buttons and marks the current one', () => {
    render(<HotelGallery />)

    const thirdDot = screen.getByRole('button', { name: 'ไปภาพที่ 3' })
    fireEvent.click(thirdDot)

    expect(screen.getByAltText('ห้องพักเตียงคู่ หน้าต่างมองสวน')).toBeInTheDocument()
    expect(thirdDot).toHaveAttribute('aria-current', 'true')
    expect(screen.getByRole('button', { name: 'ไปภาพที่ 1' })).not.toHaveAttribute('aria-current')
  })

  it('moves with the arrow keys', () => {
    render(<HotelGallery />)
    const gallery = screen.getByRole('region', { name: 'ภาพโรงแรม' })

    fireEvent.keyDown(gallery, { key: 'ArrowRight' })
    expect(screen.getByText('2 / 4')).toBeInTheDocument()

    fireEvent.keyDown(gallery, { key: 'ArrowLeft' })
    expect(screen.getByText('1 / 4')).toBeInTheDocument()
  })
})
