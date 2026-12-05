import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  disconnectTestDb,
  findRoomByNumber,
  resetAndSeed,
  startTestServer,
  type ApiCall,
  type TestServer,
} from "./helpers/test-env";

const ALL_SOURCES = [
  "DIRECT",
  "AGODA",
  "BOOKING_COM",
  "MANUAL",
  "WALK_IN",
  "EXCEL_IMPORT",
] as const;

const OTA_ENV_KEYS = [
  "AGODA_API_KEY",
  "AGODA_WEBHOOK_SECRET",
  "BOOKING_COM_API_KEY",
  "BOOKING_COM_WEBHOOK_SECRET",
] as const;

interface RoomTypeSummary {
  id: number;
  code: string;
  name: string;
  basePrice: string;
}

interface ReportBySourceRow {
  source: string;
  reservationCount: number;
  roomNightsSold: number;
  revenue: string;
  adr: string;
  revenueSharePct: number;
}

interface AccountingBySourceRow {
  source: string;
  bookingCount: number;
  bookedTotal: string;
  paymentCount: number;
  collected: string;
  uncollected: string;
  sharePct: number;
}

async function getRoomTypesByCode(call: ApiCall): Promise<Record<string, RoomTypeSummary>> {
  const res = await call("GET", "/api/room-types");
  assert.equal(res.status, 200, JSON.stringify(res.body));
  const list = res.body.data as RoomTypeSummary[];
  const byCode: Record<string, RoomTypeSummary> = {};
  for (const item of list) {
    byCode[item.code] = item;
  }
  return byCode;
}

function getCurrentUtcMonthWindow() {
  const now = new Date();
  const year = now.getUTCFullYear();
  const monthNum = now.getUTCMonth() + 1;
  const month = `${String(year).padStart(4, "0")}-${String(monthNum).padStart(2, "0")}`;
  const lastDayNum = new Date(Date.UTC(year, monthNum, 0)).getUTCDate();
  const monthStart = `${month}-01`;
  const monthEnd = `${month}-${String(lastDayNum).padStart(2, "0")}`;
  const nextYear = monthNum === 12 ? year + 1 : year;
  const nextMonthNum = monthNum === 12 ? 1 : monthNum + 1;
  const nextMonth = `${String(nextYear).padStart(4, "0")}-${String(nextMonthNum).padStart(2, "0")}`;
  return { month, monthStart, monthEnd, nextMonth };
}

