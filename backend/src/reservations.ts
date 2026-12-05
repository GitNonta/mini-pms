import { randomUUID } from "node:crypto";
import { fail, isOverlapViolation } from "./api-error";
import type { Tx } from "./db";
import {
  money,
  nightsBetween,
  rateTimesNights,
  toIsoDate,
  type ReservationWithRelations,
} from "./serialize";
import { parseIsoDate } from "./validation";

export const reservationInclude = {
  room: { include: { roomType: true } },
  guest: true,
} as const;

export type CreateReservationInput = {
  roomId: number;
  guestName: string;
  phone?: string | null;
  email?: string | null;
  checkIn: string;
  checkOut: string;
  guestCount: number;
  notes?: string | null;
  status?: string;
  source?: string;
  externalBookingId?: string | null;
  importBatchId?: number | null;
};

export type UpdateReservationInput = {
  roomId?: number;
  guestName?: string;
  phone?: string | null;
  email?: string | null;
  checkIn?: string;
  checkOut?: string;
  guestCount?: number;
  notes?: string | null;
};

type RoomRef = { id: number; roomNumber: string };

/** การจองที่ยังไม่ยืนยันถือห้องได้นานเท่าไร (ADR-020) */
export const HOLD_MINUTES = 15;

function holdExpiryFor(status: string): Date | null {
  return status === "PENDING" ? new Date(Date.now() + HOLD_MINUTES * 60_000) : null;
}

/** ป้ายแบบทึบสำหรับเคาน์เตอร์ ไคลเอนต์ห้ามแกะรูปแบบ (API_CONTRACT.md §3) */
function nextReservationCode(checkIn: string): string {
  const day = checkIn.replace(/-/g, "");
  const suffix = randomUUID().replace(/-/g, "").slice(0, 5).toUpperCase();
  return `RSV-${day}-${suffix}`;
}

function conflict(room: RoomRef, range: { checkIn: string; checkOut: string }): never {
  fail(
    409,
    "RESERVATION_CONFLICT",
    `Room ${room.roomNumber} is not available for the selected dates.`,
    { roomId: room.id, checkIn: range.checkIn, checkOut: range.checkOut },
  );
}

async function bookableRoom(tx: Tx, roomId: number) {
  const room = await tx.room.findUnique({
    where: { id: roomId },
    include: { roomType: true },
  });
  if (!room) fail(404, "ROOM_NOT_FOUND", `Room ${roomId} does not exist.`, { roomId });
  if (!room.isActive || room.operationalStatus === "OUT_OF_SERVICE") {
    fail(409, "ROOM_NOT_BOOKABLE", `Room ${room.roomNumber} is not bookable.`, {
      roomId: room.id,
      roomNumber: room.roomNumber,
      isActive: room.isActive,
      operationalStatus: room.operationalStatus,
    });
  }
  return room;
}

async function overlappingReservation(
  tx: Tx,
  roomId: number,
  range: { checkIn: string; checkOut: string },
  excludeId?: number,
) {
  return tx.reservation.findFirst({
    where: {
      ...(excludeId === undefined ? {} : { id: { not: excludeId } }),
      roomId,
      status: { not: "CANCELLED" },
      checkIn: { lt: parseIsoDate(range.checkOut) },
      checkOut: { gt: parseIsoDate(range.checkIn) },
    },
    select: { id: true },
  });
}

export async function createReservation(
  tx: Tx,
  input: CreateReservationInput,
): Promise<ReservationWithRelations> {
  const room = await bookableRoom(tx, input.roomId);
  const checkIn = parseIsoDate(input.checkIn);
  const checkOut = parseIsoDate(input.checkOut);
  const nights = nightsBetween(checkIn, checkOut);
  if (nights <= 0) {
    fail(400, "INVALID_DATE_RANGE", "checkOut must be after checkIn.", {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
    });
  }

  const nightlyRate = money(room.roomType.basePrice);
  const totalAmount = rateTimesNights(nightlyRate, nights);

  if (await overlappingReservation(tx, room.id, input)) {
    conflict(room, input);
  }

  const guest =
    (await tx.guest.findFirst({
      where: { fullName: input.guestName, phone: input.phone ?? null },
    })) ??
    (await tx.guest.create({
      data: {
        fullName: input.guestName,
        phone: input.phone ?? null,
        email: input.email ?? null,
      },
    }));

  try {
    return await tx.reservation.create({
      data: {
        reservationCode: nextReservationCode(input.checkIn),
        roomId: room.id,
        guestId: guest.id,
        guestNameSnapshot: input.guestName,
        phoneSnapshot: input.phone ?? null,
        emailSnapshot: input.email ?? null,
        checkIn,
        checkOut,
        guestCount: input.guestCount,
        nightlyRate,
        totalAmount,
        status: input.status ?? "CONFIRMED",
        holdExpiresAt: holdExpiryFor(input.status ?? "CONFIRMED"),
        source: input.source ?? "MANUAL",
        externalBookingId: input.externalBookingId ?? null,
        notes: input.notes ?? null,
        importBatchId: input.importBatchId ?? null,
      },
      include: reservationInclude,
    });
  } catch (error) {
    // exclusion constraint คือด่านสุดท้ายเรื่อง concurrency
    if (isOverlapViolation(error)) conflict(room, input);
    throw error;
  }
}

