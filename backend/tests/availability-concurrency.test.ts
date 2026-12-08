import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import type { PrismaClient } from "../src/generated/prisma/client";
import {
  disconnectTestDb,
  findRoomByNumber,
  getTestRuntime,
  resetAndSeed,
  startTestServer,
  type TestResponse,
  type TestServer,
} from "./helpers/test-env";

interface AvailableRoomItem {
  id: number;
  roomNumber: string;
  basePrice: string;
  housekeepingStatus: string;
}

function assertErrorResponse(
  response: TestResponse,
  expectedStatus: number,
  expectedCode: string,
): void {
  assert.equal(
    response.status,
    expectedStatus,
    `Expected HTTP ${expectedStatus} (${expectedCode}), got ${response.status}: ${JSON.stringify(response.body)}`,
  );
  assert.equal(response.body?.error?.code, expectedCode);
  assert.equal(typeof response.body?.error?.message, "string");
  assert.ok(response.body.error.message.length > 0);
  assert.equal(typeof response.body?.requestId, "string");
  assert.ok(response.body.requestId.length > 0);
}

function isPgExclusionViolation(error: unknown): boolean {
  if (!error || typeof error !== "object") {
    return false;
  }

  const record = error as {
    code?: unknown;
    message?: unknown;
    cause?: { code?: unknown; originalCode?: unknown };
    meta?: {
      code?: unknown;
      driverAdapterError?: {
        cause?: { code?: unknown; originalCode?: unknown };
      };
    };
  };

  if (
    record.code === "23P01" ||
    record.meta?.code === "23P01" ||
    record.cause?.code === "23P01" ||
    record.cause?.originalCode === "23P01" ||
    record.meta?.driverAdapterError?.cause?.code === "23P01" ||
    record.meta?.driverAdapterError?.cause?.originalCode === "23P01"
  ) {
    return true;
  }

  const message = typeof record.message === "string" ? record.message : "";
  return /23P01|reservations_no_overlap|exclusion constraint/i.test(message);
}

