/**
 * คำนวณห้องว่างตามประเภทห้องสำหรับ OTA และซิงก์จำนวนห้องว่างออกไปยังช่องทาง OTA (Outbound Sync)
 * พร้อมบันทึกผลลัพธ์ลงตาราง OtaSyncLog และอัปเดตสถานะการซิงก์ล่าสุดของช่องทาง
 */
import { ApiError, fail } from "../api-error";
import { prisma } from "../db";
import { money, toIsoDate } from "../serialize";
import { parseIsoDate } from "../validation";
import type { OtaChannelAdapter } from "./adapter";
import { DEFAULT_SYNC_WINDOW_DAYS, type OtaChannelRecord } from "./schemas";

export function addDaysIso(baseIso: string, days: number): string {
  const date = parseIsoDate(baseIso);
  date.setUTCDate(date.getUTCDate() + days);
  return toIsoDate(date);
}

export async function computeChannelAvailability(channelId: number, from: string, to: string) {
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

export async function syncChannelAvailability(
  channel: OtaChannelRecord,
  adapter: OtaChannelAdapter,
  range?: { from?: string; to?: string },
) {
  const from = range?.from ?? toIsoDate(new Date());
  const to = range?.to ?? addDaysIso(from, DEFAULT_SYNC_WINDOW_DAYS);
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

    return {
      channel: channel.code,
      mode: result.mode,
      from,
      to,
      pushedRoomTypes: result.pushedRoomTypes,
      summary: result.summary,
      syncedAt: syncedAt.toISOString(),
      inventory,
    };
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
}
