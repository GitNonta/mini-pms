import type { Reservation } from '../api/types'
import { isValidDate, nightsBetween } from './date'

/** ทุกอย่างที่ผู้ใช้พิมพ์ถูกเก็บเป็นข้อความจนกว่าจะตรวจสอบ การบันทึกที่ล้มเหลวจึงไม่ทำให้ข้อมูลหาย */
export interface FormValues {
  roomId: string
  guestName: string
  /** รหัสประเทศโดยไม่มี + เช่น 66 (ดู COUNTRY_CODES) */
  countryCode: string
  /** เลขโทรศัพท์ภายในประเทศ เช่น 081-234-5678 (ระบบตัด 0 ข้างหน้าให้ตอนบันทึก) */
  phone: string
  email: string
  checkIn: string
  checkOut: string
  guestCount: string
  notes: string
}

export type FormErrors = Partial<Record<keyof FormValues, string>>

/** ลำดับฟิลด์ ใช้โฟกัสฟิลด์แรกที่ไม่ผ่านการตรวจสอบ */
export const FIELD_ORDER: (keyof FormValues)[] = ['roomId', 'guestName', 'countryCode', 'phone', 'email', 'checkIn', 'checkOut', 'guestCount', 'notes']

/** รหัสประเทศที่พบบ่อย (ITU E.164) — เริ่มด้วยไทยตามผู้ใช้ส่วนใหญ่ของระบบ */
export const COUNTRY_CODES: { code: string; label: string }[] = [
  { code: '66', label: '+66 ไทย' },
  { code: '81', label: '+81 ญี่ปุ่น' },
  { code: '82', label: '+82 เกาหลีใต้' },
  { code: '86', label: '+86 จีน' },
  { code: '852', label: '+852 ฮ่องกง' },
  { code: '65', label: '+65 สิงคโปร์' },
  { code: '60', label: '+60 มาเลเซีย' },
  { code: '84', label: '+84 เวียดนาม' },
  { code: '62', label: '+62 อินโดนีเซีย' },
  { code: '91', label: '+91 อินเดีย' },
  { code: '61', label: '+61 ออสเตรเลีย' },
  { code: '44', label: '+44 สหราชอาณาจักร' },
  { code: '1', label: '+1 สหรัฐอเมริกา/แคนาดา' },
  { code: '49', label: '+49 เยอรมนี' },
  { code: '33', label: '+33 ฝรั่งเศส' },
  { code: '7', label: '+7 รัสเซีย' },
]

export function emptyValues(overrides: Partial<FormValues> = {}): FormValues {
  return { roomId: '', guestName: '', countryCode: '66', phone: '', email: '', checkIn: '', checkOut: '', guestCount: '1', notes: '', ...overrides }
}

/** แยกเบอร์ที่เคยบันทึกไว้กลับเป็น (รหัสประเทศ, เลขภายในประเทศ) สำหรับฟอร์มแก้ไข
 * "+66812345678" → { 66, 812345678 } · "081-234-5678" (ข้อมูลเก่า) → { 66, 081-234-5678 } */
export function splitPhone(stored: string): { countryCode: string; phone: string } {
  const v = stored.trim()
  if (!v) return { countryCode: '66', phone: '' }
  if (v.startsWith('+')) {
    const match = COUNTRY_CODES.filter((c) => v.startsWith(`+${c.code}`)).sort((a, b) => b.code.length - a.code.length)[0]
    if (match) return { countryCode: match.code, phone: v.slice(1 + match.code.length) }
    return { countryCode: '', phone: v }
  }
  return { countryCode: '66', phone: v }
}

export function fromReservation(r: Reservation): FormValues {
  return {
    roomId: String(r.room.id),
    guestName: r.guestName,
    ...splitPhone(r.phone ?? ''),
    email: r.email ?? '',
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    guestCount: String(r.guestCount),
    notes: r.notes ?? '',
  }
}

/** ตรวจอักขระควบคุม/มองไม่เห็น (zero-width, bidi) — กันชื่อปลอมด้วยอักขระซ่อนและ payload แปลกปลอม */
function hasControlChars(value: string): boolean {
  for (let i = 0; i < value.length; i += 1) {
    const c = value.charCodeAt(i)
    if (
      (c >= 0x00 && c <= 0x08) ||
      c === 0x0b ||
      c === 0x0c ||
      (c >= 0x0e && c <= 0x1f) ||
      c === 0x7f ||
      (c >= 0x200b && c <= 0x200f) ||
      (c >= 0x202a && c <= 0x202e) ||
      (c >= 0x2060 && c <= 0x206f) ||
      c === 0xfeff
    ) {
      return true
    }
  }
  return false
}

