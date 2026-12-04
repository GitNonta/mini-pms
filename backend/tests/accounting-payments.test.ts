import { describe, it, before, beforeEach, after } from "node:test";
import assert from "node:assert/strict";
import {
  startTestServer,
  resetAndSeed,
  disconnectTestDb,
  getTestRuntime,
  findRoomByNumber,
  type TestServer,
  type TestResponse,
} from "./helpers/test-env";

interface PaymentRecord {
  id: number;
  paymentNo: string;
  reservationId: number;
  reservationCode: string;
  guestName: string;
  roomNumber: string;
  amount: string;
  method: string;
  paidAt: string;
  receiptIssued: boolean;
  receiptNo: string | null;
  receiptIssuedAt: string | null;
  createdAt: string;
}

interface PaymentListPayload {
  data: PaymentRecord[];
  meta: { page: number; pageSize: number; totalItems: number; totalPages: number };
}

interface DueRow {
  reservationId: number;
  reservationCode: string;
  guestName: string;
  roomNumber: string;
  roomTypeCode: string;
  checkIn: string;
  checkOut: string;
  checkinAt: string | null;
  nights: number;
  totalAmount: string;
  paidAmount: string;
  balance: string;
  status: "PAID" | "UNPAID";
  lastPaymentId: number | null;
  receiptIssued: boolean;
  receiptNo: string | null;
}

interface SummaryPayload {
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  currency: string;
  totals: {
    collected: string;
    receiptsIssued: number;
    paymentsCount: number;
    uncollected: string;
  };
  deltas: { collectedPct: number | null; receiptsPct: number | null };
  byMethod: { method: string; count: number; total: string }[];
  byMonth: { month: string; revenue: string; receipts: number; bookings: number; occupancyPct: number }[];
  recent: PaymentRecord[];
}

function assertValidationError(res: TestResponse): void {
  assert.equal(res.status, 400, `Expected 400, got ${res.status}: ${JSON.stringify(res.body)}`);
  assert.equal(res.body?.error?.code, "VALIDATION_ERROR");
}

