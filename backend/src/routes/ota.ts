import { Router, type Request } from "express";
import { z } from "zod";
import { ApiError, fail, isUniqueViolation } from "../api-error";
import { prisma } from "../db";
import {
  getOtaAdapter,
  OTA_CHANNEL_CODES,
  type OtaChannelAdapter,
  type OtaChannelCode,
} from "../ota/adapter";
import { buildRoomIcal } from "../ota/ical";
import {
  changeReservationStatus,
  createReservation,
  reservationInclude,
} from "../reservations";
import { money, toIsoDate, toReservation } from "../serialize";
import { isoDate, parse, parseIsoDate, positiveId } from "../validation";

export const otaRoutes = Router();

const patchChannelBody = z.object({
  enabled: z.boolean().optional(),
  propertyId: z.string().trim().max(100).nullish(),
  roomMappings: z
    .array(
      z.object({
        roomTypeId: z.number().int().positive(),
        externalRoomTypeId: z.string().trim().max(100),
        externalRatePlanId: z.string().trim().max(100).nullish(),
      }),
    )
    .optional(),
});

const availabilityRangeQuery = z.object({
  from: isoDate,
  to: isoDate,
});

const syncChannelBody = z
  .object({
    from: isoDate.optional(),
    to: isoDate.optional(),
  })
  .optional();

const webhookBookingCreatedBody = z
  .object({
    event: z.literal("BOOKING_CREATED"),
    externalBookingId: z.string().trim().min(1).max(100),
    guestName: z.string().trim().min(1).max(200),
    checkIn: isoDate,
    checkOut: isoDate,
    guestCount: z.coerce.number().int().positive().default(1),
    phone: z.string().trim().max(50).nullish(),
    email: z.string().trim().max(200).nullish(),
    notes: z.string().max(4000).nullish(),
    roomId: z.number().int().positive().optional(),
    externalRoomTypeId: z.string().trim().min(1).max(100).optional(),
    roomTypeCode: z.string().trim().min(1).max(20).optional(),
  })
  .refine(
    (body) =>
      body.roomId !== undefined ||
      body.externalRoomTypeId !== undefined ||
      body.roomTypeCode !== undefined,
    "Provide one of roomId, externalRoomTypeId, or roomTypeCode.",
  );

const webhookBookingCancelledBody = z.object({
  event: z.literal("BOOKING_CANCELLED"),
  externalBookingId: z.string().trim().min(1).max(100),
});

const webhookBody = z.discriminatedUnion("event", [
  webhookBookingCreatedBody,
  webhookBookingCancelledBody,
]);

