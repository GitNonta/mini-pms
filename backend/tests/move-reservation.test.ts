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

function assertErrorEnvelope(res: TestResponse, expectedStatus: number, expectedCode: string): void {
  assert.equal(
    res.status,
    expectedStatus,
    `Expected HTTP ${expectedStatus} (${expectedCode}), got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  assert.equal(typeof res.body, "object");
  assert.notEqual(res.body, null);
  assert.equal(typeof res.body.requestId, "string");
  assert.equal(res.body.error?.code, expectedCode);
  assert.equal(typeof res.body.error?.message, "string");
}

describe("Move reservation to another room (PATCH /api/reservations/:id with roomId only)", () => {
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

  it("moves a CONFIRMED booking to a free room of the same type with roomId only, keeping guest, dates and price", async () => {
    const room201 = await findRoomByNumber(server.call, "201");
    const room202 = await findRoomByNumber(server.call, "202");

    const created = await server.call("POST", "/api/reservations", {
      roomId: room201.id,
      guestName: "Alice Walker",
      phone: "081-234-5678",
      checkIn: "2026-12-24",
      checkOut: "2026-12-27",
      guestCount: 2,
    });
    assert.equal(created.status, 201);
    const booking = created.body?.data;
    assert.equal(booking.room.roomNumber, "201");

    const moved = await server.call("PATCH", `/api/reservations/${booking.id}`, { roomId: room202.id });
    assert.equal(moved.status, 200);
    const data = moved.body?.data;
    assert.equal(data.room.id, room202.id);
    assert.equal(data.room.roomNumber, "202");
    assert.equal(data.guestName, "Alice Walker");
    assert.equal(data.checkIn, "2026-12-24");
    assert.equal(data.checkOut, "2026-12-27");
    assert.equal(data.nights, 3);
    assert.equal(data.nightlyRate, "1800.00", "same room type keeps the booked nightly rate");
    assert.equal(data.totalAmount, "5400.00");
    assert.equal(data.status, "CONFIRMED");
    assert.equal(data.guestCount, 2);

    // ปฏิทินต้องสะท้อนการย้าย: ห้องเดิมว่างแล้ว ห้องใหม่มีการจองเท่าเดิม
    const oldRoomRes = await server.call("GET", `/api/reservations?from=2026-12-24&to=2026-12-27&roomId=${room201.id}`);
    const newRoomRes = await server.call("GET", `/api/reservations?from=2026-12-24&to=2026-12-27&roomId=${room202.id}`);
    assert.equal(oldRoomRes.status, 200);
    assert.equal(newRoomRes.status, 200);
    assert.equal((oldRoomRes.body?.data ?? []).length, 0, "old room must be free after the move");
    assert.equal((newRoomRes.body?.data ?? []).length, 1, "new room must hold exactly the moved booking");
  });

  it("reprices to the new room type base price when moved across types, recalculated server-side", async () => {
    const room101 = await findRoomByNumber(server.call, "101");
    const room205 = await findRoomByNumber(server.call, "205");

    const created = await server.call("POST", "/api/reservations", {
      roomId: room101.id,
      guestName: "Bob Marley",
      checkIn: "2026-12-10",
      checkOut: "2026-12-12",
      guestCount: 1,
    });
    assert.equal(created.status, 201);
    const booking = created.body?.data;
    assert.equal(booking.room.roomNumber, "101", "precondition: booking must start on the Standard room");
    assert.equal(booking.nightlyRate, "1200.00");

    const moved = await server.call("PATCH", `/api/reservations/${booking.id}`, { roomId: room205.id });
    assert.equal(moved.status, 200);
    const data = moved.body?.data;
    assert.equal(data.room.roomNumber, "205");
    assert.equal(data.nightlyRate, "1800.00", "cross-type move reprices to the target room type base price");
    assert.equal(data.totalAmount, "3600.00", "total = new rate x 2 nights, computed server-side");
    assert.equal(data.guestName, "Bob Marley");
    assert.equal(data.checkIn, "2026-12-10");
    assert.equal(data.checkOut, "2026-12-12");
  });

  it("rejects moving onto a room that is already occupied in the range with 409 RESERVATION_CONFLICT and keeps both bookings untouched", async () => {
    const room201 = await findRoomByNumber(server.call, "201");
    const room202 = await findRoomByNumber(server.call, "202");

    const first = await server.call("POST", "/api/reservations", {
      roomId: room202.id,
      guestName: "Carol Danvers",
      checkIn: "2026-12-24",
      checkOut: "2026-12-27",
      guestCount: 2,
    });
    assert.equal(first.status, 201);

    const second = await server.call("POST", "/api/reservations", {
      roomId: room201.id,
      guestName: "Dan Brown",
      checkIn: "2026-12-24",
      checkOut: "2026-12-26",
      guestCount: 2,
    });
    assert.equal(second.status, 201);
    const moving = second.body?.data;

    const moved = await server.call("PATCH", `/api/reservations/${moving.id}`, { roomId: room202.id });
    assertErrorEnvelope(moved, 409, "RESERVATION_CONFLICT");

    // ทั้งสองการจองต้องยังอยู่ห้องเดิมครบถ้วน
    const after = await server.call("GET", "/api/reservations?from=2026-12-24&to=2026-12-27");
    assert.equal(after.status, 200);
    const byGuest = new Map<string, { roomNumber: string; checkIn: string; checkOut: string }>();
    for (const r of after.body?.data ?? []) {
      byGuest.set(r.guestName, { roomNumber: r.room.roomNumber, checkIn: r.checkIn, checkOut: r.checkOut });
    }
    assert.deepEqual(byGuest.get("Carol Danvers"), { roomNumber: "202", checkIn: "2026-12-24", checkOut: "2026-12-27" });
    assert.deepEqual(byGuest.get("Dan Brown"), { roomNumber: "201", checkIn: "2026-12-24", checkOut: "2026-12-26" });
  });

  it("rejects moving to an OUT_OF_SERVICE room with 409 ROOM_NOT_BOOKABLE and to an unknown room with 404 ROOM_NOT_FOUND", async () => {
    const room201 = await findRoomByNumber(server.call, "201");
    const room107 = await findRoomByNumber(server.call, "107");
    // เตรียมห้องปิดซ่อมผ่าน API หลัก (seed ทุกห้องเป็น ACTIVE)
    const closed = await server.call("PATCH", `/api/rooms/${room107.id}`, { operationalStatus: "OUT_OF_SERVICE" });
    assert.equal(closed.status, 200, "precondition: room 107 must be OUT_OF_SERVICE for this test");

    const created = await server.call("POST", "/api/reservations", {
      roomId: room201.id,
      guestName: "Eve Polastri",
      checkIn: "2026-12-05",
      checkOut: "2026-12-08",
      guestCount: 2,
    });
    assert.equal(created.status, 201);
    const booking = created.body?.data;

    const toOutOfService = await server.call("PATCH", `/api/reservations/${booking.id}`, { roomId: room107.id });
    assertErrorEnvelope(toOutOfService, 409, "ROOM_NOT_BOOKABLE");

    const unknown = await server.call("PATCH", `/api/reservations/${booking.id}`, { roomId: 999999 });
    assertErrorEnvelope(unknown, 404, "ROOM_NOT_FOUND");

    const unchanged = await server.call("GET", `/api/reservations/${booking.id}`);
    assert.equal(unchanged.status, 200);
    assert.equal(unchanged.body?.data?.room?.roomNumber, "201", "failed moves must not change the booking");
  });

  it("still rejects an empty PATCH body with 400 VALIDATION_ERROR (contract 4.8) and CHECKED_OUT bookings with 409 RESERVATION_NOT_EDITABLE", async () => {
    const room201 = await findRoomByNumber(server.call, "201");

    const created = await server.call("POST", "/api/reservations", {
      roomId: room201.id,
      guestName: "Frank Ocean",
      checkIn: "2026-12-05",
      checkOut: "2026-12-08",
      guestCount: 2,
    });
    const booking = created.body?.data;

    const empty = await server.call("PATCH", `/api/reservations/${booking.id}`, {});
    assertErrorEnvelope(empty, 400, "VALIDATION_ERROR");

    const checkedOut = await server.call("PATCH", `/api/reservations/${booking.id}/status`, { status: "CHECKED_IN" });
    assert.equal(checkedOut.status, 200, "precondition: booking must be checked in before checkout");
    const done = await server.call("PATCH", `/api/reservations/${booking.id}/status`, { status: "CHECKED_OUT" });
    assert.equal(done.status, 200);

    const afterCheckout = await server.call("PATCH", `/api/reservations/${booking.id}`, { roomId: room201.id });
    assertErrorEnvelope(afterCheckout, 409, "RESERVATION_NOT_EDITABLE");
  });
});
