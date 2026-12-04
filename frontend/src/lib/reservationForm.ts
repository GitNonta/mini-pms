import type { Reservation } from '../api/types'
import { isValidDate, nightsBetween } from './date'

/** ทุกอย่างที่ผู้ใช้พิมพ์ถูกเก็บเป็นข้อความจนกว่าจะตรวจสอบ การบันทึกที่ล้มเหลวจึงไม่ทำให้ข้อมูลหาย */
export interface FormValues {
  roomId: string
  guestName: string
  phone: string
  email: string
  checkIn: string
  checkOut: string
  guestCount: string
  notes: string
}

export type FormErrors = Partial<Record<keyof FormValues, string>>

/** ลำดับฟิลด์ ใช้โฟกัสฟิลด์แรกที่ไม่ผ่านการตรวจสอบ */
export const FIELD_ORDER: (keyof FormValues)[] = ['roomId', 'guestName', 'phone', 'email', 'checkIn', 'checkOut', 'guestCount', 'notes']

export function emptyValues(overrides: Partial<FormValues> = {}): FormValues {
  return { roomId: '', guestName: '', phone: '', email: '', checkIn: '', checkOut: '', guestCount: '1', notes: '', ...overrides }
}

export function fromReservation(r: Reservation): FormValues {
  return {
    roomId: String(r.room.id),
    guestName: r.guestName,
    phone: r.phone ?? '',
    email: r.email ?? '',
    checkIn: r.checkIn,
    checkOut: r.checkOut,
    guestCount: String(r.guestCount),
    notes: r.notes ?? '',
  }
}

/** สะท้อนกฎฝั่งเซิร์ฟเวอร์ (PRODUCT.md 2.1 / Story 2) API ยังเป็นผู้ตัดสิน */
export function validate(v: FormValues): FormErrors {
  const errors: FormErrors = {}
  if (!v.roomId) errors.roomId = 'กรุณาเลือกห้อง'
  if (!v.guestName.trim()) errors.guestName = 'กรุณากรอกชื่อแขก'
  if (v.email.trim() && !/^\S+@\S+\.\S+$/.test(v.email.trim())) errors.email = 'รูปแบบอีเมลไม่ถูกต้อง'
  if (!isValidDate(v.checkIn)) errors.checkIn = 'กรุณาเลือกวันเช็คอินที่ถูกต้อง'
  if (!isValidDate(v.checkOut)) errors.checkOut = 'กรุณาเลือกวันเช็คเอาท์ที่ถูกต้อง'
  else if (!errors.checkIn && nightsBetween(v.checkIn, v.checkOut) < 1) errors.checkOut = 'วันเช็คเอาท์ต้องหลังวันเช็คอิน'
  if (!/^\d+$/.test(v.guestCount) || Number(v.guestCount) < 1) errors.guestCount = 'จำนวนผู้เข้าพักต้องเป็นจำนวนเต็มตั้งแต่ 1 ขึ้นไป'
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
    phone: v.phone.trim() || null,
    email: v.email.trim() || null,
    checkIn: v.checkIn,
    checkOut: v.checkOut,
    guestCount: Number(v.guestCount),
    notes: v.notes.trim() || null,
  }
}
