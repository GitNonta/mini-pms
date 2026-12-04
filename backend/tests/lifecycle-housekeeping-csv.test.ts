import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  disconnectTestDb,
  findRoomByNumber,
  getTestRuntime,
  resetAndSeed,
  startTestServer,
  type TestResponse,
  type TestServer,
} from "./helpers/test-env";

interface CreateReservationOverrides {
  roomId: number;
  guestName?: string;
  phone?: string | null;
  email?: string | null;
  checkIn?: string;
  checkOut?: string;
  guestCount?: number;
  notes?: string | null;
}

function assertErrorShape(
  res: TestResponse,
  expectedStatus: number,
  expectedCode: string,
): void {
  assert.equal(
    res.status,
    expectedStatus,
    `Expected HTTP ${expectedStatus} (${expectedCode}), got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  assert.equal(res.body?.error?.code, expectedCode);
  assert.equal(typeof res.body?.error?.message, "string");
  assert.ok(res.body.error.message.length > 0);
  assert.equal(typeof res.body?.requestId, "string");
  assert.ok(res.body.requestId.length > 0);
}

async function createReservation(
  server: TestServer,
  overrides: CreateReservationOverrides,
) {
  const res = await server.call("POST", "/api/reservations", {
    roomId: overrides.roomId,
    guestName: overrides.guestName ?? "Test Guest",
    phone: overrides.phone !== undefined ? overrides.phone : "081-234-5678",
    email: overrides.email !== undefined ? overrides.email : null,
    checkIn: overrides.checkIn ?? "2026-12-27",
    checkOut: overrides.checkOut ?? "2026-12-29",
    guestCount: overrides.guestCount ?? 2,
    notes: overrides.notes !== undefined ? overrides.notes : null,
  });
  assert.equal(
    res.status,
    201,
    `Expected 201 when creating reservation, got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  return res.body.data;
}

function buildCsvFormData(
  content: string | Uint8Array,
  fileName: string,
  mimeType = "text/csv",
): FormData {
  const form = new FormData();
  const blobPart = typeof content === "string" ? content : new Uint8Array(content);
  const blob = new Blob([blobPart], { type: mimeType });
  form.append("file", blob, fileName);
  return form;
}

describe("Lifecycle, Front Desk Filters, Housekeeping, and CSV Import", () => {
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

  describe("1. Front Desk Today & List Filters (Story 5 & §4.6)", () => {
    it("filters arrivals by checkInOn and status=CONFIRMED, ordered by roomNumber", async () => {
      const room205 = await findRoomByNumber(server.call, "205");
      const room206 = await findRoomByNumber(server.call, "206");
      const room207 = await findRoomByNumber(server.call, "207");

      // Create room 206 first to verify ordering is by roomNumber ascending, not insertion order.
      await createReservation(server, {
        roomId: room206.id,
        guestName: "Guest Dirty Room",
        checkIn: "2026-12-27",
        checkOut: "2026-12-29",
      });
      const markDirty = await server.call(
        "PATCH",
        `/api/rooms/${room206.id}/housekeeping`,
        { status: "DIRTY" },
      );
      assert.equal(markDirty.status, 200);

      await createReservation(server, {
        roomId: room205.id,
        guestName: "Guest Clean Room",
        checkIn: "2026-12-27",
        checkOut: "2026-12-29",
      });

      // Different checkIn date: must not appear in checkInOn=2026-12-27 results.
      await createReservation(server, {
        roomId: room207.id,
        guestName: "Guest Next Day",
        checkIn: "2026-12-28",
        checkOut: "2026-12-30",
      });

      const res = await server.call(
        "GET",
        "/api/reservations?checkInOn=2026-12-27&status=CONFIRMED",
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.data.length, 2);
      assert.deepEqual(
        res.body.data.map((r: { room: { roomNumber: string } }) => r.room.roomNumber),
        ["205", "206"],
      );
      for (const item of res.body.data) {
        assert.equal(item.checkIn, "2026-12-27");
        assert.equal(item.status, "CONFIRMED");
      }
      assert.deepEqual(res.body.meta, {
        page: 1,
        pageSize: 50,
        totalItems: 2,
        totalPages: 1,
      });
    });

    it("filters departures by checkOutOn and status=CHECKED_IN", async () => {
      const room101 = await findRoomByNumber(server.call, "101");
      const room102 = await findRoomByNumber(server.call, "102");
      const room103 = await findRoomByNumber(server.call, "103");

      const departing = await createReservation(server, {
        roomId: room101.id,
        guestName: "Departing Guest",
        checkIn: "2026-12-27",
        checkOut: "2026-12-29",
      });
      const checkIn1 = await server.call(
        "PATCH",
        `/api/reservations/${departing.id}/status`,
        { status: "CHECKED_IN" },
      );
      assert.equal(checkIn1.status, 200);

      // Same checkOut date but still CONFIRMED: must be excluded.
      await createReservation(server, {
        roomId: room102.id,
        guestName: "Still Confirmed Guest",
        checkIn: "2026-12-27",
        checkOut: "2026-12-29",
      });

      // Checked in but departs on a different date: must be excluded.
      const stayingLater = await createReservation(server, {
        roomId: room103.id,
        guestName: "Staying Longer Guest",
        checkIn: "2026-12-27",
        checkOut: "2026-12-30",
      });
      const checkIn3 = await server.call(
        "PATCH",
        `/api/reservations/${stayingLater.id}/status`,
        { status: "CHECKED_IN" },
      );
      assert.equal(checkIn3.status, 200);

      const res = await server.call(
        "GET",
        "/api/reservations?checkOutOn=2026-12-29&status=CHECKED_IN",
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.data.length, 1);
      assert.equal(res.body.data[0].id, departing.id);
      assert.equal(res.body.data[0].room.roomNumber, "101");
      assert.equal(res.body.data[0].checkOut, "2026-12-29");
      assert.equal(res.body.data[0].status, "CHECKED_IN");
    });

    it("rejects partial from/to range query with 400 VALIDATION_ERROR", async () => {
      const missingTo = await server.call(
        "GET",
        "/api/reservations?from=2026-12-24",
      );
      assertErrorShape(missingTo, 400, "VALIDATION_ERROR");

      const missingFrom = await server.call(
        "GET",
        "/api/reservations?to=2026-12-27",
      );
      assertErrorShape(missingFrom, 400, "VALIDATION_ERROR");
    });

    it("returns accurate pagination metadata for page=1&pageSize=2", async () => {
      const roomNumbers = ["101", "102", "103", "104", "105"];
      for (let i = 0; i < roomNumbers.length; i++) {
        const room = await findRoomByNumber(server.call, roomNumbers[i]);
        await createReservation(server, {
          roomId: room.id,
          guestName: `Guest ${i + 1}`,
          checkIn: "2026-12-24",
          checkOut: "2026-12-26",
        });
      }

      const page1 = await server.call(
        "GET",
        "/api/reservations?page=1&pageSize=2",
      );
      assert.equal(page1.status, 200);
      assert.equal(page1.body.data.length, 2);
      assert.deepEqual(
        page1.body.data.map((r: { room: { roomNumber: string } }) => r.room.roomNumber),
        ["101", "102"],
      );
      assert.deepEqual(page1.body.meta, {
        page: 1,
        pageSize: 2,
        totalItems: 5,
        totalPages: 3,
      });

      const page3 = await server.call(
        "GET",
        "/api/reservations?page=3&pageSize=2",
      );
      assert.equal(page3.status, 200);
      assert.equal(page3.body.data.length, 1);
      assert.equal(page3.body.data[0].room.roomNumber, "105");
      assert.deepEqual(page3.body.meta, {
        page: 3,
        pageSize: 2,
        totalItems: 5,
        totalPages: 3,
      });
    });
  });

  describe("2. Reservation Status Lifecycle & Check-in Readiness (Story 3 & Story 5)", () => {
    it("allows CONFIRMED -> CHECKED_IN on an ACTIVE + CLEAN room and sets checkinAt", async () => {
      const room205 = await findRoomByNumber(server.call, "205");
      const reservation = await createReservation(server, {
        roomId: room205.id,
      });

      const res = await server.call(
        "PATCH",
        `/api/reservations/${reservation.id}/status`,
        { status: "CHECKED_IN" },
      );
      assert.equal(res.status, 200);
      assert.equal(res.body.data.status, "CHECKED_IN");
      assert.equal(typeof res.body.data.checkinAt, "string");
      assert.ok(!Number.isNaN(Date.parse(res.body.data.checkinAt)));
      assert.equal(res.body.data.checkoutAt, null);
    });

    it("rejects CONFIRMED -> CHECKED_IN on a DIRTY room with 409 ROOM_NOT_READY and leaves reservation CONFIRMED", async () => {
      const room206 = await findRoomByNumber(server.call, "206");
      const reservation = await createReservation(server, {
        roomId: room206.id,
      });

      const dirtyRes = await server.call(
        "PATCH",
        `/api/rooms/${room206.id}/housekeeping`,
        { status: "DIRTY" },
      );
      assert.equal(dirtyRes.status, 200);

      const res = await server.call(
        "PATCH",
        `/api/reservations/${reservation.id}/status`,
        { status: "CHECKED_IN" },
      );
      assertErrorShape(res, 409, "ROOM_NOT_READY");
      assert.equal(res.body.error.details?.roomNumber, "206");
      assert.equal(res.body.error.details?.housekeepingStatus, "DIRTY");

      const current = await server.call("GET", `/api/reservations/${reservation.id}`);
      assert.equal(current.status, 200);
      assert.equal(current.body.data.status, "CONFIRMED");
      assert.equal(current.body.data.checkinAt, null);
    });

    it("rejects CONFIRMED -> CHECKED_IN on a CLEANING room with 409 ROOM_NOT_READY", async () => {
      const room206 = await findRoomByNumber(server.call, "206");
      const reservation = await createReservation(server, {
        roomId: room206.id,
      });

      await server.call("PATCH", `/api/rooms/${room206.id}/housekeeping`, {
        status: "DIRTY",
      });
      const cleaningRes = await server.call(
        "PATCH",
        `/api/rooms/${room206.id}/housekeeping`,
        { status: "CLEANING" },
      );
      assert.equal(cleaningRes.status, 200);

      const res = await server.call(
        "PATCH",
        `/api/reservations/${reservation.id}/status`,
        { status: "CHECKED_IN" },
      );
      assertErrorShape(res, 409, "ROOM_NOT_READY");
      assert.equal(res.body.error.details?.roomNumber, "206");
      assert.equal(res.body.error.details?.housekeepingStatus, "CLEANING");

      const current = await server.call("GET", `/api/reservations/${reservation.id}`);
      assert.equal(current.status, 200);
      assert.equal(current.body.data.status, "CONFIRMED");
    });

    it("rejects CONFIRMED -> CHECKED_IN on an OUT_OF_SERVICE room with 409 ROOM_NOT_READY", async () => {
      const room206 = await findRoomByNumber(server.call, "206");
      const reservation = await createReservation(server, {
        roomId: room206.id,
      });

      const oosRes = await server.call("PATCH", `/api/rooms/${room206.id}`, {
        operationalStatus: "OUT_OF_SERVICE",
      });
      assert.equal(oosRes.status, 200);

      const res = await server.call(
        "PATCH",
        `/api/reservations/${reservation.id}/status`,
        { status: "CHECKED_IN" },
      );
      assertErrorShape(res, 409, "ROOM_NOT_READY");
      assert.equal(res.body.error.details?.roomNumber, "206");

      const current = await server.call("GET", `/api/reservations/${reservation.id}`);
      assert.equal(current.status, 200);
      assert.equal(current.body.data.status, "CONFIRMED");
    });

    it("rejects CONFIRMED -> CHECKED_IN on an inactive (isActive=false) room even if ACTIVE and CLEAN", async () => {
      const room206 = await findRoomByNumber(server.call, "206");
      const reservation = await createReservation(server, {
        roomId: room206.id,
      });

      const deactivateRes = await server.call("PATCH", `/api/rooms/${room206.id}`, {
        isActive: false,
      });
      assert.equal(deactivateRes.status, 200);
      assert.equal(deactivateRes.body.data.isActive, false);
      assert.equal(deactivateRes.body.data.operationalStatus, "ACTIVE");
      assert.equal(deactivateRes.body.data.housekeepingStatus, "CLEAN");

      const res = await server.call(
        "PATCH",
        `/api/reservations/${reservation.id}/status`,
        { status: "CHECKED_IN" },
      );
      assertErrorShape(res, 409, "ROOM_NOT_READY");

      const current = await server.call("GET", `/api/reservations/${reservation.id}`);
      assert.equal(current.status, 200);
      assert.equal(current.body.data.status, "CONFIRMED");
    });

    it("rejects invalid, skipped, terminal, and repeated status transitions with 409 INVALID_STATUS_TRANSITION", async () => {
      const room101 = await findRoomByNumber(server.call, "101");
      const room102 = await findRoomByNumber(server.call, "102");
      const room103 = await findRoomByNumber(server.call, "103");
      const room104 = await findRoomByNumber(server.call, "104");

      // CONFIRMED -> CHECKED_OUT (skip) & CONFIRMED -> CONFIRMED (repeat)
      const confirmed = await createReservation(server, { roomId: room101.id });
      assertErrorShape(
        await server.call("PATCH", `/api/reservations/${confirmed.id}/status`, {
          status: "CHECKED_OUT",
        }),
        409,
        "INVALID_STATUS_TRANSITION",
      );
      assertErrorShape(
        await server.call("PATCH", `/api/reservations/${confirmed.id}/status`, {
          status: "CONFIRMED",
        }),
        409,
        "INVALID_STATUS_TRANSITION",
      );

      // CHECKED_IN -> CANCELLED, CONFIRMED, CHECKED_IN
      const checkedIn = await createReservation(server, { roomId: room102.id });
      assert.equal(
        (
          await server.call("PATCH", `/api/reservations/${checkedIn.id}/status`, {
            status: "CHECKED_IN",
          })
        ).status,
        200,
      );
      for (const next of ["CANCELLED", "CONFIRMED", "CHECKED_IN"]) {
        assertErrorShape(
          await server.call("PATCH", `/api/reservations/${checkedIn.id}/status`, {
            status: next,
          }),
          409,
          "INVALID_STATUS_TRANSITION",
        );
      }

      // CHECKED_OUT -> CHECKED_IN, CANCELLED, CONFIRMED, CHECKED_OUT
      const checkedOut = await createReservation(server, { roomId: room103.id });
      assert.equal(
        (
          await server.call("PATCH", `/api/reservations/${checkedOut.id}/status`, {
            status: "CHECKED_IN",
          })
        ).status,
        200,
      );
      assert.equal(
        (
          await server.call("PATCH", `/api/reservations/${checkedOut.id}/status`, {
            status: "CHECKED_OUT",
          })
        ).status,
        200,
      );
      for (const next of ["CHECKED_IN", "CANCELLED", "CONFIRMED", "CHECKED_OUT"]) {
        assertErrorShape(
          await server.call("PATCH", `/api/reservations/${checkedOut.id}/status`, {
            status: next,
          }),
          409,
          "INVALID_STATUS_TRANSITION",
        );
      }

      // CANCELLED -> CONFIRMED, CHECKED_IN, CHECKED_OUT, CANCELLED
      const cancelled = await createReservation(server, { roomId: room104.id });
      assert.equal(
        (
          await server.call("PATCH", `/api/reservations/${cancelled.id}/status`, {
            status: "CANCELLED",
          })
        ).status,
        200,
      );
      for (const next of ["CONFIRMED", "CHECKED_IN", "CHECKED_OUT", "CANCELLED"]) {
        assertErrorShape(
          await server.call("PATCH", `/api/reservations/${cancelled.id}/status`, {
            status: next,
          }),
          409,
          "INVALID_STATUS_TRANSITION",
        );
      }
    });

    it("rejects an unknown reservation status string with 400 VALIDATION_ERROR", async () => {
      const room101 = await findRoomByNumber(server.call, "101");
      const reservation = await createReservation(server, { roomId: room101.id });

      const res = await server.call(
        "PATCH",
        `/api/reservations/${reservation.id}/status`,
        { status: "NO_SHOW" },
      );
      assertErrorShape(res, 400, "VALIDATION_ERROR");
    });
  });

  describe("3. Check-out Atomicity & Housekeeping Board (Story 3 & §4.10–§4.11)", () => {
    it("atomically sets checkoutAt, marks room DIRTY, and logs CLEAN -> DIRTY on check-out", async () => {
      const { prisma } = await getTestRuntime();
      const room205 = await findRoomByNumber(server.call, "205");
      const reservation = await createReservation(server, { roomId: room205.id });

      const checkInRes = await server.call(
        "PATCH",
        `/api/reservations/${reservation.id}/status`,
        { status: "CHECKED_IN" },
      );
      assert.equal(checkInRes.status, 200);

      const checkOutRes = await server.call(
        "PATCH",
        `/api/reservations/${reservation.id}/status`,
        { status: "CHECKED_OUT" },
      );
      assert.equal(checkOutRes.status, 200);
      assert.equal(checkOutRes.body.data.status, "CHECKED_OUT");
      assert.equal(typeof checkOutRes.body.data.checkoutAt, "string");
      assert.ok(!Number.isNaN(Date.parse(checkOutRes.body.data.checkoutAt)));

      // Verify via GET /api/housekeeping/rooms?status=DIRTY
      const hkRes = await server.call("GET", "/api/housekeeping/rooms?status=DIRTY");
      assert.equal(hkRes.status, 200);
      const dirty205 = hkRes.body.data.find(
        (r: { roomNumber: string }) => r.roomNumber === "205",
      );
      assert.ok(dirty205, "Expected room 205 to appear in DIRTY housekeeping board");
      assert.equal(dirty205.housekeepingStatus, "DIRTY");
      assert.equal(typeof dirty205.statusChangedAt, "string");
      assert.ok(!Number.isNaN(Date.parse(dirty205.statusChangedAt)));

      // Verify via direct Prisma query on housekeeping_logs
      const logs = await prisma.housekeepingLog.findMany({
        where: { roomId: room205.id },
        orderBy: { id: "asc" },
      });
      assert.equal(logs.length, 1);
      assert.equal(logs[0].previousStatus, "CLEAN");
      assert.equal(logs[0].newStatus, "DIRTY");
    });

    it("supports valid housekeeping transitions and logs each change", async () => {
      const { prisma } = await getTestRuntime();
      const room101 = await findRoomByNumber(server.call, "101");

      // CLEAN -> DIRTY -> CLEANING -> DIRTY (interrupted) -> CLEANING -> CLEAN
      const transitions: Array<{ from: string; to: string }> = [
        { from: "CLEAN", to: "DIRTY" },
        { from: "DIRTY", to: "CLEANING" },
        { from: "CLEANING", to: "DIRTY" },
        { from: "DIRTY", to: "CLEANING" },
        { from: "CLEANING", to: "CLEAN" },
      ];

      for (const step of transitions) {
        const res = await server.call(
          "PATCH",
          `/api/rooms/${room101.id}/housekeeping`,
          { status: step.to },
        );
        assert.equal(res.status, 200);
        assert.equal(res.body.data.housekeepingStatus, step.to);
      }

      const logs = await prisma.housekeepingLog.findMany({
        where: { roomId: room101.id },
        orderBy: { id: "asc" },
      });
      assert.equal(logs.length, transitions.length);
      assert.deepEqual(
        logs.map((l) => ({ from: l.previousStatus, to: l.newStatus })),
        transitions,
      );
    });

    it("rejects invalid housekeeping transitions and unknown rooms", async () => {
      const { prisma } = await getTestRuntime();
      const room102 = await findRoomByNumber(server.call, "102");

      // Repeating CLEAN -> CLEAN
      assertErrorShape(
        await server.call("PATCH", `/api/rooms/${room102.id}/housekeeping`, {
          status: "CLEAN",
        }),
        409,
        "INVALID_STATUS_TRANSITION",
      );

      // Move to DIRTY, then try skip DIRTY -> CLEAN and repeat DIRTY -> DIRTY
      assert.equal(
        (
          await server.call("PATCH", `/api/rooms/${room102.id}/housekeeping`, {
            status: "DIRTY",
          })
        ).status,
        200,
      );
      assertErrorShape(
        await server.call("PATCH", `/api/rooms/${room102.id}/housekeeping`, {
          status: "CLEAN",
        }),
        409,
        "INVALID_STATUS_TRANSITION",
      );
      assertErrorShape(
        await server.call("PATCH", `/api/rooms/${room102.id}/housekeeping`, {
          status: "DIRTY",
        }),
        409,
        "INVALID_STATUS_TRANSITION",
      );

      // Move to CLEANING, then repeat CLEANING -> CLEANING
      assert.equal(
        (
          await server.call("PATCH", `/api/rooms/${room102.id}/housekeeping`, {
            status: "CLEANING",
          })
        ).status,
        200,
      );
      assertErrorShape(
        await server.call("PATCH", `/api/rooms/${room102.id}/housekeeping`, {
          status: "CLEANING",
        }),
        409,
        "INVALID_STATUS_TRANSITION",
      );

      // Only the 2 accepted transitions should have been logged.
      const logs = await prisma.housekeepingLog.findMany({
        where: { roomId: room102.id },
        orderBy: { id: "asc" },
      });
      assert.equal(logs.length, 2);

      // Unknown room
      assertErrorShape(
        await server.call("PATCH", "/api/rooms/999999/housekeeping", {
          status: "DIRTY",
        }),
        404,
        "ROOM_NOT_FOUND",
      );
    });

    it("rejects invalid housekeeping query status and excludes inactive rooms", async () => {
      assertErrorShape(
        await server.call("GET", "/api/housekeeping/rooms?status=BOGUS"),
        400,
        "VALIDATION_ERROR",
      );

      const room104 = await findRoomByNumber(server.call, "104");
      const deactivateRes = await server.call("PATCH", `/api/rooms/${room104.id}`, {
        isActive: false,
      });
      assert.equal(deactivateRes.status, 200);

      const allHk = await server.call("GET", "/api/housekeeping/rooms");
      assert.equal(allHk.status, 200);
      assert.equal(allHk.body.data.length, 29);
      assert.equal(
        allHk.body.data.some((r: { roomNumber: string }) => r.roomNumber === "104"),
        false,
      );

      const cleanHk = await server.call("GET", "/api/housekeeping/rooms?status=CLEAN");
      assert.equal(cleanHk.status, 200);
      assert.equal(cleanHk.body.data.length, 29);
      assert.equal(
        cleanHk.body.data.some((r: { roomNumber: string }) => r.roomNumber === "104"),
        false,
      );
    });
  });

  describe("4. CSV Import Preview, Commit, Audit & Edge Cases (Story 4 & §4.12)", () => {
    it("previews samples/reservations-template.csv without persisting, commits once, rejects re-commit, and exposes full audit", async () => {
      const { prisma } = await getTestRuntime();
      const csvPath = resolve(__dirname, "../../samples/reservations-template.csv");
      const csvBytes = readFileSync(csvPath);

      // 1. Preview
      const previewRes = await server.postForm(
        "/api/imports/reservations/preview",
        buildCsvFormData(csvBytes, "reservations-template.csv"),
      );
      assert.equal(previewRes.status, 200);
      const preview = previewRes.body.data;
      assert.equal(typeof preview.batchId, "number");
      assert.equal(preview.totalRows, 9);
      assert.equal(preview.validRows, 4);
      assert.equal(preview.invalidRows, 5);
      assert.equal(preview.rows.length, 9);

      const rowByNumber = new Map<
        number,
        { rowNumber: number; result: string; errors: string[] }
      >(
        preview.rows.map(
          (row: { rowNumber: number; result: string; errors: string[] }) => [
            row.rowNumber,
            row,
          ],
        ),
      );

      for (const validRowNum of [2, 3, 4, 8]) {
        const row = rowByNumber.get(validRowNum);
        assert.ok(row, `Missing preview row ${validRowNum}`);
        assert.equal(row.result, "VALID");
        assert.deepEqual(row.errors, []);
      }

      const expectedInvalid: Record<number, string> = {
        5: "ROOM_NOT_FOUND",
        6: "VALIDATION_ERROR",
        7: "INVALID_DATE_RANGE",
        9: "RESERVATION_CONFLICT",
        10: "VALIDATION_ERROR",
      };
      for (const [rowNumStr, expectedError] of Object.entries(expectedInvalid)) {
        const rowNum = Number(rowNumStr);
        const row = rowByNumber.get(rowNum);
        assert.ok(row, `Missing preview row ${rowNum}`);
        assert.equal(row.result, "INVALID");
        assert.ok(
          row.errors.includes(expectedError),
          `Row ${rowNum}: expected error "${expectedError}" in ${JSON.stringify(row.errors)}`,
        );
      }

      // Verify preview did NOT persist any reservations
      assert.equal(await prisma.reservation.count(), 0);

      // 2. Commit
      const commitRes = await server.call(
        "POST",
        `/api/imports/reservations/${preview.batchId}/commit`,
      );
      assert.equal(commitRes.status, 200);
      assert.equal(commitRes.body.data.importedRows, 4);
      assert.equal(commitRes.body.data.failedRows, 0);

      const listRes = await server.call("GET", "/api/reservations");
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.data.length, 4);
      for (const r of listRes.body.data) {
        assert.equal(r.source, "EXCEL_IMPORT");
      }

      // 3. Repeat commit must be rejected idempotently with 409
      const secondCommit = await server.call(
        "POST",
        `/api/imports/reservations/${preview.batchId}/commit`,
      );
      assertErrorShape(secondCommit, 409, "IMPORT_BATCH_ALREADY_COMMITTED");
      assert.equal(await prisma.reservation.count(), 4);

      // 4. Audit endpoint returns all 9 rows: 4 IMPORTED with reservationId, 5 INVALID
      const auditRes = await server.call("GET", `/api/imports/${preview.batchId}`);
      assert.equal(auditRes.status, 200);
      assert.equal(auditRes.body.data.batchId, preview.batchId);
      assert.equal(auditRes.body.data.totalRows, 9);
      assert.equal(auditRes.body.data.importedRows, 4);
      assert.equal(auditRes.body.data.failedRows, 0);
      assert.equal(auditRes.body.data.rows.length, 9);

      const importedAuditRows = auditRes.body.data.rows.filter(
        (r: { result: string }) => r.result === "IMPORTED",
      );
      const invalidAuditRows = auditRes.body.data.rows.filter(
        (r: { result: string }) => r.result === "INVALID",
      );
      assert.equal(importedAuditRows.length, 4);
      assert.equal(invalidAuditRows.length, 5);
      for (const row of importedAuditRows) {
        assert.equal(typeof row.reservationId, "number");
        assert.ok(row.reservationId > 0);
      }
      for (const row of invalidAuditRows) {
        assert.equal(row.reservationId, null);
      }
    });

    it("returns 404 IMPORT_BATCH_NOT_FOUND for unknown batchId on commit and audit", async () => {
      assertErrorShape(
        await server.call("POST", "/api/imports/reservations/999999/commit"),
        404,
        "IMPORT_BATCH_NOT_FOUND",
      );
      assertErrorShape(
        await server.call("GET", "/api/imports/999999"),
        404,
        "IMPORT_BATCH_NOT_FOUND",
      );
    });

    it("isolates late conflicts at commit time so valid rows still import without duplicates", async () => {
      const room101 = await findRoomByNumber(server.call, "101");
      const csv = [
        "roomNumber,guestName,checkIn,checkOut,guestCount,status",
        "101,Late Conflict Guest,2027-10-01,2027-10-03,2,CONFIRMED",
        "102,Isolated Success Guest,2027-10-01,2027-10-03,1,CONFIRMED",
      ].join("\n");

      const previewRes = await server.postForm(
        "/api/imports/reservations/preview",
        buildCsvFormData(csv, "late-conflict.csv"),
      );
      assert.equal(previewRes.status, 200);
      assert.equal(previewRes.body.data.totalRows, 2);
      assert.equal(previewRes.body.data.validRows, 2);
      assert.equal(previewRes.body.data.invalidRows, 0);

      // Create a conflicting reservation on room 101 after preview and before commit.
      await createReservation(server, {
        roomId: room101.id,
        guestName: "Manual Booking Winner",
        checkIn: "2027-10-01",
        checkOut: "2027-10-03",
      });

      const batchId = previewRes.body.data.batchId;
      const commitRes = await server.call(
        "POST",
        `/api/imports/reservations/${batchId}/commit`,
      );
      assert.equal(commitRes.status, 200);
      assert.equal(commitRes.body.data.importedRows, 1);
      assert.equal(commitRes.body.data.failedRows, 1);

      const auditRes = await server.call("GET", `/api/imports/${batchId}`);
      assert.equal(auditRes.status, 200);
      const row2 = auditRes.body.data.rows.find(
        (r: { rowNumber: number }) => r.rowNumber === 2,
      );
      const row3 = auditRes.body.data.rows.find(
        (r: { rowNumber: number }) => r.rowNumber === 3,
      );
      assert.ok(row2);
      assert.ok(row3);
      assert.equal(row2.result, "FAILED");
      assert.ok(row2.errors.includes("RESERVATION_CONFLICT"));
      assert.equal(row2.reservationId, null);

      assert.equal(row3.result, "IMPORTED");
      assert.deepEqual(row3.errors, []);
      assert.equal(typeof row3.reservationId, "number");

      // Verify final reservations: room 101 has only the manual booking, room 102 was imported.
      const listRes = await server.call("GET", "/api/reservations");
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.data.length, 2);

      const r101 = listRes.body.data.filter(
        (r: { room: { roomNumber: string } }) => r.room.roomNumber === "101",
      );
      assert.equal(r101.length, 1);
      assert.equal(r101[0].guestName, "Manual Booking Winner");
      assert.equal(r101[0].source, "MANUAL");

      const r102 = listRes.body.data.filter(
        (r: { room: { roomNumber: string } }) => r.room.roomNumber === "102",
      );
      assert.equal(r102.length, 1);
      assert.equal(r102[0].guestName, "Isolated Success Guest");
      assert.equal(r102[0].source, "EXCEL_IMPORT");
    });

    it("preserves CHECKED_OUT status on CSV import without flipping room to DIRTY or creating housekeeping logs", async () => {
      const { prisma } = await getTestRuntime();
      const room105 = await findRoomByNumber(server.call, "105");
      assert.equal(room105.housekeepingStatus, "CLEAN");

      const csv = [
        "roomNumber,guestName,checkIn,checkOut,guestCount,status",
        "105,Historical Guest,2026-01-10,2026-01-12,2,CHECKED_OUT",
      ].join("\n");

      const previewRes = await server.postForm(
        "/api/imports/reservations/preview",
        buildCsvFormData(csv, "historical.csv"),
      );
      assert.equal(previewRes.status, 200);
      assert.equal(previewRes.body.data.validRows, 1);

      const commitRes = await server.call(
        "POST",
        `/api/imports/reservations/${previewRes.body.data.batchId}/commit`,
      );
      assert.equal(commitRes.status, 200);
      assert.equal(commitRes.body.data.importedRows, 1);
      assert.equal(commitRes.body.data.failedRows, 0);

      const listRes = await server.call("GET", "/api/reservations");
      assert.equal(listRes.status, 200);
      assert.equal(listRes.body.data.length, 1);
      assert.equal(listRes.body.data[0].status, "CHECKED_OUT");
      assert.equal(listRes.body.data[0].source, "EXCEL_IMPORT");

      const room105After = await findRoomByNumber(server.call, "105");
      assert.equal(room105After.housekeepingStatus, "CLEAN");

      const hkLogs = await prisma.housekeepingLog.findMany({
        where: { roomId: room105.id },
      });
      assert.equal(hkLogs.length, 0);
    });

    it("validates CSV file extension, required headers, non-empty rows, and 2 MB file size limit", async () => {
      // Non-CSV extension (.txt) -> 415 UNSUPPORTED_FILE_TYPE
      const wrongExt = await server.postForm(
        "/api/imports/reservations/preview",
        buildCsvFormData(
          "roomNumber,guestName,checkIn,checkOut\n101,Guest,2027-01-01,2027-01-02\n",
          "reservations.txt",
          "text/plain",
        ),
      );
      assertErrorShape(wrongExt, 415, "UNSUPPORTED_FILE_TYPE");

      // Missing required column (no checkOut) -> 400 VALIDATION_ERROR
      const missingCol = await server.postForm(
        "/api/imports/reservations/preview",
        buildCsvFormData(
          "roomNumber,guestName,checkIn\n101,Guest,2027-01-01\n",
          "missing-checkout.csv",
        ),
      );
      assertErrorShape(missingCol, 400, "VALIDATION_ERROR");

      // Header-only CSV (no data rows) -> 400 VALIDATION_ERROR
      const headerOnly = await server.postForm(
        "/api/imports/reservations/preview",
        buildCsvFormData(
          "roomNumber,guestName,checkIn,checkOut\n",
          "header-only.csv",
        ),
      );
      assertErrorShape(headerOnly, 400, "VALIDATION_ERROR");

      // > 2 MB CSV -> 413 FILE_TOO_LARGE
      const header = "roomNumber,guestName,checkIn,checkOut,notes\n";
      const targetBytes = 2 * 1024 * 1024 + 1024;
      const paddingRow = `101,Oversized Guest,2027-01-01,2027-01-02,${"x".repeat(1000)}\n`;
      const repeatCount = Math.ceil((targetBytes - header.length) / paddingRow.length);
      const oversizedCsv = header + paddingRow.repeat(repeatCount);
      assert.ok(Buffer.byteLength(oversizedCsv, "utf8") > 2 * 1024 * 1024);

      const tooLarge = await server.postForm(
        "/api/imports/reservations/preview",
        buildCsvFormData(oversizedCsv, "oversized.csv"),
      );
      assertErrorShape(tooLarge, 413, "FILE_TOO_LARGE");
    });
  });
});
