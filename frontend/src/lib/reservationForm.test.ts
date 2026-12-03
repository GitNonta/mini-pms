import { multiplyDecimal } from './money'
import { emptyValues, toPayload, validate } from './reservationForm'

const valid = emptyValues({ roomId: '5', guestName: ' สมชาย ใจดี ', checkIn: '2026-12-24', checkOut: '2026-12-27', guestCount: '2' })

describe('validate', () => {
  it('accepts a complete booking', () => {
    expect(validate(valid)).toEqual({})
  })

  it('rejects an empty form field by field', () => {
    const errors = validate(emptyValues({ guestCount: '0' }))
    expect(Object.keys(errors).sort()).toEqual(['checkIn', 'checkOut', 'guestCount', 'guestName', 'roomId'])
  })

  it('rejects blank guest name, checkOut not after checkIn, and guest count below 1', () => {
    expect(validate({ ...valid, guestName: '   ' }).guestName).toBeDefined()
    expect(validate({ ...valid, checkOut: '2026-12-24' }).checkOut).toBeDefined()
    expect(validate({ ...valid, checkOut: '2026-12-20' }).checkOut).toBeDefined()
    expect(validate({ ...valid, guestCount: '0' }).guestCount).toBeDefined()
    expect(validate({ ...valid, guestCount: '1.5' }).guestCount).toBeDefined()
  })

  it('rejects impossible dates such as 2026-13-45', () => {
    expect(validate({ ...valid, checkIn: '2026-13-45' }).checkIn).toBeDefined()
  })

  it('validates email only when provided', () => {
    expect(validate({ ...valid, email: '' }).email).toBeUndefined()
    expect(validate({ ...valid, email: 'nope' }).email).toBeDefined()
    expect(validate({ ...valid, email: 'a@b.co' }).email).toBeUndefined()
  })
})

describe('toPayload', () => {
  it('sends only contract fields, trimmed, with nulls for blanks', () => {
    expect(toPayload({ ...valid, phone: ' ', notes: ' ขอเตียงเสริม ' })).toEqual({
      roomId: 5,
      guestName: 'สมชาย ใจดี',
      phone: null,
      email: null,
      checkIn: '2026-12-24',
      checkOut: '2026-12-27',
      guestCount: 2,
      notes: 'ขอเตียงเสริม',
    })
  })

  it('never contains price, total, nights or status', () => {
    const keys = Object.keys(toPayload(valid))
    for (const forbidden of ['nightlyRate', 'totalAmount', 'nights', 'status']) expect(keys).not.toContain(forbidden)
  })
})

describe('multiplyDecimal', () => {
  it('multiplies using integer cents', () => {
    expect(multiplyDecimal('1800.00', 3)).toBe('5400.00')
    expect(multiplyDecimal('3500.00', 3)).toBe('10500.00')
    expect(multiplyDecimal('0.10', 3)).toBe('0.30')
    expect(multiplyDecimal('1200', 1)).toBe('1200.00')
  })

  it('returns null for input it cannot handle', () => {
    expect(multiplyDecimal('abc', 2)).toBeNull()
    expect(multiplyDecimal('10.005', 2)).toBeNull()
    expect(multiplyDecimal('10.00', -1)).toBeNull()
  })
})
