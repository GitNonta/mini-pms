import { Router } from "express";
import { fail } from "../api-error";
import { prisma } from "../db";
import { money } from "../serialize";
import { parse, positiveId, updateRoomTypeBody } from "../validation";

export const roomTypeRoutes = Router();

roomTypeRoutes.get("/", async (_req, res) => {
  const roomTypes = await prisma.roomType.findMany({ orderBy: { id: "asc" } });
  res.json({
    data: roomTypes.map((roomType) => ({
      id: roomType.id,
      code: roomType.code,
      name: roomType.name,
      basePrice: money(roomType.basePrice),
      maxGuests: roomType.maxGuests,
    })),
  });
});

roomTypeRoutes.patch("/:id", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  const patch = parse(updateRoomTypeBody, req.body);

  const existing = await prisma.roomType.findUnique({ where: { id }, select: { id: true } });
  if (!existing) fail(404, "NOT_FOUND", `Room type ${id} does not exist.`, { id });

  const updated = await prisma.roomType.update({ where: { id }, data: patch });
  res.json({
    data: {
      id: updated.id,
      code: updated.code,
      name: updated.name,
      basePrice: money(updated.basePrice),
      maxGuests: updated.maxGuests,
    },
  });
});
