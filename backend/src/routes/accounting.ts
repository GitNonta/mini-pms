import { Router } from "express";
import { fail } from "../api-error";
import { prisma } from "../db";
import { formatSatang, toSatang } from "../money";
import { parse } from "../validation";
import { accountingDueQuery, accountingSummaryQuery } from "../validation-payments";
import { paidAtDay, toPayment } from "./payments";

export const accountingRoutes = Router();

const DAY_MS = 86_400_000;
const ROOM_COUNT = 30;
const ALL_SOURCES = [
  "DIRECT",
  "AGODA",
  "BOOKING_COM",
  "MANUAL",
  "WALK_IN",
  "EXCEL_IMPORT",
] as const;

/** หารจำนวนสตางค์ที่ไม่ติดลบด้วยจำนวนเต็มแบบปัดครึ่งขึ้น แล้วจัดเป็น "X.XX" */
function divideSatangRounded(totalSatang: bigint, divisor: number): string {
  if (divisor <= 0) return "0.00";
  const den = BigInt(divisor);
  const rounded = (totalSatang * 2n + den) / (2n * den);
  return formatSatang(rounded);
}

/** ปัดอัตราส่วนเป็นเปอร์เซ็นต์ทศนิยม 2 ตำแหน่งแบบครึ่งขึ้น ให้ตรงกับ SQL ROUND(100.0 * num / den, 2) */
function roundPct2(num: number, den: number): number {
  if (den <= 0) return 0;
  const scaled = (BigInt(num) * 10_000n * 2n + BigInt(den)) / (2n * BigInt(den));
  return Number(scaled) / 100;
}

/** เปอร์เซ็นต์เปลี่ยนแปลงเทียบหน้าต่างก่อนหน้า เป็น null เมื่อค่าเดิมเป็น 0 */
function pctChange(current: number, previous: number): number | null {
  if (previous === 0) return null;
  return Math.round(((current - previous) / previous) * 10000) / 100;
}

