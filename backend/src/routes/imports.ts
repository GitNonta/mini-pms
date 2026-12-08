import { Router } from "express";
import multer from "multer";
import { ApiError, fail, isOverlapViolation } from "../api-error";
import { parseCsv } from "../csv";
import { prisma } from "../db";
import { createReservation } from "../reservations";
import { emailSchema, guestNameSchema, importableStatuses, isRealDate, notesSchema, parseIsoDate, positiveId } from "../validation";

export const importRoutes = Router();

const MAX_BYTES = 2 * 1024 * 1024;
const REQUIRED_COLUMNS = ["roomNumber", "guestName", "checkIn", "checkOut"] as const;

/** แปลงเบอร์ในไฟล์นำเข้าเป็นรูปแบบสากล E.164 ตัด 0 ข้างหน้าอัตโนมัติ
 * รับได้ทั้ง "+66812345678" (ผ่านตรง ๆ), "0812345678"/"081-234-5678" (เติม +66 ตัด 0 ให้)
 * และคอลัมน์ countryCode เช่น "66" หรือ "+66" สำหรับแขกต่างชาติ — คืน null ถ้ารูปแบบใช้ไม่ได้ */
export function normalizeImportPhone(phone: string, countryCode?: string): string | null {
  const digits = phone.replace(/[\s().\-]/g, "");
  if (/^\+[1-9]\d{7,14}$/.test(digits)) return digits;
  const ccRaw = (countryCode ?? "").trim();
  const cc = /^\+?\d{1,3}$/.test(ccRaw) ? ccRaw.replace(/\D/g, "") : "";
  if (cc) {
    const local = digits.replace(/^0+/, "");
    return /^\d{7,15}$/.test(local) ? `+${cc}${local}` : null;
  }
  // ไม่ระบุรหัสประเทศ: เลขท้องถิ่นนำหน้า 0 ถือเป็นไทย (+66)
  if (/^0\d{8,9}$/.test(digits)) return `+66${digits.replace(/^0+/, "")}`;
  return null;
}

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: MAX_BYTES, files: 1 },
  fileFilter: (_req, file, cb) => {
    const looksLikeCsv = /\.csv$/i.test(file.originalname);
    if (looksLikeCsv) {
      cb(null, true);
      return;
    }
    cb(new ApiError(415, "UNSUPPORTED_FILE_TYPE", "Upload a .csv file."));
  },
});

type RoomRow = {
  id: number;
  roomNumber: string;
  isActive: boolean;
  operationalStatus: string;
};

type RowVerdict = {
  errors: string[];
  message: string;
  room?: RoomRow;
  checkIn: string;
  checkOut: string;
  guestCount: number;
  status: string;
};

async function validateRow(
  raw: Record<string, string>,
  roomsByNumber: Map<string, RoomRow>,
  accepted: { roomId: number; checkIn: string; checkOut: string }[],
): Promise<RowVerdict> {
  const errors: string[] = [];
  const messages: string[] = [];
  const roomNumber = raw.roomNumber ?? "";
  const room = roomsByNumber.get(roomNumber);
  const checkIn = raw.checkIn ?? "";
  const checkOut = raw.checkOut ?? "";

  if (!room) {
    errors.push("ROOM_NOT_FOUND");
    messages.push(`Unknown room number "${roomNumber}".`);
  }
  if (!(raw.guestName ?? "")) {
    errors.push("VALIDATION_ERROR");
    messages.push("guestName is required.");
  } else {
    const guestName = guestNameSchema.safeParse(raw.guestName);
    if (!guestName.success) {
      errors.push("VALIDATION_ERROR");
      messages.push(`guestName "${raw.guestName}" is not a valid guest name.`);
    }
  }
  if (raw.phone) {
    // ผ่อน CSV ที่กรอกเบอร์ท้องถิ่นนำหน้า 0 (เช่น 081-234-5678): ระบบแปลงเป็นรูปแบบสากล + ตัด 0 ให้เอง
    // มีคอลัมน์ countryCode (เช่น 66, 81, 44) ใช้สำหรับแขกต่างชาติ ไม่งั้นเลขท้องถิ่นถือเป็นไทย +66
    const normalizedPhone = normalizeImportPhone(raw.phone, raw.countryCode);
    if (!normalizedPhone) {
      errors.push("VALIDATION_ERROR");
      messages.push(
        `phone "${raw.phone}" is not a valid international number (e.g. +66812345678); local numbers must start with 0.`,
      );
    } else {
      raw.phone = normalizedPhone;
    }
  }
  if (raw.email) {
    const email = emailSchema.safeParse(raw.email);
    if (!email.success) {
      errors.push("VALIDATION_ERROR");
      messages.push(`email "${raw.email}" is not a valid email address.`);
    }
  }
  if (raw.notes && !notesSchema.safeParse(raw.notes).success) {
    errors.push("VALIDATION_ERROR");
    messages.push("notes contain disallowed control or invisible characters.");
  }
  if (!isRealDate(checkIn)) {
    errors.push("VALIDATION_ERROR");
    messages.push(`checkIn "${checkIn}" is not a YYYY-MM-DD calendar date.`);
  }
  if (!isRealDate(checkOut)) {
    errors.push("VALIDATION_ERROR");
    messages.push(`checkOut "${checkOut}" is not a YYYY-MM-DD calendar date.`);
  }
  if (isRealDate(checkIn) && isRealDate(checkOut) && checkOut <= checkIn) {
    errors.push("INVALID_DATE_RANGE");
    messages.push("checkOut must be after checkIn.");
  }

  const guestCountRaw = raw.guestCount ?? "";
  const guestCount = guestCountRaw === "" ? 1 : Number(guestCountRaw);
  if (!Number.isInteger(guestCount) || guestCount <= 0) {
    errors.push("VALIDATION_ERROR");
    messages.push("guestCount must be a positive integer.");
  }

  const status = raw.status || "CONFIRMED";
  if (!(importableStatuses as readonly string[]).includes(status)) {
    errors.push("VALIDATION_ERROR");
    messages.push(`status must be one of ${importableStatuses.join(", ")}.`);
  }

  if (room && (!room.isActive || room.operationalStatus === "OUT_OF_SERVICE")) {
    errors.push("ROOM_NOT_BOOKABLE");
    messages.push(`Room ${room.roomNumber} is not bookable.`);
  }

  if (errors.length === 0 && room) {
    const clash = await prisma.reservation.findFirst({
      where: {
        roomId: room.id,
        status: { not: "CANCELLED" },
        checkIn: { lt: parseIsoDate(checkOut) },
        checkOut: { gt: parseIsoDate(checkIn) },
      },
      select: { id: true },
    });
    if (clash) {
      errors.push("RESERVATION_CONFLICT");
      messages.push(`Room ${room.roomNumber} already has a reservation in that range.`);
    }
  }

  if (errors.length === 0 && room) {
    const overlap = accepted.find(
      (row) => row.roomId === room.id && checkIn < row.checkOut && checkOut > row.checkIn,
    );
    if (overlap) {
      errors.push("RESERVATION_CONFLICT");
      messages.push(`Overlaps another row for room ${room.roomNumber} in this file.`);
    }
  }

  return {
    errors: [...new Set(errors)],
    message: messages.join(" "),
    room,
    checkIn,
    checkOut,
    guestCount,
    status,
  };
}

