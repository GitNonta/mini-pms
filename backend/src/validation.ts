import { z, type ZodType } from "zod";

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;
const ISO_MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;

/** ปฏิเสธ 2026-02-30 และ 2026-13-45 แทนที่จะปล่อยให้ Date ปัดทับให้ */
export function isRealDate(value: string): boolean {
  if (!ISO_DATE.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

/** ตรวจ YYYY-MM ที่เดือน 01..12 และปี 1970..2100 */
export function isRealMonth(value: string): boolean {
  if (!ISO_MONTH.test(value)) return false;
  const year = Number(value.slice(0, 4));
  return year >= 1970 && year <= 2100;
}

export function parseIsoDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

export const reservationStatuses = [
  "PENDING",
  "CONFIRMED",
  "CHECKED_IN",
  "CHECKED_OUT",
  "CANCELLED",
] as const;

/** ข้อความไม่ควบคุมอักขระควบคุม/โค้ดทิศทาง (bidi spoofing) — ไม่มีเหตุผลใดที่ข้อมูลแขกต้องมี */
const CONTROL_CHARS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/;

/** ชื่อแขก: ตัวอักษร/ตัวเลข/ช่องว่าง/จุด เครื่องหมาย hyphen apostrophe เครื่องหมายวรรคตอนไทย — กันสคริปต์และข้อมูลมั่ว */
export const guestNameSchema = z
  .string()
  .trim()
  .min(1)
  .max(200)
  .refine((v) => !CONTROL_CHARS.test(v), "Contains disallowed control or invisible characters.")
  .refine((v) => /^[\p{L}\p{N}\p{M}\s'’.\-()&/,]+$/u.test(v), "Only letters, numbers, spaces and , . ' - ( ) & / are allowed.");

/** เบอร์โทร: รูปแบบสากล E.164 บังคับกรอก — +รหัสประเทศ + เลข 8-15 หลัก ไม่นำหน้าด้วย 0 (เช่น +66812345678)
 * ฟอร์มฝั่ง UI จัดการตัด 0 ให้ก่อนส่ง CSV import และ webhook ต้องส่งรูปแบบสากลเช่นกัน */
export const phoneSchema = z
  .string()
  .trim()
  .min(8)
  .max(16)
  .regex(/^\+[1-9]\d{7,14}$/, "Use international format +<country code><number> without leading 0, e.g. +66812345678.");

/** อีเมล: รูปแบบ user@host.tld ทั่วไป (ไม่ใช่ตัวตรวจ SMTP) — ปฏิเสธข้อความมั่วและอักขระควบคุม */
const EMAIL_RE = /^[A-Za-z0-9.!#$%&'*+/=?^_`{|}~-]+@[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?(?:\.[A-Za-z0-9](?:[A-Za-z0-9-]{0,61}[A-Za-z0-9])?)+$/;

export const emailSchema = z
  .string()
  .trim()
  .max(200)
  .nullish()
  .refine((v) => v === undefined || v === null || (!CONTROL_CHARS.test(v) && EMAIL_RE.test(v)), "Invalid email address.");

/** หมายเหตุ: ข้อความอิสระแต่ห้ามอักขระควบคุม/มองไม่เห็น (แสดงเป็นข้อความธรรมดาใน UI อยู่แล้ว) */
export const notesSchema = z
  .string()
  .max(4000)
  .nullish()
  .refine((v) => v === undefined || v === null || !CONTROL_CHARS.test(v), "Contains disallowed control or invisible characters.");

// การนำเข้า CSV คือการกู้คืนการจองเดิม การถือห้อง 15 นาทีไม่มีความหมายกับแถวย้อนหลัง (ADR-020)
export const importableStatuses = [
  "CONFIRMED",
  "CHECKED_IN",
  "CHECKED_OUT",
  "CANCELLED",
] as const;

export const housekeepingStatuses = ["DIRTY", "CLEANING", "CLEAN"] as const;
export const operationalStatuses = ["ACTIVE", "OUT_OF_SERVICE"] as const;
export const reportModes = ["BOOKED", "STAYED"] as const;

export const isoDate = z.string().refine(isRealDate, "Use a real calendar date in YYYY-MM-DD");
export const isoMonth = z
  .string()
  .refine(isRealMonth, "Use a real calendar month in YYYY-MM (1970..2100)");
export const positiveId = z.coerce.number().int().positive();
export const decimalString = z
  .string()
  .regex(/^\d+(\.\d{1,2})?$/, "Use a non-negative decimal string such as \"1800.00\"");

export function parse<T>(schema: ZodType<T>, value: unknown): T {
  return schema.parse(value);
}

const contact = {
  // API ระดับ transport ยังอนุญาตไม่ส่งเบอร์ (OTA/ผู้ใช้ข้ามฟอร์ม) — ความ "บังคับกรอก" ของฟอร์ม UI
  // บังคับที่ validate() ฝั่ง frontend; ถ้าส่งมาต้องเป็นรูปแบบสากล E.164 เสมอ
  phone: phoneSchema.optional(),
  email: emailSchema,
};

export const createReservationBody = z.object({
  roomId: z.number().int().positive(),
  guestName: guestNameSchema,
  checkIn: isoDate,
  checkOut: isoDate,
  // ไม่ระบุ = CONFIRMED; PENDING คือขอให้เซิร์ฟเวอร์ถือห้องไว้ 15 นาที
  status: z.enum(["PENDING", "CONFIRMED"]).optional(),
  // DIRECT = การจองที่เริ่มจากหน้าจองฝั่งแขก; WALK_IN = แขกเดินเข้าหน้าเคาน์เตอร์; EXCEL_IMPORT ตั้งได้เฉพาะทาง import
  source: z.enum(["MANUAL", "WALK_IN", "DIRECT"]).optional(),
  guestCount: z.number().int().positive(),
  notes: notesSchema,
  ...contact,
});

export const updateReservationBody = z.object({
  roomId: z.number().int().positive().optional(),
  guestName: guestNameSchema.optional(),
  checkIn: isoDate.optional(),
  checkOut: isoDate.optional(),
  guestCount: z.number().int().positive().optional(),
  notes: notesSchema,
  ...contact,
});

export const statusBody = z.object({ status: z.enum(reservationStatuses) });

export const listReservationsQuery = z.object({
  from: isoDate.optional(),
  to: isoDate.optional(),
  roomId: positiveId.optional(),
  status: z.enum(reservationStatuses).optional(),
  checkInOn: isoDate.optional(),
  checkOutOn: isoDate.optional(),
  page: z.coerce.number().int().positive().default(1),
  pageSize: z.coerce.number().int().min(1).max(500).default(50),
});

export const availabilityQuery = z.object({ checkIn: isoDate, checkOut: isoDate });

/** เนื้อคำขอจับห้องชั่วคราวขณะกรอกฟอร์มจอง (POST /rooms/:id/hold) */
export const createRoomHoldBody = z.object({ checkIn: isoDate, checkOut: isoDate });

export const createRoomBody = z.object({
  roomNumber: z.string().trim().min(1).max(10),
  roomTypeId: z.number().int().positive(),
  maxGuests: z.number().int().min(1).max(10).optional(),
  isActive: z.boolean().optional(),
  operationalStatus: z.enum(operationalStatuses).optional(),
});

export const updateRoomBody = z
  .object({
    roomNumber: z.string().trim().min(1).max(10).optional(),
    roomTypeId: z.number().int().positive().optional(),
    maxGuests: z.number().int().min(1).max(10).optional(),
    isActive: z.boolean().optional(),
    operationalStatus: z.enum(operationalStatuses).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Provide at least one field to update.");

export const housekeepingBody = z.object({ status: z.enum(housekeepingStatuses) });

export const updateRoomTypeBody = z
  .object({
    name: z.string().trim().min(1).max(50).optional(),
    basePrice: decimalString.optional(),
    // จำนวนแขกสูงสุดของทุกห้องในประเภทนี้ เป็นค่าตั้งต้นเมื่อสร้างห้องใหม่ในประเภท
    maxGuests: z.number().int().min(1).max(20).optional(),
  })
  .refine((body) => Object.keys(body).length > 0, "Provide name and/or basePrice.");

export const monthlyReportQuery = z.object({
  month: isoMonth,
  mode: z.enum(reportModes).default("BOOKED"),
});
