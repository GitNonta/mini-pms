import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import {
  startTestServer,
  resetAndSeed,
  disconnectTestDb,
  findRoomByNumber,
  type TestServer,
  type TestResponse,
} from "./helpers/test-env";

interface RoomTypeRecord {
  id: number;
  code: string;
  name: string;
  basePrice: string;
}

interface MonthlyReportRoomTypeRow {
  code: string;
  name: string;
  basePrice: string;
  sellableRooms: number;
  capacityRoomNights: number;
  roomNightsSold: number;
  occupancyPct: number;
  revenue: string;
  adr: string;
}

interface MonthlyReportDailyRow {
  date: string;
  occupiedRooms: number;
  sellableRooms: number;
  occupancyPct: number;
  revenue: string;
  arrivals: number;
  departures: number;
}

interface MonthlyReportPayload {
  month: string;
  monthStart: string;
  nextMonthStart: string;
  daysInMonth: number;
  mode: "BOOKED" | "STAYED";
  summary: {
    sellableRooms: number;
    capacityRoomNights: number;
    roomNightsSold: number;
    occupancyPct: number;
    revenue: string;
    adr: string;
    revpar: string;
    reservationCount: number;
    cancelledCount: number;
  };
  byRoomType: MonthlyReportRoomTypeRow[];
  daily: MonthlyReportDailyRow[];
}

