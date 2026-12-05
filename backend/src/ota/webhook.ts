/**
 * ประมวลผล Inbound Webhook จาก OTA ทั้งการตรวจลายเซ็น HMAC-SHA256
 * และการจัดการเหตุการณ์ BOOKING_CREATED / BOOKING_CANCELLED แบบ idempotent พร้อมรับมือ overbooking conflict
 */
import { ApiError, fail, isUniqueViolation } from "../api-error";
import { prisma } from "../db";
import {
  changeReservationStatus,
  createReservation,
  reservationInclude,
} from "../reservations";
import { toReservation } from "../serialize";
import { parseIsoDate } from "../validation";
import type { OtaChannelAdapter } from "./adapter";
import type {
  OtaChannelRecord,
  WebhookBookingCancelledInput,
  WebhookBookingCreatedInput,
  WebhookEventInput,
} from "./schemas";

export interface WebhookProcessResult {
  statusCode: 200 | 201;
  data: {
    deduplicated: boolean;
    reservation: ReturnType<typeof toReservation>;
  };
}

export async function verifyWebhookSignatureOrFail(
  adapter: OtaChannelAdapter,
  channelId: number,
  rawBody: Buffer | string,
  signature: string | undefined,
): Promise<void> {
  if (adapter.verifyWebhookSignature(rawBody, signature)) {
    return;
  }

  await prisma.otaSyncLog.create({
    data: {
      channelId,
      direction: "INBOUND_BOOKING",
      status: "FAILED",
      errorCode: "INVALID_WEBHOOK_SIGNATURE",
      summary: "Rejected webhook: invalid or missing HMAC signature.",
    },
  });
  fail(401, "INVALID_WEBHOOK_SIGNATURE", "Invalid or missing x-ota-signature header.");
}

async function resolveTargetRoomId(
  channel: OtaChannelRecord,
  body: WebhookBookingCreatedInput,
): Promise<number> {
  if (body.roomId !== undefined) {
    return body.roomId;
  }

  let roomTypeId: number | undefined;

  if (body.externalRoomTypeId) {
    const mapping = await prisma.otaRoomMapping.findFirst({
      where: {
        channelId: channel.id,
        externalRoomTypeId: body.externalRoomTypeId,
      },
      select: { roomTypeId: true },
    });
    if (mapping) {
      roomTypeId = mapping.roomTypeId;
    }
  }

  if (roomTypeId === undefined && body.roomTypeCode) {
    const roomType = await prisma.roomType.findUnique({
      where: { code: body.roomTypeCode.toUpperCase() },
      select: { id: true },
    });
    if (roomType) {
      roomTypeId = roomType.id;
    }
  }

  if (roomTypeId === undefined) {
    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_BOOKING",
        status: "FAILED",
        externalBookingId: body.externalBookingId,
        errorCode: "VALIDATION_ERROR",
        summary: `Could not resolve room type for external booking ${body.externalBookingId}.`,
      },
    });
    fail(
      400,
      "VALIDATION_ERROR",
      "Could not resolve a mapped room type for externalRoomTypeId or roomTypeCode.",
      {
        externalRoomTypeId: body.externalRoomTypeId ?? null,
        roomTypeCode: body.roomTypeCode ?? null,
      },
    );
  }

  const availableRoom = await prisma.room.findFirst({
    where: {
      roomTypeId,
      isActive: true,
      operationalStatus: "ACTIVE",
      reservations: {
        none: {
          status: { not: "CANCELLED" },
          checkIn: { lt: parseIsoDate(body.checkOut) },
          checkOut: { gt: parseIsoDate(body.checkIn) },
        },
      },
    },
    orderBy: { roomNumber: "asc" },
    select: { id: true },
  });

  if (!availableRoom) {
    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_BOOKING",
        status: "CONFLICT",
        externalBookingId: body.externalBookingId,
        errorCode: "RESERVATION_CONFLICT",
        summary: `No available room for ${body.externalBookingId} (${body.checkIn} to ${body.checkOut}).`,
        payload: {
          event: body.event,
          roomTypeId,
          checkIn: body.checkIn,
          checkOut: body.checkOut,
        },
      },
    });
    fail(
      409,
      "RESERVATION_CONFLICT",
      "No available room of the requested type for the selected dates.",
      { roomTypeId, checkIn: body.checkIn, checkOut: body.checkOut },
    );
  }

  return availableRoom.id;
}

