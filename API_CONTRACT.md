# Mini PMS — Shared API Contract

**Contract version:** `v1`  
**Base path:** `/api`  
**Status:** Lead-approved baseline for implementation  
**Revision:** `r10` (2026-12-05 — §2/§4.7/§4.13/§4.14 adds `WALK_IN` source and `bySource` channel revenue attribution summaries, ADR-028) — ดู Changelog ท้ายไฟล์ และ `DECISIONS.md`

ทุก Agent ต้องใช้ชื่อ Field, Route, Enum และ Error Code ตามเอกสารนี้ ห้ามเปลี่ยนชื่อเพื่อความสะดวกเฉพาะฝั่งตนเอง

## 1. General conventions

- Request/Response body ใช้ JSON ยกเว้น CSV upload ที่ใช้ `multipart/form-data`
- JSON field names ใช้ `camelCase`
- Stay date ใช้ `YYYY-MM-DD` และเป็นวันที่ปฏิทิน ไม่ใช่ timestamp
- Event timestamp ใช้ ISO 8601 พร้อม timezone offset
- Money ใช้ Decimal String เช่น `"1800.00"` และ `"5400.00"`
- Success response อยู่ใน `{ "data": ... }`; paginated response เพิ่ม `meta`
- Error response ใช้โครงสร้างเดียวกันทุก endpoint

### Error shape

```json
{
  "error": {
    "code": "RESERVATION_CONFLICT",
    "message": "Room 205 is not available for the selected dates.",
    "details": {
      "roomId": 5,
      "checkIn": "2026-12-26",
      "checkOut": "2026-12-28"
    }
  },
  "requestId": "req_example"
}
```

| HTTP | Meaning | Typical codes |
|---:|---|---|
| 400 | Request/query validation failed | `VALIDATION_ERROR`, `INVALID_DATE_RANGE` |
| 401 | Webhook signature verification failed | `INVALID_WEBHOOK_SIGNATURE` |
| 404 | Resource does not exist | `ROOM_NOT_FOUND`, `RESERVATION_NOT_FOUND`, `IMPORT_BATCH_NOT_FOUND`, `CHANNEL_NOT_FOUND` |
| 409 | Business state or inventory conflict | `RESERVATION_CONFLICT`, `INVALID_STATUS_TRANSITION`, `ROOM_NOT_READY`, `ROOM_NOT_BOOKABLE`, `RESERVATION_NOT_EDITABLE`, `ROOM_NUMBER_TAKEN`, `IMPORT_BATCH_ALREADY_COMMITTED` |
| 413 | Uploaded CSV is too large | `FILE_TOO_LARGE` |
| 415 | Unsupported upload format | `UNSUPPORTED_FILE_TYPE` |
| 500 | Unexpected server failure | `INTERNAL_ERROR` |

Do not return stack traces, SQL messages, credentials, or private guest details in errors.

## 2. Enums

```ts
type ReservationStatus =
  | "PENDING" // 15-minute hold awaiting front-desk confirmation (ADR-020)
  | "CONFIRMED"
  | "CHECKED_IN"
  | "CHECKED_OUT"
  | "CANCELLED";

type HousekeepingStatus = "DIRTY" | "CLEANING" | "CLEAN";
type RoomOperationalStatus = "ACTIVE" | "OUT_OF_SERVICE";
type ReservationSource =
  | "MANUAL"
  | "WALK_IN"
  | "DIRECT"
  | "AGODA"
  | "BOOKING_COM"
  | "EXCEL_IMPORT";
```

`DIRECT` marks a booking started on the guest booking page (ADR-024); `MANUAL` covers phone/LINE/counter reservations created by the front desk; `WALK_IN` marks walk-in guests arriving at the property without a prior reservation (ADR-028); `AGODA` and `BOOKING_COM` mark bookings ingested via OTA Channel Integration (§4.15, ADR-027); `EXCEL_IMPORT` marks legacy reservations imported via CSV (§4.12).

## 3. Resource shapes

### Room

```ts
interface Room {
  id: number;
  roomNumber: string;
  roomType: {
    code: "STANDARD" | "DELUXE" | "SUITE";
    name: string;
  };
  basePrice: string; // Decimal string, THB
  isActive: boolean;
  operationalStatus: RoomOperationalStatus;
  housekeepingStatus: HousekeepingStatus;
}
```

### Reservation

