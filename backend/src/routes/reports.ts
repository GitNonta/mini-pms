import { Router } from "express";
import { prisma } from "../db";
import { toIsoDate } from "../serialize";
import { monthlyReportQuery, parse, parseIsoDate, type reportModes } from "../validation";

export const reportRoutes = Router();

type ReportMode = (typeof reportModes)[number];

const DAY_MS = 86_400_000;
const DECIMAL_MONEY = /^(-?)(\d+)(?:\.(\d{1,2}))?$/;
const ALL_SOURCES = [
  "DIRECT",
  "AGODA",
  "BOOKING_COM",
  "MANUAL",
  "WALK_IN",
  "EXCEL_IMPORT",
] as const;

/** แปลง Prisma Decimal หรือสตริงทศนิยม ("1800.00") เป็นจำนวนสตางค์เต็ม โดยไม่ใช้คณิตศาสตร์จุดลอยตัว */
function toSatang(value: unknown): bigint {
  const raw =
    value !== null &&
    typeof value === "object" &&
    "toFixed" in value &&
    typeof (value as { toFixed: unknown }).toFixed === "function"
      ? (value as { toFixed: (digits: number) => string }).toFixed(2)
      : String(value);

  const match = DECIMAL_MONEY.exec(raw.trim());
  if (!match) {
    throw new Error(`Invalid decimal money value: ${raw}`);
  }
  const [, sign, whole, frac = ""] = match;
  const satang = BigInt(whole) * 100n + BigInt(frac.padEnd(2, "0"));
  return sign === "-" ? -satang : satang;
}

function formatSatang(satang: bigint): string {
  const isNegative = satang < 0n;
  const abs = isNegative ? -satang : satang;
  const whole = abs / 100n;
  const rem = abs % 100n;
  const formatted = `${whole.toString()}.${rem.toString().padStart(2, "0")}`;
  return isNegative ? `-${formatted}` : formatted;
}

/** หารจำนวนสตางค์ที่ไม่ติดลบด้วยจำนวนเต็มแบบปัดครึ่งขึ้น แล้วจัดเป็น "X.XX" */
function divideSatangRounded(totalSatang: bigint, divisor: number): string {
  if (divisor <= 0) return "0.00";
  const den = BigInt(divisor);
  const rounded = (totalSatang * 2n + den) / (2n * den);
  return formatSatang(rounded);
}

/** เปอร์เซ็นต์ปัดทศนิยม 2 ตำแหน่ง ให้ตรงกับ SQL ROUND(100.0 * num / den, 2) */
function roundPct2(num: number, den: number): number {
  if (den <= 0) return 0;
  return Math.round((num / den) * 10000) / 100;
}

function isModeIncluded(status: string, mode: ReportMode): boolean {
  if (mode === "BOOKED") {
    return status !== "CANCELLED";
  }
  return status === "CHECKED_IN" || status === "CHECKED_OUT";
}