/** ชื่อแขก: ตัวอักษร/ตัวเลข/ช่องว่าง , . ' - ( ) & / (รองรับไทย/อังกฤษ) — สะท้อนกฎ guestNameSchema ฝั่งเซิร์ฟเวอร์ */
export function validateGuestName(raw: string): string | undefined {
  const v = raw.trim()
  if (!v) return 'กรุณากรอกชื่อแขก'
  if (hasControlChars(v)) return 'ชื่อมีอักขระที่ไม่อนุญาต'
  if (!/^[\p{L}\p{N}\p{M}\s'’.\-()&/,]+$/u.test(v)) return 'ชื่อใช้ได้เฉพาะตัวอักษร ตัวเลข ช่องว่าง และ , . \' - ( ) & /'
  if (v.length > 200) return 'ชื่อยาวเกิน 200 อักขระ'
  return undefined
}

/** เบอร์โทร (ช่องเลขภายในประเทศ): ตัวเลข + - ( ) ช่องว่าง จุด ยาว 8-15 อักขระ (เลขต้องมี) บังคับกรอก */
export function validatePhone(raw: string): string | undefined {
  const v = raw.trim()
  if (!v) return 'กรุณากรอกเบอร์โทรศัพท์'
  const digits = v.replace(/\D/g, '')
  if (v.length < 8 || v.length > 20 || digits.length < 8 || digits.length > 15) return 'เบอร์โทรต้องมี 8-15 หลัก'
  if (!/^[0-9+\-()\s.]+$/.test(v)) return 'เบอร์โทรใช้ได้เฉพาะตัวเลขและ + - ( ) เท่านั้น'
  return undefined
}

/** รวมรหัสประเทศ + เลขภายในประเทศ เป็นรูปแบบสากล E.164 — ตัด 0 ข้างหน้าอัตโนมัติ
 * ('66', '081-234-5678') → '+66812345678' · ('66', '812345678') → '+66812345678'
 * คืน null ถ้าข้อมูลยังไม่ครบหรือรหัสประเทศไม่ถูกต้อง */
export function toE164(countryCode: string, phone: string): string | null {
  const cc = countryCode.trim().replace(/^\+/, '')
  const local = phone.trim()
  if (!cc || !local) return null
  if (!/^\d{1,3}$/.test(cc) || cc.startsWith('0')) return null
  const digits = local.replace(/[\s().-]/g, '')
  if (!/^\d+$/.test(digits)) return null
  return `+${cc}${digits.replace(/^0+/, '')}`
}

const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/

/** สะท้อนกฎฝั่งเซิร์ฟเวอร์ (PRODUCT.md 2.1 / Story 2) API ยังเป็นผู้ตัดสิน */
export function validate(v: FormValues): FormErrors {
  const errors: FormErrors = {}
  if (!v.roomId) errors.roomId = 'กรุณาเลือกห้อง'
  const guestNameError = validateGuestName(v.guestName)
  if (guestNameError) errors.guestName = guestNameError
  const phoneError = validatePhone(v.phone)
  if (phoneError) errors.phone = phoneError
  else if (!toE164(v.countryCode, v.phone)) errors.phone = 'รหัสประเทศไม่ถูกต้อง'
  const email = v.email.trim()
  if (email && (hasControlChars(email) || !EMAIL_RE.test(email))) errors.email = 'รูปแบบอีเมลไม่ถูกต้อง'
  if (!isValidDate(v.checkIn)) errors.checkIn = 'กรุณาเลือกวันเช็คอินที่ถูกต้อง'
  if (!isValidDate(v.checkOut)) errors.checkOut = 'กรุณาเลือกวันเช็คเอาท์ที่ถูกต้อง'
  else if (!errors.checkIn && nightsBetween(v.checkIn, v.checkOut) < 1) errors.checkOut = 'วันเช็คเอาท์ต้องหลังวันเช็คอิน'
  if (!/^\d+$/.test(v.guestCount) || Number(v.guestCount) < 1) errors.guestCount = 'จำนวนผู้เข้าพักต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป'
  if (v.notes && hasControlChars(v.notes)) errors.notes = 'หมายเหตุมีอักขระที่ไม่อนุญาต'
  return errors
}

export interface ReservationPayload {
  roomId: number
  guestName: string
  phone: string | null
  email: string | null
  checkIn: string
  checkOut: string
  guestCount: number
  notes: string | null
}

/**
 * เฉพาะฟิลด์ที่สัญญารับ ราคา ยอดรวม จำนวนคืน และสถานะไม่เคยถูกส่งไป:
 * เซิร์ฟเวอร์บันทึกเรตและคำนวณยอดรวมเอง (API_CONTRACT 4.7)
 */
export function toPayload(v: FormValues): ReservationPayload {
  return {
    roomId: Number(v.roomId),
    guestName: v.guestName.trim(),
    phone: toE164(v.countryCode, v.phone),
    email: v.email.trim() || null,
    checkIn: v.checkIn,
    checkOut: v.checkOut,
    guestCount: Number(v.guestCount),
    notes: v.notes.trim() || null,
  }
}