```ts
interface Reservation {
  id: number;
  reservationCode: string; // Opaque unique label, e.g. RSV-20261224-001; clients must not parse it
  room: {
    id: number;
    roomNumber: string;
    roomType: string;
  };
  guest: {
    id: number;
    fullName: string; // Current guest record (may change later)
    phone: string | null;
    email: string | null;
  };
  guestName: string; // Snapshot at booking time; use this for display on the reservation
  phone: string | null; // Snapshot at booking time
  email: string | null; // Snapshot at booking time
  checkIn: string; // YYYY-MM-DD inclusive
  checkOut: string; // YYYY-MM-DD exclusive
  nights: number; // Derived by server; not persisted as duplicate truth
  guestCount: number;
  nightlyRate: string; // Snapshot, Decimal string
  totalAmount: string; // Decimal string
  status: ReservationStatus;
  source: ReservationSource;
  externalBookingId: string | null; // Populated for OTA bookings (ADR-027); null otherwise
  notes: string | null;
  checkinAt: string | null;
  checkoutAt: string | null;
  holdExpiresAt: string | null; // ISO timestamp set only while status is PENDING; null otherwise
  createdAt: string;
  updatedAt: string;
}
```

## 4. Endpoints

### 4.1 `GET /api/room-types`

Returns room type catalog and current base rates.

Success `200`:

```json
{
  "data": [
    { "id": 1, "code": "STANDARD", "name": "Standard", "basePrice": "1200.00" },
    { "id": 2, "code": "DELUXE", "name": "Deluxe", "basePrice": "1800.00" },
    { "id": 3, "code": "SUITE", "name": "Suite", "basePrice": "3500.00" }
  ]
}
```

### 4.2 `PATCH /api/room-types/:id`

Allows updating an existing room type's `name` and/or `basePrice` when hotel management needs to change the standard rate. `basePrice` must be a non-negative decimal string. Updating this value must not change `nightlyRate` or `totalAmount` on existing reservations.

### 4.3 `GET /api/rooms`

Returns all active and inactive hotel rooms for administration (30 seeded initially).

Success `200`:

```json
{
  "data": [
    {
      "id": 5,
      "roomNumber": "205",
      "roomType": { "code": "DELUXE", "name": "Deluxe" },
      "basePrice": "1800.00",
      "isActive": true,
      "operationalStatus": "ACTIVE",
      "housekeepingStatus": "CLEAN"
    }
  ]
}
```

### 4.4 `POST /api/rooms` / `PATCH /api/rooms/:id`

Room administration endpoints. `POST` creates a room with unique `roomNumber` and valid `roomTypeId`. `PATCH` updates `roomNumber`, `roomTypeId`, `isActive`, or `operationalStatus`. Do not hard-delete a room that has reservation history; deactivate it instead. Reject duplicate room numbers with `409 ROOM_NUMBER_TAKEN`.

> Route order: register `GET /api/rooms/available` before any `/api/rooms/:id` route so `available` is never parsed as an id.

### 4.5 `GET /api/rooms/available?checkIn=YYYY-MM-DD&checkOut=YYYY-MM-DD`

- Both query parameters are required.
- `checkOut` must be later than `checkIn`.
- Exclude `isActive=false` and `operationalStatus=OUT_OF_SERVICE`.
- Exclude rooms with an overlapping reservation whose status is not `CANCELLED`.
- Use `[checkIn, checkOut)` overlap semantics.
- Do not exclude a room solely because it is currently `DIRTY` for a future stay; Check-in endpoint must verify readiness.

Success `200`:

```json
{ "data": [ { "id": 5, "roomNumber": "205", "basePrice": "1800.00", "housekeepingStatus": "CLEAN" } ] }
```

### 4.6 `GET /api/reservations`

Supported query parameters:

