import { addDays, calendarWeeks, formatDate, formatDateLong, isValidDate, nightsBetween, todayAtHotel } from './date'
import { formatTHB } from './money'

describe('date helpers', () => {
  it('accepts real calendar dates only', () => {
    expect(isValidDate('2026-12-27')).toBe(true)
    expect(isValidDate('2026-13-45')).toBe(false)
    expect(isValidDate('2026-02-30')).toBe(false)
    expect(isValidDate('27/12/2026')).toBe(false)
    expect(isValidDate('')).toBe(false)
  })

  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-30', 3)).toBe('2027-01-02')
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28')
  })

  it('counts nights as checkOut minus checkIn', () => {
    expect(nightsBetween('2026-12-24', '2026-12-27')).toBe(3)
    expect(nightsBetween('2026-12-27', '2026-12-27')).toBe(0)
  })

  it('uses the hotel timezone for today, not the browser one', () => {
    // 2026-12-27 18:30 UTC is already 2026-12-28 01:30 in Bangkok (UTC+7)
    expect(todayAtHotel(new Date('2026-12-27T18:30:00Z'))).toBe('2026-12-28')
    expect(todayAtHotel(new Date('2026-12-27T16:59:00Z'))).toBe('2026-12-27')
  })

  it('formats a stay date without shifting the day', () => {
    expect(formatDate('2026-12-27')).toContain('27')
  })

  it('builds a Sunday-first month grid padded to whole weeks', () => {
    // January 2027 starts on a Friday and has 31 days
    const weeks = calendarWeeks(2027, 1)
    expect(weeks[0]).toEqual([null, null, null, null, null, '2027-01-01', '2027-01-02'])
    expect(weeks.flat().filter(Boolean)).toHaveLength(31)
    expect(weeks.every((week) => week.length === 7)).toBe(true)
  })

  it('labels a day with a long Thai date and the Christian year', () => {
    expect(formatDateLong('2027-01-05')).toBe('5 มกราคม 2027')
  })

  it('throws on an invalid date instead of guessing', () => {
    expect(() => addDays('2026-13-45', 1)).toThrow()
  })
})

describe('formatTHB', () => {
  it('formats decimal strings without float math', () => {
    expect(formatTHB('1800.00')).toBe('฿1,800.00')
    expect(formatTHB('10500.00')).toBe('฿10,500.00')
    expect(formatTHB('5400')).toBe('฿5,400.00')
    expect(formatTHB('0.5')).toBe('฿0.50')
    expect(formatTHB('1234567.89')).toBe('฿1,234,567.89')
  })

  it('returns non-decimal input unchanged', () => {
    expect(formatTHB('abc')).toBe('abc')
  })
})