function addDays(isoDate: string, days: number): string {
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

/** เดือนที่มี `isoDate` เลื่อนด้วย `offset` เดือน (offset ติดลบได้) */
function shiftMonth(isoDate: string, offset: number): string {
  const year = Number(isoDate.slice(0, 4));
  const month = Number(isoDate.slice(5, 7));
  const zeroBased = year * 12 + (month - 1) + offset;
  const nextYear = Math.floor(zeroBased / 12);
  const nextMonth = (zeroBased % 12) + 1;
  return `${String(nextYear).padStart(4, "0")}-${String(nextMonth).padStart(2, "0")}`;
}

function daysInMonth(year: number, month: number): number {
  return Math.round(
    (new Date(Date.UTC(year, month, 1)).getTime() - new Date(Date.UTC(year, month - 1, 1)).getTime()) /
      DAY_MS,
  );
}

// ---------------------------------------------------------------------------
// GET /api/accounting/summary (API_CONTRACT.md §4.14, ADR-020)
// ---------------------------------------------------------------------------

accountingRoutes.get("/summary", async (req, res) => {
  const query = parse(accountingSummaryQuery, req.query);
  const { from, to } = query;
  if (from > to) {
    fail(400, "VALIDATION_ERROR", "from must be on or before to.", { from, to });
  }

  const fromStart = new Date(`${from}T00:00:00.000Z`);
  const toEnd = addDays(to, 1);
  const windowLengthDays =
    Math.round(new Date(`${toEnd}T00:00:00.000Z`).getTime() - fromStart.getTime()) / DAY_MS;

  const prevTo = addDays(from, -1);
  const prevFrom = to === from ? addDays(from, -1) : addDays(from, -windowLengthDays);

  const [payments, reservations] = await Promise.all([
    prisma.payment.findMany({
      where: { paidAt: { gte: fromStart, lt: new Date(`${toEnd}T00:00:00.000Z`) } },
      orderBy: [{ paidAt: "desc" }, { id: "desc" }],
      include: {
        reservation: {
          select: {
            reservationCode: true,
            guestNameSnapshot: true,
            source: true,
            room: { select: { roomNumber: true } },
          },
        },
      },
    }),
    prisma.reservation.findMany({
      where: {
        status: { not: "CANCELLED" },
        checkIn: { lt: new Date(`${toEnd}T00:00:00.000Z`) },
        checkOut: { gt: fromStart },
      },
      select: {
        status: true,
        source: true,
        checkIn: true,
        checkOut: true,
        totalAmount: true,
        nightlyRate: true,
      },
    }),
  ]);

  let collectedSatang = 0n;
  let receiptsIssued = 0;
  const byMethod = new Map<string, { count: number; total: bigint }>();
  for (const method of ["CASH", "CARD", "TRANSFER"]) {
    byMethod.set(method, { count: 0, total: 0n });
  }

  const sourceBuckets = new Map<
    string,
    { bookingCount: number; bookedSatang: bigint; paymentCount: number; collectedSatang: bigint }
  >();
  for (const source of ALL_SOURCES) {
    sourceBuckets.set(source, {
      bookingCount: 0,
      bookedSatang: 0n,
      paymentCount: 0,
      collectedSatang: 0n,
    });
  }

  for (const payment of payments) {
    const satang = toSatang(payment.amount);
    collectedSatang += satang;
    if (payment.receiptIssued) receiptsIssued += 1;
    const bucket = byMethod.get(payment.method);
    if (bucket) {
      bucket.count += 1;
      bucket.total += satang;
    }
    const srcBucket = sourceBuckets.get(payment.reservation.source);
    if (srcBucket) {
      srcBucket.paymentCount += 1;
      srcBucket.collectedSatang += satang;
    }
  }

  let bookedSatangTotal = 0n;
  let uncollected = collectedSatang < 0n ? 0n : -collectedSatang;
  for (const reservation of reservations) {
    const resTotal = toSatang(reservation.totalAmount);
    uncollected += resTotal;
    bookedSatangTotal += resTotal;
    const srcBucket = sourceBuckets.get(reservation.source);
    if (srcBucket) {
      srcBucket.bookingCount += 1;
      srcBucket.bookedSatang += resTotal;
    }
  }
  if (uncollected < 0n) uncollected = 0n;

  const collectedSatangTotal = collectedSatang;
  const bySource = ALL_SOURCES.map((source) => {
    const b = sourceBuckets.get(source)!;
    const uncollectedSatang =
      b.bookedSatang > b.collectedSatang ? b.bookedSatang - b.collectedSatang : 0n;
    const denominator = collectedSatangTotal > 0n ? collectedSatangTotal : bookedSatangTotal;
    const numerator = collectedSatangTotal > 0n ? b.collectedSatang : b.bookedSatang;
    const sharePct =
      denominator > 0n
        ? Number((numerator * 10_000n * 2n + denominator) / (2n * denominator)) / 100
        : 0;
    return {
      source,
      bookingCount: b.bookingCount,
      bookedTotal: formatSatang(b.bookedSatang),
      paymentCount: b.paymentCount,
      collected: formatSatang(b.collectedSatang),
      uncollected: formatSatang(uncollectedSatang),
      sharePct,
    };
  });

  // เปรียบเทียบกับหน้าต่างก่อนหน้า คำนวณจากตารางการชำระเงินเดียวกัน
  const prevPayments = await prisma.payment.findMany({
    where: {
      paidAt: {
        gte: new Date(`${prevFrom}T00:00:00.000Z`),
        lt: new Date(`${addDays(prevTo, 1)}T00:00:00.000Z`),
      },
    },
    select: { amount: true, receiptIssued: true },
  });
  let prevCollectedSatang = 0n;
  let prevReceipts = 0;
  for (const payment of prevPayments) {
    prevCollectedSatang += toSatang(payment.amount);
    if (payment.receiptIssued) prevReceipts += 1;
  }

  // byMonth: 4 เดือนตามปฏิทินล่าสุด ลงท้ายด้วยเดือนที่มี `to`
  const endYear = Number(to.slice(0, 4));
  const endMonth = Number(to.slice(5, 7));
  const monthKeys: string[] = [];
  for (let offset = -3; offset <= 0; offset += 1) {
    monthKeys.push(shiftMonth(`${endYear}-${String(endMonth).padStart(2, "0")}-01`, offset));
  }

  const monthStats = new Map<
    string,
    { revenueSatang: bigint; receipts: number; bookings: number; roomNights: number }
  >();
  for (const key of monthKeys) {
    monthStats.set(key, { revenueSatang: 0n, receipts: 0, bookings: 0, roomNights: 0 });
  }

  for (const payment of payments) {
    const monthKey = paidAtDay(payment.paidAt).slice(0, 7);
    const stats = monthStats.get(monthKey);
    if (stats) {
      stats.revenueSatang += toSatang(payment.amount);
      if (payment.receiptIssued) stats.receipts += 1;
    }
  }

  for (const reservation of reservations) {
    const checkInStr = reservation.checkIn.toISOString().slice(0, 10);
    const checkOutStr = reservation.checkOut.toISOString().slice(0, 10);
    for (const key of monthKeys) {
      const monthStartStr = `${key}-01`;
      const nextMonth = shiftMonth(key, 1);
      const nextMonthStartStr = `${nextMonth.slice(0, 4)}-${nextMonth.slice(5, 7)}-01`;

      const overlapStart = checkInStr > monthStartStr ? checkInStr : monthStartStr;
      const overlapEnd = checkOutStr < nextMonthStartStr ? checkOutStr : nextMonthStartStr;
      if (overlapStart >= overlapEnd) continue;

      const startIdx = Math.round(
        (new Date(`${overlapStart}T00:00:00.000Z`).getTime() -
          new Date(`${monthStartStr}T00:00:00.000Z`).getTime()) /
          DAY_MS,
      );
      const endIdx = Math.round(
        (new Date(`${overlapEnd}T00:00:00.000Z`).getTime() -
          new Date(`${monthStartStr}T00:00:00.000Z`).getTime()) /
          DAY_MS,
      );
      const nightsInMonth = endIdx - startIdx;
      if (nightsInMonth <= 0) continue;

      const stats = monthStats.get(key);
      if (stats) {
        stats.bookings += 1;
        stats.roomNights += nightsInMonth;
      }
    }
  }

  const byMonth = monthKeys.map((key) => {
    const stats = monthStats.get(key) ?? { revenueSatang: 0n, receipts: 0, bookings: 0, roomNights: 0 };
    const [yearStr, monthStr] = key.split("-");
    const monthDays = daysInMonth(Number(yearStr), Number(monthStr));
    return {
      month: key,
      revenue: formatSatang(stats.revenueSatang),
      receipts: stats.receipts,
      bookings: stats.bookings,
      occupancyPct: roundPct2(stats.roomNights, ROOM_COUNT * monthDays),
    };
  });

  res.json({
    data: {
      from,
      to,
      prevFrom,
      prevTo,
      currency: "THB",
      totals: {
        collected: formatSatang(collectedSatang),
        receiptsIssued,
        paymentsCount: payments.length,
        uncollected: formatSatang(uncollected),
      },
      deltas: {
        collectedPct: pctChange(
          Number(collectedSatang),
          Number(prevCollectedSatang),
        ),
        receiptsPct: pctChange(receiptsIssued, prevReceipts),
      },
      byMethod: [...byMethod.entries()].map(([method, bucket]) => ({
        method,
        count: bucket.count,
        total: formatSatang(bucket.total),
      })),
      bySource,
      byMonth,
      recent: payments.slice(0, 20).map(toPayment),
    },
  });
});

// ---------------------------------------------------------------------------
// GET /api/accounting/due (API_CONTRACT.md §4.14, ADR-020)
// ---------------------------------------------------------------------------

accountingRoutes.get("/due", async (req, res) => {
  const query = parse(accountingDueQuery, req.query);
  const { date } = query;
  const dayStart = new Date(`${date}T00:00:00.000Z`);
  const nextDay = new Date(dayStart);
  nextDay.setUTCDate(nextDay.getUTCDate() + 1);

  const reservations = await prisma.reservation.findMany({
    where: {
      status: { in: ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT"] },
      checkIn: { lt: nextDay },
      checkOut: { gt: dayStart },
    },
    include: {
      room: { include: { roomType: { select: { code: true } } } },
      payments: { orderBy: [{ paidAt: "desc" }, { id: "desc" }] },
    },
    orderBy: [{ checkIn: "asc" }, { id: "asc" }],
  });

  const rows = reservations.map((reservation) => {
    const totalSatang = toSatang(reservation.totalAmount);
    let paidSatang = 0n;
    for (const payment of reservation.payments) {
      paidSatang += toSatang(payment.amount);
    }
    const balanceSatang = totalSatang - paidSatang > 0n ? totalSatang - paidSatang : 0n;
    const newest = reservation.payments[0];
    const withReceipt = reservation.payments.find((payment) => payment.receiptIssued);

    return {
      reservationId: reservation.id,
      reservationCode: reservation.reservationCode,
      guestName: reservation.guestNameSnapshot,
      roomNumber: reservation.room.roomNumber,
      roomTypeCode: reservation.room.roomType.code,
      checkIn: reservation.checkIn.toISOString().slice(0, 10),
      checkOut: reservation.checkOut.toISOString().slice(0, 10),
      checkinAt: reservation.checkinAt ? reservation.checkinAt.toISOString() : null,
      nights: Math.round(
        (reservation.checkOut.getTime() - reservation.checkIn.getTime()) / DAY_MS,
      ),
      totalAmount: formatSatang(totalSatang),
      paidAmount: formatSatang(paidSatang),
      balance: formatSatang(balanceSatang),
      status: balanceSatang === 0n ? "PAID" : "UNPAID",
      lastPaymentId: newest ? newest.id : null,
      receiptIssued: withReceipt !== undefined,
      receiptNo: withReceipt ? withReceipt.receiptNo : null,
    };
  });

  res.json({ data: rows });
});