function assertValidationError(res: TestResponse): void {
  assert.equal(
    res.status,
    400,
    `Expected HTTP 400 (VALIDATION_ERROR), got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  assert.equal(typeof res.body, "object");
  assert.notEqual(res.body, null);
  assert.equal(typeof res.body.requestId, "string");
  assert.ok(res.body.requestId.trim().length > 0);
  assert.equal(typeof res.body.error, "object");
  assert.notEqual(res.body.error, null);
  assert.equal(res.body.error.code, "VALIDATION_ERROR");
  assert.equal(typeof res.body.error.message, "string");
  assert.ok(res.body.error.message.trim().length > 0);
  assert.equal("stack" in res.body, false);
  assert.equal("stack" in res.body.error, false);
}

function findDailyRow(
  daily: MonthlyReportDailyRow[],
  date: string,
): MonthlyReportDailyRow {
  const row = daily.find((item) => item.date === date);
  assert.ok(row, `Expected daily row for date ${date}`);
  return row;
}

function findRoomTypeRow(
  byRoomType: MonthlyReportRoomTypeRow[],
  code: string,
): MonthlyReportRoomTypeRow {
  const row = byRoomType.find((item) => item.code === code);
  assert.ok(row, `Expected byRoomType row for code ${code}`);
  return row;
}

describe("GET /api/reports/monthly (API_CONTRACT.md §4.13)", () => {
  let server: TestServer;

  before(async () => {
    server = await startTestServer();
  });

  beforeEach(async () => {
    await resetAndSeed();
  });

  after(async () => {
    await server.close();
    await disconnectTestDb();
  });

  async function bookRoom(
    roomNumber: string,
    checkIn: string,
    checkOut: string,
    guestName = "Test Guest",
  ): Promise<{ id: number; nightlyRate: string; totalAmount: string }> {
    const room = await findRoomByNumber(server.call, roomNumber);
    const res = await server.call("POST", "/api/reservations", {
      roomId: room.id,
      guestName,
      phone: "+66810000000",
      email: null,
      checkIn,
      checkOut,
      guestCount: 2,
      notes: null,
    });
    assert.equal(
      res.status,
      201,
      `Failed to create reservation for room ${roomNumber}: ${JSON.stringify(res.body)}`,
    );
    return res.body.data as { id: number; nightlyRate: string; totalAmount: string };
  }

  async function transitionStatus(
    reservationId: number,
    status: "CHECKED_IN" | "CHECKED_OUT" | "CANCELLED",
  ): Promise<void> {
    const res = await server.call(
      "PATCH",
      `/api/reservations/${reservationId}/status`,
      { status },
    );
    assert.equal(
      res.status,
      200,
      `Failed to transition reservation ${reservationId} to ${status}: ${JSON.stringify(res.body)}`,
    );
  }

  describe("1. Empty month (2026-12) & Leap-year February (2028-02)", () => {
    it("returns zeroed summary, 3 room-type rows, and 31 daily rows for empty 2026-12", async () => {
      const res = await server.call("GET", "/api/reports/monthly?month=2026-12");
      assert.equal(res.status, 200);

      const data = res.body.data as MonthlyReportPayload;
      assert.equal(data.month, "2026-12");
      assert.equal(data.monthStart, "2026-12-01");
      assert.equal(data.nextMonthStart, "2027-01-01");
      assert.equal(data.daysInMonth, 31);
      assert.equal(data.mode, "BOOKED");

      assert.deepEqual(data.summary, {
        sellableRooms: 30,
        capacityRoomNights: 930,
        roomNightsSold: 0,
        occupancyPct: 0,
        revenue: "0.00",
        adr: "0.00",
        revpar: "0.00",
        reservationCount: 0,
        cancelledCount: 0,
      });

      assert.equal(data.byRoomType.length, 3);
      assert.deepEqual(
        data.byRoomType.map((row) => row.code),
        ["STANDARD", "DELUXE", "SUITE"],
      );
      assert.deepEqual(data.byRoomType, [
        {
          code: "STANDARD",
          name: "Standard",
          basePrice: "1200.00",
          sellableRooms: 18,
          capacityRoomNights: 558,
          roomNightsSold: 0,
          occupancyPct: 0,
          revenue: "0.00",
          adr: "0.00",
        },
        {
          code: "DELUXE",
          name: "Deluxe",
          basePrice: "1800.00",
          sellableRooms: 10,
          capacityRoomNights: 310,
          roomNightsSold: 0,
          occupancyPct: 0,
          revenue: "0.00",
          adr: "0.00",
        },
        {
          code: "SUITE",
          name: "Suite",
          basePrice: "3500.00",
          sellableRooms: 2,
          capacityRoomNights: 62,
          roomNightsSold: 0,
          occupancyPct: 0,
          revenue: "0.00",
          adr: "0.00",
        },
      ]);

      assert.equal(data.daily.length, 31);
      assert.equal(data.daily[0].date, "2026-12-01");
      assert.equal(data.daily[30].date, "2026-12-31");
      for (let i = 0; i < 31; i += 1) {
        const expectedDate = `2026-12-${String(i + 1).padStart(2, "0")}`;
        assert.deepEqual(data.daily[i], {
          date: expectedDate,
          occupiedRooms: 0,
          sellableRooms: 30,
          occupancyPct: 0,
          revenue: "0.00",
          arrivals: 0,
          departures: 0,
        });
      }
    });

    it("returns daysInMonth=29, capacityRoomNights=870, and 29 daily rows for leap-year 2028-02", async () => {
      const res = await server.call("GET", "/api/reports/monthly?month=2028-02");
      assert.equal(res.status, 200);

      const data = res.body.data as MonthlyReportPayload;
      assert.equal(data.month, "2028-02");
      assert.equal(data.monthStart, "2028-02-01");
      assert.equal(data.nextMonthStart, "2028-03-01");
      assert.equal(data.daysInMonth, 29);
      assert.equal(data.summary.sellableRooms, 30);
      assert.equal(data.summary.capacityRoomNights, 870);
      assert.equal(data.daily.length, 29);
      assert.equal(data.daily[0].date, "2028-02-01");
      assert.equal(data.daily[28].date, "2028-02-29");
    });
  });

  describe("2. Cross-month stay pro-rating (ROADMAP_AND_DB_DESIGN.md §4.6)", () => {
    it("pro-rates a 3-night Suite stay (2026-12-30..2027-01-02) into 2 nights in Dec and 1 night in Jan", async () => {
      const created = await bookRoom("301", "2026-12-30", "2027-01-02", "Cross Month Guest");
      assert.equal(created.nightlyRate, "3500.00");
      assert.equal(created.totalAmount, "10500.00");

      const decRes = await server.call("GET", "/api/reports/monthly?month=2026-12");
      assert.equal(decRes.status, 200);
      const dec = decRes.body.data as MonthlyReportPayload;

      assert.equal(dec.summary.roomNightsSold, 2);
      assert.equal(dec.summary.revenue, "7000.00");
      assert.equal(dec.summary.adr, "3500.00");
      assert.equal(dec.summary.reservationCount, 1);

      const decSuite = findRoomTypeRow(dec.byRoomType, "SUITE");
      assert.equal(decSuite.roomNightsSold, 2);
      assert.equal(decSuite.revenue, "7000.00");
      assert.equal(decSuite.adr, "3500.00");

      const dec30 = findDailyRow(dec.daily, "2026-12-30");
      assert.equal(dec30.occupiedRooms, 1);
      assert.equal(dec30.revenue, "3500.00");
      assert.equal(dec30.arrivals, 1);
      assert.equal(dec30.departures, 0);

      const dec31 = findDailyRow(dec.daily, "2026-12-31");
      assert.equal(dec31.occupiedRooms, 1);
      assert.equal(dec31.revenue, "3500.00");
      assert.equal(dec31.arrivals, 0);
      assert.equal(dec31.departures, 0);

      const janRes = await server.call("GET", "/api/reports/monthly?month=2027-01");
      assert.equal(janRes.status, 200);
      const jan = janRes.body.data as MonthlyReportPayload;

      assert.equal(jan.summary.roomNightsSold, 1);
      assert.equal(jan.summary.revenue, "3500.00");
      assert.equal(jan.summary.adr, "3500.00");
      assert.equal(jan.summary.reservationCount, 1);

      const jan01 = findDailyRow(jan.daily, "2027-01-01");
      assert.equal(jan01.occupiedRooms, 1);
      assert.equal(jan01.revenue, "3500.00");
      assert.equal(jan01.arrivals, 0);
      assert.equal(jan01.departures, 0);

      const jan02 = findDailyRow(jan.daily, "2027-01-02");
      assert.equal(jan02.occupiedRooms, 0);
      assert.equal(jan02.revenue, "0.00");
      assert.equal(jan02.arrivals, 0);
      assert.equal(jan02.departures, 1);
    });

    it("records departures=1 on 2026-12-01 with 0 nights and 0 reservationCount for 2026-11-29..2026-12-01", async () => {
      await bookRoom("101", "2026-11-29", "2026-12-01", "Nov Checkout Dec 1 Guest");

      const decRes = await server.call("GET", "/api/reports/monthly?month=2026-12");
      assert.equal(decRes.status, 200);
      const dec = decRes.body.data as MonthlyReportPayload;

      assert.equal(dec.summary.roomNightsSold, 0);
      assert.equal(dec.summary.revenue, "0.00");
      assert.equal(dec.summary.reservationCount, 0);
      assert.equal(dec.daily[0].date, "2026-12-01");
      assert.equal(dec.daily[0].occupiedRooms, 0);
      assert.equal(dec.daily[0].revenue, "0.00");
      assert.equal(dec.daily[0].arrivals, 0);
      assert.equal(dec.daily[0].departures, 1);
    });
  });

  describe("3. BOOKED vs STAYED mode & CANCELLED exclusion", () => {
    it("computes exact BOOKED (and default) vs STAYED metrics and excludes CANCELLED stays", async () => {
      // Room 101 (STANDARD 1200): CONFIRMED 2 nights -> 2400.00
      await bookRoom("101", "2026-12-05", "2026-12-07", "Confirmed Guest");

      // Room 205 (DELUXE 1800): CHECKED_IN 3 nights -> 5400.00
      const checkedIn = await bookRoom("205", "2026-12-10", "2026-12-13", "CheckedIn Guest");
      await transitionStatus(checkedIn.id, "CHECKED_IN");

      // Room 301 (SUITE 3500): CHECKED_OUT 2 nights -> 7000.00
      const checkedOut = await bookRoom("301", "2026-12-15", "2026-12-17", "CheckedOut Guest");
      await transitionStatus(checkedOut.id, "CHECKED_IN");
      await transitionStatus(checkedOut.id, "CHECKED_OUT");

      // Room 102 (STANDARD 1200): CANCELLED 4 nights
      const cancelled = await bookRoom("102", "2026-12-20", "2026-12-24", "Cancelled Guest");
      await transitionStatus(cancelled.id, "CANCELLED");

      // Default mode (omitted) and explicit mode=BOOKED
      for (const path of [
        "/api/reports/monthly?month=2026-12",
        "/api/reports/monthly?month=2026-12&mode=BOOKED",
      ]) {
        const res = await server.call("GET", path);
        assert.equal(res.status, 200);
        const data = res.body.data as MonthlyReportPayload;

        assert.equal(data.mode, "BOOKED");
        assert.deepEqual(data.summary, {
          sellableRooms: 30,
          capacityRoomNights: 930,
          roomNightsSold: 7,
          occupancyPct: 0.75,
          revenue: "14800.00",
          adr: "2114.29",
          revpar: "15.91",
          reservationCount: 3,
          cancelledCount: 1,
        });
      }

      // Explicit mode=STAYED excludes CONFIRMED room 101
      const stayedRes = await server.call(
        "GET",
        "/api/reports/monthly?month=2026-12&mode=STAYED",
      );
      assert.equal(stayedRes.status, 200);
      const stayed = stayedRes.body.data as MonthlyReportPayload;

      assert.equal(stayed.mode, "STAYED");
      assert.equal(stayed.summary.roomNightsSold, 5);
      assert.equal(stayed.summary.revenue, "12400.00");
      assert.equal(stayed.summary.reservationCount, 2);
      assert.equal(stayed.summary.cancelledCount, 1);
      assert.equal(stayed.summary.adr, "2480.00");

      const stayedStandard = findRoomTypeRow(stayed.byRoomType, "STANDARD");
      assert.equal(stayedStandard.roomNightsSold, 0);
      assert.equal(stayedStandard.revenue, "0.00");
      assert.equal(stayedStandard.adr, "0.00");
    });
  });

  describe("4. Price Snapshot & Capacity Rules", () => {
    it("uses snapshot nightlyRate for revenue while updating byRoomType basePrice and sellableRooms capacity", async () => {
      // Book room 301 at 3500.00 for 2 nights (= 7000.00)
      await bookRoom("301", "2026-12-10", "2026-12-12", "Snapshot Guest");

      // Raise Suite basePrice to 5000.00 via PATCH /api/room-types/:id
      const rtListRes = await server.call("GET", "/api/room-types");
      assert.equal(rtListRes.status, 200);
      const suiteType = (rtListRes.body.data as RoomTypeRecord[]).find(
        (rt) => rt.code === "SUITE",
      );
      assert.ok(suiteType, "Expected SUITE room type");

      const patchRtRes = await server.call("PATCH", `/api/room-types/${suiteType.id}`, {
        basePrice: "5000.00",
      });
      assert.equal(patchRtRes.status, 200);

      const afterPriceRes = await server.call(
        "GET",
        "/api/reports/monthly?month=2026-12",
      );
      assert.equal(afterPriceRes.status, 200);
      const afterPrice = afterPriceRes.body.data as MonthlyReportPayload;

      assert.equal(afterPrice.summary.revenue, "7000.00");
      assert.equal(afterPrice.summary.adr, "3500.00");

      const suiteAfterPrice = findRoomTypeRow(afterPrice.byRoomType, "SUITE");
      assert.equal(suiteAfterPrice.basePrice, "5000.00");
      assert.equal(suiteAfterPrice.revenue, "7000.00");
      assert.equal(suiteAfterPrice.adr, "3500.00");

      // Mark 1 Standard room OUT_OF_SERVICE and 1 Deluxe room isActive: false
      const standardRoom = await findRoomByNumber(server.call, "101");
      const deluxeRoom = await findRoomByNumber(server.call, "201");

      const patchStdRes = await server.call("PATCH", `/api/rooms/${standardRoom.id}`, {
        operationalStatus: "OUT_OF_SERVICE",
      });
      assert.equal(patchStdRes.status, 200);

      const patchDlxRes = await server.call("PATCH", `/api/rooms/${deluxeRoom.id}`, {
        isActive: false,
      });
      assert.equal(patchDlxRes.status, 200);

      const afterCapRes = await server.call(
        "GET",
        "/api/reports/monthly?month=2026-12",
      );
      assert.equal(afterCapRes.status, 200);
      const afterCap = afterCapRes.body.data as MonthlyReportPayload;

      assert.equal(afterCap.summary.sellableRooms, 28);
      assert.equal(afterCap.summary.capacityRoomNights, 868);

      const stdRow = findRoomTypeRow(afterCap.byRoomType, "STANDARD");
      assert.equal(stdRow.sellableRooms, 17);
      assert.equal(stdRow.capacityRoomNights, 527);

      const dlxRow = findRoomTypeRow(afterCap.byRoomType, "DELUXE");
      assert.equal(dlxRow.sellableRooms, 9);
      assert.equal(dlxRow.capacityRoomNights, 279);

      const suiteRow = findRoomTypeRow(afterCap.byRoomType, "SUITE");
      assert.equal(suiteRow.sellableRooms, 2);
      assert.equal(suiteRow.capacityRoomNights, 62);

      for (const day of afterCap.daily) {
        assert.equal(day.sellableRooms, 28);
      }
    });
  });

  describe("5. Query Validation (400 VALIDATION_ERROR)", () => {
    it("rejects missing or malformed month and invalid mode with 400 VALIDATION_ERROR", async () => {
      const invalidPaths = [
        "/api/reports/monthly",
        "/api/reports/monthly?month=2026-13",
        "/api/reports/monthly?month=2026-00",
        "/api/reports/monthly?month=2026-12-01",
        "/api/reports/monthly?month=abc",
        "/api/reports/monthly?month=2026-12&mode=INVALID",
      ];

      for (const path of invalidPaths) {
        const res = await server.call("GET", path);
        assertValidationError(res);
      }
    });
  });
});
