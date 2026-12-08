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
  phone: z.string().trim().max(50).nullish(),
  email: z.string().trim().max(200).nullish(),
};

export const createReservationBody = z.object({
  roomId: z.number().int().positive(),
  guestName: z.string().trim().min(1).max(200),
  checkIn: isoDate,
  checkOut: isoDate,
  // ไม่ระบุ = CONFIRMED; PENDING คือขอให้เซิร์ฟเวอร์ถือห้องไว้ 15 นาที
  status: z.enum(["PENDING", "CONFIRMED"]).optional(),
  // DIRECT = การจองที่เริ่มจากหน้าจองฝั่งแขก; WALK_IN = แขกเดินเข้าหน้าเคาน์เตอร์; EXCEL_IMPORT ตั้งได้เฉพาะทาง import
  source: z.enum(["MANUAL", "WALK_IN", "DIRECT"]).optional(),
  guestCount: z.number().int().positive(),
  notes: z.string().max(4000).nullish(),
  ...contact,
});

export const updateReservationBody = z.object({
  roomId: z.number().int().positive().optional(),
  guestName: z.string().trim().min(1).max(200).optional(),
  checkIn: isoDate.optional(),
  checkOut: isoDate.optional(),
  guestCount: z.number().int().positive().optional(),
  notes: z.string().max(4000).nullish(),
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