function readRows(table: string[][], header: string[]) {
  return table.slice(1).map((cells, index) => {
    const raw: Record<string, string> = {};
    header.forEach((name, column) => {
      raw[name] = (cells[column] ?? "").trim();
    });
    return { rowNumber: index + 2, raw };
  });
}

importRoutes.post("/reservations/preview", upload.single("file"), async (req, res) => {
  const file = req.file;
  if (!file) fail(400, "VALIDATION_ERROR", 'Attach a CSV file in the multipart field "file".');

  const table = parseCsv(file.buffer.toString("utf8"));
  if (table.length === 0) fail(400, "VALIDATION_ERROR", "The uploaded CSV is empty.");

  const header = table[0].map((name) => name.trim());
  const missing = REQUIRED_COLUMNS.filter((name) => !header.includes(name));
  if (missing.length > 0) {
    fail(400, "VALIDATION_ERROR", `CSV is missing required columns: ${missing.join(", ")}.`, {
      missing,
    });
  }

  const rows = readRows(table, header);
  if (rows.length === 0) fail(400, "VALIDATION_ERROR", "The uploaded CSV has no data rows.");

  const rooms = await prisma.room.findMany({
    select: { id: true, roomNumber: true, isActive: true, operationalStatus: true },
  });
  const roomsByNumber = new Map(rooms.map((room) => [room.roomNumber, room]));

  const accepted: { roomId: number; checkIn: string; checkOut: string }[] = [];
  const verdicts: { rowNumber: number; raw: Record<string, string>; verdict: RowVerdict }[] = [];

  for (const row of rows) {
    const verdict = await validateRow(row.raw, roomsByNumber, accepted);
    if (verdict.errors.length === 0 && verdict.room) {
      accepted.push({
        roomId: verdict.room.id,
        checkIn: verdict.checkIn,
        checkOut: verdict.checkOut,
      });
    }
    verdicts.push({ rowNumber: row.rowNumber, raw: row.raw, verdict });
  }

  const batch = await prisma.importBatch.create({
    data: {
      fileName: file.originalname.slice(0, 255),
      totalRows: verdicts.length,
      rows: {
        create: verdicts.map(({ rowNumber, raw, verdict }) => ({
          rowNumber,
          rawData: raw,
          result: verdict.errors.length === 0 ? "VALID" : "INVALID",
          errorCodes: verdict.errors,
          errorMessage: verdict.message || null,
        })),
      },
    },
  });

  const validRows = verdicts.filter((row) => row.verdict.errors.length === 0).length;

  res.json({
    data: {
      batchId: batch.id,
      fileName: batch.fileName,
      totalRows: verdicts.length,
      validRows,
      invalidRows: verdicts.length - validRows,
      rows: verdicts.map(({ rowNumber, verdict }) => ({
        rowNumber,
        result: verdict.errors.length === 0 ? "VALID" : "INVALID",
        errors: verdict.errors,
        // §4.12: ผู้ปฏิบัติงานต้องเห็นแถว CHECKED_IN / CHECKED_OUT ก่อนนำเข้า
        status: verdict.status,
      })),
    },
  });
});

