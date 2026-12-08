import { multiplyDecimal } from './money'
import { emptyValues, toE164, toPayload, validate } from './reservationForm'

const valid = emptyValues({ roomId: '5', guestName: ' สมชาย ใจดี ', phone: '081-234-5678', checkIn: '2026-12-24', checkOut: '2026-12-27', guestCount: '2' })

describe('validate', () => {
  it('accepts a complete booking', () => {
    expect(validate(valid)).toEqual({})
  })

  it('rejects an empty form field by field (เบอร์โทรบังคับกรอก)', () => {
    const errors = validate(emptyValues({ guestCount: '0' }))
    expect(Object.keys(errors).sort()).toEqual(['checkIn', 'checkOut', 'guestCount', 'guestName', 'phone', 'roomId'])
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

  it('rejects script tags and symbols in guest name (XSS / ข้อมูลมั่ว)', () => {
    expect(validate({ ...valid, guestName: '<script>alert(1)</script>' }).guestName).toBeDefined()
    expect(validate({ ...valid, guestName: '"><img src=x onerror=alert(1)>' }).guestName).toBeDefined()
    expect(validate({ ...valid, guestName: '™®℃¶§' }).guestName).toBeDefined()
    // ชื่อจริงไทย/อังกฤษ ผ่าน
    expect(validate({ ...valid, guestName: 'สมชาย ใจดี' }).guestName).toBeUndefined()
    expect(validate({ ...valid, guestName: "O'Brien-Smith, Jr. (ชื่อเล่น) & บ.ไทย/1" }).guestName).toBeUndefined()
  })

  it('rejects invisible control characters in guest name and notes', () => {
    expect(validate({ ...valid, guestName: 'สมชาย\u200Bใจดี' }).guestName).toBeDefined()
    expect(validate({ ...valid, notes: 'ติดต่อ\u202Eสายเร็ว' }).notes).toBeDefined()
    expect(validate({ ...valid, notes: 'ขอเตียงเสริม' }).notes).toBeUndefined()
  })

  it('rejects phone numbers that are not digits-and-symbols (บังคับกรอก)', () => {
    expect(validate({ ...valid, phone: 'abcdefghijk' }).phone).toBeDefined()
    expect(validate({ ...valid, phone: '0812345' }).phone).toBeDefined() // สั้นเกิน (ต้อง 8 หลักขึ้นไป)
    expect(validate({ ...valid, phone: '' }).phone).toBeDefined() // บังคับกรอก
    expect(validate({ ...valid, phone: ' ' }).phone).toBeDefined() // บังคับกรอก
    expect(validate({ ...valid, phone: '081-234-5678' }).phone).toBeUndefined()
    expect(validate({ ...valid, phone: '812345678' }).phone).toBeUndefined() // ไม่ต้องมี 0 นำหน้าก็ได้
  })

  it('toE164 ตัด 0 ข้างหน้าและรวมรหัสประเทศอัตโนมัติ', () => {
    expect(toE164('66', '081-234-5678')).toBe('+66812345678')
    expect(toE164('66', '0812345678')).toBe('+66812345678')
    expect(toE164('66', '812345678')).toBe('+66812345678') // ไม่มี 0 นำหน้าก็ผ่าน
    expect(toE164('44', '07911 123456')).toBe('+447911123456') // แขกต่างชาติ
    expect(toE164('+66', '0812345678')).toBe('+66812345678') // กรอก + นำหน้าก็ตัดให้
    expect(toE164('', '0812345678')).toBeNull() // ต้องเลือกรหัสประเทศ
    expect(toE164('66', '')).toBeNull()
    expect(toE164('66', 'abc')).toBeNull()
    expect(toE164('0', '812345678')).toBeNull() // รหัสประเทศห้ามขึ้นต้น 0
  })

  it('rejects junk email addresses', () => {
    expect(validate({ ...valid, email: 'a@b' }).email).toBeDefined() // ไม่มี tld
    expect(validate({ ...valid, email: 'a b@c.co' }).email).toBeDefined() // มีช่องว่าง
    expect(validate({ ...valid, email: 'user.name+tag@sub.domain.co.th' }).email).toBeUndefined()
  })
})

describe('toPayload', () => {
  it('sends only contract fields, trimmed, with nulls for blanks', () => {
    expect(toPayload({ ...valid, phone: '081-234-5678', notes: ' ขอเตียงเสริม ' })).toEqual({
      roomId: 5,
      guestName: 'สมชาย ใจดี',
      phone: '+66812345678',
      email: null,
      checkIn: '2026-12-24',
      checkOut: '2026-12-27',
      guestCount: 2,
      notes: 'ขอเตียงเสริม',
    })
  })

  it('sends E.164 with the chosen country code and strips the leading 0', () => {
    expect(toPayload({ ...valid, countryCode: '44', phone: '07911 123456' }).phone).toBe('+447911123456')
    expect(toPayload({ ...valid, countryCode: '66', phone: '0812345678' }).phone).toBe('+66812345678')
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
