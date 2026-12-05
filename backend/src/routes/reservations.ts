import { Router } from "express";
import { fail } from "../api-error";
import { prisma } from "../db";
import { formatSatang } from "../money";
import {
  createReservation,
  changeReservationStatus,
  updateReservation,
} from "../reservations";
import { toReservation } from "../serialize";
import {
  createReservationBody,
  decimalString,
  listReservationsQuery,
  parse,
  parseIsoDate,
  positiveId,
  statusBody,
  updateReservationBody,
} from "../validation";
import {
  amountStringToSatang,
  nextPaymentNo,
  paymentInclude,
  toPayment,
} from "./payments";
import { z } from "zod";

export const reservationRoutes = Router();

type ReservationWhere = NonNullable<
  Parameters<typeof prisma.reservation.findMany>[0]
>["where"];

reservationRoutes.get("/", async (req, res) => {
  const query = parse(listReservationsQuery, req.query);
  if (Boolean(query.from) !== Boolean(query.to)) {
    fail(400, "VALIDATION_ERROR", "Provide both from and to, or neither.");
  }

  const where: ReservationWhere = {
    ...(query.roomId === undefined ? {} : { roomId: query.roomId }),
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.from && query.to
      ? {
          checkIn: { lt: parseIsoDate(query.to) },
          checkOut: { gt: parseIsoDate(query.from) },
        }
      : {}),
    ...(query.checkInOn === undefined ? {} : { checkIn: parseIsoDate(query.checkInOn) }),
    ...(query.checkOutOn === undefined ? {} : { checkOut: parseIsoDate(query.checkOutOn) }),
  };

  const [totalItems, rows] = await Promise.all([
    prisma.reservation.count({ where }),
    prisma.reservation.findMany({
      where,
      include: { room: { include: { roomType: true } }, guest: true },
      orderBy: [{ checkIn: "asc" }, { room: { roomNumber: "asc" } }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);

  res.json({
    data: rows.map(toReservation),
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    },
  });
});

reservationRoutes.get("/:id", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  const reservation = await prisma.reservation.findUnique({
    where: { id },
    include: { room: { include: { roomType: true } }, guest: true },
  });
  if (!reservation) {
    fail(404, "RESERVATION_NOT_FOUND", `Reservation ${id} does not exist.`, { id });
  }
  res.json({ data: toReservation(reservation) });
});

reservationRoutes.post("/", async (req, res) => {
  const input = parse(createReservationBody, req.body);
  if (input.checkOut <= input.checkIn) {
    fail(400, "INVALID_DATE_RANGE", "checkOut must be after checkIn.", {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
    });
  }
  const created = await prisma.$transaction((tx) => createReservation(tx, input));
  res.status(201).json({ data: toReservation(created) });
});

reservationRoutes.patch("/:id", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  if (Object.keys(req.body ?? {}).length === 0) {
    fail(400, "VALIDATION_ERROR", "Provide at least one field to update.");
  }
  const patch = parse(updateReservationBody, req.body);
  const updated = await prisma.$transaction((tx) => updateReservation(tx, id, patch));
  res.json({ data: toReservation(updated) });
});

reservationRoutes.patch("/:id/status", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  const { status } = parse(statusBody, req.body);
  const updated = await prisma.$transaction((tx) =>
    changeReservationStatus(tx, id, status),
  );
  res.json({ data: toReservation(updated) });
});

/** §4.7 confirm-and-pay: กฎฟิลด์เดียวกับ `createPaymentBody` (§4.14) แต่ไม่มี reservationId */
const confirmAndPayBody = z.object({
  amount: decimalString.refine((value) => Number(value) > 0, "amount must be greater than 0."),
  method: z.enum(["CASH", "CARD", "TRANSFER"]).default("CASH"),
});

/** P2025: where ของ Prisma ไม่เจอแถว — ที่นี่หมายถึง sweeper เปลี่ยนสถานะก่อนคำสั่งอัปเดต */
function isRecordNotFound(error: unknown): boolean {
  return (error as { code?: string } | null)?.code === "P2025";
}

