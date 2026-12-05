import express from "express";
import { errorHandler, notFoundHandler, requestId } from "./api-error";
import { prisma } from "./db";
import { expirePendingHolds } from "./reservations";
import { accountingRoutes } from "./routes/accounting";
import { housekeepingRoutes } from "./routes/housekeeping";
import { importRoutes } from "./routes/imports";
import { otaRoutes } from "./routes/ota";
import { paymentRoutes } from "./routes/payments";
import { reportRoutes } from "./routes/reports";
import { reservationRoutes } from "./routes/reservations";
import { roomTypeRoutes } from "./routes/room-types";
import { roomRoutes } from "./routes/rooms";

export const app = express();

app.use(
  express.json({
    limit: "100kb",
    verify: (req, _res, buf) => {
      (req as express.Request & { rawBody?: Buffer }).rawBody = buf;
    },
  }),
);
app.use(requestId);

// คืนห้องที่ถือไว้ครบ 15 นาทีแล้วแต่ยังไม่ยืนยัน ก่อนประมวลผลคำขอใด ๆ เพื่อให้ทุกคำขอเห็นข้อมูลจริง (ADR-020)
// ถ้า sweep ล้มเหลวก็ปล่อยผ่าน เพราะการหมดอายุจะถูกเก็บกวาดในคำขอถัดไป
app.use("/api", (_req, _res, next) => {
  prisma.$transaction((tx) => expirePendingHolds(tx)).then(
    () => next(),
    () => next(),
  );
});

app.use("/api/room-types", roomTypeRoutes);
app.use("/api/rooms", roomRoutes);
app.use("/api/reservations", reservationRoutes);
app.use("/api/housekeeping", housekeepingRoutes);
app.use("/api/imports", importRoutes);
app.use("/api/payments", paymentRoutes);
app.use("/api/accounting", accountingRoutes);
app.use("/api/reports", reportRoutes);
app.use("/api/ota", otaRoutes);

app.use(notFoundHandler);
app.use(errorHandler);
