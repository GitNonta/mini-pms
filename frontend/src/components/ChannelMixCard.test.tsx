import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import ChannelMixCard, { type ChannelMixItem } from './ChannelMixCard'

const ALL_SIX_ITEMS: ChannelMixItem[] = [
  {
    source: 'DIRECT',
    count: 4,
    countLabel: 'การจอง',
    primaryAmount: '40000.00',
    sharePct: 40,
    secondaryText: 'ยอดจอง ฿45,000.00 · ค้างรับ ฿5,000.00',
  },
  {
    source: 'AGODA',
    count: 3,
    countLabel: 'การจอง',
    primaryAmount: '25000.00',
    sharePct: 25,
    secondaryText: 'ยอดจอง ฿25,000.00 · ค้างรับ ฿0.00',
  },
  {
    source: 'BOOKING_COM',
    count: 2,
    countLabel: 'การจอง',
    primaryAmount: '15000.00',
    sharePct: 15,
  },
  {
    source: 'MANUAL',
    count: 2,
    countLabel: 'การจอง',
    primaryAmount: '10000.00',
    sharePct: 10,
  },
  {
    source: 'WALK_IN',
    count: 1,
    countLabel: 'การจอง',
    primaryAmount: '6000.00',
    sharePct: 6,
  },
  {
    source: 'EXCEL_IMPORT',
    count: 1,
    countLabel: 'การจอง',
    primaryAmount: '4000.00',
    sharePct: 4,
  },
]

describe('ChannelMixCard', () => {
  it('renders all 6 channel labels, formatted THB totals, share percentages, and stacked bar segments', () => {
    const { container } = render(
      <ChannelMixCard
        id="test-channel-mix"
        title="ยอดรับเงินแยกตามช่องทาง"
        subtitle="สรุปรายได้ทุกช่องทาง"
        primaryColumnLabel="รับเงินแล้ว"
        items={ALL_SIX_ITEMS}
        totalAmount="100000.00"
      />,
    )

    expect(screen.getByRole('heading', { name: 'ยอดรับเงินแยกตามช่องทาง' })).toBeInTheDocument()
    expect(screen.getByText('สรุปรายได้ทุกช่องทาง')).toBeInTheDocument()
    expect(screen.getByText('รวม ฿100,000.00')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /สัดส่วนตามช่องทาง/ })).toBeInTheDocument()

    // All 6 channel labels
    expect(screen.getByText('หน้าเว็บโรงแรม')).toBeInTheDocument()
    expect(screen.getByText('Agoda')).toBeInTheDocument()
    expect(screen.getByText('Booking.com')).toBeInTheDocument()
    expect(screen.getByText('จองผ่าน รร. (เคาน์เตอร์)')).toBeInTheDocument()
    expect(screen.getByText('วอล์กอิน (Walk-in)')).toBeInTheDocument()
    expect(screen.getByText('นำเข้า Excel')).toBeInTheDocument()

    // Formatted THB amounts & secondary text
    expect(screen.getByText('฿40,000.00')).toBeInTheDocument()
    expect(screen.getByText('฿25,000.00')).toBeInTheDocument()
    expect(screen.getByText('฿15,000.00')).toBeInTheDocument()
    expect(screen.getByText('฿10,000.00')).toBeInTheDocument()
    expect(screen.getByText('฿6,000.00')).toBeInTheDocument()
    expect(screen.getByText('฿4,000.00')).toBeInTheDocument()
    expect(screen.getByText('ยอดจอง ฿45,000.00 · ค้างรับ ฿5,000.00')).toBeInTheDocument()

    // Share percentages
    expect(screen.getByText(/40(?:\.0)?%/)).toBeInTheDocument()
    expect(screen.getByText(/25(?:\.0)?%/)).toBeInTheDocument()
    expect(screen.getByText(/15(?:\.0)?%/)).toBeInTheDocument()
    expect(screen.getByText(/10(?:\.0)?%/)).toBeInTheDocument()
    expect(screen.getByText(/6(?:\.0)?%/)).toBeInTheDocument()
    expect(screen.getByText(/4(?:\.0)?%/)).toBeInTheDocument()

    // Stacked bar segments rendered with width styles for non-zero shares
    const widthNodes = [...container.querySelectorAll<HTMLElement>('[style*="width"]')]
    expect(widthNodes.length).toBeGreaterThanOrEqual(6)
    expect(widthNodes.some((el) => el.style.width === '40%')).toBe(true)
    expect(widthNodes.some((el) => el.style.width === '25%')).toBe(true)
  })

  it('renders empty state when items list is empty', () => {
    render(
      <ChannelMixCard
        id="empty-channel-mix"
        title="ยอดรับเงินแยกตามช่องทาง"
        primaryColumnLabel="รับเงินแล้ว"
        items={[]}
        totalAmount="0.00"
        emptyMessage="ยังไม่มีข้อมูลช่องทางการจอง"
      />,
    )

    expect(screen.getByRole('heading', { name: 'ยอดรับเงินแยกตามช่องทาง' })).toBeInTheDocument()
    expect(screen.getByText('ยังไม่มีข้อมูลช่องทางการจอง')).toBeInTheDocument()
  })

  it('renders zero-total state cleanly without NaN percentages', () => {
    render(
      <ChannelMixCard
        id="zero-channel-mix"
        title="ยอดรับเงินแยกตามช่องทาง"
        primaryColumnLabel="รับเงินแล้ว"
        items={[
          {
            source: 'MANUAL',
            count: 0,
            countLabel: 'การจอง',
            primaryAmount: '0.00',
            sharePct: 0,
          },
          {
            source: 'WALK_IN',
            count: 0,
            countLabel: 'การจอง',
            primaryAmount: '0.00',
            sharePct: 0,
          },
        ]}
        totalAmount="0.00"
        emptyMessage="ยังไม่มีรายได้ในช่วงนี้"
      />,
    )

    expect(screen.getByRole('heading', { name: 'ยอดรับเงินแยกตามช่องทาง' })).toBeInTheDocument()
    expect(screen.getByText('ยังไม่มีรายได้ในช่วงนี้')).toBeInTheDocument()
    expect(screen.getByRole('img', { name: 'สัดส่วนตามช่องทาง: ยังไม่มีข้อมูล' })).toBeInTheDocument()
    expect(screen.queryByText(/NaN/)).not.toBeInTheDocument()
  })
})