describe("Availability, Overlap Semantics & Concurrency", () => {
  let server: TestServer;
  let prisma: PrismaClient;

  before(async () => {
    const runtime = await getTestRuntime();
    prisma = runtime.prisma;
    server = await startTestServer();
  });

  beforeEach(async () => {
    await resetAndSeed();
  });

  after(async () => {
    await server.close();
    await disconnectTestDb();
  });

  async function createBooking(overrides: {
    roomId: number;
    checkIn: string;
    checkOut: string;
    guestName?: string;
    phone?: string | null;
    email?: string | null;
    guestCount?: number;
    notes?: string | null;
  }): Promise<TestResponse> {
    return server.call("POST", "/api/reservations", {
      roomId: overrides.roomId,
      guestName: overrides.guestName ?? "Somchai Jaidee",
      phone: overrides.phone === undefined ? "+66812345678" : overrides.phone,
      email: overrides.email === undefined ? null : overrides.email,
      checkIn: overrides.checkIn,
      checkOut: overrides.checkOut,
      guestCount: overrides.guestCount ?? 2,
      notes: overrides.notes === undefined ? null : overrides.notes,
    });
  }

  describe("1. PostgreSQL Schema & Exclusion Constraint Presence", () => {
    it("installs btree_gist extension in the active test database", async () => {
      const extensions = await prisma.$queryRaw<Array<{ extname: string }>>`
        SELECT extname
        FROM pg_extension
        WHERE extname = 'btree_gist'
      `;

      assert.equal(extensions.length, 1);
      assert.equal(extensions[0]?.extname, "btree_gist");
    });

    it("defines the reservations EXCLUDE constraint with daterange and status <> 'CANCELLED' predicate", async () => {
      const exclusions = await prisma.$queryRaw<
        Array<{ name: string; definition: string }>
      >`
        SELECT con.conname AS name, pg_get_constraintdef(con.oid) AS definition
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        WHERE rel.relname = 'reservations'
          AND pg_table_is_visible(rel.oid)
          AND con.contype = 'x'
      `;

      assert.ok(
        exclusions.length >= 1,
        "Expected at least one EXCLUDE constraint (contype = 'x') on reservations",
      );

      const overlapConstraint = exclusions.find((row) =>
        /daterange/i.test(row.definition),
      );
      assert.ok(
        overlapConstraint,
        `Expected an EXCLUDE constraint using daterange, got: ${JSON.stringify(exclusions)}`,
      );
      assert.match(overlapConstraint.definition, /EXCLUDE\s+USING\s+gist/i);
      assert.match(overlapConstraint.definition, /room_id\s+WITH\s+=/i);
      assert.match(
        overlapConstraint.definition,
        /daterange\s*\(\s*check_in\s*,\s*check_out/i,
      );
      assert.match(overlapConstraint.definition, /WITH\s+&&/i);
      assert.match(
        overlapConstraint.definition,
        /WHERE\b[\s\S]*status[\s\S]*<>\s*'CANCELLED'/i,
      );
    });

    it("defines DB CHECK constraints on reservations for date range and total amount", async () => {
      const checks = await prisma.$queryRaw<
        Array<{ name: string; definition: string }>
      >`
        SELECT con.conname AS name, pg_get_constraintdef(con.oid) AS definition
        FROM pg_constraint con
        JOIN pg_class rel ON rel.oid = con.conrelid
        WHERE rel.relname = 'reservations'
          AND pg_table_is_visible(rel.oid)
          AND con.contype = 'c'
      `;

      assert.ok(
        checks.length >= 2,
        `Expected CHECK constraints on reservations, got: ${JSON.stringify(checks)}`,
      );

      const dateRangeCheck = checks.find((row) =>
        /check_out\s*>\s*check_in/i.test(row.definition),
      );
      assert.ok(
        dateRangeCheck,
        `Expected CHECK constraint verifying check_out > check_in, got: ${JSON.stringify(checks)}`,
      );

      const totalAmountCheck = checks.find((row) =>
        /total_amount/i.test(row.definition),
      );
      assert.ok(
        totalAmountCheck,
        `Expected CHECK constraint on total_amount, got: ${JSON.stringify(checks)}`,
      );
    });

    it("enforces exclusion guard directly at the PostgreSQL layer while allowing overlapping CANCELLED rows", async () => {
      const room205 = await prisma.room.findUniqueOrThrow({
        where: { roomNumber: "205" },
      });
      const guest = await prisma.guest.create({
        data: {
          fullName: "Direct DB Guard Guest",
          phone: "+66891112222",
        },
      });

      const first = await prisma.reservation.create({
        data: {
          reservationCode: "RSV-DBTEST-001",
          roomId: room205.id,
          guestId: guest.id,
          guestNameSnapshot: guest.fullName,
          phoneSnapshot: guest.phone,
          checkIn: new Date("2026-12-24T00:00:00.000Z"),
          checkOut: new Date("2026-12-27T00:00:00.000Z"),
          guestCount: 2,
          nightlyRate: "1800.00",
          totalAmount: "5400.00",
          status: "CONFIRMED",
          source: "MANUAL",
        },
      });
      assert.equal(first.status, "CONFIRMED");

      await assert.rejects(
        () =>
          prisma.reservation.create({
            data: {
              reservationCode: "RSV-DBTEST-002",
              roomId: room205.id,
              guestId: guest.id,
              guestNameSnapshot: guest.fullName,
              phoneSnapshot: guest.phone,
              checkIn: new Date("2026-12-25T00:00:00.000Z"),
              checkOut: new Date("2026-12-28T00:00:00.000Z"),
              guestCount: 2,
              nightlyRate: "1800.00",
              totalAmount: "5400.00",
              status: "CONFIRMED",
              source: "MANUAL",
            },
          }),
        (error: unknown) => {
          assert.ok(
            isPgExclusionViolation(error),
            `Expected PostgreSQL SQLSTATE 23P01 / exclusion violation, got: ${String(error)}`,
          );
          return true;
        },
      );

      const cancelledSameDates = await prisma.reservation.create({
        data: {
          reservationCode: "RSV-DBTEST-003",
          roomId: room205.id,
          guestId: guest.id,
          guestNameSnapshot: guest.fullName,
          phoneSnapshot: guest.phone,
          checkIn: new Date("2026-12-24T00:00:00.000Z"),
          checkOut: new Date("2026-12-27T00:00:00.000Z"),
          guestCount: 2,
          nightlyRate: "1800.00",
          totalAmount: "5400.00",
          status: "CANCELLED",
          source: "MANUAL",
        },
      });
      assert.equal(cancelledSameDates.status, "CANCELLED");
    });
  });

  describe("2. Overlap Semantics & Same-Day Turnover (Story 1)", () => {
    it("rejects exact, partial-end, partial-start, enclosing, and enclosed overlaps on room 205 with 409 RESERVATION_CONFLICT", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const base = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestName: "Base Guest",
      });
      assert.equal(base.status, 201);

      const overlappingRanges: Array<{
        label: string;
        checkIn: string;
        checkOut: string;
      }> = [
        { label: "exact overlap", checkIn: "2026-12-24", checkOut: "2026-12-27" },
        { label: "partial overlap end", checkIn: "2026-12-26", checkOut: "2026-12-28" },
        { label: "partial overlap start", checkIn: "2026-12-22", checkOut: "2026-12-25" },
        { label: "enclosing", checkIn: "2026-12-23", checkOut: "2026-12-28" },
        { label: "enclosed", checkIn: "2026-12-25", checkOut: "2026-12-26" },
      ];

      for (const scenario of overlappingRanges) {
        const res = await createBooking({
          roomId: room205.id,
          checkIn: scenario.checkIn,
          checkOut: scenario.checkOut,
          guestName: `Conflict Guest (${scenario.label})`,
        });
        assertErrorResponse(res, 409, "RESERVATION_CONFLICT");
      }

      const count = await prisma.reservation.count({
        where: { roomId: room205.id },
      });
      assert.equal(count, 1);
    });

    it("accepts same-day turnover before and after an existing stay on room 205", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const base = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestName: "Middle Stay",
      });
      assert.equal(base.status, 201);

      const afterTurnover = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-27",
        checkOut: "2026-12-30",
        guestName: "Next Stay",
      });
      assert.equal(afterTurnover.status, 201);
      assert.equal(afterTurnover.body.data.checkIn, "2026-12-27");
      assert.equal(afterTurnover.body.data.checkOut, "2026-12-30");

      const beforeTurnover = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-21",
        checkOut: "2026-12-24",
        guestName: "Previous Stay",
      });
      assert.equal(beforeTurnover.status, 201);
      assert.equal(beforeTurnover.body.data.checkIn, "2026-12-21");
      assert.equal(beforeTurnover.body.data.checkOut, "2026-12-24");

      const count = await prisma.reservation.count({
        where: { roomId: room205.id },
      });
      assert.equal(count, 3);
    });

    it("allows booking a different room (206) for the exact same dates as room 205", async () => {
      const room205 = await findRoomByNumber(server.call, "205");
      const room206 = await findRoomByNumber(server.call, "206");

      const res205 = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestName: "Guest 205",
      });
      assert.equal(res205.status, 201);

      const res206 = await createBooking({
        roomId: room206.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestName: "Guest 206",
      });
      assert.equal(res206.status, 201);
      assert.equal(res206.body.data.room.roomNumber, "206");
    });

    it("releases inventory after cancellation so room 205 appears available and can be rebooked on the same dates", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const created = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestName: "Original Guest",
      });
      assert.equal(created.status, 201);
      const reservationId: number = created.body.data.id;

      const beforeCancelAvail = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2026-12-24&checkOut=2026-12-27",
      );
      assert.equal(beforeCancelAvail.status, 200);
      assert.ok(
        !(beforeCancelAvail.body.data as AvailableRoomItem[]).some(
          (room) => room.roomNumber === "205",
        ),
        "Room 205 should be excluded while CONFIRMED booking exists",
      );

      const cancelRes = await server.call(
        "PATCH",
        `/api/reservations/${reservationId}/status`,
        { status: "CANCELLED" },
      );
      assert.equal(cancelRes.status, 200);
      assert.equal(cancelRes.body.data.status, "CANCELLED");

      const afterCancelAvail = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2026-12-24&checkOut=2026-12-27",
      );
      assert.equal(afterCancelAvail.status, 200);
      assert.ok(
        (afterCancelAvail.body.data as AvailableRoomItem[]).some(
          (room) => room.roomNumber === "205",
        ),
        "Room 205 should be included in available rooms after cancellation",
      );

      const rebooked = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestName: "Replacement Guest",
      });
      assert.equal(rebooked.status, 201);
      assert.equal(rebooked.body.data.status, "CONFIRMED");
      assert.equal(rebooked.body.data.room.roomNumber, "205");
    });
  });

  describe("3. Availability Search (GET /api/rooms/available)", () => {
    it("rejects missing checkIn/checkOut with 400 VALIDATION_ERROR and checkOut <= checkIn with 400 INVALID_DATE_RANGE", async () => {
      const missingBoth = await server.call("GET", "/api/rooms/available");
      assertErrorResponse(missingBoth, 400, "VALIDATION_ERROR");

      const missingCheckOut = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2026-12-24",
      );
      assertErrorResponse(missingCheckOut, 400, "VALIDATION_ERROR");

      const missingCheckIn = await server.call(
        "GET",
        "/api/rooms/available?checkOut=2026-12-27",
      );
      assertErrorResponse(missingCheckIn, 400, "VALIDATION_ERROR");

      const equalDates = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2026-12-24&checkOut=2026-12-24",
      );
      assertErrorResponse(equalDates, 400, "INVALID_DATE_RANGE");

      const reversedDates = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2026-12-27&checkOut=2026-12-24",
      );
      assertErrorResponse(reversedDates, 400, "INVALID_DATE_RANGE");
    });

    it("excludes booked rooms on overlapping ranges and includes them on adjacent same-day turnover ranges", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const booking = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
      });
      assert.equal(booking.status, 201);

      const overlapping = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2026-12-26&checkOut=2026-12-28",
      );
      assert.equal(overlapping.status, 200);
      const overlappingNumbers = (overlapping.body.data as AvailableRoomItem[]).map(
        (r) => r.roomNumber,
      );
      assert.ok(!overlappingNumbers.includes("205"));
      assert.ok(overlappingNumbers.includes("206"));

      const adjacentAfter = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2026-12-27&checkOut=2026-12-30",
      );
      assert.equal(adjacentAfter.status, 200);
      assert.ok(
        (adjacentAfter.body.data as AvailableRoomItem[]).some(
          (r) => r.roomNumber === "205",
        ),
      );

      const adjacentBefore = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2026-12-21&checkOut=2026-12-24",
      );
      assert.equal(adjacentBefore.status, 200);
      assert.ok(
        (adjacentBefore.body.data as AvailableRoomItem[]).some(
          (r) => r.roomNumber === "205",
        ),
      );
    });

    it("excludes OUT_OF_SERVICE and inactive rooms", async () => {
      const room201 = await findRoomByNumber(server.call, "201");
      const room202 = await findRoomByNumber(server.call, "202");

      const oosPatch = await server.call("PATCH", `/api/rooms/${room201.id}`, {
        operationalStatus: "OUT_OF_SERVICE",
      });
      assert.equal(oosPatch.status, 200);

      const inactivePatch = await server.call(
        "PATCH",
        `/api/rooms/${room202.id}`,
        { isActive: false },
      );
      assert.equal(inactivePatch.status, 200);

      const avail = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2027-01-10&checkOut=2027-01-12",
      );
      assert.equal(avail.status, 200);

      const numbers = (avail.body.data as AvailableRoomItem[]).map(
        (r) => r.roomNumber,
      );
      assert.ok(!numbers.includes("201"), "OUT_OF_SERVICE room 201 must be excluded");
      assert.ok(!numbers.includes("202"), "Inactive room 202 must be excluded");
      assert.ok(numbers.includes("203"), "Active operational room 203 should be included");
      assert.equal(numbers.length, 28);
    });

    it("does NOT exclude a room solely because it is currently DIRTY for a future stay", async () => {
      const room204 = await findRoomByNumber(server.call, "204");

      const dirtyRes = await server.call(
        "PATCH",
        `/api/rooms/${room204.id}/housekeeping`,
        { status: "DIRTY" },
      );
      assert.equal(dirtyRes.status, 200);
      assert.equal(dirtyRes.body.data.housekeepingStatus, "DIRTY");

      const avail = await server.call(
        "GET",
        "/api/rooms/available?checkIn=2027-02-01&checkOut=2027-02-03",
      );
      assert.equal(avail.status, 200);

      const found = (avail.body.data as AvailableRoomItem[]).find(
        (r) => r.roomNumber === "204",
      );
      assert.ok(found, "DIRTY room 204 must remain available for a future stay");
      assert.equal(found.housekeepingStatus, "DIRTY");
    });
  });

  describe("4. Edit Self-Exclusion & Conflict (PATCH /api/reservations/:id)", () => {
    it("allows shifting dates of an existing reservation without conflicting with itself and recalculates nights and totalAmount", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const created = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestName: "Self Edit Guest",
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.data.nights, 3);
      assert.equal(created.body.data.totalAmount, "5400.00");

      const reservationId: number = created.body.data.id;

      const shifted = await server.call(
        "PATCH",
        `/api/reservations/${reservationId}`,
        { checkIn: "2026-12-25", checkOut: "2026-12-28" },
      );
      assert.equal(shifted.status, 200);
      assert.equal(shifted.body.data.checkIn, "2026-12-25");
      assert.equal(shifted.body.data.checkOut, "2026-12-28");
      assert.equal(shifted.body.data.nights, 3);
      assert.equal(shifted.body.data.totalAmount, "5400.00");

      const extended = await server.call(
        "PATCH",
        `/api/reservations/${reservationId}`,
        { checkIn: "2026-12-25", checkOut: "2026-12-29" },
      );
      assert.equal(extended.status, 200);
      assert.equal(extended.body.data.checkIn, "2026-12-25");
      assert.equal(extended.body.data.checkOut, "2026-12-29");
      assert.equal(extended.body.data.nights, 4);
      assert.equal(extended.body.data.totalAmount, "7200.00");
    });

    it("returns 409 RESERVATION_CONFLICT and leaves original dates intact when editing overlaps another reservation on the same room", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const first = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestName: "First Guest",
      });
      assert.equal(first.status, 201);

      const second = await createBooking({
        roomId: room205.id,
        checkIn: "2026-12-27",
        checkOut: "2026-12-30",
        guestName: "Second Guest",
      });
      assert.equal(second.status, 201);
      const secondId: number = second.body.data.id;

      const conflictPatch = await server.call(
        "PATCH",
        `/api/reservations/${secondId}`,
        { checkIn: "2026-12-26", checkOut: "2026-12-30" },
      );
      assertErrorResponse(conflictPatch, 409, "RESERVATION_CONFLICT");

      const fetched = await server.call(
        "GET",
        `/api/reservations/${secondId}`,
      );
      assert.equal(fetched.status, 200);
      assert.equal(fetched.body.data.checkIn, "2026-12-27");
      assert.equal(fetched.body.data.checkOut, "2026-12-30");
      assert.equal(fetched.body.data.nights, 3);
      assert.equal(fetched.body.data.totalAmount, "5400.00");
    });
  });

  describe("5. Real Concurrent Requests against PostgreSQL", () => {
    it("allows exactly 1 of 2 concurrent POST /api/reservations on room 301 for identical dates and rejects the other with 409 RESERVATION_CONFLICT", async () => {
      const room301 = await findRoomByNumber(server.call, "301");

      const responses = await Promise.all([
        createBooking({
          roomId: room301.id,
          checkIn: "2027-04-01",
          checkOut: "2027-04-03",
          guestName: "Race Guest A",
          phone: "+66810000001",
        }),
        createBooking({
          roomId: room301.id,
          checkIn: "2027-04-01",
          checkOut: "2027-04-03",
          guestName: "Race Guest B",
          phone: "+66810000002",
        }),
      ]);

      const created = responses.filter((res) => res.status === 201);
      const conflicted = responses.filter((res) => res.status === 409);

      assert.equal(
        created.length,
        1,
        `Expected exactly 1 HTTP 201 response, got statuses: ${JSON.stringify(responses.map((r) => ({ status: r.status, body: r.body })))}`,
      );
      assert.equal(
        conflicted.length,
        1,
        `Expected exactly 1 HTTP 409 response, got statuses: ${JSON.stringify(responses.map((r) => ({ status: r.status, body: r.body })))}`,
      );
      assertErrorResponse(conflicted[0], 409, "RESERVATION_CONFLICT");

      const dbCount = await prisma.reservation.count({
        where: { roomId: room301.id },
      });
      assert.equal(dbCount, 1);
    });

    it("allows exactly 1 of 5 concurrent POST /api/reservations on room 302 for mutually overlapping ranges and rejects 4 with 409 RESERVATION_CONFLICT", async () => {
      const room302 = await findRoomByNumber(server.call, "302");

      // All 5 ranges include the night 2027-05-02 -> 2027-05-03 so every pair overlaps.
      const overlappingPayloads = [
        { checkIn: "2027-05-01", checkOut: "2027-05-04", guestName: "Burst Guest 1", phone: "+66820000001" },
        { checkIn: "2027-05-02", checkOut: "2027-05-05", guestName: "Burst Guest 2", phone: "+66820000002" },
        { checkIn: "2027-04-30", checkOut: "2027-05-03", guestName: "Burst Guest 3", phone: "+66820000003" },
        { checkIn: "2027-05-01", checkOut: "2027-05-05", guestName: "Burst Guest 4", phone: "+66820000004" },
        { checkIn: "2027-05-02", checkOut: "2027-05-04", guestName: "Burst Guest 5", phone: "+66820000005" },
      ];

      const responses = await Promise.all(
        overlappingPayloads.map((payload) =>
          createBooking({
            roomId: room302.id,
            ...payload,
          }),
        ),
      );

      const created = responses.filter((res) => res.status === 201);
      const conflicted = responses.filter((res) => res.status === 409);

      assert.equal(
        created.length,
        1,
        `Expected exactly 1 HTTP 201 response, got: ${JSON.stringify(responses.map((r) => ({ status: r.status, body: r.body })))}`,
      );
      assert.equal(
        conflicted.length,
        4,
        `Expected exactly 4 HTTP 409 responses, got: ${JSON.stringify(responses.map((r) => ({ status: r.status, body: r.body })))}`,
      );
      for (const res of conflicted) {
        assertErrorResponse(res, 409, "RESERVATION_CONFLICT");
      }

      const dbCount = await prisma.reservation.count({
        where: { roomId: room302.id },
      });
      assert.equal(dbCount, 1);
    });
  });
});
