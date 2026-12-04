import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  disconnectTestDb,
  findRoomByNumber,
  getTestRuntime,
  resetAndSeed,
  startTestServer,
  type TestResponse,
  type TestServer,
  type TestRoom,
} from "./helpers/test-env";

const STAY = { checkIn: "2026-12-27", checkOut: "2026-12-29" };

function assertError(res: TestResponse, status: number, code: string): void {
  assert.equal(
    res.status,
    status,
    `Expected HTTP ${status} (${code}), got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  assert.equal(res.body?.error?.code, code);
}

async function createReservation(
  server: TestServer,
  room: TestRoom,
  overrides: Record<string, unknown> = {},
) {
  const res = await server.call("POST", "/api/reservations", {
    roomId: room.id,
    guestName: "Hold Guest",
    checkIn: STAY.checkIn,
    checkOut: STAY.checkOut,
    guestCount: 2,
    ...overrides,
  });
  assert.equal(
    res.status,
    201,
    `Expected 201 when creating a reservation, got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  return res.body.data;
}

function minutesFromNow(iso: string): number {
  return Math.round((Date.parse(iso) - Date.now()) / 60_000);
}

async function assertRoomAvailable(
  server: TestServer,
  room: TestRoom,
  expected: boolean,
): Promise<void> {
  const res = await server.call(
    "GET",
    `/api/rooms/available?checkIn=${STAY.checkIn}&checkOut=${STAY.checkOut}`,
  );
  assert.equal(res.status, 200);
  const ids = (res.body.data as Array<{ id: number }>).map((item) => item.id);
  assert.equal(
    ids.includes(room.id),
    expected,
    `Room ${room.roomNumber} availability should be ${expected}`,
  );
}

describe("reservation hold (PENDING, 15 minutes)", () => {
  let server: TestServer;
  let room: TestRoom;

  before(async () => {
    server = await startTestServer();
  });

  after(async () => {
    await server.close();
    await disconnectTestDb();
  });

  beforeEach(async () => {
    await resetAndSeed();
    room = await findRoomByNumber(server.call, "205");
  });

  it("creates a 15-minute hold when the client asks for PENDING", async () => {
    const created = await createReservation(server, room, { status: "PENDING" });
    assert.equal(created.status, "PENDING");
    assert.ok(created.holdExpiresAt, "a PENDING hold must carry holdExpiresAt");
    const minutes = minutesFromNow(created.holdExpiresAt);
    assert.ok(minutes >= 14 && minutes <= 15, `hold should last 15 minutes, got ${minutes}`);
  });

  it("keeps the room blocked for other reservations while the hold is open", async () => {
    await createReservation(server, room, { status: "PENDING" });
    await assertRoomAvailable(server, room, false);

    const clash = await server.call("POST", "/api/reservations", {
      roomId: room.id,
      guestName: "Second Guest",
      checkIn: STAY.checkIn,
      checkOut: STAY.checkOut,
      guestCount: 1,
    });
    assertError(clash, 409, "RESERVATION_CONFLICT");
  });

  it("confirms a hold and clears the deadline", async () => {
    const created = await createReservation(server, room, { status: "PENDING" });

    const confirmed = await server.call("PATCH", `/api/reservations/${created.id}/status`, {
      status: "CONFIRMED",
    });
    assert.equal(confirmed.status, 200, JSON.stringify(confirmed.body));
    assert.equal(confirmed.body.data.status, "CONFIRMED");
    assert.equal(confirmed.body.data.holdExpiresAt, null);

    // The room stays booked after confirmation.
    await assertRoomAvailable(server, room, false);
  });

  it("does not let a hold jump straight to check-in", async () => {
    const created = await createReservation(server, room, { status: "PENDING" });
    const res = await server.call("PATCH", `/api/reservations/${created.id}/status`, {
      status: "CHECKED_IN",
    });
    assertError(res, 409, "INVALID_STATUS_TRANSITION");
  });

  it("cancels an expired hold on the next request and frees the room", async () => {
    const created = await createReservation(server, room, { status: "PENDING" });

    // Wind the deadline back instead of waiting 15 minutes.
    const { prisma } = await getTestRuntime();
    await prisma.reservation.update({
      where: { id: created.id },
      data: { holdExpiresAt: new Date(Date.now() - 60_000) },
    });

    const afterExpiry = await server.call("GET", `/api/reservations/${created.id}`);
    assert.equal(afterExpiry.status, 200);
    assert.equal(afterExpiry.body.data.status, "CANCELLED");
    assert.equal(afterExpiry.body.data.holdExpiresAt, null);

    await assertRoomAvailable(server, room, true);
    const rebook = await createReservation(server, room, { guestName: "Next Guest" });
    assert.equal(rebook.status, "CONFIRMED");
  });

  it("tags a booking started on the guest page as DIRECT", async () => {
    const created = await createReservation(server, room, { status: "PENDING", source: "DIRECT" });
    assert.equal(created.status, "PENDING");
    assert.equal(created.source, "DIRECT");

    const reread = await server.call("GET", `/api/reservations/${created.id}`);
    assert.equal(reread.body.data.source, "DIRECT");
  });

  it("rejects a source the client may not choose", async () => {
    const res = await server.call("POST", "/api/reservations", {
      roomId: room.id,
      guestName: "Hold Guest",
      checkIn: STAY.checkIn,
      checkOut: STAY.checkOut,
      guestCount: 1,
      source: "EXCEL_IMPORT",
    });
    assertError(res, 400, "VALIDATION_ERROR");
  });

  it("never expires a confirmed reservation", async () => {
    const created = await createReservation(server, room);
    assert.equal(created.status, "CONFIRMED");
    assert.equal(created.holdExpiresAt, null);

    const stillThere = await server.call("GET", `/api/reservations/${created.id}`);
    assert.equal(stillThere.body.data.status, "CONFIRMED");
  });
});
