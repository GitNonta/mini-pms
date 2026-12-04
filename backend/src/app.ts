import express from "express";
import { errorHandler, notFoundHandler, requestId } from "./api-error";
import { housekeepingRoutes } from "./routes/housekeeping";
import { importRoutes } from "./routes/imports";
import { reportRoutes } from "./routes/reports";
import { reservationRoutes } from "./routes/reservations";
import { roomTypeRoutes } from "./routes/room-types";
import { roomRoutes } from "./routes/rooms";

export const app = express();

app.use(express.json({ limit: "100kb" }));
app.use(requestId);

app.use("/api/room-types", roomTypeRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/reservations", reservationRoutes);
app.use("/api/housekeeping", housekeepingRoutes);
app.use("/api/imports", importRoutes);
app.use("/api/reports", reportRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