/** แพ้การแข่งกับ sweeper: ทรานแซกชันถูก rollback แล้ว route จะตอบ 409 ตามสถานะจริง */
class HoldRaceLost extends Error {}

/** ฟิลด์ที่ต้องมีเพื่อใช้ toPayment กับแถว payment ที่สร้างในทรานแซกชัน (รูปเดียวกับ payments.ts) */
type PaymentWithRelations = Awaited<ReturnType<typeof createPaymentRow>>;

/**
 * ยืนยัน hold และบันทึกการชำระเงินในทรานแซกชันเดียว (ADR-020)
 * sweeper หมดอายุจึงไม่มีทางแทรกกลางคำสั่งทั้งสอง และคืน payment ที่สร้างเสร็จ
 */
async function confirmAndPay(
  id: number,
  amount: string,
  method: string,
): Promise<PaymentWithRelations> {
  return prisma.$transaction(async (tx) => {
    const existing = await tx.reservation.findUnique({
      where: { id },
      select: { id: true, status: true },
    });
    if (!existing) {
      fail(404, "RESERVATION_NOT_FOUND", `Reservation ${id} does not exist.`, { id });
    }
    // ไม่รับซ้ำ: ยืนยันไปแล้ว (เช่น retry) ต้องไม่สร้าง payment ซ้ำ (ADR-022)
    if (existing.status !== "PENDING") {
      fail(
        409,
        "INVALID_STATUS_TRANSITION",
        `Reservation ${id} is ${existing.status} and cannot be confirmed by this endpoint.`,
        { currentStatus: existing.status },
      );
    }

    // where ยังล็อก status=PENDING ไว้ ถ้า sweep แข่งชนะ คำสั่งนี้จะ fail (P2025)
    // และ rollback ทั้งทรานแซกชัน ผู้ชนะจึงตัดสินสถานะสุดท้ายเสมอ
    try {
      await tx.reservation.update({
        where: { id, status: "PENDING" },
        data: {
          status: "CONFIRMED",
          holdExpiresAt: null,
          updatedAt: new Date(),
        },
        select: { id: true },
      });
    } catch (error) {
      if (isRecordNotFound(error)) throw new HoldRaceLost();
      throw error;
    }

    return createPaymentRow(tx, id, amount, method);
  });
}

async function createPaymentRow(
  tx: import("../db").Tx,
  reservationId: number,
  amount: string,
  method: string,
) {
  return tx.payment.create({
    data: {
      paymentNo: nextPaymentNo(new Date()),
      reservationId,
      amount: formatSatang(amountStringToSatang(amount)),
      method,
    },
    include: paymentInclude,
  });
}

reservationRoutes.post("/:id/confirm-and-pay", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  const input = parse(confirmAndPayBody, req.body);

  let payment: PaymentWithRelations;
  try {
    payment = await confirmAndPay(id, input.amount, input.method);
  } catch (error) {
    // แพ้การแข่งกับ sweeper: hold ถูกยกเลิกไปแล้ว ทรานแซกชัน rollback จึงไม่มี payment ค้าง
    // ตอบตามสถานะจริงตอนนี้ (ปกติ CANCELLED) ไม่ใช่ 500
    if (error instanceof HoldRaceLost) {
      const now = await prisma.reservation.findUnique({
        where: { id },
        select: { status: true },
      });
      fail(
        409,
        "INVALID_STATUS_TRANSITION",
        `Reservation ${id} is ${now?.status ?? "unknown"} and cannot be confirmed by this endpoint.`,
        { currentStatus: now?.status ?? null },
      );
    }
    throw error;
  }

  // อ่านนอกทรานแซกชัน: statement หลัง failed statement ในทรานแซกชันเดียวกันจะ abort
  const full = await prisma.reservation.findUniqueOrThrow({
    where: { id },
    include: { room: { include: { roomType: true } }, guest: true },
  });

  res.status(201).json({
    data: { reservation: toReservation(full), payment: toPayment(payment) },
  });
});
