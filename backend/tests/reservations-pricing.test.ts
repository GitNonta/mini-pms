import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import {
  startTestServer,
  resetAndSeed,
  disconnectTestDb,
  findRoomByNumber,
  type TestServer,
  type TestResponse,
  type TestRoom,
} from "./helpers/test-env";

interface RoomTypeRecord {
  id: number;
  code: string;
  name: string;
  basePrice: string;
}

const DECIMAL_MONEY_RE = /^\d+\.\d{2}$/;

function assertErrorEnvelope(
  res: TestResponse,
  expectedStatus: number,
  expectedCode: string,
): void {
  assert.equal(
    res.status,
    expectedStatus,
    `Expected HTTP ${expectedStatus} (${expectedCode}), got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  assert.equal(typeof res.body, "object", "Error body must be a JSON object");
  assert.notEqual(res.body, null, "Error body must not be null");

  assert.equal(
    typeof res.body.requestId,
    "string",
    "Error envelope must include string requestId",
  );
  assert.ok(
    res.body.requestId.trim().length > 0,
    "Error envelope requestId must be non-empty",
  );

  assert.equal(
    typeof res.body.error,
    "object",
    "Error envelope must include error object",
  );
  assert.notEqual(res.body.error, null, "error field must not be null");
  assert.equal(res.body.error.code, expectedCode);
  assert.equal(
    typeof res.body.error.message,
    "string",
    "error.message must be a string",
  );
  assert.ok(
    res.body.error.message.trim().length > 0,
    "error.message must be non-empty",
  );

  // Must not leak stack traces or raw SQL / Prisma internals (API_CONTRACT.md §1)
  assert.equal("stack" in res.body, false, "Error body must not expose stack");
  assert.equal(
    "stack" in res.body.error,
    false,
    "error object must not expose stack",
  );

  const serialized = JSON.stringify(res.body);
  const forbiddenPatterns = [
    /\bat\s+\S+\s*\(.*:\d+:\d+\)/,
    /\.ts:\d+:\d+/,
    /\bPrismaClient/i,
    /\bSQLSTATE\b/i,
    /\bSELECT\b.+\bFROM\b/i,
    /\bINSERT\s+INTO\b/i,
    /\binvalid input syntax\b/i,
    /\bpg_catalog\b/i,
  ];
  for (const pattern of forbiddenPatterns) {
    assert.equal(
      pattern.test(serialized),
      false,
      `Error response leaked internal detail matching ${pattern}: ${serialized}`,
    );
  }
}

async function getRoomTypes(server: TestServer): Promise<RoomTypeRecord[]> {
  const res = await server.call("GET", "/api/room-types");
  assert.equal(res.status, 200);
  assert.ok(Array.isArray(res.body?.data));
  return res.body.data as RoomTypeRecord[];
}

async function findRoomTypeByCode(
  server: TestServer,
  code: string,
): Promise<RoomTypeRecord> {
  const types = await getRoomTypes(server);
  const found = types.find((item) => item.code === code);
  assert.ok(found, `Expected room type ${code} to exist in GET /api/room-types`);
  return found;
}

describe("Inventory, Room Admin, Reservations & Server-Side Pricing", () => {
  let server: TestServer;

  before(async () => {
    server = await startTestServer();
  });

  beforeEach(async () => {
    await resetAndSeed();
  });

  after(async () => {
    if (server) {
      await server.close();
    }
    await disconnectTestDb();
  });

  // =========================================================================
  // 1. Inventory & Room Admin (§4.1–§4.4)
  // =========================================================================
  describe("Inventory & Room Admin (§4.1–§4.4)", () => {
    it("GET /api/room-types returns exactly 3 seeded types with decimal string basePrice", async () => {
      const res = await server.call("GET", "/api/room-types");
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body?.data));

      const types = res.body.data as RoomTypeRecord[];
      assert.equal(types.length, 3);

      const byCode = new Map(types.map((t) => [t.code, t]));
      const expected: Array<{ code: string; name: string; basePrice: string }> = [
        { code: "STANDARD", name: "Standard", basePrice: "1200.00" },
        { code: "DELUXE", name: "Deluxe", basePrice: "1800.00" },
        { code: "SUITE", name: "Suite", basePrice: "3500.00" },
      ];

      for (const exp of expected) {
        const actual = byCode.get(exp.code);
        assert.ok(actual, `Missing room type ${exp.code}`);
        assert.equal(typeof actual.id, "number");
        assert.equal(actual.name, exp.name);
        assert.equal(typeof actual.basePrice, "string");
        assert.match(actual.basePrice, DECIMAL_MONEY_RE);
        assert.equal(actual.basePrice, exp.basePrice);
      }
    });

    it("GET /api/rooms returns exactly 30 seeded rooms (18 STANDARD 101-118, 10 DELUXE 201-210, 2 SUITE 301-302), all active/ACTIVE/CLEAN", async () => {
      const res = await server.call("GET", "/api/rooms");
      assert.equal(res.status, 200);
      assert.ok(Array.isArray(res.body?.data));

      const rooms = res.body.data as TestRoom[];
      assert.equal(rooms.length, 30);

      const byType = {
        STANDARD: rooms.filter((r) => r.roomType.code === "STANDARD"),
        DELUXE: rooms.filter((r) => r.roomType.code === "DELUXE"),
        SUITE: rooms.filter((r) => r.roomType.code === "SUITE"),
      };

      assert.equal(byType.STANDARD.length, 18);
      assert.equal(byType.DELUXE.length, 10);
      assert.equal(byType.SUITE.length, 2);

      const expectedStandard = Array.from({ length: 18 }, (_, i) => String(101 + i));
      const expectedDeluxe = Array.from({ length: 10 }, (_, i) => String(201 + i));
      const expectedSuite = ["301", "302"];

      assert.deepEqual(
        byType.STANDARD.map((r) => r.roomNumber).sort(),
        expectedStandard.sort(),
      );
      assert.deepEqual(
        byType.DELUXE.map((r) => r.roomNumber).sort(),
        expectedDeluxe.sort(),
      );
      assert.deepEqual(
        byType.SUITE.map((r) => r.roomNumber).sort(),
        expectedSuite.sort(),
      );

      for (const room of rooms) {
        assert.equal(typeof room.id, "number");
        assert.equal(room.isActive, true);
        assert.equal(room.operationalStatus, "ACTIVE");
        assert.equal(room.housekeepingStatus, "CLEAN");
        assert.equal(typeof room.basePrice, "string");
        assert.match(room.basePrice, DECIMAL_MONEY_RE);
      }
    });

    it("POST /api/rooms creates a new room (201), rejects duplicate roomNumber (409 ROOM_NUMBER_TAKEN), and rejects unknown roomTypeId (400 VALIDATION_ERROR per ADR-016)", async () => {
      const standardType = await findRoomTypeByCode(server, "STANDARD");

      const created = await server.call("POST", "/api/rooms", {
        roomNumber: "401",
        roomTypeId: standardType.id,
      });
      assert.equal(created.status, 201);
      assert.equal(typeof created.body?.data?.id, "number");
      assert.equal(created.body.data.roomNumber, "401");
      assert.equal(created.body.data.roomType.code, "STANDARD");
      assert.equal(created.body.data.basePrice, "1200.00");
      assert.equal(created.body.data.isActive, true);
      assert.equal(created.body.data.operationalStatus, "ACTIVE");
      assert.equal(created.body.data.housekeepingStatus, "CLEAN");

      const duplicate = await server.call("POST", "/api/rooms", {
        roomNumber: "401",
        roomTypeId: standardType.id,
      });
      assertErrorEnvelope(duplicate, 409, "ROOM_NUMBER_TAKEN");

      const unknownType = await server.call("POST", "/api/rooms", {
        roomNumber: "402",
        roomTypeId: 999999,
      });
      assertErrorEnvelope(unknownType, 400, "VALIDATION_ERROR");
      assert.ok(
        unknownType.body.error.details &&
          "roomTypeId" in unknownType.body.error.details,
        "ADR-016 requires details.roomTypeId on unknown roomTypeId",
      );
    });

    it("PATCH /api/rooms/:id updates operationalStatus/isActive, returns 404 ROOM_NOT_FOUND for unknown id, and 409 ROOM_NUMBER_TAKEN for duplicate roomNumber", async () => {
      const room101 = await findRoomByNumber(server.call, "101");
      const room102 = await findRoomByNumber(server.call, "102");

      const updated = await server.call("PATCH", `/api/rooms/${room101.id}`, {
        operationalStatus: "OUT_OF_SERVICE",
        isActive: false,
      });
      assert.equal(updated.status, 200);
      assert.equal(updated.body?.data?.id, room101.id);
      assert.equal(updated.body.data.operationalStatus, "OUT_OF_SERVICE");
      assert.equal(updated.body.data.isActive, false);

      const persisted = await findRoomByNumber(server.call, "101");
      assert.equal(persisted.operationalStatus, "OUT_OF_SERVICE");
      assert.equal(persisted.isActive, false);

      const unknownRoom = await server.call("PATCH", "/api/rooms/999999", {
        operationalStatus: "OUT_OF_SERVICE",
      });
      assertErrorEnvelope(unknownRoom, 404, "ROOM_NOT_FOUND");

      const duplicateNumber = await server.call("PATCH", `/api/rooms/${room102.id}`, {
        roomNumber: "101",
      });
      assertErrorEnvelope(duplicateNumber, 409, "ROOM_NUMBER_TAKEN");
    });

    it("PATCH /api/room-types/:id updates basePrice (200) without changing existing reservations' nightlyRate or totalAmount", async () => {
      const deluxeType = await findRoomTypeByCode(server, "DELUXE");
      const room205 = await findRoomByNumber(server.call, "205");

      const created = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "Rate Snapshot Guest",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 2,
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.data.nightlyRate, "1800.00");
      assert.equal(created.body.data.totalAmount, "5400.00");

      const patchType = await server.call(
        "PATCH",
        `/api/room-types/${deluxeType.id}`,
        { basePrice: "2200.00" },
      );
      assert.equal(patchType.status, 200);
      assert.equal(patchType.body?.data?.id, deluxeType.id);
      assert.equal(patchType.body.data.basePrice, "2200.00");

      const existing = await server.call(
        "GET",
        `/api/reservations/${created.body.data.id}`,
      );
      assert.equal(existing.status, 200);
      assert.equal(existing.body.data.nightlyRate, "1800.00");
      assert.equal(existing.body.data.totalAmount, "5400.00");
    });

    it("PATCH /api/room-types/:id updates name ONLY without supplying basePrice (§4.2)", async () => {
      const standardType = await findRoomTypeByCode(server, "STANDARD");

      const patchNameOnly = await server.call(
        "PATCH",
        `/api/room-types/${standardType.id}`,
        { name: "Standard Plus" },
      );
      assert.equal(patchNameOnly.status, 200);
      assert.equal(patchNameOnly.body?.data?.id, standardType.id);
      assert.equal(patchNameOnly.body.data.code, "STANDARD");
      assert.equal(patchNameOnly.body.data.name, "Standard Plus");
      assert.equal(patchNameOnly.body.data.basePrice, "1200.00");

      const reloaded = await findRoomTypeByCode(server, "STANDARD");
      assert.equal(reloaded.name, "Standard Plus");
      assert.equal(reloaded.basePrice, "1200.00");
    });
  });

  // =========================================================================
  // 2. Reservation Creation & Server-Side Pricing (Story 2 & Story 6)
  // =========================================================================
  describe("Reservation Creation & Server-Side Pricing (Story 2 & Story 6)", () => {
    it("books Deluxe room 205 from 2026-12-24 to 2026-12-27 with server-calculated 3 nights, 1800.00/night, 5400.00 total", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const res = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "Alice Walker",
        phone: "+66812345678",
        email: "alice@example.com",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 2,
        notes: "High floor preferred",
      });

      assert.equal(res.status, 201);
      const data = res.body?.data;
      assert.ok(data, "Response must include data");
      assert.equal(typeof data.id, "number");
      assert.equal(typeof data.reservationCode, "string");
      assert.ok(data.reservationCode.trim().length > 0);
      assert.equal(data.guestName, "Alice Walker");
      assert.equal(data.nights, 3);
      assert.equal(data.nightlyRate, "1800.00");
      assert.equal(data.totalAmount, "5400.00");
      assert.equal(data.status, "CONFIRMED");
      assert.equal(data.source, "MANUAL");
      assert.equal(data.checkIn, "2026-12-24");
      assert.equal(data.checkOut, "2026-12-27");
      assert.equal(data.guestCount, 2);
      assert.equal(data.room.id, room205.id);
      assert.equal(data.room.roomNumber, "205");
    });

    it("books Suite room 301 from 2026-12-20 to 2026-12-23 for สมชาย ใจดี (guestCount: 2) at 3500.00/night = 10500.00", async () => {
      const room301 = await findRoomByNumber(server.call, "301");

      const res = await server.call("POST", "/api/reservations", {
        roomId: room301.id,
        guestName: "สมชาย ใจดี",
        checkIn: "2026-12-20",
        checkOut: "2026-12-23",
        guestCount: 2,
      });

      assert.equal(res.status, 201);
      const data = res.body?.data;
      assert.equal(data.guestName, "สมชาย ใจดี");
      assert.equal(data.guest.fullName, "สมชาย ใจดี");
      assert.equal(data.guestCount, 2);
      assert.equal(data.nights, 3);
      assert.equal(data.nightlyRate, "3500.00");
      assert.equal(data.totalAmount, "10500.00");
      assert.equal(data.status, "CONFIRMED");
      assert.equal(data.source, "MANUAL");
      assert.equal(typeof data.reservationCode, "string");
      assert.ok(data.reservationCode.trim().length > 0);
    });

    it("rejects a status the client may not set and ignores client-supplied price fields", async () => {
      const room205 = await findRoomByNumber(server.call, "205");
      const body = {
        roomId: room205.id,
        guestName: "Client Override Attempt",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 1,
        nightlyRate: "1.00",
        totalAmount: "3.00",
        nights: 99,
      };

      // Only PENDING (a 15-minute hold) and CONFIRMED may be requested (API_CONTRACT 4.7, ADR-020).
      const rejected = await server.call("POST", "/api/reservations", {
        ...body,
        status: "CHECKED_IN",
      });
      assert.equal(rejected.status, 400);
      assert.equal(rejected.body?.error?.code, "VALIDATION_ERROR");

      const res = await server.call("POST", "/api/reservations", body);

      assert.equal(res.status, 201);
      const data = res.body?.data;
      assert.equal(data.nights, 3);
      assert.equal(data.nightlyRate, "1800.00");
      assert.equal(data.totalAmount, "5400.00");
      assert.equal(data.status, "CONFIRMED");
      assert.equal(data.source, "MANUAL");

      const fetched = await server.call("GET", `/api/reservations/${data.id}`);
      assert.equal(fetched.status, 200);
      assert.equal(fetched.body.data.nights, 3);
      assert.equal(fetched.body.data.nightlyRate, "1800.00");
      assert.equal(fetched.body.data.totalAmount, "5400.00");
      assert.equal(fetched.body.data.status, "CONFIRMED");
    });

    it("preserves booked price snapshot (3500.00 / 10500.00) after Suite basePrice rises to 4200.00 on both GET and non-room PATCH (notes only)", async () => {
      const suiteType = await findRoomTypeByCode(server, "SUITE");
      const room301 = await findRoomByNumber(server.call, "301");

      const created = await server.call("POST", "/api/reservations", {
        roomId: room301.id,
        guestName: "สมชาย ใจดี",
        checkIn: "2026-12-20",
        checkOut: "2026-12-23",
        guestCount: 2,
      });
      assert.equal(created.status, 201);
      assert.equal(created.body.data.nightlyRate, "3500.00");
      assert.equal(created.body.data.totalAmount, "10500.00");

      const reservationId = created.body.data.id as number;

      const rateUpdate = await server.call(
        "PATCH",
        `/api/room-types/${suiteType.id}`,
        { basePrice: "4200.00" },
      );
      assert.equal(rateUpdate.status, 200);
      assert.equal(rateUpdate.body.data.basePrice, "4200.00");

      // (a) GET /api/reservations/:id still shows original snapshot
      const fetched = await server.call("GET", `/api/reservations/${reservationId}`);
      assert.equal(fetched.status, 200);
      assert.equal(fetched.body.data.nightlyRate, "3500.00");
      assert.equal(fetched.body.data.totalAmount, "10500.00");

      // (b) Editing non-room metadata (notes only) must preserve booked nightlyRate and totalAmount
      const edited = await server.call(
        "PATCH",
        `/api/reservations/${reservationId}`,
        { notes: "Airport transfer requested" },
      );
      assert.equal(edited.status, 200);
      assert.equal(edited.body.data.notes, "Airport transfer requested");
      assert.equal(edited.body.data.nights, 3);
      assert.equal(edited.body.data.nightlyRate, "3500.00");
      assert.equal(edited.body.data.totalAmount, "10500.00");

      const fetchedAfterEdit = await server.call(
        "GET",
        `/api/reservations/${reservationId}`,
      );
      assert.equal(fetchedAfterEdit.status, 200);
      assert.equal(fetchedAfterEdit.body.data.nightlyRate, "3500.00");
      assert.equal(fetchedAfterEdit.body.data.totalAmount, "10500.00");
    });
  });

  // =========================================================================
  // 3. Validation, Error Shape & Edge Cases (Story 2 & Story 6)
  // =========================================================================
  describe("Validation, Error Shape & Edge Cases (Story 2 & Story 6)", () => {
    it("rejects checkOut <= checkIn (both equal and reversed dates) with 400 INVALID_DATE_RANGE", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const equalDates = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "Same Day Guest",
        checkIn: "2026-12-24",
        checkOut: "2026-12-24",
        guestCount: 1,
      });
      assertErrorEnvelope(equalDates, 400, "INVALID_DATE_RANGE");

      const reversedDates = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "Reversed Date Guest",
        checkIn: "2026-12-27",
        checkOut: "2026-12-24",
        guestCount: 1,
      });
      assertErrorEnvelope(reversedDates, 400, "INVALID_DATE_RANGE");

      const list = await server.call("GET", "/api/reservations");
      assert.equal(list.status, 200);
      assert.equal(list.body.data.length, 0);
    });

    it("rejects blank and whitespace-only guestName with 400 VALIDATION_ERROR", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      for (const guestName of ["", "   \t\n  "]) {
        const res = await server.call("POST", "/api/reservations", {
          roomId: room205.id,
          guestName,
          checkIn: "2026-12-24",
          checkOut: "2026-12-27",
          guestCount: 1,
        });
        assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
      }
    });

    it("rejects junk guest names (script tags, html, symbols, invisible characters) with 400 VALIDATION_ERROR", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      for (const guestName of [
        "<script>alert(1)</script>",
        '"><img src=x onerror=alert(1)>',
        "™®℃¶§",
        "DROP TABLE reservations;",
        "สมชาย\u200Bใจดี",
      ]) {
        const res = await server.call("POST", "/api/reservations", {
          roomId: room205.id,
          guestName,
          checkIn: "2026-12-24",
          checkOut: "2026-12-27",
          guestCount: 1,
        });
        assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
      }

      // ชื่อจริงไทย/อังกฤษ (มีสระ วรรณยุกต์ เครื่องหมายวรรคตอน) ต้องผ่าน
      const ok = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "สมชาย ใจดี Jr. (ทดสอบ)",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 1,
      });
      assert.equal(ok.status, 201);
    });

    it("rejects junk phone (letters, too short) and junk email (no tld, spaces) with 400 VALIDATION_ERROR", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      for (const phone of ["abcdefghijk", "0812345"]) {
        const res = await server.call("POST", "/api/reservations", {
          roomId: room205.id,
          guestName: "Phone Check Guest",
          phone,
          checkIn: "2026-12-24",
          checkOut: "2026-12-27",
          guestCount: 1,
        });
        assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
      }

      for (const email of ["nope", "a@b", "a b@c.co", "<script>@x.co"]) {
        const res = await server.call("POST", "/api/reservations", {
          roomId: room205.id,
          guestName: "Email Check Guest",
          email,
          checkIn: "2026-12-24",
          checkOut: "2026-12-27",
          guestCount: 1,
        });
        assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
      }

      // เบอร์โทร/อีเมลที่ถูกต้องต้องผ่าน
      const ok = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "Valid Contact Guest",
        phone: "+66812345678",
        email: "user.name+tag@sub.domain.co.th",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 1,
      });
      assert.equal(ok.status, 201);
    });

    it("rejects guestCount <= 0 (0 and -2) with 400 VALIDATION_ERROR", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      for (const guestCount of [0, -2]) {
        const res = await server.call("POST", "/api/reservations", {
          roomId: room205.id,
          guestName: "Invalid Guest Count",
          checkIn: "2026-12-24",
          checkOut: "2026-12-27",
          guestCount,
        });
        assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
      }
    });

    it("rejects malformed and impossible calendar dates (2026-13-45, 2026-02-30, 24/12/2026) with 400 VALIDATION_ERROR and never 500", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      for (const badDate of ["2026-13-45", "2026-02-30", "24/12/2026"]) {
        const res = await server.call("POST", "/api/reservations", {
          roomId: room205.id,
          guestName: "Bad Date Guest",
          checkIn: badDate,
          checkOut: "2026-12-27",
          guestCount: 1,
        });
        assert.notEqual(res.status, 500, `Date "${badDate}" must never cause 500`);
        assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
      }

      const list = await server.call("GET", "/api/reservations");
      assert.equal(list.status, 200);
      assert.equal(list.body.data.length, 0);
    });

    it("rejects invalid JSON body via postRaw with 400 VALIDATION_ERROR", async () => {
      const res = await server.postRaw(
        "/api/reservations",
        '{"roomId": 1, "guestName": "Broken JSON',
        "application/json",
      );
      assertErrorEnvelope(res, 400, "VALIDATION_ERROR");
    });

    it("returns 404 ROOM_NOT_FOUND when creating a reservation with an unknown roomId", async () => {
      const res = await server.call("POST", "/api/reservations", {
        roomId: 999999,
        guestName: "Unknown Room Guest",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 1,
      });
      assertErrorEnvelope(res, 404, "ROOM_NOT_FOUND");
    });

    it("returns 409 ROOM_NOT_BOOKABLE when booking an OUT_OF_SERVICE room or an inactive (isActive: false) room", async () => {
      const room107 = await findRoomByNumber(server.call, "107");
      const room108 = await findRoomByNumber(server.call, "108");

      const setOos = await server.call("PATCH", `/api/rooms/${room107.id}`, {
        operationalStatus: "OUT_OF_SERVICE",
      });
      assert.equal(setOos.status, 200);

      const bookOos = await server.call("POST", "/api/reservations", {
        roomId: room107.id,
        guestName: "OOS Guest",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 1,
      });
      assertErrorEnvelope(bookOos, 409, "ROOM_NOT_BOOKABLE");

      const setInactive = await server.call("PATCH", `/api/rooms/${room108.id}`, {
        isActive: false,
      });
      assert.equal(setInactive.status, 200);

      const bookInactive = await server.call("POST", "/api/reservations", {
        roomId: room108.id,
        guestName: "Inactive Room Guest",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 1,
      });
      assertErrorEnvelope(bookInactive, 409, "ROOM_NOT_BOOKABLE");
    });

    it("GET /api/reservations/:id returns full reservation shape and returns 404 RESERVATION_NOT_FOUND for unknown id", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      const created = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "Full Shape Guest",
        phone: "+66890001111",
        email: "full@example.com",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 2,
        notes: "Near elevator",
      });
      assert.equal(created.status, 201);

      const fetched = await server.call(
        "GET",
        `/api/reservations/${created.body.data.id}`,
      );
      assert.equal(fetched.status, 200);
      const r = fetched.body?.data;
      assert.equal(r.id, created.body.data.id);
      assert.equal(r.reservationCode, created.body.data.reservationCode);
      assert.equal(r.room.id, room205.id);
      assert.equal(r.room.roomNumber, "205");
      assert.equal(typeof r.room.roomType, "string");
      assert.equal(typeof r.guest.id, "number");
      assert.equal(r.guest.fullName, "Full Shape Guest");
      assert.equal(r.guest.phone, "+66890001111");
      assert.equal(r.guest.email, "full@example.com");
      assert.equal(r.guestName, "Full Shape Guest");
      assert.equal(r.phone, "+66890001111");
      assert.equal(r.email, "full@example.com");
      assert.equal(r.checkIn, "2026-12-24");
      assert.equal(r.checkOut, "2026-12-27");
      assert.equal(r.nights, 3);
      assert.equal(r.guestCount, 2);
      assert.equal(r.nightlyRate, "1800.00");
      assert.equal(r.totalAmount, "5400.00");
      assert.equal(r.status, "CONFIRMED");
      assert.equal(r.source, "MANUAL");
      assert.equal(r.notes, "Near elevator");
      assert.equal(r.checkinAt, null);
      assert.equal(r.checkoutAt, null);
      assert.equal(typeof r.createdAt, "string");
      assert.equal(typeof r.updatedAt, "string");

      const unknown = await server.call("GET", "/api/reservations/999999");
      assertErrorEnvelope(unknown, 404, "RESERVATION_NOT_FOUND");
    });

    it("PATCH /api/reservations/:id rejects empty body (400), non-CONFIRMED statuses (409 RESERVATION_NOT_EDITABLE), and unbookable target rooms (409 ROOM_NOT_BOOKABLE)", async () => {
      const room101 = await findRoomByNumber(server.call, "101");
      const room102 = await findRoomByNumber(server.call, "102");
      const room103 = await findRoomByNumber(server.call, "103");
      const room107 = await findRoomByNumber(server.call, "107");
      const room108 = await findRoomByNumber(server.call, "108");

      // 1) Empty body -> 400 VALIDATION_ERROR
      const confirmed = await server.call("POST", "/api/reservations", {
        roomId: room101.id,
        guestName: "Editable Guest",
        checkIn: "2026-12-24",
        checkOut: "2026-12-26",
        guestCount: 1,
      });
      assert.equal(confirmed.status, 201);
      const confirmedId = confirmed.body.data.id as number;

      const emptyPatch = await server.call(
        "PATCH",
        `/api/reservations/${confirmedId}`,
        {},
      );
      assertErrorEnvelope(emptyPatch, 400, "VALIDATION_ERROR");

      // 2) Editing to OUT_OF_SERVICE or isActive: false room -> 409 ROOM_NOT_BOOKABLE
      assert.equal(
        (
          await server.call("PATCH", `/api/rooms/${room107.id}`, {
            operationalStatus: "OUT_OF_SERVICE",
          })
        ).status,
        200,
      );
      const moveToOos = await server.call(
        "PATCH",
        `/api/reservations/${confirmedId}`,
        { roomId: room107.id },
      );
      assertErrorEnvelope(moveToOos, 409, "ROOM_NOT_BOOKABLE");

      assert.equal(
        (
          await server.call("PATCH", `/api/rooms/${room108.id}`, {
            isActive: false,
          })
        ).status,
        200,
      );
      const moveToInactive = await server.call(
        "PATCH",
        `/api/reservations/${confirmedId}`,
        { roomId: room108.id },
      );
      assertErrorEnvelope(moveToInactive, 409, "ROOM_NOT_BOOKABLE");

      // 3) Editing CHECKED_IN -> 409 RESERVATION_NOT_EDITABLE
      const checkedIn = await server.call(
        "PATCH",
        `/api/reservations/${confirmedId}/status`,
        { status: "CHECKED_IN" },
      );
      assert.equal(checkedIn.status, 200);

      const editCheckedIn = await server.call(
        "PATCH",
        `/api/reservations/${confirmedId}`,
        { notes: "Cannot edit checked-in" },
      );
      assertErrorEnvelope(editCheckedIn, 409, "RESERVATION_NOT_EDITABLE");

      // 4) Editing CHECKED_OUT -> 409 RESERVATION_NOT_EDITABLE
      const checkedOut = await server.call(
        "PATCH",
        `/api/reservations/${confirmedId}/status`,
        { status: "CHECKED_OUT" },
      );
      assert.equal(checkedOut.status, 200);

      const editCheckedOut = await server.call(
        "PATCH",
        `/api/reservations/${confirmedId}`,
        { notes: "Cannot edit checked-out" },
      );
      assertErrorEnvelope(editCheckedOut, 409, "RESERVATION_NOT_EDITABLE");

      // 5) Editing CANCELLED -> 409 RESERVATION_NOT_EDITABLE
      const toCancel = await server.call("POST", "/api/reservations", {
        roomId: room102.id,
        guestName: "Cancel Guest",
        checkIn: "2026-12-24",
        checkOut: "2026-12-26",
        guestCount: 1,
      });
      assert.equal(toCancel.status, 201);
      const cancelledId = toCancel.body.data.id as number;

      const cancelRes = await server.call(
        "PATCH",
        `/api/reservations/${cancelledId}/status`,
        { status: "CANCELLED" },
      );
      assert.equal(cancelRes.status, 200);

      const editCancelled = await server.call(
        "PATCH",
        `/api/reservations/${cancelledId}`,
        { roomId: room103.id },
      );
      assertErrorEnvelope(editCancelled, 409, "RESERVATION_NOT_EDITABLE");
    });

    it("returns consistent sanitized error envelope { error: { code, message }, requestId } across 400, 404, and 409 responses", async () => {
      const room205 = await findRoomByNumber(server.call, "205");

      // 400
      const err400 = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 1,
      });
      assertErrorEnvelope(err400, 400, "VALIDATION_ERROR");

      // 404
      const err404 = await server.call("GET", "/api/reservations/999999");
      assertErrorEnvelope(err404, 404, "RESERVATION_NOT_FOUND");

      // 409
      assert.equal(
        (
          await server.call("PATCH", `/api/rooms/${room205.id}`, {
            operationalStatus: "OUT_OF_SERVICE",
          })
        ).status,
        200,
      );
      const err409 = await server.call("POST", "/api/reservations", {
        roomId: room205.id,
        guestName: "Envelope Check",
        checkIn: "2026-12-24",
        checkOut: "2026-12-27",
        guestCount: 1,
      });
      assertErrorEnvelope(err409, 409, "ROOM_NOT_BOOKABLE");
    });
  });
});
