import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { afterEach, describe, expect, it, vi } from 'vitest'
import type { DueRow, Payment } from '../../api/types'
import ReceiptDialog from './ReceiptDialog'

const due: DueRow = {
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
  paidAmount: '5400.00',
  balance: '0.00',
  status: 'PAID',
  lastPaymentId: 1,
  receiptIssued: true,
  receiptNo: 'RCP-20261224-0001',
}

const payment: Payment = {
  id: 1,
  paymentNo: 'PAY-20261224-AB12F',
  reservationId: 11,
  reservationCode: 'RSV-011',
  guestName: 'สมชาย ใจดี',
  roomNumber: '201',
  amount: '5400.00',
  method: 'CASH',
  paidAt: '2026-12-24T10:30:00+07:00',
  receiptIssued: true,
  receiptNo: 'RCP-20261224-0001',
  receiptIssuedAt: '2026-12-24T10:31:00+07:00',
  createdAt: '2026-12-24T10:30:00+07:00',
}

describe('ReceiptDialog', () => {
  afterEach(() => vi.restoreAllMocks())

  it('shows the issued receipt and prints it from the button under the paper', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => {})
    render(<ReceiptDialog payment={payment} due={due} onClose={() => {}} />)

    const dialog = screen.getByRole('dialog')
    expect(within(dialog).getByText('ใบเสร็จรับเงิน')).toBeInTheDocument()
    expect(within(dialog).getByText('RCP-20261224-0001')).toBeInTheDocument()
    expect(within(dialog).getByText('สมชาย ใจดี')).toBeInTheDocument()
    expect(within(dialog).getByText('ค่าที่พัก 3 คืน')).toBeInTheDocument()
    expect(within(dialog).getAllByText('฿5,400.00').length).toBeGreaterThan(0)

    await userEvent.click(within(dialog).getByRole('button', { name: 'พิมพ์ใบเสร็จ' }))
    expect(print).toHaveBeenCalledTimes(1)
  })

  it('closes through the cross button', async () => {
    const onClose = vi.fn()
    render(<ReceiptDialog payment={payment} due={due} onClose={onClose} />)

    await userEvent.click(screen.getByRole('button', { name: 'ปิดหน้าต่าง' }))
    expect(onClose).toHaveBeenCalled()
  })
})
