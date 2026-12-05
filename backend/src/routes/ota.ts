/**
 * Express router สำหรับเชื่อมต่อ OTA (Agoda, Booking.com):
 * จัดการช่องทาง/mapping, เช็กห้องว่าง, ซิงก์ออก, รับ webhook, ดูประวัติซิงก์ และส่งออก iCal รายห้อง
 */
import { Router, type Request } from "express";
import { fail } from "../api-error";
import { prisma } from "../db";
import { computeChannelAvailability, syncChannelAvailability } from "../ota/availability";
import { listChannels, resolveChannel, updateChannelConfig } from "../ota/channels";
import { buildRoomIcal } from "../ota/ical";
import {
  availabilityRangeQuery,
  formatSyncLog,
  logsQuery,
  patchChannelBody,
  syncChannelBody,
  webhookBody,
} from "../ota/schemas";
import { processWebhookEvent, verifyWebhookSignatureOrFail } from "../ota/webhook";
import { toIsoDate } from "../serialize";
import { parse, positiveId } from "../validation";

export const otaRoutes = Router();

// ---------------------------------------------------------------------------
// 1. ช่องทาง OTA และตั้งค่า Room Mapping
// ---------------------------------------------------------------------------

otaRoutes.get("/channels", async (_req, res) => {
  const data = await listChannels();
  res.json({ data });
});

otaRoutes.patch("/channels/:code", async (req, res) => {
  const { adapter, channel } = await resolveChannel(req.params.code);
  const body = parse(patchChannelBody, req.body);
  const data = await updateChannelConfig(channel, adapter, body);
  res.json({ data });
});

// ---------------------------------------------------------------------------
// 2. เช็กห้องว่างและซิงก์ออกไปยัง OTA (Outbound Availability)
// ---------------------------------------------------------------------------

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
  const data = await syncChannelAvailability(channel, adapter, body);
  res.json({ data });
});

// ---------------------------------------------------------------------------
// 3. รับ Webhook จาก OTA (Inbound Booking / Cancellation)
// ---------------------------------------------------------------------------

otaRoutes.post("/channels/:code/webhook", async (req, res) => {
  const { adapter, channel } = await resolveChannel(req.params.code);

  const rawBody =
    (req as Request & { rawBody?: Buffer }).rawBody ?? JSON.stringify(req.body ?? {});
  const signature = req.header("x-ota-signature");

  await verifyWebhookSignatureOrFail(adapter, channel.id, rawBody, signature);

  const body = parse(webhookBody, req.body);
  const result = await processWebhookEvent(channel, body);
  res.status(result.statusCode).json({ data: result.data });
});

// ---------------------------------------------------------------------------
// 4. ประวัติการซิงก์ (Sync Logs)
// ---------------------------------------------------------------------------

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

  res.json({ data: logs.map(formatSyncLog) });
});

// ---------------------------------------------------------------------------
// 5. ส่งออกปฏิทิน iCal รายห้อง
// ---------------------------------------------------------------------------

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
