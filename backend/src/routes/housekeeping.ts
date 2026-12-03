import { Router } from "express";
import { z } from "zod";
import { prisma } from "../db";
import { housekeepingStatuses, parse } from "../validation";

export const housekeepingRoutes = Router();

housekeepingRoutes.get("/rooms", async (req, res) => {
  const status =
    req.query.status === undefined
      ? undefined
      : parse(z.enum(housekeepingStatuses), req.query.status);

  const rooms = await prisma.room.findMany({
    where: { isActive: true, ...(status === undefined ? {} : { housekeepingStatus: status }) },
    include: {
      roomType: true,
      logs: { orderBy: { createdAt: "desc" }, take: 1 },
    },
    orderBy: { roomNumber: "asc" },
  });

  res.json({
    data: rooms.map((room) => ({
      id: room.id,
      roomNumber: room.roomNumber,
      roomType: { code: room.roomType.code, name: room.roomType.name },
      operationalStatus: room.operationalStatus,
      housekeepingStatus: room.housekeepingStatus,
      statusChangedAt: room.logs[0]?.createdAt.toISOString() ?? null,
    })),
  });
});
