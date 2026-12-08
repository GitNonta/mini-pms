import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";
import {
  disconnectTestDb,
  findRoomByNumber,
  resetAndSeed,
  startTestServer,
  type ApiCall,
  type TestResponse,
  type TestServer,
} from "./helpers/test-env";

interface RoomTypeSummary {
  id: number;
  code: string;
  name: string;
  basePrice: string;
}

interface OtaRoomMappingItem {
  roomTypeId: number;
  roomTypeCode?: string;
  externalRoomTypeId: string;
  externalRatePlanId: string | null;
}

interface OtaChannelCard {
  code: string;
  name?: string;
  apiKeyConfigured: boolean;
  webhookSecretConfigured: boolean;
  mode: string;
  enabled: boolean;
  propertyId: string | null;
  roomMappings: OtaRoomMappingItem[];
  reservationCount: number;
  lastSyncAt: string | null;
  lastSyncStatus: string | null;
}

interface OtaSyncLogItem {
  id: number;
  channelCode?: string;
  direction: string;
  status: string;
  externalBookingId: string | null;
  reservationId: number | null;
  summary: string;
  errorCode: string | null;
}

const OTA_ENV_KEYS = [
  "AGODA_API_KEY",
  "AGODA_WEBHOOK_SECRET",
  "BOOKING_COM_API_KEY",
  "BOOKING_COM_WEBHOOK_SECRET",
] as const;

