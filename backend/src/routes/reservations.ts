import { Router } from "express";
import { fail } from "../api-error";
import { prisma } from "../db";
import {
  createReservation,
  changeReservationStatus,
  updateReservation,
} from "../reservations";
import { toReservation } from "../serialize";
import {
  createReservationBody,
  listReservationsQuery,
  parse,
  parseIsoDate,
  positiveId,
  statusBody,
  updateReservationBody,
} from "../validation";

export const reservationRoutes = Router();

type ReservationWhere = NonNullable<
  Parameters<typeof prisma.reservation.findMany>[0]
>["where"];

reservationRoutes.get("/", async (req, res) => {
  const query = parse(listReservationsQuery, req.query);
  if (Boolean(query.from) !== Boolean(query.to)) {
    fail(400, "VALIDATION_ERROR", "Provide both from and to, or neither.");
  }

  const where: ReservationWhere = {
    ...(query.roomId === undefined ? {} : { roomId: query.roomId }),
    ...(query.status === undefined ? {} : { status: query.status }),
    ...(query.from && query.to
      ? {
          checkIn: { lt: parseIsoDate(query.to) },
          checkOut: { gt: parseIsoDate(query.from) },
        }
      : {}),
    ...(query.checkInOn === undefined ? {} : { checkIn: parseIsoDate(query.checkInOn) }),
    ...(query.checkOutOn === undefined ? {} : { checkOut: parseIsoDate(query.checkOutOn) }),
  };

  const [totalItems, rows] = await Promise.all([
    prisma.reservation.count({ where }),
    prisma.reservation.findMany({
      where,
      include: { room: { include: { roomType: true } }, guest: true },
      orderBy: [{ checkIn: "asc" }, { room: { roomNumber: "asc" } }],
      skip: (query.page - 1) * query.pageSize,
      take: query.pageSize,
    }),
  ]);

  res.json({
    data: rows.map(toReservation),
    meta: {
      page: query.page,
      pageSize: query.pageSize,
      totalItems,
      totalPages: Math.ceil(totalItems / query.pageSize),
    },
  });
});

reservationRoutes.get("/:id", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  const reservation = await prisma.reservation.findUnique({
    where: { id },
    include: { room: { include: { roomType: true } }, guest: true },
  });
  if (!reservation) {
    fail(404, "RESERVATION_NOT_FOUND", `Reservation ${id} does not exist.`, { id });
  }
  res.json({ data: toReservation(reservation) });
});

reservationRoutes.post("/", async (req, res) => {
  const input = parse(createReservationBody, req.body);
  if (input.checkOut <= input.checkIn) {
    fail(400, "INVALID_DATE_RANGE", "checkOut must be after checkIn.", {
      checkIn: input.checkIn,
      checkOut: input.checkOut,
    });
  }
  const created = await prisma.$transaction((tx) => createReservation(tx, input));
  res.status(201).json({ data: toReservation(created) });
});

reservationRoutes.patch("/:id", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  if (Object.keys(req.body ?? {}).length === 0) {
    fail(400, "VALIDATION_ERROR", "Provide at least one field to update.");
  }
  const patch = parse(updateReservationBody, req.body);
  const updated = await prisma.$transaction((tx) => updateReservation(tx, id, patch));
  res.json({ data: toReservation(updated) });
});

reservationRoutes.patch("/:id/status", async (req, res) => {
  const id = positiveId.parse(req.params.id);
  const { status } = parse(statusBody, req.body);
  const updated = await prisma.$transaction((tx) =>
    changeReservationStatus(tx, id, status),
  );
  res.json({ data: toReservation(updated) });
});
