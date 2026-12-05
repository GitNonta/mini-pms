/**
 * จัดการข้อมูลช่องทาง OTA (Channel Configuration & Room Mapping)
 * รองรับการค้นหาช่องทางพร้อม adapter, ดึงรายการช่องทางทั้งหมด, และอัปเดตการตั้งค่า/mapping แบบ transaction
 */
import { fail } from "../api-error";
import { prisma } from "../db";
import { getOtaAdapter, OTA_CHANNEL_CODES, type OtaChannelAdapter } from "./adapter";
import {
  formatChannelCard,
  type OtaChannelRecord,
  type PatchChannelInput,
  type ResolvedOtaChannel,
} from "./schemas";

export async function resolveChannel(rawCode: string): Promise<ResolvedOtaChannel> {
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

export async function listChannels() {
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

  return channels.flatMap((channel) => {
    const adapter = getOtaAdapter(channel.code);
    if (!adapter) return [];
    return [formatChannelCard(channel, adapter, roomTypes, countBySource.get(channel.code) ?? 0)];
  });
}

export async function updateChannelConfig(
  channel: OtaChannelRecord,
  adapter: OtaChannelAdapter,
  body: PatchChannelInput,
) {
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

  return formatChannelCard(updatedChannel, adapter, roomTypes, reservationCount);
}