function assertError(res: TestResponse, status: number, code: string): void {
  assert.equal(
    res.status,
    status,
    `Expected HTTP ${status} (${code}), got ${res.status}: ${JSON.stringify(res.body)}`,
  );
  assert.equal(res.body?.error?.code, code);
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

async function postWebhookWithHeaders(
  baseUrl: string,
  channelCode: string,
  payload: unknown,
  headers: Record<string, string> = {},
): Promise<TestResponse> {
  const rawBody = JSON.stringify(payload);
  const response = await fetch(`${baseUrl}/api/ota/channels/${channelCode}/webhook`, {
    method: "POST",
    headers: {
      "content-type": "application/json",
      ...headers,
    },
    body: rawBody,
  });
  const text = await response.text();
  let body: unknown = null;
  if (text.length > 0) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return {
    status: response.status,
    body,
    headers: response.headers,
  };
}

function extractRoomTypeAvailabilityCount(
  data: unknown,
  roomTypeCode: string,
  roomTypeId: number,
): number {
  const container = data as {
    inventory?: Array<{
      roomTypeId?: number;
      roomTypeCode?: string;
      availableCount?: number;
    }>;
  };
  const inventory = container?.inventory;
  assert.ok(Array.isArray(inventory), `Expected data.inventory array: ${JSON.stringify(data)}`);

  const entry = inventory.find(
    (item) => item.roomTypeCode === roomTypeCode || item.roomTypeId === roomTypeId,
  );
  assert.ok(
    entry,
    `Room type ${roomTypeCode} (id=${roomTypeId}) not found in data.inventory: ${JSON.stringify(data)}`,
  );
  assert.equal(
    typeof entry.availableCount,
    "number",
    `Expected numeric availableCount for ${roomTypeCode}: ${JSON.stringify(entry)}`,
  );
  return entry.availableCount as number;
}

describe("OTA Channel Integration (API_CONTRACT.md §4.15, ADR-027)", () => {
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

  it("GET /api/ota/channels returns AGODA and BOOKING_COM in SANDBOX_SIMULATION with 3 room type mapping slots each", async () => {
    const res = await server.call("GET", "/api/ota/channels");
    assert.equal(res.status, 200, JSON.stringify(res.body));

    const channels = res.body.data as OtaChannelCard[];
    assert.ok(Array.isArray(channels));

    const agoda = channels.find((c) => c.code === "AGODA");
    const booking = channels.find((c) => c.code === "BOOKING_COM");
    assert.ok(agoda, "Expected AGODA channel card");
    assert.ok(booking, "Expected BOOKING_COM channel card");

    for (const channel of [agoda, booking]) {
      assert.equal(channel.apiKeyConfigured, false);
      assert.equal(channel.webhookSecretConfigured, false);
      assert.equal(channel.mode, "SANDBOX_SIMULATION");
      assert.equal(channel.enabled, false);
      assert.equal(channel.reservationCount, 0);
      assert.equal(channel.roomMappings.length, 3);
    }
  });

  it("PATCH /api/ota/channels/AGODA updates config and room mappings; unknown channel returns 404 CHANNEL_NOT_FOUND", async () => {
    const roomTypes = await getRoomTypesByCode(server.call);

    const patchRes = await server.call("PATCH", "/api/ota/channels/AGODA", {
      enabled: true,
      propertyId: "AGD-9901",
      roomMappings: [
        { roomTypeId: roomTypes.STANDARD.id, externalRoomTypeId: "AGD-STD-1" },
        { roomTypeId: roomTypes.SUITE.id, externalRoomTypeId: "AGD-STE-1" },
      ],
    });
    assert.equal(patchRes.status, 200, JSON.stringify(patchRes.body));

    const updated = patchRes.body.data as OtaChannelCard;
    assert.equal(updated.code, "AGODA");
    assert.equal(updated.enabled, true);
    assert.equal(updated.propertyId, "AGD-9901");

    const stdMap = updated.roomMappings.find((m) => m.roomTypeId === roomTypes.STANDARD.id);
    const steMap = updated.roomMappings.find((m) => m.roomTypeId === roomTypes.SUITE.id);
    assert.equal(stdMap?.externalRoomTypeId, "AGD-STD-1");
    assert.equal(steMap?.externalRoomTypeId, "AGD-STE-1");

    const unknownRes = await server.call("PATCH", "/api/ota/channels/UNKNOWN_OTA", {
      enabled: true,
    });
    assertError(unknownRes, 404, "CHANNEL_NOT_FOUND");
  });

  it("GET /api/ota/channels/AGODA/availability reflects bookings and OUT_OF_SERVICE rooms, and rejects reversed dates", async () => {
    const roomTypes = await getRoomTypesByCode(server.call);
    const room301 = await findRoomByNumber(server.call, "301");
    const room302 = await findRoomByNumber(server.call, "302");

    const initialRes = await server.call(
      "GET",
      "/api/ota/channels/AGODA/availability?from=2027-02-01&to=2027-02-03",
    );
    assert.equal(initialRes.status, 200, JSON.stringify(initialRes.body));
    const initialSuites = extractRoomTypeAvailabilityCount(
      initialRes.body.data,
      "SUITE",
      roomTypes.SUITE.id,
    );
    assert.equal(initialSuites, 2);

    // Book room 301 on the queried dates -> Suite availability drops by 1
    const bookRes = await server.call("POST", "/api/reservations", {
      roomId: room301.id,
      guestName: "Availability Check Guest",
      checkIn: "2027-02-01",
      checkOut: "2027-02-03",
      guestCount: 2,
    });
    assert.equal(bookRes.status, 201, JSON.stringify(bookRes.body));

    const afterBookRes = await server.call(
      "GET",
      "/api/ota/channels/AGODA/availability?from=2027-02-01&to=2027-02-03",
    );
    assert.equal(afterBookRes.status, 200, JSON.stringify(afterBookRes.body));
    const afterBookSuites = extractRoomTypeAvailabilityCount(
      afterBookRes.body.data,
      "SUITE",
      roomTypes.SUITE.id,
    );
    assert.equal(afterBookSuites, initialSuites - 1);

    // Mark room 302 OUT_OF_SERVICE -> Suite availability drops by 1 again (to 0)
    const oosRes = await server.call("PATCH", `/api/rooms/${room302.id}`, {
      operationalStatus: "OUT_OF_SERVICE",
    });
    assert.equal(oosRes.status, 200, JSON.stringify(oosRes.body));

    const afterOosRes = await server.call(
      "GET",
      "/api/ota/channels/AGODA/availability?from=2027-02-01&to=2027-02-03",
    );
    assert.equal(afterOosRes.status, 200, JSON.stringify(afterOosRes.body));
    const afterOosSuites = extractRoomTypeAvailabilityCount(
      afterOosRes.body.data,
      "SUITE",
      roomTypes.SUITE.id,
    );
    assert.equal(afterOosSuites, 0);

    // Reversed dates -> 400 INVALID_DATE_RANGE
    const badRangeRes = await server.call(
      "GET",
      "/api/ota/channels/AGODA/availability?from=2027-02-05&to=2027-02-03",
    );
    assertError(badRangeRes, 400, "INVALID_DATE_RANGE");
  });

  it("POST /api/ota/channels/AGODA/sync runs in SIMULATED mode, updates lastSyncAt/lastSyncStatus, and writes an OUTBOUND_AVAILABILITY log", async () => {
    const syncRes = await server.call("POST", "/api/ota/channels/AGODA/sync", {
      from: "2027-02-01",
      to: "2027-02-05",
    });
    assert.equal(syncRes.status, 200, JSON.stringify(syncRes.body));
    assert.equal(syncRes.body.data.mode, "SIMULATED");

    const channelsRes = await server.call("GET", "/api/ota/channels");
    assert.equal(channelsRes.status, 200, JSON.stringify(channelsRes.body));
    const agoda = (channelsRes.body.data as OtaChannelCard[]).find((c) => c.code === "AGODA");
    assert.ok(agoda);
    assert.ok(typeof agoda.lastSyncAt === "string" && agoda.lastSyncAt.length > 0);
    assert.equal(agoda.lastSyncStatus, "SUCCESS");

    const logsRes = await server.call("GET", "/api/ota/logs?channel=AGODA");
    assert.equal(logsRes.status, 200, JSON.stringify(logsRes.body));
    const logs = logsRes.body.data as OtaSyncLogItem[];
    assert.ok(
      logs.some((log) => log.direction === "OUTBOUND_AVAILABILITY" && log.status === "SUCCESS"),
      `Expected OUTBOUND_AVAILABILITY log in ${JSON.stringify(logs)}`,
    );
  });

  it("POST /api/ota/channels/AGODA/webhook handles BOOKING_CREATED, idempotent retry, and overbooking protection", async () => {
    const roomTypes = await getRoomTypesByCode(server.call);

    const mapRes = await server.call("PATCH", "/api/ota/channels/AGODA", {
      enabled: true,
      propertyId: "AGD-9901",
      roomMappings: [{ roomTypeId: roomTypes.SUITE.id, externalRoomTypeId: "AGD-STE-1" }],
    });
    assert.equal(mapRes.status, 200, JSON.stringify(mapRes.body));

    const booking1Payload = {
      event: "BOOKING_CREATED",
      externalBookingId: "AGD-BK-1001",
      externalRoomTypeId: "AGD-STE-1",
      guestName: "Agoda Guest One",
      phone: "+66811111111",
      email: "agoda1@example.com",
      checkIn: "2027-03-10",
      checkOut: "2027-03-12",
      guestCount: 2,
    };

    const firstRes = await server.call("POST", "/api/ota/channels/AGODA/webhook", booking1Payload);
    assert.equal(firstRes.status, 201, JSON.stringify(firstRes.body));

    const firstReservation = firstRes.body.data.reservation ?? firstRes.body.data;
    assert.equal(firstReservation.source, "AGODA");
    assert.equal(firstReservation.externalBookingId, "AGD-BK-1001");
    assert.equal(firstReservation.nightlyRate, "3500.00");
    assert.ok(
      firstReservation.room.roomNumber === "301" || firstReservation.room.roomNumber === "302",
      `Expected Suite room 301 or 302, got ${firstReservation.room?.roomNumber}`,
    );

    // Idempotent retry: same externalBookingId returns 200 with deduplicated: true and no duplicate reservation
    const retryRes = await server.call("POST", "/api/ota/channels/AGODA/webhook", booking1Payload);
    assert.equal(retryRes.status, 200, JSON.stringify(retryRes.body));
    assert.equal(retryRes.body.data.deduplicated, true);
    assert.equal(retryRes.body.data.reservation.id, firstReservation.id);

    const listAfterRetry = await server.call("GET", "/api/reservations?pageSize=50");
    assert.equal(listAfterRetry.status, 200, JSON.stringify(listAfterRetry.body));
    assert.equal(listAfterRetry.body.meta.totalItems, 1);

    // Book the second Suite room on the same dates -> succeeds (201)
    const secondRes = await server.call("POST", "/api/ota/channels/AGODA/webhook", {
      event: "BOOKING_CREATED",
      externalBookingId: "AGD-BK-1002",
      externalRoomTypeId: "AGD-STE-1",
      guestName: "Agoda Guest Two",
      checkIn: "2027-03-10",
      checkOut: "2027-03-12",
      guestCount: 2,
    });
    assert.equal(secondRes.status, 201, JSON.stringify(secondRes.body));
    const secondReservation = secondRes.body.data.reservation ?? secondRes.body.data;
    assert.notEqual(secondReservation.room.roomNumber, firstReservation.room.roomNumber);

    // 3rd Suite booking on the same dates -> 409 RESERVATION_CONFLICT + CONFLICT log entry
    const thirdRes = await server.call("POST", "/api/ota/channels/AGODA/webhook", {
      event: "BOOKING_CREATED",
      externalBookingId: "AGD-BK-1003",
      externalRoomTypeId: "AGD-STE-1",
      guestName: "Agoda Guest Three",
      checkIn: "2027-03-10",
      checkOut: "2027-03-12",
      guestCount: 2,
    });
    assertError(thirdRes, 409, "RESERVATION_CONFLICT");

    const logsRes = await server.call("GET", "/api/ota/logs?channel=AGODA");
    assert.equal(logsRes.status, 200, JSON.stringify(logsRes.body));
    const logs = logsRes.body.data as OtaSyncLogItem[];
    assert.ok(
      logs.some(
        (log) =>
          log.status === "CONFLICT" &&
          (log.externalBookingId === "AGD-BK-1003" || log.errorCode === "RESERVATION_CONFLICT"),
      ),
      `Expected CONFLICT log entry for AGD-BK-1003 in ${JSON.stringify(logs)}`,
    );
  });

  it("POST /api/ota/channels/AGODA/webhook enforces HMAC-SHA256 x-ota-signature when AGODA_WEBHOOK_SECRET is configured", async () => {
    const roomTypes = await getRoomTypesByCode(server.call);
    const mapRes = await server.call("PATCH", "/api/ota/channels/AGODA", {
      enabled: true,
      roomMappings: [{ roomTypeId: roomTypes.SUITE.id, externalRoomTypeId: "AGD-STE-1" }],
    });
    assert.equal(mapRes.status, 200, JSON.stringify(mapRes.body));

    const payload = {
      event: "BOOKING_CREATED",
      externalBookingId: "AGD-HMAC-1",
      externalRoomTypeId: "AGD-STE-1",
      guestName: "Signed Webhook Guest",
      checkIn: "2027-03-20",
      checkOut: "2027-03-22",
      guestCount: 2,
    };

    const previousSecret = process.env.AGODA_WEBHOOK_SECRET;
    process.env.AGODA_WEBHOOK_SECRET = "test_secret_123";
    try {
      // Missing signature -> 401 INVALID_WEBHOOK_SIGNATURE
      const missingSigRes = await postWebhookWithHeaders(server.baseUrl, "AGODA", payload);
      assertError(missingSigRes, 401, "INVALID_WEBHOOK_SIGNATURE");

      // Invalid signature -> 401 INVALID_WEBHOOK_SIGNATURE
      const badSigRes = await postWebhookWithHeaders(server.baseUrl, "AGODA", payload, {
        "x-ota-signature": "0000000000000000000000000000000000000000000000000000000000000000",
      });
      assertError(badSigRes, 401, "INVALID_WEBHOOK_SIGNATURE");

      // Valid HMAC-SHA256 signature -> 201
      const rawBody = JSON.stringify(payload);
      const validSignature = createHmac("sha256", "test_secret_123")
        .update(rawBody)
        .digest("hex");

      const validSigRes = await postWebhookWithHeaders(server.baseUrl, "AGODA", payload, {
        "x-ota-signature": validSignature,
      });
      assert.equal(validSigRes.status, 201, JSON.stringify(validSigRes.body));
      const reservation = validSigRes.body.data.reservation ?? validSigRes.body.data;
      assert.equal(reservation.externalBookingId, "AGD-HMAC-1");
    } finally {
      if (previousSecret === undefined) {
        delete process.env.AGODA_WEBHOOK_SECRET;
      } else {
        process.env.AGODA_WEBHOOK_SECRET = previousSecret;
      }
    }
  });

  it("POST /api/ota/channels/BOOKING_COM/webhook cancels an existing booking and deduplicates repeat cancellations", async () => {
    const roomTypes = await getRoomTypesByCode(server.call);
    const mapRes = await server.call("PATCH", "/api/ota/channels/BOOKING_COM", {
      enabled: true,
      propertyId: "BDC-7701",
      roomMappings: [{ roomTypeId: roomTypes.SUITE.id, externalRoomTypeId: "BDC-STE-1" }],
    });
    assert.equal(mapRes.status, 200, JSON.stringify(mapRes.body));

    const createRes = await server.call("POST", "/api/ota/channels/BOOKING_COM/webhook", {
      event: "BOOKING_CREATED",
      externalBookingId: "BDC-BK-2001",
      externalRoomTypeId: "BDC-STE-1",
      guestName: "Booking.com Guest",
      checkIn: "2027-04-01",
      checkOut: "2027-04-03",
      guestCount: 2,
    });
    assert.equal(createRes.status, 201, JSON.stringify(createRes.body));
    const created = createRes.body.data.reservation ?? createRes.body.data;
    assert.equal(created.source, "BOOKING_COM");
    const bookedRoomNumber = created.room.roomNumber as string;

    // First cancel -> 200, deduplicated: false, status: CANCELLED
    const cancelRes = await server.call("POST", "/api/ota/channels/BOOKING_COM/webhook", {
      event: "BOOKING_CANCELLED",
      externalBookingId: "BDC-BK-2001",
    });
    assert.equal(cancelRes.status, 200, JSON.stringify(cancelRes.body));
    assert.equal(cancelRes.body.data.deduplicated, false);
    assert.equal(cancelRes.body.data.reservation.status, "CANCELLED");

    // Verify room is released and available again for the same dates
    const availRes = await server.call(
      "GET",
      "/api/rooms/available?checkIn=2027-04-01&checkOut=2027-04-03",
    );
    assert.equal(availRes.status, 200, JSON.stringify(availRes.body));
    const availableRooms = availRes.body.data as Array<{ roomNumber: string }>;
    assert.ok(
      availableRooms.some((r) => r.roomNumber === bookedRoomNumber),
      `Expected cancelled room ${bookedRoomNumber} to be available again`,
    );

    // Repeat cancel -> 200, deduplicated: true, status: CANCELLED
    const repeatCancelRes = await server.call("POST", "/api/ota/channels/BOOKING_COM/webhook", {
      event: "BOOKING_CANCELLED",
      externalBookingId: "BDC-BK-2001",
    });
    assert.equal(repeatCancelRes.status, 200, JSON.stringify(repeatCancelRes.body));
    assert.equal(repeatCancelRes.body.data.deduplicated, true);
    assert.equal(repeatCancelRes.body.data.reservation.status, "CANCELLED");
  });

  it("GET /api/ota/ical/:roomId.ics returns RFC 5545 calendar excluding CANCELLED bookings, and 404 for unknown room", async () => {
    const room301 = await findRoomByNumber(server.call, "301");

    // Active reservation (should appear in iCal)
    const activeRes = await server.call("POST", "/api/reservations", {
      roomId: room301.id,
      guestName: "Active iCal Guest",
      checkIn: "2027-05-10",
      checkOut: "2027-05-12",
      guestCount: 2,
    });
    assert.equal(activeRes.status, 201, JSON.stringify(activeRes.body));
    const activeCode = activeRes.body.data.reservationCode as string;

    // Cancelled reservation (must be excluded from iCal)
    const toCancelRes = await server.call("POST", "/api/reservations", {
      roomId: room301.id,
      guestName: "Cancelled iCal Guest",
      checkIn: "2027-05-20",
      checkOut: "2027-05-22",
      guestCount: 2,
    });
    assert.equal(toCancelRes.status, 201, JSON.stringify(toCancelRes.body));
    const cancelledId = toCancelRes.body.data.id as number;
    const cancelledCode = toCancelRes.body.data.reservationCode as string;

    const cancelStatusRes = await server.call("PATCH", `/api/reservations/${cancelledId}/status`, {
      status: "CANCELLED",
    });
    assert.equal(cancelStatusRes.status, 200, JSON.stringify(cancelStatusRes.body));

    const icalRes = await server.call("GET", `/api/ota/ical/${room301.id}.ics`);
    assert.equal(icalRes.status, 200, JSON.stringify(icalRes.body));
    const contentType = icalRes.headers.get("content-type") ?? "";
    assert.match(contentType, /text\/calendar/i);

    const icalText = String(icalRes.body);
    assert.ok(icalText.includes("BEGIN:VCALENDAR"), "Missing BEGIN:VCALENDAR");
    assert.ok(icalText.includes("END:VCALENDAR"), "Missing END:VCALENDAR");
    assert.ok(icalText.includes("BEGIN:VEVENT"), "Missing BEGIN:VEVENT");
    assert.ok(
      icalText.includes(activeCode) || icalText.includes("20270510"),
      `Expected active booking (${activeCode} / 20270510) in iCal feed`,
    );
    assert.ok(
      !icalText.includes(cancelledCode) && !icalText.includes("20270520"),
      `Expected cancelled booking (${cancelledCode} / 20270520) to be excluded from iCal feed`,
    );

    const unknownRoomRes = await server.call("GET", "/api/ota/ical/999999.ics");
    assertError(unknownRoomRes, 404, "ROOM_NOT_FOUND");
  });
});