describe("Payments & Accounting API (API_CONTRACT.md §4.14, ADR-020)", () => {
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

  /** Rewrites paid_at/created_at of every payment created in the current test (UTC date fixed). */
  async function setPaidAt(day: string): Promise<void> {
    const { prisma } = await getTestRuntime();
    await prisma.payment.updateMany({
      where: { receiptIssued: false, receiptNo: null },
      data: { paidAt: new Date(`${day}T10:30:00.000Z`) },
    });
  }

  async function bookStayed(
    roomNumber: string,
    checkIn: string,
    checkOut: string,
    guestName: string,
    finalStatus: "PENDING" | "CONFIRMED" | "CHECKED_IN" | "CHECKED_OUT" | "CANCELLED",
  ): Promise<{ id: number; reservationCode: string; totalAmount: string }> {
    const room = await findRoomByNumber(server.call, roomNumber);
    const created = await server.call("POST", "/api/reservations", {
      roomId: room.id,
      guestName,
      checkIn,
      checkOut,
      guestCount: 2,
      ...(finalStatus === "PENDING" ? { status: "PENDING" } : {}),
    });
    assert.equal(
      created.status,
      201,
      `booking room ${roomNumber} failed: ${JSON.stringify(created.body)}`,
    );
    const reservation = created.body.data as { id: number; reservationCode: string; totalAmount: string };

    if (finalStatus === "CANCELLED") {
      const cancelled = await server.call("PATCH", `/api/reservations/${reservation.id}/status`, {
        status: "CANCELLED",
      });
      assert.equal(cancelled.status, 200, `cancel failed: ${JSON.stringify(cancelled.body)}`);
    } else if (finalStatus !== "CONFIRMED" && finalStatus !== "PENDING") {
      const checkedIn = await server.call("PATCH", `/api/reservations/${reservation.id}/status`, {
        status: "CHECKED_IN",
      });
      assert.equal(checkedIn.status, 200, `check-in failed: ${JSON.stringify(checkedIn.body)}`);
      if (finalStatus === "CHECKED_OUT") {
        const checkedOut = await server.call("PATCH", `/api/reservations/${reservation.id}/status`, {
          status: "CHECKED_OUT",
        });
        assert.equal(checkedOut.status, 200, `check-out failed: ${JSON.stringify(checkedOut.body)}`);
      }
    }
    return reservation;
  }

  async function pay(
    reservationId: number,
    amount: string,
    method?: string,
  ): Promise<{ res: TestResponse; body: PaymentRecord }> {
    const res = await server.call("POST", "/api/payments", {
      reservationId,
      amount,
      ...(method === undefined ? {} : { method }),
    });
    return { res, body: res.body?.data as PaymentRecord };
  }

  async function issueReceipt(paymentId: number): Promise<TestResponse> {
    return server.call("PATCH", `/api/payments/${paymentId}/receipt`);
  }

  describe("POST /api/payments", () => {
    it("creates a payment for a CHECKED_IN reservation: 201, amount as decimal string, paymentNo format", async () => {
      const reservation = await bookStayed("101", "2026-12-05", "2026-12-07", "Pay Guest", "CHECKED_IN");
      assert.equal(reservation.totalAmount, "2400.00");

      const { res, body } = await pay(reservation.id, "1200.50");
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(body.amount, "1200.50");
      assert.equal(body.reservationId, reservation.id);
      assert.equal(body.reservationCode, reservation.reservationCode);
      assert.equal(body.guestName, "Pay Guest");
      assert.equal(body.roomNumber, "101");
      assert.equal(body.method, "CASH");
      assert.equal(body.receiptIssued, false);
      assert.equal(body.receiptNo, null);
      assert.equal(body.receiptIssuedAt, null);
      assert.match(body.paymentNo, /^PAY-\d{8}-[0-9A-F]{5}$/);
      assert.equal(body.paidAt, body.createdAt);
    });

    it("defaults method to CASH and accepts CARD and TRANSFER", async () => {
      const reservation = await bookStayed("102", "2026-12-05", "2026-12-07", "Method Guest", "CHECKED_IN");
      for (const [method, expected] of [
        [undefined, "CASH"],
        ["CARD", "CARD"],
        ["TRANSFER", "TRANSFER"],
      ] as const) {
        const { res, body } = await pay(reservation.id, "100.00", method);
        assert.equal(res.status, 201, JSON.stringify(res.body));
        assert.equal(body.method, expected);
      }
    });

    it("accepts payments for CHECKED_OUT reservations", async () => {
      const reservation = await bookStayed("103", "2026-12-05", "2026-12-07", "Out Guest", "CHECKED_OUT");
      const { res } = await pay(reservation.id, "2400.00");
      assert.equal(res.status, 201, JSON.stringify(res.body));
    });

    it("returns 404 NOT_FOUND for a missing reservation", async () => {
      const { res } = await pay(999999, "100.00");
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, "NOT_FOUND");
    });

    it("accepts a deposit for a CONFIRMED reservation (contract r6, ADR-022)", async () => {
      const confirmed = await bookStayed("104", "2026-12-05", "2026-12-07", "Confirmed Guest", "CONFIRMED");
      const { res, body } = await pay(confirmed.id, "1000.00");
      assert.equal(res.status, 201, JSON.stringify(res.body));
      assert.equal(body.reservationId, confirmed.id);
      assert.equal(body.amount, "1000.00");
      assert.equal(body.receiptIssued, false);
      assert.match(body.paymentNo, /^PAY-\d{8}-[0-9A-F]{5}$/);
    });

    it("returns 409 INVALID_STATUS_TRANSITION for PENDING and CANCELLED reservations", async () => {
      const pending = await bookStayed("105", "2026-12-05", "2026-12-07", "Pending Guest", "PENDING");
      const pendingRes = await pay(pending.id, "100.00");
      assert.equal(pendingRes.res.status, 409, JSON.stringify(pendingRes.res.body));
      assert.equal(pendingRes.res.body.error.code, "INVALID_STATUS_TRANSITION");
      assert.equal(pendingRes.res.body.error.details.status, "PENDING");

      const cancelled = await bookStayed("106", "2026-12-05", "2026-12-07", "Cancelled Guest", "CANCELLED");
      const cancelledRes = await pay(cancelled.id, "100.00");
      assert.equal(cancelledRes.res.status, 409);
      assert.equal(cancelledRes.res.body.error.code, "INVALID_STATUS_TRANSITION");
    });

    it("returns 400 VALIDATION_ERROR for bad amounts, methods and reservationIds", async () => {
      const reservation = await bookStayed("106", "2026-12-05", "2026-12-07", "Bad Input Guest", "CHECKED_IN");

      for (const amount of ["0.00", "-5", "1.234", "abc", "", "12.", ".50", "1e3"]) {
        const { res } = await pay(reservation.id, amount);
        assertValidationError(res);
      }

      for (const method of ["BITCOIN", "cash", 123, null]) {
        const res = await server.call("POST", "/api/payments", {
          reservationId: reservation.id,
          amount: "100.00",
          method,
        });
        assertValidationError(res);
      }

      for (const reservationId of [0, -1, 1.5, "abc", null]) {
        const res = await server.call("POST", "/api/payments", { reservationId, amount: "100.00" });
        assertValidationError(res);
      }
    });
  });

  describe("GET /api/payments", () => {
    it("filters by from/to (UTC paid_at date, inclusive), reservationId, and paginates", async () => {
      const first = await bookStayed("107", "2026-12-05", "2026-12-07", "List Guest A", "CHECKED_IN");
      const second = await bookStayed("108", "2026-12-20", "2026-12-22", "List Guest B", "CHECKED_IN");
      const third = await bookStayed("109", "2026-12-21", "2026-12-23", "List Guest C", "CHECKED_IN");

      await pay(first.id, "100.00");
      await pay(second.id, "200.00");
      await pay(second.id, "300.00");
      await pay(third.id, "400.00");
      await setPaidAt("2026-12-20");

      const all = await server.call("GET", "/api/payments");
      assert.equal(all.status, 200);
      const allBody = all.body as PaymentListPayload;
      assert.equal(allBody.meta.totalItems, 4);
      assert.equal(allBody.meta.page, 1);
      assert.equal(allBody.meta.pageSize, 50);
      assert.equal(allBody.meta.totalPages, 1);
      assert.equal(allBody.data.length, 4);

      const onlySecond = await server.call("GET", `/api/payments?reservationId=${second.id}`);
      assert.equal(onlySecond.status, 200);
      const onlySecondBody = onlySecond.body as PaymentListPayload;
      assert.equal(onlySecondBody.meta.totalItems, 2);
      for (const row of onlySecondBody.data) {
        assert.equal(row.reservationId, second.id);
      }

      const from = await server.call("GET", "/api/payments?from=2026-12-20");
      assert.equal((from.body as PaymentListPayload).meta.totalItems, 4);

      const to = await server.call("GET", "/api/payments?to=2026-12-19");
      assert.equal((to.body as PaymentListPayload).meta.totalItems, 0);

      const range = await server.call("GET", "/api/payments?from=2026-12-20&to=2026-12-20");
      assert.equal((range.body as PaymentListPayload).meta.totalItems, 4);

      // Pagination meta follows the reservations convention (§4.6).
      const paged = await server.call("GET", "/api/payments?page=2&pageSize=3");
      const pagedBody = paged.body as PaymentListPayload;
      assert.equal(pagedBody.meta.totalItems, 4);
      assert.equal(pagedBody.meta.totalPages, 2);
      assert.equal(pagedBody.meta.page, 2);
      assert.equal(pagedBody.data.length, 1);

      const oversized = await server.call("GET", "/api/payments?pageSize=501");
      assertValidationError(oversized);
      const badPage = await server.call("GET", "/api/payments?page=0");
      assertValidationError(badPage);
    });

    it("orders by paid_at DESC, id DESC", async () => {
      const reservation = await bookStayed("110", "2026-12-05", "2026-12-07", "Order Guest", "CHECKED_IN");
      const first = await pay(reservation.id, "10.00");
      const second = await pay(reservation.id, "20.00");
      const third = await pay(reservation.id, "30.00");

      const list = await server.call("GET", "/api/payments");
      const rows = (list.body as PaymentListPayload).data;
      assert.deepEqual(
        rows.map((row) => row.id),
        [third.body.id, second.body.id, first.body.id],
      );
    });
  });

  describe("PATCH /api/payments/:id/receipt", () => {
    it("issues RCP-<paidAtDay>-0001 on first receipt and is idempotent on second PATCH", async () => {
      const reservation = await bookStayed("111", "2026-12-05", "2026-12-07", "Receipt Guest", "CHECKED_IN");
      const { body } = await pay(reservation.id, "500.00");
      await setPaidAt("2026-03-15");
      const day = "20260315";

      const first = await issueReceipt(body.id);
      assert.equal(first.status, 200, JSON.stringify(first.body));
      const issued = first.body.data as PaymentRecord;
      assert.equal(issued.receiptIssued, true);
      assert.equal(issued.receiptNo, `RCP-${day}-0001`);
      assert.equal(issued.receiptNo?.slice(4, 12), issued.paidAt.slice(0, 10).replace(/-/g, ""));
      assert.ok(issued.receiptIssuedAt);

      const second = await issueReceipt(body.id);
      assert.equal(second.status, 200);
      const again = second.body.data as PaymentRecord;
      assert.equal(again.receiptNo, `RCP-${day}-0001`);
      assert.equal(again.receiptIssuedAt, issued.receiptIssuedAt);
    });

    it("shares the daily counter across payments of the same reservation and different reservations", async () => {
      const sameReservation = await bookStayed("112", "2026-12-05", "2026-12-09", "Counter Guest A", "CHECKED_IN");
      const otherReservation = await bookStayed("113", "2026-12-20", "2026-12-22", "Counter Guest B", "CHECKED_IN");

      const first = await pay(sameReservation.id, "100.00");
      const second = await pay(sameReservation.id, "200.00");
      const third = await pay(otherReservation.id, "300.00");
      await setPaidAt("2026-07-01");
      const day = "20260701";

      const firstReceipt = await issueReceipt(first.body.id);
      assert.equal((firstReceipt.body.data as PaymentRecord).receiptNo, `RCP-${day}-0001`);

      const secondReceipt = await issueReceipt(second.body.id);
      assert.equal((secondReceipt.body.data as PaymentRecord).receiptNo, `RCP-${day}-0002`);

      // Different reservation, same paid_at UTC day → the same daily counter continues.
      const thirdReceipt = await issueReceipt(third.body.id);
      assert.equal((thirdReceipt.body.data as PaymentRecord).receiptNo, `RCP-${day}-0003`);
    });

    it("returns 404 NOT_FOUND for a missing payment", async () => {
      const res = await issueReceipt(999999);
      assert.equal(res.status, 404);
      assert.equal(res.body.error.code, "NOT_FOUND");
    });
  });

  describe("GET /api/accounting/due", () => {
    it("includes CONFIRMED/CHECKED_IN/CHECKED_OUT, excludes CANCELLED, and honours [checkIn, checkOut)", async () => {
      const confirmed = await bookStayed("201", "2026-12-10", "2026-12-13", "Due Guest A", "CONFIRMED");
      const checkedIn = await bookStayed("202", "2026-12-12", "2026-12-15", "Due Guest B", "CHECKED_IN");
      const checkedOut = await bookStayed("301", "2026-12-13", "2026-12-15", "Due Guest C", "CHECKED_OUT");
      const cancelled = await bookStayed("203", "2026-12-10", "2026-12-13", "Due Guest D", "CANCELLED");
      const beforeWindow = await bookStayed("204", "2026-12-05", "2026-12-10", "Due Guest E", "CONFIRMED");
      const afterWindow = await bookStayed("205", "2026-12-16", "2026-12-18", "Due Guest F", "CONFIRMED");

      const res = await server.call("GET", "/api/accounting/due?date=2026-12-12");
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const rows = res.body.data as DueRow[];
      const ids = rows.map((row) => row.reservationId);

      assert.equal(rows.length, 2, JSON.stringify(rows));
      assert.ok(ids.includes(confirmed.id));
      assert.ok(ids.includes(checkedIn.id));
      // checkedOut (12-13→12-15) has not arrived yet on the 12th; asserted below on the 13th.
      for (const absent of [cancelled.id, beforeWindow.id, afterWindow.id, checkedOut.id]) {
        assert.ok(!ids.includes(absent), `reservation ${absent} should be excluded`);
      }

      // checkIn == date is included; the cancelled one that starts then stays excluded.
      const onStart = await server.call("GET", "/api/accounting/due?date=2026-12-10");
      const onStartIds = (onStart.body.data as DueRow[]).map((row) => row.reservationId);
      assert.ok(onStartIds.includes(confirmed.id), "checkIn==date must be included");
      assert.ok(!onStartIds.includes(cancelled.id), "CANCELLED must stay excluded");
      assert.ok(
        !onStartIds.includes(beforeWindow.id),
        "reservation departing on `date` (checkOut==date) is excluded",
      );

      // checkOut == date is excluded: 13 is the confirmed stay's departure day.
      const onEnd = await server.call("GET", "/api/accounting/due?date=2026-12-13");
      const onEndIds = (onEnd.body.data as DueRow[]).map((row) => row.reservationId);
      assert.ok(!onEndIds.includes(confirmed.id), "checkOut==date must be excluded");
      assert.ok(onEndIds.includes(checkedIn.id));
      assert.ok(onEndIds.includes(checkedOut.id), "stay that starts on the 13th is included");

      // The day after the mid stays end: only the reservation with checkIn==date remains.
      const afterEnd = await server.call("GET", "/api/accounting/due?date=2026-12-16");
      const afterEndIds = (afterEnd.body.data as DueRow[]).map((row) => row.reservationId);
      assert.ok(!afterEndIds.includes(beforeWindow.id));
      assert.ok(!afterEndIds.includes(checkedOut.id), "departed on the 15th");
      assert.ok(afterEndIds.includes(afterWindow.id), "checkIn==date must be included");
    });

    it("computes paidAmount, balance, status, lastPaymentId and receipt fields", async () => {
      const reservation = await bookStayed("210", "2026-12-10", "2026-12-13", "Due Math Guest", "CHECKED_IN");
      assert.equal(reservation.totalAmount, "5400.00"); // 3 nights × 1800 (Deluxe)

      const empty = await server.call("GET", "/api/accounting/due?date=2026-12-11");
      const emptyRow = (empty.body.data as DueRow[]).find(
        (row) => row.reservationId === reservation.id,
      );
      assert.ok(emptyRow);
      assert.equal(emptyRow.totalAmount, "5400.00");
      assert.equal(emptyRow.paidAmount, "0.00");
      assert.equal(emptyRow.balance, "5400.00");
      assert.equal(emptyRow.status, "UNPAID");
      assert.equal(emptyRow.lastPaymentId, null);
      assert.equal(emptyRow.receiptIssued, false);
      assert.equal(emptyRow.receiptNo, null);
      assert.equal(emptyRow.nights, 3);
      assert.equal(emptyRow.roomTypeCode, "DELUXE");
      assert.ok(emptyRow.checkinAt, "CHECKED_IN reservation carries checkinAt");

      const first = await pay(reservation.id, "1000.00");
      const second = await pay(reservation.id, "600.50");
      await issueReceipt(second.body.id);

      const partial = await server.call("GET", "/api/accounting/due?date=2026-12-11");
      const partialRow = (partial.body.data as DueRow[]).find(
        (row) => row.reservationId === reservation.id,
      );
      assert.ok(partialRow);
      assert.equal(partialRow.paidAmount, "1600.50");
      assert.equal(partialRow.balance, "3799.50");
      assert.equal(partialRow.status, "UNPAID");
      assert.equal(partialRow.lastPaymentId, second.body.id);
      assert.equal(partialRow.receiptIssued, true);
      assert.ok(partialRow.receiptNo);

      await pay(reservation.id, "3799.50");
      const settled = await server.call("GET", "/api/accounting/due?date=2026-12-11");
      const settledRow = (settled.body.data as DueRow[]).find(
        (row) => row.reservationId === reservation.id,
      );
      assert.ok(settledRow);
      assert.equal(settledRow.paidAmount, "5400.00");
      assert.equal(settledRow.balance, "0.00");
      assert.equal(settledRow.status, "PAID");
      void first;
    });

    it("orders rows by checkIn asc, reservation id asc", async () => {
      const early = await bookStayed("101", "2026-12-08", "2026-12-12", "Due Order A", "CONFIRMED");
      const later = await bookStayed("102", "2026-12-10", "2026-12-14", "Due Order B", "CONFIRMED");

      const res = await server.call("GET", "/api/accounting/due?date=2026-12-11");
      const ids = (res.body.data as DueRow[]).map((row) => row.reservationId);
      assert.ok(ids.indexOf(early.id) < ids.indexOf(later.id));
    });

    it("returns 400 when date is missing or malformed", async () => {
      assertValidationError(await server.call("GET", "/api/accounting/due"));
      assertValidationError(await server.call("GET", "/api/accounting/due?date=2026-13-40"));
      assertValidationError(await server.call("GET", "/api/accounting/due?date=nope"));
    });
  });

  describe("GET /api/accounting/summary", () => {
    it("requires from and to with from <= to", async () => {
      assertValidationError(await server.call("GET", "/api/accounting/summary"));
      assertValidationError(await server.call("GET", "/api/accounting/summary?from=2026-12-01"));
      assertValidationError(await server.call("GET", "/api/accounting/summary?to=2026-12-31"));
      assertValidationError(await server.call("GET", "/api/accounting/summary?from=2026-12-10&to=2026-12-01"));
      assertValidationError(await server.call("GET", "/api/accounting/summary?from=bad&to=2026-12-01"));
    });

    it("computes totals, byMethod, deltas vs the previous window and recent payments", async () => {
      // Previous window 2026-11-24..2026-11-30: one payment with receipt.
      const prevReservation = await bookStayed("207", "2026-11-25", "2026-11-28", "Summary Prev", "CHECKED_IN");
      await pay(prevReservation.id, "1000.00");
      await setPaidAt("2026-11-25");
      const prevPaymentList = await server.call("GET", "/api/payments?from=2026-11-24&to=2026-11-30");
      const prevPayment = (prevPaymentList.body as PaymentListPayload).data[0];
      assert.ok(prevPayment, "previous-window payment must exist after setPaidAt");
      await issueReceipt(prevPayment.id);

      // Current window 2026-12-01..2026-12-07: three payments across methods, two receipts.
      const a = await bookStayed("208", "2026-12-02", "2026-12-04", "Summary A", "CHECKED_IN");
      const b = await bookStayed("209", "2026-12-03", "2026-12-05", "Summary B", "CHECKED_IN");
      const c = await bookStayed("210", "2026-12-04", "2026-12-06", "Summary C", "CHECKED_IN");
      await pay(a.id, "1200.00", "CASH");
      const second = await pay(b.id, "1800.00", "CARD");
      const third = await pay(c.id, "500.25", "TRANSFER");
      await setPaidAt("2026-12-05");
      await issueReceipt(second.body.id);
      await issueReceipt(third.body.id);

      const res = await server.call("GET", "/api/accounting/summary?from=2026-12-01&to=2026-12-07");
      assert.equal(res.status, 200, JSON.stringify(res.body));
      const data = res.body.data as SummaryPayload;

      assert.equal(data.from, "2026-12-01");
      assert.equal(data.to, "2026-12-07");
      assert.equal(data.prevFrom, "2026-11-24");
      assert.equal(data.prevTo, "2026-11-30");
      assert.equal(data.currency, "THB");

      // Uncollected = sum(totalAmount of non-cancelled reservations overlapping the window) − collected.
      // a=3600, b=3600, c=3600 (Deluxe 1800 × 2 nights) → 10800 − 3500.25 = 7299.75
      assert.equal(data.totals.collected, "3500.25");
      assert.equal(data.totals.receiptsIssued, 2);
      assert.equal(data.totals.paymentsCount, 3);
      assert.equal(data.totals.uncollected, "7299.75");

      assert.deepEqual(data.byMethod, [
        { method: "CASH", count: 1, total: "1200.00" },
        { method: "CARD", count: 1, total: "1800.00" },
        { method: "TRANSFER", count: 1, total: "500.25" },
      ]);

      // collected: 3500.25 vs 1000.00 → +250.03%; receipts: 2 vs 1 → +100%.
      assert.equal(data.deltas.collectedPct, 250.03);
      assert.equal(data.deltas.receiptsPct, 100);

      assert.equal(data.recent.length, 3);
      assert.ok(data.recent.every((row) => row.paidAt.slice(0, 10) === "2026-12-05"));
    });

    it("returns null deltas when the previous window has no payments", async () => {
      const reservation = await bookStayed("209", "2026-12-02", "2026-12-04", "No Prev Guest", "CHECKED_IN");
      await pay(reservation.id, "100.00");

      const res = await server.call("GET", "/api/accounting/summary?from=2027-03-01&to=2027-03-07");
      assert.equal(res.status, 200);
      const data = res.body.data as SummaryPayload;
      assert.equal(data.totals.collected, "0.00");
      assert.equal(data.totals.paymentsCount, 0);
      assert.equal(data.deltas.collectedPct, null);
      assert.equal(data.deltas.receiptsPct, null);
      assert.deepEqual(
        data.byMethod.map((row) => row.total),
        ["0.00", "0.00", "0.00"],
      );
    });

    it("builds a 4-month byMonth window ending with the month of `to`", async () => {
      const reservation = await bookStayed("208", "2026-12-02", "2026-12-04", "ByMonth Guest", "CHECKED_IN");
      await pay(reservation.id, "2400.00");
      await setPaidAt("2026-12-03");

      const res = await server.call("GET", "/api/accounting/summary?from=2026-12-01&to=2026-12-07");
      assert.equal(res.status, 200);
      const data = res.body.data as SummaryPayload;

      assert.deepEqual(
        data.byMonth.map((row) => row.month),
        ["2026-09", "2026-10", "2026-11", "2026-12"],
      );
      const december = data.byMonth[3];
      assert.equal(december.revenue, "2400.00");
      assert.equal(december.bookings, 1);
      // 2 room-nights sold of 30 rooms × 31 days = 930 capacity → 0.22%.
      assert.equal(december.occupancyPct, 0.22);

      for (const empty of data.byMonth.slice(0, 3)) {
        assert.equal(empty.revenue, "0.00");
        assert.equal(empty.bookings, 0);
        assert.equal(empty.occupancyPct, 0);
      }
    });

    it("excludes CANCELLED reservations from uncollected and byMonth bookings", async () => {
      await bookStayed("209", "2026-12-02", "2026-12-04", "Cancelled Summary", "CANCELLED");
      const res = await server.call("GET", "/api/accounting/summary?from=2026-12-01&to=2026-12-07");
      assert.equal(res.status, 200);
      const data = res.body.data as SummaryPayload;
      assert.equal(data.totals.uncollected, "0.00");
      assert.equal(data.byMonth[3].bookings, 0);
    });
  });
});