async function handleBookingCreated(
  channel: OtaChannelRecord,
  body: WebhookBookingCreatedInput,
): Promise<WebhookProcessResult> {
  const existing = await prisma.reservation.findFirst({
    where: {
      source: channel.code,
      externalBookingId: body.externalBookingId,
    },
    include: reservationInclude,
  });

  if (existing) {
    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_BOOKING",
        status: "SKIPPED",
        externalBookingId: body.externalBookingId,
        reservationId: existing.id,
        summary: `Duplicate webhook ignored for ${body.externalBookingId} (${existing.reservationCode}).`,
      },
    });
    return {
      statusCode: 200,
      data: {
        deduplicated: true,
        reservation: toReservation(existing),
      },
    };
  }

  if (body.checkOut <= body.checkIn) {
    fail(400, "INVALID_DATE_RANGE", "checkOut must be after checkIn.", {
      checkIn: body.checkIn,
      checkOut: body.checkOut,
    });
  }

  const targetRoomId = await resolveTargetRoomId(channel, body);

  try {
    const created = await prisma.$transaction((tx) =>
      createReservation(tx, {
        roomId: targetRoomId,
        guestName: body.guestName,
        phone: body.phone ?? null,
        email: body.email ?? null,
        checkIn: body.checkIn,
        checkOut: body.checkOut,
        guestCount: body.guestCount,
        notes: body.notes ?? null,
        source: channel.code,
        externalBookingId: body.externalBookingId,
        status: "CONFIRMED",
      }),
    );

    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_BOOKING",
        status: "SUCCESS",
        externalBookingId: body.externalBookingId,
        reservationId: created.id,
        summary: `Created ${created.reservationCode} for room ${created.room.roomNumber} (${body.checkIn} to ${body.checkOut}).`,
        payload: {
          event: body.event,
          roomId: created.room.id,
          checkIn: body.checkIn,
          checkOut: body.checkOut,
        },
      },
    });

    return {
      statusCode: 201,
      data: {
        deduplicated: false,
        reservation: toReservation(created),
      },
    };
  } catch (error) {
    if (isUniqueViolation(error)) {
      const concurrent = await prisma.reservation.findFirst({
        where: {
          source: channel.code,
          externalBookingId: body.externalBookingId,
        },
        include: reservationInclude,
      });
      if (concurrent) {
        await prisma.otaSyncLog.create({
          data: {
            channelId: channel.id,
            direction: "INBOUND_BOOKING",
            status: "SKIPPED",
            externalBookingId: body.externalBookingId,
            reservationId: concurrent.id,
            summary: `Duplicate webhook ignored for ${body.externalBookingId} (${concurrent.reservationCode}).`,
          },
        });
        return {
          statusCode: 200,
          data: {
            deduplicated: true,
            reservation: toReservation(concurrent),
          },
        };
      }
    }

    if (error instanceof ApiError) {
      await prisma.otaSyncLog.create({
        data: {
          channelId: channel.id,
          direction: "INBOUND_BOOKING",
          status: error.code === "RESERVATION_CONFLICT" ? "CONFLICT" : "FAILED",
          externalBookingId: body.externalBookingId,
          errorCode: error.code,
          summary: error.message,
          payload: {
            event: body.event,
            roomId: targetRoomId,
            checkIn: body.checkIn,
            checkOut: body.checkOut,
          },
        },
      });
      throw error;
    }

    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_BOOKING",
        status: "FAILED",
        externalBookingId: body.externalBookingId,
        errorCode: "INTERNAL_ERROR",
        summary: error instanceof Error ? error.message : "Failed to ingest OTA booking.",
      },
    });
    throw error;
  }
}

async function handleBookingCancelled(
  channel: OtaChannelRecord,
  body: WebhookBookingCancelledInput,
): Promise<WebhookProcessResult> {
  const existing = await prisma.reservation.findFirst({
    where: {
      source: channel.code,
      externalBookingId: body.externalBookingId,
    },
    include: reservationInclude,
  });

  if (!existing) {
    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_CANCEL",
        status: "FAILED",
        externalBookingId: body.externalBookingId,
        errorCode: "RESERVATION_NOT_FOUND",
        summary: `Cancellation failed: booking ${body.externalBookingId} not found.`,
      },
    });
    fail(
      404,
      "RESERVATION_NOT_FOUND",
      `Reservation for external booking ${body.externalBookingId} does not exist.`,
      { externalBookingId: body.externalBookingId },
    );
  }

  if (existing.status === "CANCELLED") {
    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_CANCEL",
        status: "SKIPPED",
        externalBookingId: body.externalBookingId,
        reservationId: existing.id,
        summary: `Booking ${body.externalBookingId} (${existing.reservationCode}) is already cancelled.`,
      },
    });
    return {
      statusCode: 200,
      data: {
        deduplicated: true,
        reservation: toReservation(existing),
      },
    };
  }

  try {
    const cancelled = await prisma.$transaction((tx) =>
      changeReservationStatus(tx, existing.id, "CANCELLED"),
    );

    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_CANCEL",
        status: "SUCCESS",
        externalBookingId: body.externalBookingId,
        reservationId: cancelled.id,
        summary: `Cancelled ${cancelled.reservationCode} via ${channel.code} webhook.`,
      },
    });

    return {
      statusCode: 200,
      data: {
        deduplicated: false,
        reservation: toReservation(cancelled),
      },
    };
  } catch (error) {
    const errorCode = error instanceof ApiError ? error.code : "INTERNAL_ERROR";
    const summary = error instanceof Error ? error.message : "Failed to cancel OTA booking.";
    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_CANCEL",
        status: "FAILED",
        externalBookingId: body.externalBookingId,
        reservationId: existing.id,
        errorCode,
        summary,
      },
    });
    throw error;
  }
}

export async function processWebhookEvent(
  channel: OtaChannelRecord,
  body: WebhookEventInput,
): Promise<WebhookProcessResult> {
  if (body.event === "BOOKING_CREATED") {
    return handleBookingCreated(channel, body);
  }
  return handleBookingCancelled(channel, body);
}