importRoutes.post("/reservations/:batchId/commit", async (req, res) => {
  const batchId = positiveId.parse(req.params.batchId);

  // การจองแบทช์คือด่าน idempotency: commit ได้เพียงตัวเดียวเท่านั้น
  const claimed = await prisma.importBatch.updateMany({
    where: { id: batchId, status: "PREVIEWED" },
    data: { status: "COMMITTED", committedAt: new Date() },
  });
  if (claimed.count === 0) {
    const exists = await prisma.importBatch.findUnique({
      where: { id: batchId },
      select: { id: true },
    });
    if (!exists) fail(404, "IMPORT_BATCH_NOT_FOUND", `Import batch ${batchId} does not exist.`, {
      batchId,
    });
    fail(
      409,
      "IMPORT_BATCH_ALREADY_COMMITTED",
      `Import batch ${batchId} was already committed.`,
      { batchId },
    );
  }

  const batch = await prisma.importBatch.findUniqueOrThrow({ where: { id: batchId } });
  const rows = await prisma.importBatchRow.findMany({
    where: { batchId },
    orderBy: { rowNumber: "asc" },
  });

  const outcome: { rowNumber: number; result: string; errors: string[] }[] = [];
  let importedRows = 0;
  let failedRows = 0;

  for (const row of rows) {
    if (row.result !== "VALID") {
      outcome.push({ rowNumber: row.rowNumber, result: row.result, errors: row.errorCodes });
      continue;
    }

    const raw = row.rawData as Record<string, string>;
    const guestCountRaw = raw.guestCount ?? "";
    try {
      const room = await prisma.room.findUnique({
        where: { roomNumber: raw.roomNumber },
        select: { id: true },
      });
      if (!room) {
        fail(404, "ROOM_NOT_FOUND", `Room ${raw.roomNumber} does not exist.`, {
          roomNumber: raw.roomNumber,
        });
      }

      const created = await prisma.$transaction((tx) =>
        createReservation(tx, {
          roomId: room.id,
          guestName: raw.guestName,
          phone: raw.phone || null,
          email: raw.email || null,
          checkIn: raw.checkIn,
          checkOut: raw.checkOut,
          guestCount: guestCountRaw === "" ? 1 : Number(guestCountRaw),
          notes: raw.notes || null,
          status: raw.status || "CONFIRMED",
          source: "EXCEL_IMPORT",
          importBatchId: batchId,
        }),
      );

      await prisma.importBatchRow.update({
        where: { id: row.id },
        data: {
          result: "IMPORTED",
          reservationId: created.id,
          errorCodes: [],
          errorMessage: null,
        },
      });
      importedRows++;
      outcome.push({ rowNumber: row.rowNumber, result: "IMPORTED", errors: [] });
    } catch (error) {
      const known = error instanceof ApiError ? error : undefined;
      const code = known?.code ?? (isOverlapViolation(error) ? "RESERVATION_CONFLICT" : "INTERNAL_ERROR");
      const message = known?.message ?? "Row could not be imported.";
      await prisma.importBatchRow.update({
        where: { id: row.id },
        data: { result: "FAILED", errorCodes: [code], errorMessage: message },
      });
      failedRows++;
      outcome.push({ rowNumber: row.rowNumber, result: "FAILED", errors: [code] });
    }
  }

  await prisma.importBatch.update({
    where: { id: batchId },
    data: { importedRows, failedRows },
  });

  res.json({
    data: {
      batchId,
      fileName: batch.fileName,
      status: "COMMITTED",
      totalRows: rows.length,
      importedRows,
      failedRows,
      rows: outcome,
    },
  });
});

importRoutes.get("/:batchId", async (req, res) => {
  const batchId = positiveId.parse(req.params.batchId);
  const batch = await prisma.importBatch.findUnique({
    where: { id: batchId },
    include: { rows: { orderBy: { rowNumber: "asc" } } },
  });
  if (!batch) {
    fail(404, "IMPORT_BATCH_NOT_FOUND", `Import batch ${batchId} does not exist.`, { batchId });
  }

  res.json({
    data: {
      batchId: batch.id,
      fileName: batch.fileName,
      status: batch.status,
      totalRows: batch.totalRows,
      importedRows: batch.importedRows,
      failedRows: batch.failedRows,
      createdAt: batch.createdAt.toISOString(),
      committedAt: batch.committedAt ? batch.committedAt.toISOString() : null,
      rows: batch.rows.map((row) => ({
        rowNumber: row.rowNumber,
        result: row.result,
        errors: row.errorCodes,
        message: row.errorMessage,
        reservationId: row.reservationId,
      })),
    },
  });
});
