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

interface ConfirmAndPayPayload {
  reservation: {
    id: number;
    reservationCode: string;
    status: string;
    holdExpiresAt: string | null;
  };
  payment: {
    id: number;
    paymentNo: string;
    reservationId: number;
    reservationCode: string;
    guestName: string;
    roomNumber: string;
    amount: string;
    method: string;
    receiptIssued: boolean;
    receiptNo: string | null;
  };
}

function assertError(res: TestResponse, status: number, code: string): void {
  assert.equal(
    res.status,
    status,
    `Expected HTTP ${status} (${code}), got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  assert.equal(res.body?.error?.code, code);
}

async function createHold(
  server: TestServer,
  room: TestRoom,
): Promise<{ id: number; reservationCode: string }> {
  const res = await server.call("POST", "/api/reservations", {
    roomId: room.id,
    guestName: "Confirm Pay Guest",
    checkIn: STAY.checkIn,
    checkOut: STAY.checkOut,
    guestCount: 2,
    status: "PENDING",
    source: "DIRECT",
  });
  assert.equal(
    res.status,
    201,
    `Expected 201 when creating a hold, got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  return res.body.data;
}

async function paymentCount(server: TestServer, reservationId: number): Promise<number> {
  const res = await server.call("GET", `/api/payments?reservationId=${reservationId}`);
  assert.equal(res.status, 200, JSON.stringify(res.body));
  return res.body.meta.totalItems as number;
}

describe("POST /api/reservations/:id/confirm-and-pay (API_CONTRACT.md §4.7)", () => {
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

  it("confirms a PENDING hold and records the payment in one call", async () => {
    const hold = await createHold(server, room);

    const res = await server.call("POST", `/api/reservations/${hold.id}/confirm-and-pay`, {
      amount: "1200.50",
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));

    const data = res.body.data as ConfirmAndPayPayload;
    assert.equal(data.reservation.id, hold.id);
    assert.equal(data.reservation.reservationCode, hold.reservationCode);
    assert.equal(data.reservation.status, "CONFIRMED");
    assert.equal(data.reservation.holdExpiresAt, null);

    assert.equal(data.payment.reservationId, hold.id);
    assert.equal(data.payment.reservationCode, hold.reservationCode);
    assert.equal(data.payment.guestName, "Confirm Pay Guest");
    assert.equal(data.payment.roomNumber, "205");
    assert.equal(data.payment.amount, "1200.50");
    assert.equal(data.payment.method, "CASH", "method defaults to CASH like §4.14");
    assert.equal(data.payment.receiptIssued, false);
    assert.equal(data.payment.receiptNo, null);
    assert.match(data.payment.paymentNo, /^PAY-\d{8}-[0-9A-F]{5}$/);

    // The reservation shape must match GET /api/reservations/:id.
    const reread = await server.call("GET", `/api/reservations/${hold.id}`);
    assert.equal(reread.status, 200);
    assert.deepEqual(reread.body.data, data.reservation);

    // The payment created here is a normal §4.14 payment: receipt can be issued.
    const receipt = await server.call("PATCH", `/api/payments/${data.payment.id}/receipt`);
    assert.equal(receipt.status, 200, JSON.stringify(receipt.body));
    assert.equal(receipt.body.data.receiptIssued, true);
    assert.match(receipt.body.data.receiptNo, /^RCP-\d{8}-\d{4}$/);
  });

  it("accepts CARD and TRANSFER like POST /api/payments", async () => {
    const hold = await createHold(server, room);
    const res = await server.call("POST", `/api/reservations/${hold.id}/confirm-and-pay`, {
      amount: "500",
      method: "CARD",
    });
    assert.equal(res.status, 201, JSON.stringify(res.body));
    const data = res.body.data as ConfirmAndPayPayload;
    assert.equal(data.payment.method, "CARD");
    assert.equal(data.payment.amount, "500.00", "amount is normalised to a 2-decimal string");
  });

  it("rejects a retry on the now-CONFIRMED reservation with 409 and no extra payment", async () => {
    const hold = await createHold(server, room);
    const first = await server.call("POST", `/api/reservations/${hold.id}/confirm-and-pay`, {
      amount: "100.00",
    });
    assert.equal(first.status, 201, JSON.stringify(first.body));

    const retry = await server.call("POST", `/api/reservations/${hold.id}/confirm-and-pay`, {
      amount: "100.00",
    });
    assertError(retry, 409, "INVALID_STATUS_TRANSITION");
    assert.equal(retry.body.error.details.currentStatus, "CONFIRMED");
    assert.equal(await paymentCount(server, hold.id), 1);
  });

  it("refuses an expired hold already swept to CANCELLED and keeps the room free", async () => {
    const hold = await createHold(server, room);

    // Wind the deadline back instead of waiting 15 minutes, then let the sweep run.
    const { prisma } = await getTestRuntime();
    await prisma.reservation.update({
      where: { id: hold.id },
      data: { holdExpiresAt: new Date(Date.now() - 60_000) },
    });
    const swept = await server.call("GET", `/api/reservations/${hold.id}`);
    assert.equal(swept.body.data.status, "CANCELLED");

    const res = await server.call("POST", `/api/reservations/${hold.id}/confirm-and-pay`, {
      amount: "100.00",
    });
    assertError(res, 409, "INVALID_STATUS_TRANSITION");
    assert.equal(res.body.error.details.currentStatus, "CANCELLED");
    assert.equal(await paymentCount(server, hold.id), 0);

    // The room was released by the sweep and must not be re-blocked by this call.
    const availability = await server.call(
      "GET",
      `/api/rooms/available?checkIn=${STAY.checkIn}&checkOut=${STAY.checkOut}`,
    );
    assert.equal(availability.status, 200);
    const ids = (availability.body.data as Array<{ id: number }>).map((item) => item.id);
    assert.ok(
      ids.includes(room.id),
      `Room ${room.roomNumber} must stay available after refusing a swept hold`,
    );
  });

  it("returns 404 RESERVATION_NOT_FOUND for an unknown reservation", async () => {
    const res = await server.call("POST", "/api/reservations/999999/confirm-and-pay", {
      amount: "100.00",
    });
    assertError(res, 404, "RESERVATION_NOT_FOUND");
  });

  it("rejects invalid amounts with 400 VALIDATION_ERROR", async () => {
    const hold = await createHold(server, room);
    for (const amount of ["0.00", "abc", "-5.00", "1.234", 100]) {
      const res = await server.call("POST", `/api/reservations/${hold.id}/confirm-and-pay`, {
        amount,
      });
      assertError(res, 400, "VALIDATION_ERROR");
    }
    assert.equal(await paymentCount(server, hold.id), 0);
  });
});
