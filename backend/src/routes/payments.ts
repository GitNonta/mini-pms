import { randomUUID } from "node:crypto";
import { Router } from "express";
import { fail, isUniqueViolation } from "../api-error";
import { prisma } from "../db";
import { formatSatang, receiptConflictError, toSatang } from "../money";
import { toIsoDate } from "../serialize";
import { parse, positiveId } from "../validation";
import { createPaymentBody, listPaymentsQuery } from "../validation-payments";

export const paymentRoutes = Router();

const paymentInclude = {
  reservation: {
    select: {
      reservationCode: true,
      guestNameSnapshot: true,
      room: { select: { roomNumber: true } },
    },
  },
} as const;

export { paymentInclude };

type PaymentWithReservation = {
  id: number;
  paymentNo: string;
  reservationId: number;
  amount: unknown;
  method: string;
  paidAt: Date;
  receiptIssued: boolean;
  receiptNo: string | null;
  receiptIssuedAt: Date | null;
  createdAt: Date;
  reservation: {
    reservationCode: string;
    guestNameSnapshot: string;
    room: { roomNumber: string };
  };
};

export function toPayment(payment: PaymentWithReservation) {
  return {
    id: payment.id,
    paymentNo: payment.paymentNo,
    reservationId: payment.reservationId,
    reservationCode: payment.reservation.reservationCode,
    guestName: payment.reservation.guestNameSnapshot,
    roomNumber: payment.reservation.room.roomNumber,
    amount: formatSatang(toSatang(payment.amount)),
    method: payment.method,
    paidAt: payment.paidAt.toISOString(),
    receiptIssued: payment.receiptIssued,
    receiptNo: payment.receiptNo,
    receiptIssuedAt: payment.receiptIssuedAt ? payment.receiptIssuedAt.toISOString() : null,
    createdAt: payment.createdAt.toISOString(),
  };
}

/** รูปร่างเดียวกับ reservationCode (ADR-017): ต่อท้ายแบบสุ่มทึบ ไม่ใช้ตัวนับร่วม */
export function nextPaymentNo(paidAt: Date): string {
  const day = paidAt.toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = randomUUID().replace(/-/g, "").slice(0, 5).toUpperCase();
  return `PAY-${day}-${suffix}`;
}

/** วันที่ UTC ของการชำระเงิน ใช้โดยตัวกรองรายการ ตัวนับใบเสร็จ และถังสรุป */
export function paidAtDay(paidAt: Date): string {
  return toIsoDate(paidAt);
}

function dayEnd(isoDate: string): Date {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + 1);
  return date;
}

paymentRoutes.get("/", async (req, res) => {
  const query = parse(listPaymentsQuery, req.query);

  // from/to เป็นตัวกรองวันที่ UTC บน paid_at ที่อิสระต่อกัน แต่ละตัวรวมวันของตัวเอง
  const paidAtFilter: { gte?: Date; lt?: Date } = {
    ...(query.from === undefined ? {} : { gte: new Date(`${query.from}T00:00:00.000Z`) }),
    ...(query.to === undefined ? {} : { lt: dayEnd(query.to) }),
  };
  const where = {
    ...(Object.keys(paidAtFilter).length === 0 ? {} : { paidAt: paidAtFilter }),
    ...(query.reservationId === undefined ? {} : { reservationId: query.reservationId }),
  };

  const [totalItems, rows] = await Promise.all([
    prisma.payment.count({ where }),
    prisma.payment.findMany({
      where,
      include: paymentInclude,
      orderBy: [{ paidAt: "desc" }, { id: "desc" }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);

  res.json({
    data: rows.map(toPayment),
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    },
  });
});

paymentRoutes.post("/", async (req, res) => {
  const input = parse(createPaymentBody, req.body);

  const reservation = await prisma.reservation.findUnique({
    where: { id: input.reservationId },
    select: { id: true, status: true },
  });
  if (!reservation) {
    fail(404, "NOT_FOUND", `Reservation ${input.reservationId} does not exist.`, {
      reservationId: input.reservationId,
    });
  }
  // ADR-022 / contract r6: a CONFIRMED booking may take a deposit at booking time;
  // a PENDING hold and a CANCELLED booking stay non-payable.
  if (
    reservation.status !== "CONFIRMED" &&
    reservation.status !== "CHECKED_IN" &&
    reservation.status !== "CHECKED_OUT"
  ) {
    fail(
      409,
      "INVALID_STATUS_TRANSITION",
      "payments are only accepted for confirmed, checked-in or checked-out stays",
      { reservationId: reservation.id, status: reservation.status },
    );
  }

  const paidAt = new Date();
  const created = await prisma.payment.create({
    data: {
      paymentNo: nextPaymentNo(paidAt),
      reservationId: reservation.id,
      amount: formatSatang(amountStringToSatang(input.amount)),
      method: input.method,
    },
    include: paymentInclude,
  });

  res.status(201).json({ data: toPayment(created) });
});

paymentRoutes.patch("/:id/receipt", async (req, res) => {
  const id = positiveId.parse(req.params.id);

  // ทรานแซกชันเดียว: ล็อกแถวการชำระเงิน เพิ่มตัวนับรายวัน UTC แล้วประทับใบเสร็จ
  const updated = await prisma.$transaction(async (tx) => {
    const locked = await tx.$queryRaw<{ id: number }[]>`
      SELECT id FROM payments WHERE id = ${id} FOR UPDATE
    `;
    if (locked.length === 0) {
      fail(404, "NOT_FOUND", `Payment ${id} does not exist.`, { id });
    }

    const existing = await tx.payment.findUniqueOrThrow({ where: { id } });
    if (existing.receiptIssued) {
      return existing;
    }

    const day = paidAtDay(existing.paidAt);
    const counters = await tx.$queryRaw<{ counter: number }[]>`
      INSERT INTO receipt_counters (day, counter) VALUES (${day}, 1)
      ON CONFLICT (day) DO UPDATE SET counter = receipt_counters.counter + 1
      RETURNING counter
    `;
    const counter = counters[0]?.counter ?? 0;
    const receiptNo = `RCP-${day.replace(/-/g, "")}-${String(counter).padStart(4, "0")}`;

    try {
      return await tx.payment.update({
        where: { id },
        data: {
          receiptNo,
          receiptIssued: true,
          receiptIssuedAt: new Date(),
          updatedAt: new Date(),
        },
      });
    } catch (error) {
      // upsert ตัวนับถูกทำให้เป็นอนุกรมด้วยทรานแซกชัน ความขัดแย้งตรงนี้จึงหมายถึง
      // ดัชนี unique ถูกชนนอกเส้นทางนี้ มันยังเป็นด่านสุดท้าย (ADR-020)
      if (isUniqueViolation(error)) {
        throw receiptConflictError(receiptNo);
      }
      throw error;
    }
  });

  const full = await prisma.payment.findUniqueOrThrow({
    where: { id: updated.id },
    include: paymentInclude,
  });

  res.json({ data: toPayment(full) });
});

export function amountStringToSatang(amount: string): bigint {
  const [whole, frac = ""] = amount.split(".");
  return BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
}
