import { describe, expect, it } from 'vitest'
import type { Payment } from '../../api/types'
import {
  abbreviateNumber,
  decimalToNumber,
  deltaPct,
  formatThaiBuddhistShort,
  monthLabel,
  paymentsCsv,
  periodRange,
  previousRange,
} from './accounting'

const payment = (over: Partial<Payment> = {}): Payment => ({
  id: 1,
  paymentNo: 'PAY-20261201-0001',
  reservationId: 11,
  reservationCode: 'RSV-011',
  guestName: 'สมชาย ใจดี',
  roomNumber: '201',
  amount: '3600.00',
  method: 'CASH',
  paidAt: '2026-12-24T10:12:00+07:00',
  receiptIssued: false,
  receiptNo: null,
  receiptIssuedAt: null,
  createdAt: '2026-12-24T10:12:00+07:00',
  ...over,
})

describe('periodRange / previousRange', () => {
  it('gives the 7-day window ending today', () => {
    expect(periodRange(7, '2026-12-30')).toEqual({ from: '2026-12-24', to: '2026-12-30' })
    expect(periodRange(30, '2026-12-30')).toEqual({ from: '2026-12-01', to: '2026-12-30' })
    expect(periodRange(90, '2026-12-30')).toEqual({ from: '2026-10-02', to: '2026-12-30' })
  })

  it('gives the immediately preceding window of the same length', () => {
    expect(previousRange('2026-12-24', '2026-12-30')).toEqual({ prevFrom: '2026-12-18', prevTo: '2026-12-23' })
  })
})

describe('formatThaiBuddhistShort', () => {
  it('formats a date as Thai short Buddhist era', () => {
    expect(formatThaiBuddhistShort('2026-12-24')).toBe('24 ธ.ค. 2569')
    expect(formatThaiBuddhistShort('2026-02-01')).toBe('1 ก.พ. 2569')
  })

  it('returns the input unchanged when it is not a date', () => {
    expect(formatThaiBuddhistShort('not-a-date')).toBe('not-a-date')
  })
})

describe('monthLabel', () => {
  it('labels a YYYY-MM month in Thai Buddhist era', () => {
    expect(monthLabel('2026-12')).toBe('ธ.ค. 2569')
    expect(monthLabel('2026-02')).toBe('ก.พ. 2569')
  })
})

describe('deltaPct', () => {
  it('computes the percent change rounded to one decimal', () => {
    expect(deltaPct(112.5, 100)).toBe(12.5)
    expect(deltaPct(90, 100)).toBe(-10)
    expect(deltaPct(150, 100)).toBe(50)
  })

  it('returns null when the previous value is missing or zero', () => {
    expect(deltaPct(100, 0)).toBeNull()
    expect(deltaPct(Number.NaN, 100)).toBeNull()
  })
})

describe('abbreviateNumber', () => {
  it('abbreviates to K like the reference axis labels', () => {
    expect(abbreviateNumber(185000)).toBe('185K')
    expect(abbreviateNumber(1200)).toBe('1.2K')
    expect(abbreviateNumber(800)).toBe('800')
    expect(abbreviateNumber(0)).toBe('0')
  })
})

describe('decimalToNumber', () => {
  it('converts decimal strings and rejects other shapes', () => {
    expect(decimalToNumber('1200.00')).toBe(1200)
    expect(decimalToNumber('78.7')).toBeCloseTo(78.7)
    expect(decimalToNumber('abc')).toBeNull()
  })
})

describe('paymentsCsv', () => {
  it('writes the contract columns with a header row', () => {
    const csv = paymentsCsv([
      payment(),
      payment({ id: 2, paymentNo: 'PAY-2', guestName: 'แขก, "พิเศษ"', receiptNo: 'RT-1', method: 'TRANSFER' }),
    ])
    const lines = csv.split('\r\n')
    expect(lines[0]).toBe('paymentNo,reservationCode,guestName,roomNumber,amount,method,paidAt,receiptNo')
    expect(lines[1]).toBe('PAY-20261201-0001,RSV-011,สมชาย ใจดี,201,3600.00,CASH,2026-12-24T10:12:00+07:00,')
    expect(lines[2]).toBe('PAY-2,RSV-011,"แขก, ""พิเศษ""",201,3600.00,TRANSFER,2026-12-24T10:12:00+07:00,RT-1')
  })

  it('keeps only the header when there are no payments', () => {
    expect(paymentsCsv([])).toBe('paymentNo,reservationCode,guestName,roomNumber,amount,method,paidAt,receiptNo')
  })
})
