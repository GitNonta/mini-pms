/**
 * End-to-end API smoke check against a migrated + seeded database.
 * Usage: DATABASE_URL=<test db> npx tsx scripts/api-smoke.ts
 * Exits non-zero when any expectation fails.
 */
import "dotenv/config";
import { readFileSync } from "node:fs";
import type { AddressInfo } from "node:net";
import { resolve } from "node:path";
import { app } from "../src/app";
import { prisma } from "../src/db";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type Json = any;

let passed = 0;
const failures: string[] = [];

function check(name: string, ok: boolean, detail?: unknown): void {
  if (ok) {
    passed++;
    console.log(`PASS  ${name}`);
  } else {
    failures.push(name);
    console.log(`FAIL  ${name}${detail === undefined ? "" : ` :: ${JSON.stringify(detail)}`}`);
  }
}

async function main(): Promise<void> {
  const server = app.listen(0);
  await new Promise<void>((done) => server.once("listening", () => done()));
  const { port } = server.address() as AddressInfo;
  const base = `http://127.0.0.1:${port}/api`;

  const call = async (method: string, path: string, body?: unknown) => {
    const response = await fetch(base + path, {
      method,
      ...(body === undefined
        ? {}
        : { headers: { "content-type": "application/json" }, body: JSON.stringify(body) }),
    });
    return {
      status: response.status,
      body: (await response.json().catch(() => null)) as Json,
    };
  };

  try {
    const types = await call("GET", "/room-types");
    check(
      "GET /room-types returns 3 types",
      types.status === 200 && types.body.data.length === 3,
      types.body,
    );
    check(
      "room type price is a decimal string",
      types.body.data[0].basePrice === "1200.00",
      types.body.data[0],
    );

    const rooms = await call("GET", "/rooms");
    check(
      "GET /rooms returns the 30 seeded rooms",
      rooms.status === 200 && rooms.body.data.length === 30,
      rooms.body.data?.length,
    );
    const room = (number: string) =>
      rooms.body.data.find((item: Json) => item.roomNumber === number);
    const r205 = room("205");
    const r210 = room("210");
    const r103 = room("103");
    const r101 = room("101");
    const r301 = room("301");
    check(
      "room 205 is DELUXE at 1800.00",
      r205?.roomType.code === "DELUXE" && r205?.basePrice === "1800.00",
      r205,
    );

    const available = await call(
      "GET",
      "/rooms/available?checkIn=2027-03-01&checkOut=2027-03-04",
    );
    check(
      "GET /rooms/available returns all rooms when empty",
      available.status === 200 && available.body.data.length === 30,
      available.body.data?.length,
    );
    const reversed = await call(
      "GET",
      "/rooms/available?checkIn=2027-03-04&checkOut=2027-03-01",
    );
    check(
      "reversed availability range fails as INVALID_DATE_RANGE",
      reversed.status === 400 && reversed.body.error.code === "INVALID_DATE_RANGE",
      reversed.body,
    );

    const created = await call("POST", "/reservations", {
      roomId: r205.id,
      guestName: "สมชาย ทดสอบ",
      phone: "081-000-0001",
      email: null,
      checkIn: "2027-03-01",
      checkOut: "2027-03-04",
      guestCount: 2,
      notes: "smoke",
    });
    check("POST /reservations returns 201", created.status === 201, created.body);
    const reservation = created.body.data;
    check("server derives nights = 3", reservation.nights === 3, reservation.nights);
    check(
      "server snapshots nightlyRate as 1800.00",
      reservation.nightlyRate === "1800.00",
      reservation.nightlyRate,
    );
    check(
      "server computes totalAmount as 5400.00",
      reservation.totalAmount === "5400.00",
      reservation.totalAmount,
    );
    check(
      "new reservation defaults to CONFIRMED / MANUAL",
      reservation.status === "CONFIRMED" && reservation.source === "MANUAL",
      [reservation.status, reservation.source],
    );
    check(
      "reservationCode uses the RSV-<date>-<suffix> shape",
      /^RSV-20270301-[A-Z0-9]{5}$/.test(reservation.reservationCode),
      reservation.reservationCode,
    );

    const overlap = await call("POST", "/reservations", {
      roomId: r205.id,
      guestName: "จองชน",
      checkIn: "2027-03-02",
      checkOut: "2027-03-05",
      guestCount: 1,
    });
    check(
      "overlapping booking returns 409 RESERVATION_CONFLICT",
      overlap.status === 409 && overlap.body.error.code === "RESERVATION_CONFLICT",
      overlap.body,
    );

    const turnover = await call("POST", "/reservations", {
      roomId: r205.id,
      guestName: "ต่อเนื่อง",
      checkIn: "2027-03-04",
      checkOut: "2027-03-06",
      guestCount: 1,
    });
    check("same-day turnover is accepted", turnover.status === 201, turnover.body);

    const availableAfter = await call(
      "GET",
      "/rooms/available?checkIn=2027-03-01&checkOut=2027-03-02",
    );
    check(
      "booked room disappears from availability",
      !availableAfter.body.data.some((item: Json) => item.id === r205.id),
      availableAfter.body.data?.length,
    );

    const concurrent = await Promise.all([
      call("POST", "/reservations", {
        roomId: r301.id,
        guestName: "racer A",
        checkIn: "2027-04-01",
        checkOut: "2027-04-03",
        guestCount: 1,
      }),
      call("POST", "/reservations", {
        roomId: r301.id,
        guestName: "racer B",
        checkIn: "2027-04-01",
        checkOut: "2027-04-03",
        guestCount: 1,
      }),
    ]);
    const statuses = concurrent.map((result) => result.status).sort();
    check(
      "concurrent booking: exactly one 201 and one 409",
      statuses[0] === 201 && statuses[1] === 409,
      concurrent.map((result) => [result.status, result.body?.error?.code]),
    );

    const fetched = await call("GET", `/reservations/${reservation.id}`);
    check(
      "GET /reservations/:id returns the reservation",
      fetched.status === 200 && fetched.body.data.id === reservation.id,
      fetched.body,
    );
    const missing = await call("GET", "/reservations/999999");
    check(
      "unknown reservation returns 404 RESERVATION_NOT_FOUND",
      missing.status === 404 && missing.body.error.code === "RESERVATION_NOT_FOUND",
      missing.body,
    );

    const impossibleDate = await call("POST", "/reservations", {
      roomId: r205.id,
      guestName: "x",
      checkIn: "2026-13-45",
      checkOut: "2026-12-27",
      guestCount: 1,
    });
    check(
      "impossible calendar date fails as VALIDATION_ERROR",
      impossibleDate.status === 400 && impossibleDate.body.error.code === "VALIDATION_ERROR",
      impossibleDate.body,
    );

    const zeroGuests = await call("POST", "/reservations", {
      roomId: r205.id,
      guestName: "x",
      checkIn: "2027-05-01",
      checkOut: "2027-05-02",
      guestCount: 0,
    });
    check(
      "guestCount 0 fails as VALIDATION_ERROR",
      zeroGuests.status === 400 && zeroGuests.body.error.code === "VALIDATION_ERROR",
      zeroGuests.body,
    );

    const unknownRoom = await call("POST", "/reservations", {
      roomId: 999999,
      guestName: "x",
      checkIn: "2027-05-01",
      checkOut: "2027-05-02",
      guestCount: 1,
    });
    check(
      "unknown room returns 404 ROOM_NOT_FOUND",
      unknownRoom.status === 404 && unknownRoom.body.error.code === "ROOM_NOT_FOUND",
      unknownRoom.body,
    );

    await call("PATCH", `/rooms/${r210.id}`, { operationalStatus: "OUT_OF_SERVICE" });
    const notBookable = await call("POST", "/reservations", {
      roomId: r210.id,
      guestName: "x",
      checkIn: "2027-06-01",
      checkOut: "2027-06-02",
      guestCount: 1,
    });
    check(
      "OUT_OF_SERVICE room returns 409 ROOM_NOT_BOOKABLE",
      notBookable.status === 409 && notBookable.body.error.code === "ROOM_NOT_BOOKABLE",
      notBookable.body,
    );
    await call("PATCH", `/rooms/${r210.id}`, { operationalStatus: "ACTIVE" });

    const duplicateRoom = await call("POST", "/rooms", { roomNumber: "205", roomTypeId: 2 });
    check(
      "duplicate room number returns 409 ROOM_NUMBER_TAKEN",
      duplicateRoom.status === 409 && duplicateRoom.body.error.code === "ROOM_NUMBER_TAKEN",
      duplicateRoom.body,
    );

    const editTarget = await call("POST", "/reservations", {
      roomId: r210.id,
      guestName: "แก้ไข",
      checkIn: "2027-07-01",
      checkOut: "2027-07-03",
      guestCount: 2,
    });
    const edited = await call("PATCH", `/reservations/${editTarget.body.data.id}`, {
      checkOut: "2027-07-05",
      guestName: "แก้ไข ชื่อใหม่",
    });
    check(
      "edit recalculates nights and total",
      edited.status === 200 &&
        edited.body.data.nights === 4 &&
        edited.body.data.totalAmount === "7200.00",
      edited.body,
    );
    check(
      "edit refreshes the guest name snapshot",
      edited.body.data.guestName === "แก้ไข ชื่อใหม่",
      edited.body.data?.guestName,
    );

    await call("POST", "/reservations", {
      roomId: r210.id,
      guestName: "ข้างเคียง",
      checkIn: "2027-07-06",
      checkOut: "2027-07-08",
      guestCount: 1,
    });
    const editConflict = await call("PATCH", `/reservations/${editTarget.body.data.id}`, {
      checkOut: "2027-07-07",
    });
    check(
      "edit into another booking returns 409 RESERVATION_CONFLICT",
      editConflict.status === 409 && editConflict.body.error.code === "RESERVATION_CONFLICT",
      editConflict.body,
    );

    const stay = await call("POST", "/reservations", {
      roomId: r103.id,
      guestName: "เข้าพัก",
      checkIn: "2027-08-01",
      checkOut: "2027-08-03",
      guestCount: 1,
    });
    const dirty = await call("PATCH", `/rooms/${r103.id}/housekeeping`, { status: "DIRTY" });
    check(
      "housekeeping CLEAN to DIRTY is allowed",
      dirty.status === 200 && dirty.body.data.housekeepingStatus === "DIRTY",
      dirty.body,
    );

    const notReady = await call("PATCH", `/reservations/${stay.body.data.id}/status`, {
      status: "CHECKED_IN",
    });
    check(
      "check-in on a DIRTY room returns 409 ROOM_NOT_READY",
      notReady.status === 409 &&
        notReady.body.error.code === "ROOM_NOT_READY" &&
        notReady.body.error.details.housekeepingStatus === "DIRTY",
      notReady.body,
    );

    const repeatedHousekeeping = await call("PATCH", `/rooms/${r103.id}/housekeeping`, {
      status: "DIRTY",
    });
    check(
      "repeating the same housekeeping status returns 409 INVALID_STATUS_TRANSITION",
      repeatedHousekeeping.status === 409 &&
        repeatedHousekeeping.body.error.code === "INVALID_STATUS_TRANSITION",
      repeatedHousekeeping.body,
    );

    await call("PATCH", `/rooms/${r103.id}/housekeeping`, { status: "CLEANING" });
    const cleaned = await call("PATCH", `/rooms/${r103.id}/housekeeping`, { status: "CLEAN" });
    check(
      "housekeeping DIRTY to CLEANING to CLEAN works",
      cleaned.status === 200 && cleaned.body.data.housekeepingStatus === "CLEAN",
      cleaned.body,
    );

    const checkedIn = await call("PATCH", `/reservations/${stay.body.data.id}/status`, {
      status: "CHECKED_IN",
    });
    check(
      "check-in on a CLEAN room records checkinAt",
      checkedIn.status === 200 &&
        checkedIn.body.data.status === "CHECKED_IN" &&
        Boolean(checkedIn.body.data.checkinAt),
      checkedIn.body,
    );

    const repeatedCheckIn = await call("PATCH", `/reservations/${stay.body.data.id}/status`, {
      status: "CHECKED_IN",
    });
    check(
      "requesting the current status returns 409 INVALID_STATUS_TRANSITION",
      repeatedCheckIn.status === 409 &&
        repeatedCheckIn.body.error.code === "INVALID_STATUS_TRANSITION",
      repeatedCheckIn.body,
    );

    const checkedOut = await call("PATCH", `/reservations/${stay.body.data.id}/status`, {
      status: "CHECKED_OUT",
    });
    check(
      "check-out records checkoutAt",
      checkedOut.status === 200 &&
        checkedOut.body.data.status === "CHECKED_OUT" &&
        Boolean(checkedOut.body.data.checkoutAt),
      checkedOut.body,
    );

    const dirtyBoard = await call("GET", "/housekeeping/rooms?status=DIRTY");
    const room103 = dirtyBoard.body.data.find((item: Json) => item.id === r103.id);
    check(
      "check-out flips the room to DIRTY on the board",
      room103?.housekeepingStatus === "DIRTY",
      room103,
    );
    check(
      "housekeeping board exposes statusChangedAt",
      typeof room103?.statusChangedAt === "string",
      room103?.statusChangedAt,
    );

    const terminal = await call("PATCH", `/reservations/${stay.body.data.id}/status`, {
      status: "CHECKED_OUT",
    });
    check(
      "terminal status stays terminal",
      terminal.status === 409 && terminal.body.error.code === "INVALID_STATUS_TRANSITION",
      terminal.body,
    );

    const arrivals = await call("GET", "/reservations?checkInOn=2027-08-01&status=CHECKED_OUT");
    check(
      "checkInOn + status filter finds the stay",
      arrivals.body.data.some((item: Json) => item.id === stay.body.data.id),
      arrivals.body.meta,
    );

    const toCancel = await call("POST", "/reservations", {
      roomId: r101.id,
      guestName: "ยกเลิก",
      checkIn: "2027-09-01",
      checkOut: "2027-09-03",
      guestCount: 1,
    });
    const cancelled = await call("PATCH", `/reservations/${toCancel.body.data.id}/status`, {
      status: "CANCELLED",
    });
    check(
      "CONFIRMED to CANCELLED is allowed",
      cancelled.status === 200 && cancelled.body.data.status === "CANCELLED",
      cancelled.body,
    );
    const rebook = await call("POST", "/reservations", {
      roomId: r101.id,
      guestName: "จองใหม่",
      checkIn: "2027-09-01",
      checkOut: "2027-09-03",
      guestCount: 1,
    });
    check("cancelled booking releases the room", rebook.status === 201, rebook.body);

    const csv = readFileSync(resolve(__dirname, "../../samples/reservations-template.csv"));
    const form = new FormData();
    form.append("file", new Blob([new Uint8Array(csv)], { type: "text/csv" }), "reservations-template.csv");
    const previewResponse = await fetch(`${base}/imports/reservations/preview`, {
      method: "POST",
      body: form,
    });
    const preview = {
      status: previewResponse.status,
      body: (await previewResponse.json().catch(() => null)) as Json,
    };
    check("CSV preview returns 200", preview.status === 200, preview.body);
    check("preview counts 9 rows", preview.body.data.totalRows === 9, preview.body.data);
    check(
      "preview marks 4 valid and 5 invalid rows",
      preview.body.data.validRows === 4 && preview.body.data.invalidRows === 5,
      preview.body.data,
    );

    const rowErrors = Object.fromEntries(
      preview.body.data.rows.map((row: Json) => [row.rowNumber, row.errors.join(",")]),
    );
    check("row 5 unknown room is ROOM_NOT_FOUND", rowErrors[5] === "ROOM_NOT_FOUND", rowErrors);
    check("row 6 blank guest is VALIDATION_ERROR", rowErrors[6] === "VALIDATION_ERROR", rowErrors);
    check("row 7 reversed dates is INVALID_DATE_RANGE", rowErrors[7] === "INVALID_DATE_RANGE", rowErrors);
    check(
      "row 9 in-file overlap is RESERVATION_CONFLICT",
      rowErrors[9] === "RESERVATION_CONFLICT",
      rowErrors,
    );
    check("row 10 dd/mm/yyyy is VALIDATION_ERROR", rowErrors[10] === "VALIDATION_ERROR", rowErrors);

    const commit = await call("POST", `/imports/reservations/${preview.body.data.batchId}/commit`);
    check(
      "commit imports the 4 valid rows",
      commit.status === 200 &&
        commit.body.data.importedRows === 4 &&
        commit.body.data.failedRows === 0,
      commit.body,
    );

    const commitAgain = await call(
      "POST",
      `/imports/reservations/${preview.body.data.batchId}/commit`,
    );
    check(
      "second commit returns 409 IMPORT_BATCH_ALREADY_COMMITTED",
      commitAgain.status === 409 &&
        commitAgain.body.error.code === "IMPORT_BATCH_ALREADY_COMMITTED",
      commitAgain.body,
    );

    const audit = await call("GET", `/imports/${preview.body.data.batchId}`);
    check(
      "batch audit keeps all 9 rows with 4 imported",
      audit.status === 200 &&
        audit.body.data.rows.length === 9 &&
        audit.body.data.rows.filter((row: Json) => row.result === "IMPORTED").length === 4,
      audit.body.data?.rows?.length,
    );

    const wrongType = new FormData();
    wrongType.append(
      "file",
      new Blob([new Uint8Array([1, 2, 3])], { type: "text/plain" }),
      "reservations.txt",
    );
    const wrongTypeResponse = await fetch(`${base}/imports/reservations/preview`, {
      method: "POST",
      body: wrongType,
    });
    const wrongTypeBody = (await wrongTypeResponse.json().catch(() => null)) as Json;
    check(
      "non-csv upload returns 415 UNSUPPORTED_FILE_TYPE",
      wrongTypeResponse.status === 415 && wrongTypeBody.error.code === "UNSUPPORTED_FILE_TYPE",
      wrongTypeBody,
    );

    const oversized = new FormData();
    oversized.append(
      "file",
      new Blob([new Uint8Array(3 * 1024 * 1024)], { type: "text/csv" }),
      "huge.csv",
    );
    const oversizedResponse = await fetch(`${base}/imports/reservations/preview`, {
      method: "POST",
      body: oversized,
    });
    const oversizedBody = (await oversizedResponse.json().catch(() => null)) as Json;
    check(
      "3 MB upload returns 413 FILE_TOO_LARGE",
      oversizedResponse.status === 413 && oversizedBody.error.code === "FILE_TOO_LARGE",
      oversizedBody,
    );

    const importedSource = await call(
      "GET",
      `/reservations?roomId=${r205.id}&checkInOn=2026-12-24`,
    );
    check(
      "imported reservation uses source EXCEL_IMPORT",
      importedSource.body.data[0]?.source === "EXCEL_IMPORT",
      importedSource.body.data,
    );
  } finally {
    server.close();
    await prisma.$disconnect();
  }

  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length > 0) {
    console.log(`Failed checks: ${failures.join(" | ")}`);
    process.exitCode = 1;
  }
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