- `from`, `to`: optional `YYYY-MM-DD` interval for Room Matrix; provide both or neither; use overlap semantics (`checkIn < to && checkOut > from`)
- `roomId`: optional positive integer
- `status`: optional `ReservationStatus`
- `checkInOn`: optional `YYYY-MM-DD`; exact match on `checkIn` (e.g. today's arrivals with `status=CONFIRMED`)
- `checkOutOn`: optional `YYYY-MM-DD`; exact match on `checkOut` (e.g. today's departures with `status=CHECKED_IN`)
- `page`: optional positive integer, default `1`
- `pageSize`: optional integer `1..500`, default `50` (Room Matrix may request a wide window; the Frontend must follow `meta.totalPages` if results exceed one page)

Results are ordered by `checkIn` ascending, then `roomNumber`. Each item is a full `Reservation`.

Success `200`:

```json
{
  "data": [],
  "meta": { "page": 1, "pageSize": 50, "totalItems": 0, "totalPages": 0 }
}
```

List responses should not include more personal information than required by Front Desk. If the current role implementation cannot protect personal fields, keep this MVP restricted to a trusted environment.

### 4.6.1 `GET /api/reservations/:id`

Returns one full `Reservation` in `{ "data": ... }`. Unknown id returns `404 RESERVATION_NOT_FOUND`.

### 4.7 `POST /api/reservations`

Request:

```json
{
  "roomId": 5,
  "guestName": "สมชาย ใจดี",
  "phone": "081-234-5678",
  "email": null,
  "checkIn": "2026-12-24",
  "checkOut": "2026-12-27",
  "guestCount": 2,
  "notes": "ขอเตียงเสริม"
}
```

Rules:

- `guestName`, `roomId`, `checkIn`, `checkOut`, `guestCount` are required.
- `guestCount` must be greater than zero. No upper capacity is assumed until confirmed.
- `checkOut > checkIn`.
- Do not accept `nightlyRate`, `totalAmount`, or `nights` from client. `status` is accepted only as the literal `PENDING` or `CONFIRMED` (see below).
- Server reads current room base price, snapshots it into `nightlyRate`, derives `nights`, and calculates `totalAmount`.
- New reservations default to `CONFIRMED`, `source=MANUAL`.
- `source` is optional on create and accepts `"MANUAL"` (default), `"WALK_IN"`, or `"DIRECT"`; any other value returns `400 VALIDATION_ERROR`. `DIRECT` is what the guest booking page sends; `WALK_IN` is selected at the front desk for walk-in guests (ADR-028). `EXCEL_IMPORT`, `AGODA`, and `BOOKING_COM` are never accepted here — they are set only by CSV import or OTA webhooks.
- `status=PENDING` creates a 15-minute hold (`holdExpiresAt = now + 15 minutes`). A hold occupies the room, so it blocks other reservations and availability exactly like `CONFIRMED`.
- A hold that is not confirmed by `holdExpiresAt` is cancelled automatically by the server (`PENDING → CANCELLED`) and releases the room; clients see the row disappear from the calendar.
- Unknown `roomId` returns `404 ROOM_NOT_FOUND`.
- A room with `isActive=false` or `operationalStatus=OUT_OF_SERVICE` returns `409 ROOM_NOT_BOOKABLE`.
- Malformed dates (not a real calendar date in `YYYY-MM-DD`, e.g. `2026-13-45`) return `400 VALIDATION_ERROR`; invalid input must never produce `500`.
- API pre-check is for friendly feedback; PostgreSQL exclusion constraint is the final concurrency guard.

Success `201` returns the full `Reservation` (abbreviated here):

```json
{ "data": { "id": 101, "reservationCode": "RSV-20261224-001", "nights": 3, "nightlyRate": "1800.00", "totalAmount": "5400.00", "status": "CONFIRMED" } }
```

Conflict `409`: `error.code = RESERVATION_CONFLICT`.

### 4.8 `PATCH /api/reservations/:id`

Used only to edit reservation details, not to change status.

Allowed fields: `roomId`, `guestName`, `phone`, `email`, `checkIn`, `checkOut`, `guestCount`, `notes`.

- Reject an empty update body.
- Only `CONFIRMED` and `PENDING` reservations may be edited in MVP; otherwise return `409 RESERVATION_NOT_EDITABLE`. Editing a hold never changes its `holdExpiresAt`.
- A target room that is inactive or `OUT_OF_SERVICE` returns `409 ROOM_NOT_BOOKABLE`.
- Success `200` returns the full updated `Reservation`.
- Recalculate nights and total server-side.
- If `roomId` or dates change, re-run availability validation excluding the current reservation ID.
- Database exclusion constraint remains final guard.

### 4.9 `PATCH /api/reservations/:id/status`

Request:

```json
{ "status": "CHECKED_IN" }
```

Allowed transitions:

| Current | Requested | Result |
|---|---|---|
| PENDING | CONFIRMED | Allow; clears `holdExpiresAt` and the booking becomes real (ADR-020) |
| PENDING | CANCELLED | Allow; releases inventory immediately |
| PENDING | CHECKED_IN / CHECKED_OUT | Reject `409 INVALID_STATUS_TRANSITION` (confirm first) |
| CONFIRMED | CHECKED_IN | Allow only if room is `ACTIVE` and `CLEAN`; otherwise `409 ROOM_NOT_READY` with `details.roomNumber` and `details.housekeepingStatus` |
| CONFIRMED | CANCELLED | Allow; no longer occupies inventory |
| CHECKED_IN | CHECKED_OUT | Allow; set `checkoutAt`, set room `DIRTY`, create housekeeping log in one transaction |
| CHECKED_OUT | any | Reject `409 INVALID_STATUS_TRANSITION` |
| CANCELLED | any | Reject `409 INVALID_STATUS_TRANSITION` |

The API must not permit skipping steps or moving a terminal status back to active. Success `200` returns the full updated `Reservation`. A `status` value outside `ReservationStatus` returns `400 VALIDATION_ERROR`; requesting the current status again returns `409 INVALID_STATUS_TRANSITION`.

Check-in is not restricted to the `checkIn` date in MVP (front desk discretion, see `PRODUCT.md` §5.2); the server records `checkinAt`.

### 4.10 `GET /api/housekeeping/rooms?status=DIRTY`

Returns rooms with housekeeping status. `status` is optional and must be one of `DIRTY`, `CLEANING`, `CLEAN` (otherwise `400 VALIDATION_ERROR`). Only `isActive=true` rooms are returned. Ordered by `roomNumber`.

Success `200`:

```json
{
  "data": [
    {
      "id": 1,
      "roomNumber": "101",
      "roomType": { "code": "STANDARD", "name": "Standard" },
      "operationalStatus": "ACTIVE",
      "housekeepingStatus": "DIRTY",
      "statusChangedAt": "2026-12-27T11:05:00+07:00"
    }
  ]
}
```

`statusChangedAt` is the latest `housekeeping_logs.created_at` for the room, or `null` if the room has no log yet.
### 4.11 `PATCH /api/rooms/:id/housekeeping`

Request:

```json
{ "status": "CLEANING" }
```

Allowed operational transitions:

- `DIRTY → CLEANING`
- `CLEANING → CLEAN`
- `CLEANING → DIRTY` if cleaning is interrupted
- `CLEAN → DIRTY` only for an explicitly recorded operational change

Every accepted change creates a `housekeeping_logs` row in the same transaction as the room status update. Return `409 INVALID_STATUS_TRANSITION` for invalid transitions (including requesting the current status again) and `404 ROOM_NOT_FOUND` for an unknown room. Success `200` returns the updated `Room`.

### 4.12 CSV import endpoints

#### `POST /api/imports/reservations/preview`

- Request: `multipart/form-data` with field `file` containing `.csv`
- Validate file type, size limit, header names and every row.
- Create an import batch and row-level results, but do not create reservations yet.
- Detect date errors, unknown room numbers, blank guest names, invalid guest count, invalid statuses, overlapping rows inside the file, and conflicts against existing reservations.
- CSV encoding is UTF-8, with or without BOM (the Excel "CSV UTF-8" export). Dates must be ISO `YYYY-MM-DD`; other formats (e.g. `dd/mm/yyyy`, Buddhist-era years) are marked `INVALID` with a clear row error instead of being guessed.
- Required minimum CSV columns: `roomNumber`, `guestName`, `checkIn`, `checkOut`; optional columns: `phone`, `email`, `guestCount`, `status`, `notes`.
- If `status` is absent, default to `CONFIRMED`. If supplied, validate against `ReservationStatus` and preserve it. Preview must clearly flag `CHECKED_IN` / `CHECKED_OUT` rows for operator review; importing them must not automatically replay historical housekeeping actions.

Success `200`:

```json
{
  "data": {
    "batchId": 12,
    "fileName": "reservations.csv",
    "totalRows": 400,
    "validRows": 390,
    "invalidRows": 10,
    "rows": [
      { "rowNumber": 2, "result": "VALID", "errors": [] },
      { "rowNumber": 3, "result": "INVALID", "errors": ["ROOM_NOT_FOUND"] }
    ]
  }
}
```

#### `POST /api/imports/reservations/:batchId/commit`

- Commits only rows marked `VALID` during Preview.
- Re-checks inventory conflicts at commit time; Preview cannot guarantee the room remains available.
- Each row receives final result `IMPORTED` or `FAILED` with a reason.
- Process each row with an isolated transaction (or equivalent savepoint strategy) so one late conflict does not roll back unrelated valid rows.
- A late conflict must fail that row with `RESERVATION_CONFLICT`; it must not create a duplicate.
- Commit must be idempotent: lock/check the batch state and reject a repeated commit with `409 IMPORT_BATCH_ALREADY_COMMITTED`.
- Imported reservations use `source=EXCEL_IMPORT`.
- Commit response summarizes imported/failed rows and retains row-level results for later inspection.

#### `GET /api/imports/:batchId`

Returns batch summary and every row's final status/error, allowing the operator to audit the import. Unknown batch returns `404 IMPORT_BATCH_NOT_FOUND`; the same code applies to `commit` on an unknown batch.

### 4.13 `GET /api/reports/monthly?month=YYYY-MM&mode=BOOKED|STAYED`

Returns monthly occupancy and revenue metrics for management reporting and CSV export (ADR-019).

Query parameters:

- `month`: required `YYYY-MM` with month `01`..`12` (e.g. `2026-12`); missing or malformed value returns `400 VALIDATION_ERROR`.
- `mode`: optional `"BOOKED" | "STAYED"`, default `"BOOKED"`; any other value returns `400 VALIDATION_ERROR`.

Calculation rules:

- Let `monthStart` be `YYYY-MM-01` and `nextMonthStart` be the first calendar day of the next month (`daysInMonth = nextMonthStart - monthStart`).
- Overlapping reservations for the month are those with `checkIn < nextMonthStart && checkOut > monthStart`.
- Status inclusion by `mode`:
  - `BOOKED`: `CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT` (`status !== "CANCELLED"`).
  - `STAYED`: `CHECKED_IN`, `CHECKED_OUT`.
- Cross-month stays are pro-rated strictly to nights inside `[monthStart, nextMonthStart)`:
  - `inMonthNights = min(checkOut, nextMonthStart) - max(checkIn, monthStart)`
  - `inMonthRevenue = inMonthNights * reservation.nightlyRate` (snapshot rate on the reservation, computed in integer satang per ADR-004).
- Capacity:
  - `sellableRooms` counts rooms where `isActive = true` and `operationalStatus = "ACTIVE"` (current room state; scoped per room type in `byRoomType`).
  - `capacityRoomNights = sellableRooms * daysInMonth`.
- Formatting & zero-denominator rules:
  - Money fields (`revenue`, `adr`, `revpar`, `basePrice`) are `"0.00"` decimal strings (2 decimal places, half-up rounding in satang):
    - `adr = revenue / roomNightsSold` (`"0.00"` when `roomNightsSold === 0`).
    - `revpar = revenue / capacityRoomNights` (`"0.00"` when `capacityRoomNights === 0`).
  - `occupancyPct` is a JSON number rounded to 2 decimal places (`0` when denominator is `0`):
    - Monthly / room-type: `round((roomNightsSold / capacityRoomNights) * 100, 2)`.
    - Daily: `round((occupiedRooms / sellableRooms) * 100, 2)`.
- Counts & breakdowns:
  - `reservationCount`: count of overlapping reservations included by `mode`.
  - `cancelledCount`: count of overlapping reservations for `[monthStart, nextMonthStart)` with `status === "CANCELLED"` (independent of `mode`).
  - `byRoomType`: includes every room type in the catalog ordered by `room_types.id` ascending; reservations are grouped by their room's `roomType`.
  - `bySource`: breakdown of `mode`-included reservations grouped by `ReservationSource` (ADR-028), using the same `inMonthNights` and `inMonthRevenue` pro-rating rules. `adr` is `"0.00"` when `roomNightsSold === 0`; `revenueSharePct` is `round((sourceRevenue / summary.revenue) * 100, 2)` (`0` when `summary.revenue === "0.00"`).
  - `daily`: one row per calendar date `d` in `[monthStart, nextMonthStart)` (`daysInMonth` items, ascending):
    - `occupiedRooms`: count of `mode`-included reservations staying on night `d` (`checkIn <= d && d < checkOut`).
    - `revenue`: sum of `nightlyRate` for `mode`-included reservations staying on night `d`.
    - `arrivals`: count of `mode`-included reservations with `checkIn === d`.
    - `departures`: count of `mode`-included reservations with `checkOut === d`.

Response shape:

```ts
type ReportMode = "BOOKED" | "STAYED";

interface MonthlyReport {
  month: string; // YYYY-MM
  monthStart: string; // YYYY-MM-DD (inclusive)
  nextMonthStart: string; // YYYY-MM-DD (exclusive)
  daysInMonth: number;
  mode: ReportMode;
  summary: {
    sellableRooms: number;
    capacityRoomNights: number;
    roomNightsSold: number;
    occupancyPct: number;
    revenue: string; // Decimal string, "0.00"
    adr: string; // Decimal string, "0.00"
    revpar: string; // Decimal string, "0.00"
    reservationCount: number;
    cancelledCount: number;
  };
  byRoomType: Array<{
    code: string;
    name: string;
    basePrice: string; // Decimal string, "0.00"
    sellableRooms: number;
    capacityRoomNights: number;
    roomNightsSold: number;
    occupancyPct: number;
    revenue: string; // Decimal string, "0.00"
    adr: string; // Decimal string, "0.00"
  }>;
  bySource: Array<{
    source: ReservationSource;
    reservationCount: number;
    roomNightsSold: number;
    revenue: string; // Decimal string, "0.00"
    adr: string; // Decimal string, "0.00"
    revenueSharePct: number;
  }>;
  daily: Array<{
    date: string; // YYYY-MM-DD
    occupiedRooms: number;
    sellableRooms: number;
    occupancyPct: number;
    revenue: string; // Decimal string, "0.00"
    arrivals: number;
    departures: number;
  }>;
}
```

Success `200`:

```json
{
  "data": {
    "month": "2026-12",
    "monthStart": "2026-12-01",
    "nextMonthStart": "2027-01-01",
    "daysInMonth": 31,
    "mode": "BOOKED",
    "summary": {
      "sellableRooms": 30,
      "capacityRoomNights": 930,
      "roomNightsSold": 12,
      "occupancyPct": 1.29,
      "revenue": "21600.00",
      "adr": "1800.00",
      "revpar": "23.23",
      "reservationCount": 4,
      "cancelledCount": 1
    },
    "byRoomType": [
      {
        "code": "STANDARD",
        "name": "Standard",
        "basePrice": "1200.00",
        "sellableRooms": 15,
        "capacityRoomNights": 465,
        "roomNightsSold": 0,
        "occupancyPct": 0,
        "revenue": "0.00",
        "adr": "0.00"
      },
      {
        "code": "DELUXE",
        "name": "Deluxe",
        "basePrice": "1800.00",
        "sellableRooms": 10,
        "capacityRoomNights": 310,
        "roomNightsSold": 12,
        "occupancyPct": 3.87,
        "revenue": "21600.00",
        "adr": "1800.00"
      },
      {
        "code": "SUITE",
        "name": "Suite",
        "basePrice": "3500.00",
        "sellableRooms": 5,
        "capacityRoomNights": 155,
        "roomNightsSold": 0,
        "occupancyPct": 0,
        "revenue": "0.00",
        "adr": "0.00"
      }
    ],
    "daily": [
      {
        "date": "2026-12-01",
        "occupiedRooms": 1,
        "sellableRooms": 30,
        "occupancyPct": 3.33,
        "revenue": "1800.00",
        "arrivals": 1,
        "departures": 0
      }
    ]
  }
}
```

### 4.14 Payments & Accounting endpoints

Accounting records payments against reservations and issues receipt numbers. Payment methods are `CASH`, `CARD`, `TRANSFER`. Money is a decimal string (§1). Receipt numbers are issued server-side from a per-day counter (`receipt_counters`), formatted `RCP-<YYYYMMDD>-<4 digits>`; payment codes are `PAY-<YYYYMMDD>-<5 hex>` (ADR-017 pattern). Payments are allowed for reservations in `CONFIRMED` (deposit paid at booking time, ADR-022), `CHECKED_IN` or `CHECKED_OUT`; a `PENDING` hold is not payable and returns `409 INVALID_STATUS_TRANSITION`. Unknown reservation or payment → `404 NOT_FOUND`.

#### `GET /api/payments?from=&to=&reservationId=&page=&pageSize=`
- `from`/`to` filter on the UTC calendar date of `paidAt`, inclusive. Ordered `paidAt` desc, `id` desc. Pagination identical to §4.6 (`meta.page/pageSize/totalItems/totalPages`).
- Payment shape: `{ id, paymentNo, reservationId, reservationCode, guestName, roomNumber, amount, method, paidAt, receiptIssued, receiptNo, receiptIssuedAt, createdAt }` (`receiptNo`/`receiptIssuedAt` null until a receipt is issued; timestamps ISO).

#### `POST /api/payments`
- Body: `{ reservationId: number>0, amount: "1200.00" (/^\d+(\.\d{1,2})$/, > 0), method: 'CASH'|'CARD'|'TRANSFER' (default 'CASH') }`.
- `201` with the created Payment. Validation failure `400 VALIDATION_ERROR`; missing reservation `404 NOT_FOUND`; reservation status `PENDING` (or any status other than `CONFIRMED`/`CHECKED_IN`/`CHECKED_OUT`) `409 INVALID_STATUS_TRANSITION`.

#### `PATCH /api/payments/:id/receipt`
- Issues the receipt for an existing payment. Idempotent: if already issued, `200` with the unchanged payment. Otherwise one transaction upserts the daily counter and sets `receiptNo = RCP-<YYYYMMDD of paidAt>-<counter, 4 digits>`, `receiptIssued = true`, `receiptIssuedAt = now()`. Unique-violation on `receipt_no` → `409 RECEIPT_NUMBER_CONFLICT`.

#### `GET /api/accounting/summary?from=YYYY-MM-DD&to=YYYY-MM-DD`
- Both required, `from <= to`, else `400 VALIDATION_ERROR`.
- Response `{ data: { from, to, prevFrom, prevTo, currency: 'THB', totals: { collected, receiptsIssued, paymentsCount, uncollected }, deltas: { collectedPct, receiptsPct }, byMethod: [{ method, count, total }], bySource: Array<{ source: ReservationSource; bookingCount: number; bookedTotal: string; paymentCount: number; collected: string; uncollected: string; sharePct: number }>, byMonth: [{ month, revenue, receipts, bookings, occupancyPct }], recent: Payment[] } }`.
- `deltas` compare the previous equal-length window; `null` when the previous window value is 0. `byMethod` always contains all three methods. `bySource` attributes booked totals (non-cancelled reservations overlapping `[from, to]`), collected payments (payments with `paidAt` in `[from, to]` joined to their reservation's `source`), `uncollected = max(0, bookedTotal − collected)`, and `sharePct` (share of total collected revenue, rounded to 2 dp; `0` when total collected is `0`) across `ReservationSource` values (ADR-028). `byMonth` covers the last 4 calendar months ending with the month containing `to`; `occupancyPct` uses the §4.13 definition (room-nights sold ÷ (sellable rooms × days), 2 dp). `uncollected` = Σ totalAmount of non-cancelled reservations overlapping [from,to] − collected, floored at 0.

#### `GET /api/accounting/due?date=YYYY-MM-DD`
- Required date, else `400`. Ledger rows: non-cancelled reservations with `checkIn <= date < checkOut` (stay range `[checkIn, checkOut)`), statuses `CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT`.
- Row: `{ reservationId, reservationCode, guestName, roomNumber, roomTypeCode, checkIn, checkOut, checkinAt, nights, totalAmount, paidAmount, balance, status: 'PAID'|'UNPAID', lastPaymentId, receiptIssued, receiptNo }`; `balance = max(0, totalAmount − paidAmount)` computed exactly (no floats); ordered by `checkIn` asc, id asc. Response `{ data: rows }`.

### 4.15 OTA Channel Integration (Agoda & Booking.com — ADR-027)

Future-ready channel adapter endpoints for Agoda (`AGODA`) and Booking.com (`BOOKING_COM`). Channel API keys and webhook secrets live strictly in server environment variables (`AGODA_API_KEY`, `AGODA_WEBHOOK_SECRET`, `BOOKING_COM_API_KEY`, `BOOKING_COM_WEBHOOK_SECRET`), are never persisted in the database, and are never returned in API responses or logs.

Channel codes accepted by `:code` are `"AGODA"` and `"BOOKING_COM"`. Any unknown `:code` returns `404 CHANNEL_NOT_FOUND`.

#### `GET /api/ota/channels`
- Returns the channel cards for `AGODA` and `BOOKING_COM` in `{ data: OtaChannelCard[] }`.
- Each card includes:
  - `code`: `"AGODA" | "BOOKING_COM"`
  - `apiKeyConfigured`: `boolean` (derived from env; never exposes secret values)
  - `webhookSecretConfigured`: `boolean` (derived from env; never exposes secret values)
  - `mode`: `"LIVE_READY" | "SANDBOX_SIMULATION"` (`"LIVE_READY"` when API key is configured, `"SANDBOX_SIMULATION"` otherwise)
  - `enabled`: `boolean`
  - `propertyId`: `string | null`
  - `roomMappings`: `Array<{ roomTypeId: number; externalRoomTypeId: string; externalRatePlanId: string | null }>`
  - `reservationCount`: `number` (count of reservations with `source === code`)
  - `lastSyncAt`: `string | null` (ISO 8601)
  - `lastSyncStatus`: `string | null`

#### `PATCH /api/ota/channels/:code`
- Updates non-secret channel configuration and room-type mappings.
- Body: `{ enabled?: boolean, propertyId?: string | null, roomMappings?: Array<{ roomTypeId: number, externalRoomTypeId: string, externalRatePlanId?: string | null }> }`.
- Returns `200` with the updated channel card. Unknown `:code` → `404 CHANNEL_NOT_FOUND`; invalid payload → `400 VALIDATION_ERROR`.

#### `GET /api/ota/channels/:code/availability?from=YYYY-MM-DD&to=YYYY-MM-DD`
- Returns per-room-type sellable room counts across the calendar date range `[from, to)` for outbound channel sync (respecting active/operational rooms and non-cancelled overlapping reservations).
- Missing/invalid dates or `from >= to` → `400 INVALID_DATE_RANGE` / `400 VALIDATION_ERROR`; unknown `:code` → `404 CHANNEL_NOT_FOUND`.

#### `POST /api/ota/channels/:code/sync`
- Triggers an outbound availability sync via the channel's `OtaChannelAdapter`.
- Runs in `SIMULATED` mode when the channel's API key is not configured, and `LIVE` mode when configured.
- Logs an `OUTBOUND_AVAILABILITY` entry in `ota_sync_logs` and updates `lastSyncAt` / `lastSyncStatus` on the channel record.
- Unknown `:code` → `404 CHANNEL_NOT_FOUND`.

#### `POST /api/ota/channels/:code/webhook`
- Idempotent inbound webhook for OTA reservation events: `event: "BOOKING_CREATED" | "BOOKING_CANCELLED"`.
- When the channel's webhook secret env var is configured, verifies the HMAC-SHA256 `x-ota-signature` header; missing or invalid signature returns `401 INVALID_WEBHOOK_SIGNATURE`.
- Deduplicates `BOOKING_CREATED` by `(source, externalBookingId)`: if a reservation already exists for that pair, returns `200 { data: { deduplicated: true, reservation } }` without creating a duplicate.
- Uses the same PostgreSQL Exclusion Constraint (`23P01`) as front-desk and direct bookings to prevent cross-channel overbooking; a conflict returns `409 RESERVATION_CONFLICT` and logs a `CONFLICT` entry in `ota_sync_logs`.
- Unknown `:code` → `404 CHANNEL_NOT_FOUND`.

#### `GET /api/ota/logs?channel=AGODA|BOOKING_COM&limit=50`
- Returns recent sanitized sync audit logs (`ota_sync_logs`) ordered newest first, with no secrets or raw credentials.
- Optional `channel` filter (`"AGODA" | "BOOKING_COM"`) and `limit` (default `50`).

#### `GET /api/ota/ical/:roomId.ics`
- Returns a standard RFC 5545 `text/calendar; charset=utf-8` feed containing all non-cancelled reservations for `:roomId`, usable directly in Agoda / Booking.com Extranet iCal calendar sync.
- Unknown room → `404 ROOM_NOT_FOUND`.

## 5. Contract change procedure

1. Agent discovers a missing field or endpoint.
2. Agent files a Change Request in its `.agent-reports/<agent>.md` with reason, impact, and proposed contract change.
3. Lead evaluates impact on Product, Schema, Backend, Frontend and Tests.
4. Lead updates this file and increments contract version if behavior or payload shape changes.
5. All dependent Agents acknowledge the new version before continuing.

No agent may silently invent endpoint names or payload fields.

## 6. Changelog

| Revision | Date | Change | Reason |
|---|---|---|---|
| r1 | — | Initial baseline | — |
| r2 (pre-freeze) | 2026-12-03 | Added `GET /api/reservations/:id`; added `checkInOn` / `checkOutOn` filters; raised `pageSize` max to 500; defined response shapes for status/edit/housekeeping endpoints; added error codes `ROOM_NOT_BOOKABLE`, `RESERVATION_NOT_EDITABLE`, `IMPORT_BATCH_NOT_FOUND`; specified `ROOM_NOT_READY` and `ROOM_NOT_FOUND` on create; documented CSV encoding/date format; clarified `guest` vs snapshot fields | Gaps found in document audit (see `AUDIT_REPORT.md`, ADR-008). Contract was not frozen yet, so the version stays `v1`. |
| r3 | 2026-12-04 | Added additive `GET /api/reports/monthly?month=YYYY-MM&mode=BOOKED\|STAYED` endpoint (§4.13) with `MonthlyReport` summary, room-type breakdown, and daily series | User-requested Monthly Occupancy & Revenue Report feature (ADR-019); additive change, contract version stays `v1`. |
| r4 | 2026-12-04 | Added `PENDING` to `ReservationStatus` and `holdExpiresAt` to the `Reservation` shape; `POST /api/reservations` accepts `status: "PENDING"` for a 15-minute hold; documented `PENDING` transitions and automatic expiry | User-requested unconfirmed-booking hold on the calendar (ADR-020); additive change, contract version stays `v1`. |
| r5 | 2026-12-04 | Added §4.14 Payments & Accounting endpoints: `GET/POST /api/payments`, `PATCH /api/payments/:id/receipt`, `GET /api/accounting/summary`, `GET /api/accounting/due`; new error code `RECEIPT_NUMBER_CONFLICT` | User-requested accountant workflow (receipts + collections, PRODUCT.md story 7); see ADR-021. |
| r6 | 2026-12-04 | §4.14: `POST /api/payments` now accepts `CONFIRMED` reservations (deposit paid at booking time); `PENDING` stays non-payable (`409 INVALID_STATUS_TRANSITION`) | User-requested 3-step booking wizard (Stay → Guest → Payment); see ADR-022. |
| r7 | 2026-12-04 | §2 adds `DIRECT` to `ReservationSource`; §4.7 accepts an optional `source` (`MANUAL` default, `DIRECT` for the guest booking page, `EXCEL_IMPORT` rejected) | Direct-booking P3.2 guest hold needs its own source to be measurable; additive change for admin clients, see ADR-024. |
| r9 | 2026-12-05 | §2 adds `AGODA` and `BOOKING_COM` to `ReservationSource`; §3 adds nullable `externalBookingId` to `Reservation`; §4.15 adds OTA Channel Integration endpoints (`/api/ota/channels`, `/api/ota/channels/:code`, `/api/ota/channels/:code/availability`, `/api/ota/channels/:code/sync`, `/api/ota/channels/:code/webhook`, `/api/ota/logs`, `/api/ota/ical/:roomId.ics`) and error codes `CHANNEL_NOT_FOUND`, `INVALID_WEBHOOK_SIGNATURE` | Future-ready Agoda & Booking.com OTA channel integration with env-only credentials, webhook idempotency, shared Exclusion Constraint overbooking protection, and RFC 5545 iCal export (ADR-027); additive change, contract version stays `v1`. |
| r10 | 2026-12-05 | §2 adds `WALK_IN` to `ReservationSource`; §4.7 accepts optional `source` of `"MANUAL"` (default), `"WALK_IN"`, or `"DIRECT"`; §4.13 (`GET /api/reports/monthly`) adds `bySource` channel revenue breakdown; §4.14 (`GET /api/accounting/summary`) adds `bySource` channel collection breakdown | Channel revenue attribution across Hotel Web (`DIRECT`), OTAs (`AGODA`, `BOOKING_COM`), Counter/Phone (`MANUAL`), Walk-in (`WALK_IN`), and Excel Import (`EXCEL_IMPORT`) consistently across Dashboard, Accounting, and Monthly Reports (ADR-028); additive change, contract version stays `v1`. |