export async function updateReservation(
  tx: Tx,
  id: number,
  patch: UpdateReservationInput,
): Promise<ReservationWithRelations> {
  const existing = await tx.reservation.findUnique({
    where: { id },
    include: { room: { select: { roomTypeId: true } } },
  });
  if (!existing) fail(404, "RESERVATION_NOT_FOUND", `Reservation ${id} does not exist.`, { id });
  if (existing.status !== "CONFIRMED" && existing.status !== "PENDING") {
    fail(
      409,
      "RESERVATION_NOT_EDITABLE",
      `Reservation ${existing.reservationCode} is ${existing.status} and can no longer be edited.`,
      { reservationCode: existing.reservationCode, status: existing.status },
    );
  }

  const roomId = patch.roomId ?? existing.roomId;
  const checkIn = patch.checkIn ?? toIsoDate(existing.checkIn);
  const checkOut = patch.checkOut ?? toIsoDate(existing.checkOut);
  const nights = nightsBetween(parseIsoDate(checkIn), parseIsoDate(checkOut));
  if (nights <= 0) {
    fail(400, "INVALID_DATE_RANGE", "checkOut must be after checkIn.", { checkIn, checkOut });
  }

  const room = await bookableRoom(tx, roomId);
  const range = { checkIn, checkOut };
  if (await overlappingReservation(tx, roomId, range, id)) conflict(room, range);

  const guestName = patch.guestName ?? existing.guestNameSnapshot;
  const phone = patch.phone === undefined ? existing.phoneSnapshot : patch.phone;
  const email = patch.email === undefined ? existing.emailSnapshot : patch.email;

  await tx.guest.update({
    where: { id: existing.guestId },
    data: {
      fullName: guestName,
      ...(patch.phone === undefined ? {} : { phone: patch.phone }),
      ...(patch.email === undefined ? {} : { email: patch.email }),
    },
  });

  // ราคาที่บันทึกไว้ผูกกับประเภทห้องที่จอง เปลี่ยนประเภทห้องเท่านั้นจึงคิดราคาใหม่
  const nightlyRate =
    room.roomTypeId === existing.room.roomTypeId
      ? money(existing.nightlyRate)
      : money(room.roomType.basePrice);
  try {
    return await tx.reservation.update({
      where: { id },
      data: {
        roomId,
        checkIn: parseIsoDate(checkIn),
        checkOut: parseIsoDate(checkOut),
        guestNameSnapshot: guestName,
        phoneSnapshot: phone ?? null,
        emailSnapshot: email ?? null,
        guestCount: patch.guestCount ?? existing.guestCount,
        notes: patch.notes === undefined ? existing.notes : patch.notes,
        nightlyRate,
        totalAmount: rateTimesNights(nightlyRate, nights),
        updatedAt: new Date(),
      },
      include: reservationInclude,
    });
  } catch (error) {
    if (isOverlapViolation(error)) conflict(room, range);
    throw error;
  }
}

const ALLOWED_STATUS_TRANSITIONS: Record<string, string[]> = {
  PENDING: ["CONFIRMED", "CANCELLED"],
  CONFIRMED: ["CHECKED_IN", "CANCELLED"],
  CHECKED_IN: ["CHECKED_OUT"],
};

export async function changeReservationStatus(
  tx: Tx,
  id: number,
  next: string,
): Promise<ReservationWithRelations> {
  const existing = await tx.reservation.findUnique({
    where: { id },
    include: { room: true },
  });
  if (!existing) fail(404, "RESERVATION_NOT_FOUND", `Reservation ${id} does not exist.`, { id });

  if (!(ALLOWED_STATUS_TRANSITIONS[existing.status] ?? []).includes(next)) {
    fail(
      409,
      "INVALID_STATUS_TRANSITION",
      `Reservation ${existing.reservationCode} cannot move from ${existing.status} to ${next}.`,
      { currentStatus: existing.status, requestedStatus: next },
    );
  }

  if (
    next === "CHECKED_IN" &&
    (!existing.room.isActive ||
      existing.room.operationalStatus !== "ACTIVE" ||
      existing.room.housekeepingStatus !== "CLEAN")
  ) {
    fail(409, "ROOM_NOT_READY", `Room ${existing.room.roomNumber} is not ready for check-in.`, {
      roomNumber: existing.room.roomNumber,
      isActive: existing.room.isActive,
      housekeepingStatus: existing.room.housekeepingStatus,
      operationalStatus: existing.room.operationalStatus,
    });
  }

  const updated = await tx.reservation.update({
    where: { id },
    data: {
      status: next,
      updatedAt: new Date(),
      ...(next === "CHECKED_IN" ? { checkinAt: new Date() } : {}),
      ...(next === "CHECKED_OUT" ? { checkoutAt: new Date() } : {}),
      // การยืนยันหรือยกเลิกการถือห้องเป็นการจบกำหนดเวลา (reservations_hold_expiry_check)
      holdExpiresAt: null,
    },
    include: reservationInclude,
  });

  if (next === "CHECKED_OUT") {
    await tx.room.update({
      where: { id: existing.roomId },
      data: { housekeepingStatus: "DIRTY" },
    });
    await tx.housekeepingLog.create({
      data: {
        roomId: existing.roomId,
        previousStatus: existing.room.housekeepingStatus,
        newStatus: "DIRTY",
        changedBy: "system:checkout",
      },
    });
  }

  return updated;
}

/**
 * คืนห้องที่การถือไว้หมดอายุแล้ว: PENDING → CANCELLED (ADR-020)
 * เรียกก่อนทุกคำขอ API การถือห้องที่ค้างจึงไม่บล็อกห้องไว้
 */
export async function expirePendingHolds(tx: Tx, now = new Date()): Promise<number> {
  const { count } = await tx.reservation.updateMany({
    where: { status: "PENDING", holdExpiresAt: { lte: now } },
    data: { status: "CANCELLED", holdExpiresAt: null, updatedAt: now },
  });
  return count;
}
