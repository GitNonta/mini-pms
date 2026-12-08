import { Router } from "express";
import { fail, isUniqueViolation } from "../api-error";
import { prisma } from "../db";
import { money, toRoom } from "../serialize";
import {
  availabilityQuery,
  createRoomBody,
  housekeepingBody,
  parse,
  parseIsoDate,
  positiveId,
  updateRoomBody,
} from "../validation";

export const roomRoutes = Router();

const HOUSEKEEPING_TRANSITIONS: Record<string, string[]> = {
  DIRTY: ["CLEANING"],
  CLEANING: ["CLEAN", "DIRTY"],
  CLEAN: ["DIRTY"],
};

roomRoutes.get("/", async (_req, res) => {
  const rooms = await prisma.room.findMany({
    include: { roomType: true },
    orderBy: { roomNumber: "asc" },
  });
  res.json({ data: rooms.map(toRoom) });
});

// ต้องลงทะเบียนก่อนเส้นทาง "/:id" ใด ๆ (API_CONTRACT.md §4.4)
roomRoutes.get("/available", async (req, res) => {
  const { checkIn, checkOut } = parse(availabilityQuery, req.query);
  if (checkOut <= checkIn) {
    fail(400, "INVALID_DATE_RANGE", "checkOut must be after checkIn.", { checkIn, checkOut });
  }

  const rooms = await prisma.room.findMany({
    where: {
      isActive: true,
      operationalStatus: "ACTIVE",
      reservations: {
        none: {
          status: { not: "CANCELLED" },
          checkIn: { lt: parseIsoDate(checkOut) },
          checkOut: { gt: parseIsoDate(checkIn) },
        },
      },
    },
    include: { roomType: true },
    orderBy: { roomNumber: "asc" },
  });

  res.json({
    data: rooms.map((room) => ({
      id: room.id,
      roomNumber: room.roomNumber,
      basePrice: money(room.roomType.basePrice),
      housekeepingStatus: room.housekeepingStatus,
      // ความจุสูงสุดของห้อง (ใช้ค่าที่ตั้งรายห้องซึ่งสืบทอดจากประเภทห้อง)
      maxGuests: room.maxGuests,
    })),
  });
});

roomRoutes.post("/", async (req, res) => {
  const input = parse(createRoomBody, req.body);

  const roomType = await prisma.roomType.findUnique({
    where: { id: input.roomTypeId },
    select: { id: true },
  });
  if (!roomType) {
    fail(400, "VALIDATION_ERROR", `Room type ${input.roomTypeId} does not exist.`, {
      roomTypeId: input.roomTypeId,
    });
  }

  const taken = await prisma.room.findUnique({
    where: { roomNumber: input.roomNumber },
    select: { id: true },
  });
  if (taken) {
    fail(409, "ROOM_NUMBER_TAKEN", `Room number ${input.roomNumber} is already used.`, {
      roomNumber: input.roomNumber,
    });
  }

  try {
    const created = await prisma.room.create({
      data: {
        roomNumber: input.roomNumber,
        roomTypeId: input.roomTypeId,
        ...(input.maxGuests === undefined ? {} : { maxGuests: input.maxGuests }),
        ...(input.isActive === undefined ? {} : { isActive: input.isActive }),
        ...(input.operationalStatus === undefined
          ? {}
          : { operationalStatus: input.operationalStatus }),
      },
      include: { roomType: true },
    });
    res.status(201).json({ data: toRoom(created) });
  } catch (error) {
    if (isUniqueViolation(error)) {
      fail(409, "ROOM_NUMBER_TAKEN", `Room number ${input.roomNumber} is already used.`, {
        roomNumber: input.roomNumber,
      });
    }
    throw error;
  }
});

roomRoutes.patch("/:id", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  const patch = parse(updateRoomBody, req.body);

  const existing = await prisma.room.findUnique({ where: { id }, select: { id: true } });
  if (!existing) fail(404, "ROOM_NOT_FOUND", `Room ${id} does not exist.`, { id });

  if (patch.roomTypeId !== undefined) {
    const roomType = await prisma.roomType.findUnique({
      where: { id: patch.roomTypeId },
      select: { id: true },
    });
    if (!roomType) {
      fail(400, "VALIDATION_ERROR", `Room type ${patch.roomTypeId} does not exist.`, {
        roomTypeId: patch.roomTypeId,
      });
    }
  }

  if (patch.roomNumber !== undefined) {
    const taken = await prisma.room.findFirst({
      where: { roomNumber: patch.roomNumber, id: { not: id } },
      select: { id: true },
    });
    if (taken) {
      fail(409, "ROOM_NUMBER_TAKEN", `Room number ${patch.roomNumber} is already used.`, {
        roomNumber: patch.roomNumber,
      });
    }
  }

  // ย้ายประเภทห้อง: ถ้าห้องยังไม่เคยตั้งจำนวนแขกเอง (ใช้ค่าตามประเภทเดิมอยู่)
  // ให้ได้จำนวนแขกของประเภทใหม่ด้วย เพื่อไม่ติดค่าเดิมค้างไว้
  try {
    const updated = await prisma.room.update({
      where: { id },
      data: patch,
      include: { roomType: true },
    });
    res.json({ data: toRoom(updated) });
  } catch (error) {
    if (isUniqueViolation(error)) {
      fail(409, "ROOM_NUMBER_TAKEN", `Room number ${patch.roomNumber} is already used.`, {
        roomNumber: patch.roomNumber,
      });
    }
    throw error;
  }
});

roomRoutes.patch("/:id/housekeeping", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  const { status } = parse(housekeepingBody, req.body);

  const updated = await prisma.$transaction(async (tx) => {
    const room = await tx.room.findUnique({
      where: { id },
      include: { roomType: true },
    });
    if (!room) fail(404, "ROOM_NOT_FOUND", `Room ${id} does not exist.`, { id });

    const allowed = HOUSEKEEPING_TRANSITIONS[room.housekeepingStatus] ?? [];
    if (!allowed.includes(status)) {
      fail(
        409,
        "INVALID_STATUS_TRANSITION",
        `Room ${room.roomNumber} cannot move from ${room.housekeepingStatus} to ${status}.`,
        {
          roomNumber: room.roomNumber,
          currentStatus: room.housekeepingStatus,
          requestedStatus: status,
        },
      );
    }

    await tx.housekeepingLog.create({
      data: {
        roomId: id,
        previousStatus: room.housekeepingStatus,
        newStatus: status,
      },
    });

    return tx.room.update({
      where: { id },
      data: { housekeepingStatus: status },
      include: { roomType: true },
    });
  });

  res.json({ data: toRoom(updated) });
});