describe("Channel attribution & WALK_IN source", () => {
  let server: TestServer;
  const savedEnv: Partial<Record<(typeof OTA_ENV_KEYS)[number], string | undefined>> = {};

  before(async () => {
    for (const key of OTA_ENV_KEYS) {
      savedEnv[key] = process.env[key];
      delete process.env[key];
    }
    server = await startTestServer();
  });

  after(async () => {
    for (const key of OTA_ENV_KEYS) {
      if (savedEnv[key] === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = savedEnv[key];
      }
    }
    await server.close();
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await resetAndSeed();
  });

  it("POST /api/reservations accepts source: WALK_IN and persists it", async () => {
    const room101 = await findRoomByNumber(server.call, "101");
    const { month } = getCurrentUtcMonthWindow();

    const createRes = await server.call("POST", "/api/reservations", {
      roomId: room101.id,
      guestName: "Walk-In Guest",
      checkIn: `${month}-05`,
      checkOut: `${month}-06`,
      guestCount: 1,
      source: "WALK_IN",
    });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    assert.equal(createRes.body.data.source, "WALK_IN");

    const reservationId = createRes.body.data.id as number;
    const getRes = await server.call("GET", `/api/reservations/${reservationId}`);
    assert.equal(getRes.status, 200, JSON.stringify(getRes.body));
    assert.equal(getRes.body.data.source, "WALK_IN");
  });

  it("GET /api/reports/monthly and GET /api/accounting/summary return accurate bySource breakdowns across all channels", async () => {
    const { month, monthStart, monthEnd, nextMonth } = getCurrentUtcMonthWindow();
    const roomTypes = await getRoomTypesByCode(server.call);
    const room101 = await findRoomByNumber(server.call, "101");
    const room102 = await findRoomByNumber(server.call, "102");
    const room103 = await findRoomByNumber(server.call, "103");

    // Configure OTA room mappings for AGODA (SUITE) and BOOKING_COM (DELUXE)
    const agodaCfg = await server.call("PATCH", "/api/ota/channels/AGODA", {
      enabled: true,
      propertyId: "AGD-CH-1",
      roomMappings: [{ roomTypeId: roomTypes.SUITE.id, externalRoomTypeId: "AGD-STE-1" }],
    });
    assert.equal(agodaCfg.status, 200, JSON.stringify(agodaCfg.body));

    const bdcCfg = await server.call("PATCH", "/api/ota/channels/BOOKING_COM", {
      enabled: true,
      propertyId: "BDC-CH-1",
      roomMappings: [{ roomTypeId: roomTypes.DELUXE.id, externalRoomTypeId: "BDC-DLX-1" }],
    });
    assert.equal(bdcCfg.status, 200, JSON.stringify(bdcCfg.body));

    // 1. DIRECT: Standard 1200 x 2 nights = 2400.00 (paid in full)
    const directRes = await server.call("POST", "/api/reservations", {
      roomId: room101.id,
      guestName: "Direct Web Guest",
      checkIn: `${month}-02`,
      checkOut: `${month}-04`,
      guestCount: 2,
      source: "DIRECT",
    });
    assert.equal(directRes.status, 201, JSON.stringify(directRes.body));
    const directId = directRes.body.data.id as number;

    // 2. AGODA (via webhook): Suite 3500 x 2 nights = 7000.00 (paid in full)
    const agodaRes = await server.call("POST", "/api/ota/channels/AGODA/webhook", {
      event: "BOOKING_CREATED",
      externalBookingId: "AGD-ATTR-001",
      externalRoomTypeId: "AGD-STE-1",
      guestName: "Agoda App Guest",
      checkIn: `${month}-05`,
      checkOut: `${month}-07`,
      guestCount: 2,
    });
    assert.equal(agodaRes.status, 201, JSON.stringify(agodaRes.body));
    const agodaId = (agodaRes.body.data.reservation ?? agodaRes.body.data).id as number;

    // 3. BOOKING_COM (via webhook): Deluxe 1800 x 2 nights = 3600.00 (unpaid)
    const bdcRes = await server.call("POST", "/api/ota/channels/BOOKING_COM/webhook", {
      event: "BOOKING_CREATED",
      externalBookingId: "BDC-ATTR-001",
      externalRoomTypeId: "BDC-DLX-1",
      guestName: "Booking.com App Guest",
      checkIn: `${month}-08`,
      checkOut: `${month}-10`,
      guestCount: 2,
    });
    assert.equal(bdcRes.status, 201, JSON.stringify(bdcRes.body));

    // 4. MANUAL: Standard 1200 x 1 night = 1200.00 (partially paid 600.00)
    const manualRes = await server.call("POST", "/api/reservations", {
      roomId: room102.id,
      guestName: "Phone Counter Guest",
      checkIn: `${month}-11`,
      checkOut: `${month}-12`,
      guestCount: 1,
      source: "MANUAL",
    });
    assert.equal(manualRes.status, 201, JSON.stringify(manualRes.body));
    const manualId = manualRes.body.data.id as number;

    // 5. WALK_IN: Standard 1200 x 2 nights crossing month boundary (1 night in month, 1 night next month)
    //    totalAmount = 2400.00 (accounting), pro-rated monthly revenue = 1200.00 (reports), paid in full
    const walkInRes = await server.call("POST", "/api/reservations", {
      roomId: room103.id,
      guestName: "Walk-In Lobby Guest",
      checkIn: monthEnd,
      checkOut: `${nextMonth}-02`,
      guestCount: 1,
      source: "WALK_IN",
    });
    assert.equal(walkInRes.status, 201, JSON.stringify(walkInRes.body));
    const walkInId = walkInRes.body.data.id as number;

    // Record payments (paidAt = now, which is inside [monthStart, monthEnd])
    for (const payment of [
      { reservationId: directId, amount: "2400.00", method: "TRANSFER" },
      { reservationId: agodaId, amount: "7000.00", method: "TRANSFER" },
      { reservationId: manualId, amount: "600.00", method: "CASH" },
      { reservationId: walkInId, amount: "2400.00", method: "CASH" },
    ]) {
      const payRes = await server.call("POST", "/api/payments", payment);
      assert.equal(payRes.status, 201, JSON.stringify(payRes.body));
    }

    // --- Verify GET /api/reports/monthly ---
    const reportRes = await server.call("GET", `/api/reports/monthly?month=${month}`);
    assert.equal(reportRes.status, 200, JSON.stringify(reportRes.body));
    const reportBySource = reportRes.body.data.bySource as ReportBySourceRow[];
    assert.deepEqual(
      reportBySource.map((r) => r.source),
      [...ALL_SOURCES],
    );

    const reportMap = new Map(reportBySource.map((r) => [r.source, r]));
    // Total pro-rated monthly revenue = 2400 + 7000 + 3600 + 1200 + 1200 = 15400.00
    assert.deepEqual(reportMap.get("DIRECT"), {
      source: "DIRECT",
      reservationCount: 1,
      roomNightsSold: 2,
      revenue: "2400.00",
      adr: "1200.00",
      revenueSharePct: 15.58,
    });
    assert.deepEqual(reportMap.get("AGODA"), {
      source: "AGODA",
      reservationCount: 1,
      roomNightsSold: 2,
      revenue: "7000.00",
      adr: "3500.00",
      revenueSharePct: 45.45,
    });
    assert.deepEqual(reportMap.get("BOOKING_COM"), {
      source: "BOOKING_COM",
      reservationCount: 1,
      roomNightsSold: 2,
      revenue: "3600.00",
      adr: "1800.00",
      revenueSharePct: 23.38,
    });
    assert.deepEqual(reportMap.get("MANUAL"), {
      source: "MANUAL",
      reservationCount: 1,
      roomNightsSold: 1,
      revenue: "1200.00",
      adr: "1200.00",
      revenueSharePct: 7.79,
    });
    assert.deepEqual(reportMap.get("WALK_IN"), {
      source: "WALK_IN",
      reservationCount: 1,
      roomNightsSold: 1,
      revenue: "1200.00",
      adr: "1200.00",
      revenueSharePct: 7.79,
    });
    assert.deepEqual(reportMap.get("EXCEL_IMPORT"), {
      source: "EXCEL_IMPORT",
      reservationCount: 0,
      roomNightsSold: 0,
      revenue: "0.00",
      adr: "0.00",
      revenueSharePct: 0,
    });

    const reportShareSum = reportBySource.reduce((acc, r) => acc + r.revenueSharePct, 0);
    assert.ok(
      Math.abs(reportShareSum - 100) <= 0.05,
      `Expected report revenueSharePct sum ~100, got ${reportShareSum}`,
    );

    // --- Verify GET /api/accounting/summary ---
    const acctRes = await server.call(
      "GET",
      `/api/accounting/summary?from=${monthStart}&to=${monthEnd}`,
    );
    assert.equal(acctRes.status, 200, JSON.stringify(acctRes.body));
    const acctBySource = acctRes.body.data.bySource as AccountingBySourceRow[];
    assert.deepEqual(
      acctBySource.map((r) => r.source),
      [...ALL_SOURCES],
    );

    const acctMap = new Map(acctBySource.map((r) => [r.source, r]));
    // Total collected = 2400 + 7000 + 0 + 600 + 2400 = 12400.00
    assert.deepEqual(acctMap.get("DIRECT"), {
      source: "DIRECT",
      bookingCount: 1,
      bookedTotal: "2400.00",
      paymentCount: 1,
      collected: "2400.00",
      uncollected: "0.00",
      sharePct: 19.35,
    });
    assert.deepEqual(acctMap.get("AGODA"), {
      source: "AGODA",
      bookingCount: 1,
      bookedTotal: "7000.00",
      paymentCount: 1,
      collected: "7000.00",
      uncollected: "0.00",
      sharePct: 56.45,
    });
    assert.deepEqual(acctMap.get("BOOKING_COM"), {
      source: "BOOKING_COM",
      bookingCount: 1,
      bookedTotal: "3600.00",
      paymentCount: 0,
      collected: "0.00",
      uncollected: "3600.00",
      sharePct: 0,
    });
    assert.deepEqual(acctMap.get("MANUAL"), {
      source: "MANUAL",
      bookingCount: 1,
      bookedTotal: "1200.00",
      paymentCount: 1,
      collected: "600.00",
      uncollected: "600.00",
      sharePct: 4.84,
    });
    assert.deepEqual(acctMap.get("WALK_IN"), {
      source: "WALK_IN",
      bookingCount: 1,
      bookedTotal: "2400.00",
      paymentCount: 1,
      collected: "2400.00",
      uncollected: "0.00",
      sharePct: 19.35,
    });
    assert.deepEqual(acctMap.get("EXCEL_IMPORT"), {
      source: "EXCEL_IMPORT",
      bookingCount: 0,
      bookedTotal: "0.00",
      paymentCount: 0,
      collected: "0.00",
      uncollected: "0.00",
      sharePct: 0,
    });

    const acctShareSum = acctBySource.reduce((acc, r) => acc + r.sharePct, 0);
    assert.ok(
      Math.abs(acctShareSum - 100) <= 0.05,
      `Expected accounting sharePct sum ~100, got ${acctShareSum}`,
    );
  });
});