reportRoutes.get("/monthly", async (req, res) => {
  const { month, mode } = parse(monthlyReportQuery, req.query);

  const year = Number(month.slice(0, 4));
  const monthNum = Number(month.slice(5, 7));
  const mm = String(monthNum).padStart(2, "0");
  const monthStartStr = `${String(year).padStart(4, "0")}-${mm}-01`;
  const nextMonthStartStr =
    monthNum === 12
      ? `${String(year + 1).padStart(4, "0")}-01-01`
      : `${String(year).padStart(4, "0")}-${String(monthNum + 1).padStart(2, "0")}-01`;

  const monthStartDate = parseIsoDate(monthStartStr);
  const nextMonthStartDate = parseIsoDate(nextMonthStartStr);
  const monthStartMs = monthStartDate.getTime();
  const daysInMonth = Math.round((nextMonthStartDate.getTime() - monthStartMs) / DAY_MS);

  // ตรวจ checkOut >= monthStart เพื่อให้ผู้จองออกวันที่ 1 ของเดือนถูกนับใน daily[0].departures
  const [roomTypes, rooms, reservations] = await Promise.all([
    prisma.roomType.findMany({ orderBy: { id: "asc" } }),
    prisma.room.findMany({ include: { roomType: true } }),
    prisma.reservation.findMany({
      where: {
        checkIn: { lt: nextMonthStartDate },
        checkOut: { gte: monthStartDate },
      },
      include: {
        room: { include: { roomType: true } },
      },
    }),
  ]);

  let sellableRooms = 0;
  const sellableByRoomTypeId = new Map<number, number>();
  for (const room of rooms) {
    if (room.isActive && room.operationalStatus === "ACTIVE") {
      sellableRooms += 1;
      sellableByRoomTypeId.set(
        room.roomTypeId,
        (sellableByRoomTypeId.get(room.roomTypeId) ?? 0) + 1,
      );
    }
  }

  const capacityRoomNights = sellableRooms * daysInMonth;

  const roomTypeStats = new Map<
    number,
    { roomNightsSold: number; revenueSatang: bigint }
  >();
  for (const rt of roomTypes) {
    roomTypeStats.set(rt.id, { roomNightsSold: 0, revenueSatang: 0n });
  }

  const sourceBuckets = new Map<
    string,
    { reservationCount: number; roomNightsSold: number; revenueSatang: bigint }
  >();
  for (const source of ALL_SOURCES) {
    sourceBuckets.set(source, { reservationCount: 0, roomNightsSold: 0, revenueSatang: 0n });
  }

  const dailyBuckets = Array.from({ length: daysInMonth }, (_, idx) => ({
    date: `${String(year).padStart(4, "0")}-${mm}-${String(idx + 1).padStart(2, "0")}`,
    occupiedRoomIds: new Set<number>(),
    revenueSatang: 0n,
    arrivals: 0,
    departures: 0,
  }));

  let cancelledCount = 0;
  let reservationCount = 0;
  let roomNightsSold = 0;
  let totalRevenueSatang = 0n;

  for (const reservation of reservations) {
    const checkInStr = toIsoDate(reservation.checkIn);
    const checkOutStr = toIsoDate(reservation.checkOut);

    if (
      reservation.status === "CANCELLED" &&
      checkInStr < nextMonthStartStr &&
      checkOutStr > monthStartStr
    ) {
      cancelledCount += 1;
    }

    if (!isModeIncluded(reservation.status, mode)) {
      continue;
    }

    if (checkInStr >= monthStartStr && checkInStr < nextMonthStartStr) {
      const arrivalIdx = Math.round((parseIsoDate(checkInStr).getTime() - monthStartMs) / DAY_MS);
      dailyBuckets[arrivalIdx].arrivals += 1;
    }

    if (checkOutStr >= monthStartStr && checkOutStr < nextMonthStartStr) {
      const departureIdx = Math.round((parseIsoDate(checkOutStr).getTime() - monthStartMs) / DAY_MS);
      dailyBuckets[departureIdx].departures += 1;
    }

    const overlapStartStr = checkInStr > monthStartStr ? checkInStr : monthStartStr;
    const overlapEndStr = checkOutStr < nextMonthStartStr ? checkOutStr : nextMonthStartStr;

    if (overlapStartStr < overlapEndStr) {
      const startIdx = Math.round((parseIsoDate(overlapStartStr).getTime() - monthStartMs) / DAY_MS);
      const endIdx = Math.round((parseIsoDate(overlapEndStr).getTime() - monthStartMs) / DAY_MS);
      const nightsInMonth = endIdx - startIdx;

      if (nightsInMonth > 0) {
        const rateSatang = toSatang(reservation.nightlyRate);
        const stayRevenueSatang = rateSatang * BigInt(nightsInMonth);

        reservationCount += 1;
        roomNightsSold += nightsInMonth;
        totalRevenueSatang += stayRevenueSatang;

        const rtStat = roomTypeStats.get(reservation.room.roomTypeId);
        if (rtStat) {
          rtStat.roomNightsSold += nightsInMonth;
          rtStat.revenueSatang += stayRevenueSatang;
        }

        const srcBucket = sourceBuckets.get(reservation.source);
        if (srcBucket) {
          srcBucket.reservationCount += 1;
          srcBucket.roomNightsSold += nightsInMonth;
          srcBucket.revenueSatang += stayRevenueSatang;
        }

        for (let idx = startIdx; idx < endIdx; idx += 1) {
          dailyBuckets[idx].occupiedRoomIds.add(reservation.roomId);
          dailyBuckets[idx].revenueSatang += rateSatang;
        }
      }
    }
  }

  const byRoomType = roomTypes.map((rt) => {
    const typeSellableRooms = sellableByRoomTypeId.get(rt.id) ?? 0;
    const typeCapacityRoomNights = typeSellableRooms * daysInMonth;
    const stat = roomTypeStats.get(rt.id) ?? { roomNightsSold: 0, revenueSatang: 0n };

    return {
      code: rt.code,
      name: rt.name,
      basePrice: formatSatang(toSatang(rt.basePrice)),
      sellableRooms: typeSellableRooms,
      capacityRoomNights: typeCapacityRoomNights,
      roomNightsSold: stat.roomNightsSold,
      occupancyPct: roundPct2(stat.roomNightsSold, typeCapacityRoomNights),
      revenue: formatSatang(stat.revenueSatang),
      adr: divideSatangRounded(stat.revenueSatang, stat.roomNightsSold),
    };
  });

  const bySource = ALL_SOURCES.map((source) => {
    const b = sourceBuckets.get(source)!;
    const sharePct =
      totalRevenueSatang > 0n
        ? Number((b.revenueSatang * 10_000n * 2n + totalRevenueSatang) / (2n * totalRevenueSatang)) /
          100
        : 0;
    return {
      source,
      reservationCount: b.reservationCount,
      roomNightsSold: b.roomNightsSold,
      revenue: formatSatang(b.revenueSatang),
      adr: divideSatangRounded(b.revenueSatang, b.roomNightsSold),
      revenueSharePct: sharePct,
    };
  });

  const daily = dailyBuckets.map((bucket) => {
    const occupiedRooms = bucket.occupiedRoomIds.size;
    return {
      date: bucket.date,
      occupiedRooms,
      sellableRooms,
      occupancyPct: roundPct2(occupiedRooms, sellableRooms),
      revenue: formatSatang(bucket.revenueSatang),
      arrivals: bucket.arrivals,
      departures: bucket.departures,
    };
  });

  res.json({
    data: {
      month,
      monthStart: monthStartStr,
      nextMonthStart: nextMonthStartStr,
      daysInMonth,
      mode,
      summary: {
        sellableRooms,
        capacityRoomNights,
        roomNightsSold,
        occupancyPct: roundPct2(roomNightsSold, capacityRoomNights),
        revenue: formatSatang(totalRevenueSatang),
        adr: divideSatangRounded(totalRevenueSatang, roomNightsSold),
        revpar: divideSatangRounded(totalRevenueSatang, capacityRoomNights),
        reservationCount,
        cancelledCount,
      },
      byRoomType,
      bySource,
      daily,
    },
  });
});