const logsQuery = z.object({
  channel: z
    .string()
    .trim()
    .transform((v) => v.toUpperCase())
    .pipe(z.enum(OTA_CHANNEL_CODES))
    .optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

function addDaysIso(baseIso: string, days: number): string {
  const date = parseIsoDate(baseIso);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

async function resolveChannel(rawCode: string): Promise<{
  adapter: OtaChannelAdapter;
  channel: {
    id: number;
    code: OtaChannelCode;
    name: string;
    enabled: boolean;
    propertyId: string | null;
    lastSyncAt: Date | null;
    lastSyncStatus: string;
    mappings: Array<{
      roomTypeId: number;
      externalRoomTypeId: string;
      externalRatePlanId: string | null;
    }>;
  };
}> {
  const adapter = getOtaAdapter(rawCode);
  if (!adapter) {
    fail(404, "CHANNEL_NOT_FOUND", `OTA channel ${rawCode} does not exist.`, { code: rawCode });
  }

  const channel = await prisma.otaChannel.findUnique({
    where: { code: adapter.code },
    include: { mappings: true },
  });
  if (!channel) {
    fail(404, "CHANNEL_NOT_FOUND", `OTA channel ${rawCode} does not exist.`, { code: rawCode });
  }

  return {
    adapter,
    channel: {
      ...channel,
      code: adapter.code,
    },
  };
}

function formatChannelCard(
  channel: {
    id: number;
    code: string;
    name: string;
    enabled: boolean;
    propertyId: string | null;
    lastSyncAt: Date | null;
    lastSyncStatus: string;
    mappings: Array<{
      roomTypeId: number;
      externalRoomTypeId: string;
      externalRatePlanId: string | null;
    }>;
  },
  adapter: OtaChannelAdapter,
  roomTypes: Array<{ id: number; code: string; name: string }>,
  reservationCount: number,
) {
  const mappingByRoomTypeId = new Map(channel.mappings.map((m) => [m.roomTypeId, m]));

  return {
    id: channel.id,
    code: channel.code,
    name: channel.name,
    enabled: channel.enabled,
    propertyId: channel.propertyId,
    apiKeyConfigured: adapter.isApiKeyConfigured(),
    webhookSecretConfigured: adapter.isWebhookSecretConfigured(),
    mode: adapter.getMode(),
    apiKeyEnvVar: adapter.apiKeyEnvVar,
    webhookSecretEnvVar: adapter.webhookSecretEnvVar,
    lastSyncAt: channel.lastSyncAt ? channel.lastSyncAt.toISOString() : null,
    lastSyncStatus: channel.lastSyncStatus,
    reservationCount,
    roomMappings: roomTypes.map((rt) => {
      const mapping = mappingByRoomTypeId.get(rt.id);
      return {
        roomTypeId: rt.id,
        roomTypeCode: rt.code,
        roomTypeName: rt.name,
        externalRoomTypeId: mapping?.externalRoomTypeId ?? "",
        externalRatePlanId: mapping?.externalRatePlanId ?? null,
      };
    }),
  };
}

async function computeChannelAvailability(channelId: number, from: string, to: string) {
  if (to <= from) {
    fail(400, "INVALID_DATE_RANGE", "to must be after from.", { from, to });
  }

  const fromDate = parseIsoDate(from);
  const toDate = parseIsoDate(to);

  const [roomTypes, availableRooms] = await Promise.all([
    prisma.roomType.findMany({
      include: {
        otaMappings: { where: { channelId } },
      },
      orderBy: { id: "asc" },
    }),
    prisma.room.findMany({
      where: {
        isActive: true,
        operationalStatus: "ACTIVE",
        reservations: {
          none: {
            status: { not: "CANCELLED" },
            checkIn: { lt: toDate },
            checkOut: { gt: fromDate },
          },
        },
      },
      select: { id: true, roomTypeId: true },
    }),
  ]);

  const countByRoomType = new Map<number, number>();
  for (const room of availableRooms) {
    countByRoomType.set(room.roomTypeId, (countByRoomType.get(room.roomTypeId) ?? 0) + 1);
  }

  return roomTypes.map((rt) => {
    const mapping = rt.otaMappings[0];
    return {
      roomTypeId: rt.id,
      roomTypeCode: rt.code,
      roomTypeName: rt.name,
      basePrice: money(rt.basePrice),
      availableCount: countByRoomType.get(rt.id) ?? 0,
      externalRoomTypeId: mapping?.externalRoomTypeId ?? null,
      externalRatePlanId: mapping?.externalRatePlanId ?? null,
    };
  });
}

otaRoutes.get("/channels", async (_req, res) => {
  const [channels, roomTypes, reservationCounts] = await Promise.all([
    prisma.otaChannel.findMany({
      include: { mappings: true },
      orderBy: { id: "asc" },
    }),
    prisma.roomType.findMany({ orderBy: { id: "asc" } }),
    prisma.reservation.groupBy({
      by: ["source"],
      where: {
        source: { in: [...OTA_CHANNEL_CODES] },
        status: { not: "CANCELLED" },
      },
      _count: { _all: true },
    }),
  ]);

  const countBySource = new Map(reservationCounts.map((row) => [row.source, row._count._all]));

  const data = channels.flatMap((channel) => {
    const adapter = getOtaAdapter(channel.code);
    if (!adapter) return [];
    return [
      formatChannelCard(channel, adapter, roomTypes, countBySource.get(channel.code) ?? 0),
    ];
  });

  res.json({ data });
});

otaRoutes.patch("/channels/:code", async (req, res) => {
  const { adapter, channel } = await resolveChannel(req.params.code);
  const body = parse(patchChannelBody, req.body);

  if (body.roomMappings && body.roomMappings.length > 0) {
    const requestedIds = [...new Set(body.roomMappings.map((m) => m.roomTypeId))];
    const existingTypes = await prisma.roomType.findMany({
      where: { id: { in: requestedIds } },
      select: { id: true },
    });
    const existingSet = new Set(existingTypes.map((rt) => rt.id));
    const missingId = requestedIds.find((id) => !existingSet.has(id));
    if (missingId !== undefined) {
      fail(400, "VALIDATION_ERROR", `Room type ${missingId} does not exist.`, {
        roomTypeId: missingId,
      });
    }
  }

  const updatedChannel = await prisma.$transaction(async (tx) => {
    const nextPropertyId =
      body.propertyId === undefined
        ? undefined
        : body.propertyId === null || body.propertyId === ""
          ? null
          : body.propertyId;

    await tx.otaChannel.update({
      where: { id: channel.id },
      data: {
        ...(body.enabled === undefined ? {} : { enabled: body.enabled }),
        ...(nextPropertyId === undefined ? {} : { propertyId: nextPropertyId }),
        updatedAt: new Date(),
      },
    });

    if (body.roomMappings) {
      for (const mapping of body.roomMappings) {
        if (mapping.externalRoomTypeId === "") {
          await tx.otaRoomMapping.deleteMany({
            where: { channelId: channel.id, roomTypeId: mapping.roomTypeId },
          });
        } else {
          const ratePlanId =
            mapping.externalRatePlanId === undefined ||
            mapping.externalRatePlanId === null ||
            mapping.externalRatePlanId === ""
              ? null
              : mapping.externalRatePlanId;
          await tx.otaRoomMapping.upsert({
            where: {
              channelId_roomTypeId: {
                channelId: channel.id,
                roomTypeId: mapping.roomTypeId,
              },
            },
            create: {
              channelId: channel.id,
              roomTypeId: mapping.roomTypeId,
              externalRoomTypeId: mapping.externalRoomTypeId,
              externalRatePlanId: ratePlanId,
            },
            update: {
              externalRoomTypeId: mapping.externalRoomTypeId,
              externalRatePlanId: ratePlanId,
            },
          });
        }
      }
    }

    return tx.otaChannel.findUniqueOrThrow({
      where: { id: channel.id },
      include: { mappings: true },
    });
  });

  const [roomTypes, reservationCount] = await Promise.all([
    prisma.roomType.findMany({ orderBy: { id: "asc" } }),
    prisma.reservation.count({
      where: { source: channel.code, status: { not: "CANCELLED" } },
    }),
  ]);

  res.json({
    data: formatChannelCard(updatedChannel, adapter, roomTypes, reservationCount),
  });
});

otaRoutes.get("/channels/:code/availability", async (req, res) => {
  const { channel } = await resolveChannel(req.params.code);
  const { from, to } = parse(availabilityRangeQuery, req.query);
  const inventory = await computeChannelAvailability(channel.id, from, to);

  res.json({
    data: {
      channel: channel.code,
      from,
      to,
      inventory,
    },
  });
});

otaRoutes.post("/channels/:code/sync", async (req, res) => {
  const { adapter, channel } = await resolveChannel(req.params.code);
  const body = parse(syncChannelBody, req.body);

  const from = body?.from ?? toIsoDate(new Date());
  const to = body?.to ?? addDaysIso(from, 30);
  const inventory = await computeChannelAvailability(channel.id, from, to);

  try {
    const result = await adapter.pushAvailability({
      propertyId: channel.propertyId,
      from,
      to,
      inventory,
    });

    const syncedAt = new Date();
    await prisma.$transaction([
      prisma.otaSyncLog.create({
        data: {
          channelId: channel.id,
          direction: "OUTBOUND_AVAILABILITY",
          status: "SUCCESS",
          summary: result.summary,
          payload: {
            mode: result.mode,
            from,
            to,
            pushedRoomTypes: result.pushedRoomTypes,
          },
        },
      }),
      prisma.otaChannel.update({
        where: { id: channel.id },
        data: {
          lastSyncAt: syncedAt,
          lastSyncStatus: "SUCCESS",
          updatedAt: syncedAt,
        },
      }),
    ]);

    res.json({
      data: {
        channel: channel.code,
        mode: result.mode,
        from,
        to,
        pushedRoomTypes: result.pushedRoomTypes,
        summary: result.summary,
        syncedAt: syncedAt.toISOString(),
        inventory,
      },
    });
  } catch (error) {
    const errorCode = error instanceof ApiError ? error.code : "INTERNAL_ERROR";
    const summary = error instanceof Error ? error.message : "Outbound availability sync failed.";
    await prisma.$transaction([
      prisma.otaSyncLog.create({
        data: {
          channelId: channel.id,
          direction: "OUTBOUND_AVAILABILITY",
          status: "FAILED",
          errorCode,
          summary,
          payload: { from, to },
        },
      }),
      prisma.otaChannel.update({
        where: { id: channel.id },
        data: {
          lastSyncStatus: "FAILED",
          updatedAt: new Date(),
        },
      }),
    ]);
    throw error;
  }
});

otaRoutes.post("/channels/:code/webhook", async (req, res) => {
  const { adapter, channel } = await resolveChannel(req.params.code);

  const rawBody =
    (req as Request & { rawBody?: Buffer }).rawBody ?? JSON.stringify(req.body ?? {});
  const signature = req.header("x-ota-signature");

  if (!adapter.verifyWebhookSignature(rawBody, signature)) {
    await prisma.otaSyncLog.create({
      data: {
        channelId: channel.id,
        direction: "INBOUND_BOOKING",
        status: "FAILED",
        errorCode: "INVALID_WEBHOOK_SIGNATURE",
        summary: "Rejected webhook: invalid or missing HMAC signature.",
      },
    });
    fail(401, "INVALID_WEBHOOK_SIGNATURE", "Invalid or missing x-ota-signature header.");
  }

  const body = parse(webhookBody, req.body);

  if (body.event === "BOOKING_CREATED") {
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
      res.status(200).json({
        data: {
          deduplicated: true,
          reservation: toReservation(existing),
        },
      });
      return;
    }

    if (body.checkOut <= body.checkIn) {
      fail(400, "INVALID_DATE_RANGE", "checkOut must be after checkIn.", {
        checkIn: body.checkIn,
        checkOut: body.checkOut,
      });
    }

    let targetRoomId = body.roomId;

    if (targetRoomId === undefined) {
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

      targetRoomId = availableRoom.id;
    }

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

      res.status(201).json({
        data: {
          deduplicated: false,
          reservation: toReservation(created),
        },
      });
      return;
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
          res.status(200).json({
            data: {
              deduplicated: true,
              reservation: toReservation(concurrent),
            },
          });
          return;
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

  // BOOKING_CANCELLED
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
    res.status(200).json({
      data: {
        deduplicated: true,
        reservation: toReservation(existing),
      },
    });
    return;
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

    res.status(200).json({
      data: {
        deduplicated: false,
        reservation: toReservation(cancelled),
      },
    });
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
});

otaRoutes.get("/logs", async (req, res) => {
  const query = parse(logsQuery, req.query);

  const logs = await prisma.otaSyncLog.findMany({
    where: query.channel ? { channel: { code: query.channel } } : {},
    include: {
      channel: { select: { code: true, name: true } },
    },
    orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    take: query.limit,
  });

  res.json({
    data: logs.map((log) => ({
      id: log.id,
      channelCode: log.channel.code,
      channelName: log.channel.name,
      direction: log.direction,
      status: log.status,
      externalBookingId: log.externalBookingId,
      reservationId: log.reservationId,
      summary: log.summary,
      errorCode: log.errorCode,
      payload: log.payload,
      createdAt: log.createdAt.toISOString(),
    })),
  });
});

otaRoutes.get("/ical/:roomId", async (req, res) => {
  const rawRoomId = String(req.params.roomId).replace(/\.ics$/i, "");
  const roomId = positiveId.parse(rawRoomId);

  const room = await prisma.room.findUnique({
    where: { id: roomId },
    include: { roomType: { select: { name: true } } },
  });
  if (!room) {
    fail(404, "ROOM_NOT_FOUND", `Room ${roomId} does not exist.`, { roomId });
  }

  const reservations = await prisma.reservation.findMany({
    where: {
      roomId: room.id,
      status: { not: "CANCELLED" },
    },
    orderBy: [{ checkIn: "asc" }, { id: "asc" }],
    select: {
      reservationCode: true,
      checkIn: true,
      checkOut: true,
      status: true,
      source: true,
    },
  });

  const ical = buildRoomIcal(
    {
      id: room.id,
      roomNumber: room.roomNumber,
      roomTypeName: room.roomType.name,
    },
    reservations.map((r) => ({
      reservationCode: r.reservationCode,
      checkIn: toIsoDate(r.checkIn),
      checkOut: toIsoDate(r.checkOut),
      status: r.status,
      source: r.source,
    })),
  );

  res.setHeader("Content-Type", "text/calendar; charset=utf-8");
  res.setHeader("Content-Disposition", `inline; filename="room-${room.roomNumber}.ics"`);
  res.send(ical);
});
