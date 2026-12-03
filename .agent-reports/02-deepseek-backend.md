# Agent Handoff Report

- **Agent / Role:** Backend & Database Engineer (Step 2 REST API)
- **Model / Runtime:** Buffy (Freebuff) / single-agent session, Windows + Git Bash
- **Task ID:** Step 2 — Backend API according to `API_CONTRACT.md` §4.1–4.12
- **Status:** `REVIEW`
- **Contract version:** `API_CONTRACT v1` revision `r2` (unchanged)
- **Schema version / migration:** unchanged — `backend/prisma/migrations/20261203102829_init`

## Scope completed

- `GET /api/room-types`, `PATCH /api/room-types/:id` (name / basePrice only; existing reservations keep their snapshot rate).
- `GET /api/rooms`, `POST /api/rooms`, `PATCH /api/rooms/:id`, `GET /api/rooms/available` (registered before `/:id`), `PATCH /api/rooms/:id/housekeeping`.
- `GET /api/reservations` with `from`/`to`, `roomId`, `status`, `checkInOn`, `checkOutOn`, `page`, `pageSize` and `meta`, ordered by `checkIn` then `roomNumber`.
- `GET /api/reservations/:id`, `POST /api/reservations`, `PATCH /api/reservations/:id`, `PATCH /api/reservations/:id/status`.
- `GET /api/housekeeping/rooms?status=` with `statusChangedAt` from the latest `housekeeping_logs` row.
- `POST /api/imports/reservations/preview`, `POST /api/imports/reservations/:batchId/commit`, `GET /api/imports/:batchId`.
- Backend derives `nights`, snapshots `nightlyRate` from the room type, computes `totalAmount` with integer-cent arithmetic; client-supplied money fields are ignored.
- Overlap pre-check for friendly errors; PostgreSQL `23P01` from `reservations_no_overlap` mapped to `409 RESERVATION_CONFLICT`.
- Check-in requires `operationalStatus=ACTIVE` and `housekeepingStatus=CLEAN`; check-out sets the room `DIRTY` and writes a housekeeping log in the same transaction.
- Housekeeping transition table enforced as in the contract (`DIRTY→CLEANING`, `CLEANING→CLEAN|DIRTY`, `CLEAN→DIRTY`), log written per accepted change.
- One error envelope `{ error: { code, message, details? }, requestId }`; no stack traces, SQL text or credentials returned.

## Files created or changed

- Created: `backend/src/app.ts`, `backend/src/server.ts`, `backend/src/db.ts`, `backend/src/api-error.ts`, `backend/src/serialize.ts`, `backend/src/validation.ts`, `backend/src/csv.ts`, `backend/src/reservations.ts`, `backend/src/routes/room-types.ts`, `backend/src/routes/rooms.ts`, `backend/src/routes/reservations.ts`, `backend/src/routes/housekeeping.ts`, `backend/src/routes/imports.ts`, `backend/scripts/api-smoke.ts`
- Changed: `backend/package.json`, `backend/package-lock.json` (express 5.3, zod 4.6, multer 2.5, `@types/express`, `@types/multer`; scripts `dev`, `build`, `start`, `api:smoke`)
- Not touched: `backend/prisma/schema.prisma`, `backend/prisma/migrations/**`, `backend/prisma/seed.ts`, `frontend/**`, `backend/tests/**`, `WORKLOG.md`, `API_CONTRACT.md`, `DECISIONS.md`

## Decisions or contract changes requested

1. Dependencies and npm scripts added (`express`, `zod`, `multer`, types; `dev`/`build`/`start`/`api:smoke`). The role file asks the Lead to approve these first — this PR is that request; nothing else in the stack changed.
2. Unknown room type on `POST`/`PATCH /api/rooms` returns `400 VALIDATION_ERROR` because the contract defines no room-type error code.
3. `PATCH /api/room-types/:id` with an unknown id, and unknown routes, return `404` with code `NOT_FOUND`; the contract has no code for either case.
4. Optional CSV column `guestCount` defaults to `1` when absent or blank; the contract marks the column optional but does not state a default.
5. `reservationCode` uses `RSV-<YYYYMMDD>-<5 base36 chars>` rather than a per-day counter: a counter needs a retry loop that cannot run inside an aborted transaction. Still opaque, unique in practice and 18 characters.
6. CSV uploads are limited to 2 MB and must carry a `.csv` filename (`413 FILE_TOO_LARGE`, `415 UNSUPPORTED_FILE_TYPE`).
7. Per-row CSV `errors` are de-duplicated so a row with two bad dates reports `VALIDATION_ERROR` once.

## Tests executed

| Command | Result | Evidence / Notes |
|---|---|---|
| `npx tsc --noEmit` (backend) | PASS | exit 0 |
| `npm run build` (backend) | PASS | exit 0; emits `dist/src/server.js` |
| `DATABASE_URL=<pms_test> npx prisma migrate reset --force` | PASS | `20261203102829_init` re-applied on a clean database |
| `DATABASE_URL=<pms_test> npx prisma db seed` | PASS | `Seeded 30 rooms: { STANDARD: 18, DELUXE: 10, SUITE: 2 }` |
| `DATABASE_URL=<pms_test> npx tsx scripts/api-smoke.ts` | PASS 53/53 | exit 0; see coverage below |

Smoke coverage (all against the real PostgreSQL constraint set): 3 room types and 30 rooms; availability for an empty range returns all 30; reversed availability range → `INVALID_DATE_RANGE`; create → `201` with `nights=3`, `nightlyRate="1800.00"`, `totalAmount="5400.00"`, `CONFIRMED`/`MANUAL`; overlapping create → `409 RESERVATION_CONFLICT`; same-day turnover → `201`; booked room leaves availability; two concurrent creates for one room → exactly one `201` and one `409`; unknown reservation → `404 RESERVATION_NOT_FOUND`; `2026-13-45` → `400 VALIDATION_ERROR`; `guestCount=0` → `400`; unknown room → `404 ROOM_NOT_FOUND`; `OUT_OF_SERVICE` room → `409 ROOM_NOT_BOOKABLE`; duplicate room number → `409 ROOM_NUMBER_TAKEN`; edit recalculation (`4` nights, `"7200.00"`) and snapshot refresh; edit into a neighbour booking → `409`; housekeeping `CLEAN→DIRTY`; check-in on `DIRTY` → `409 ROOM_NOT_READY` with `details.housekeepingStatus`; repeated housekeeping status → `409 INVALID_STATUS_TRANSITION`; `DIRTY→CLEANING→CLEAN`; check-in records `checkinAt`; repeated check-in → `409`; check-out records `checkoutAt` and flips the room `DIRTY`; board exposes `statusChangedAt`; terminal status stays terminal; `checkInOn` + `status` filter; `CONFIRMED→CANCELLED` then rebook → `201`; CSV preview `9` rows → `4` VALID / `5` INVALID with the expected codes per row; commit imports `4`; repeat commit → `409 IMPORT_BATCH_ALREADY_COMMITTED`; batch audit keeps `9` rows with `4` IMPORTED; imported row `source=EXCEL_IMPORT`; `415 UNSUPPORTED_FILE_TYPE`; `413 FILE_TOO_LARGE`.

## Tests not executed

- Unit/integration test files under `backend/tests/**`: owned by QA (GLM), not created here.
- Docker-based startup: Docker is not installed on this machine.
- Frontend build/lint/e2e: no frontend exists yet.
- Load test with the real ~400-row CSV: only the 9-row sample was exercised.
- Authentication/authorisation: deliberately out of MVP scope.

## Known limitations / risks

- The API is unauthenticated by design; keep it on localhost or a trusted LAN, never public.
- Guest de-duplication matches on (`fullName`, `phone`); two different guests sharing both are merged into one guest row.
- CSV commit claims the batch (`PREVIEWED→COMMITTED`) before importing rows; a crash mid-commit leaves the batch committed with some rows still `VALID`, which an operator must audit through `GET /api/imports/:batchId`.
- Prices are recalculated at commit time, so a rate change between preview and commit is applied to the imported rows.
- `checkinAt`/`checkoutAt` are event timestamps; `checkIn`/`checkOut` stay the booked calendar dates (early check-out does not shorten the stay, per ADR-010 B).
- Importing `CHECKED_IN`/`CHECKED_OUT` rows preserves the status but does not replay housekeeping or timestamps.

## Blockers / help needed

- Lead decision on items 2–4 and 6–7 in the change-request list above; they are recorded here rather than in `DECISIONS.md` because that file is Lead-owned.
- Merge order: PR #1 (docs, mandatory PR workflow) is still open; this branch is based on the current `main`.

## Git information

- Branch: `agent/backend/step2-rest-api` (based on `origin/main` `0f6f38c`)
- Commit(s): `9a392dc` chore deps, `5d75ab7` feat plumbing, `e65e3ee` feat rooms/room-types/housekeeping, `f0c3aeb` feat reservations, `16af9df` feat CSV import, `141bb34` test smoke
- Pull Request URL: https://github.com/GitNonta/mini-pms/pull/2

## Suggested next owner and action

- Lead: review PR #2 and the change requests, merge after PR #1, update `WORKLOG.md` Step 2.
- QA (GLM): build `backend/tests/**` from the smoke coverage and add the 400-row CSV and concurrency-in-parallel cases.
- Frontend (Claude): consume `GET /api/rooms/available`, `GET /api/reservations`, and the housekeeping board; follow `meta.totalPages`.

---

## Follow-up `be-02` — QA defects DEFECT-01/02/03 (2026-12-03)

- **Task:** fix the three reproducible backend defects in `.agent-reports/04-glm-qa.md` without changing the frozen contract, Schema or QA-owned tests.
- **Status:** `REVIEW`
- **Branch:** `agent/backend/be-02-qa-defects` (based on `origin/main` `24fba7f`)
- **PR:** https://github.com/GitNonta/mini-pms/pull/21

### Files changed

- `backend/src/routes/room-types.ts` — DEFECT-01: dropped the extra `decimalString.parse(patch.basePrice)` that threw on an omitted `basePrice`; `updateRoomTypeBody` already validates it as `decimalString.optional()`. Name-only PATCH now returns `200` with the stored price (`API_CONTRACT.md` §4.2 "name and/or basePrice").
- `backend/src/reservations.ts` — DEFECT-02: `PATCH /api/reservations/:id` no longer re-snapshots the price on every edit. The existing room type is loaded with the reservation and `nightlyRate` is carried over from the booked snapshot; only a move to a room of a **different room type** re-prices from the current base price. `totalAmount` is still recalculated from the preserved rate × new nights.
- `backend/src/reservations.ts` — DEFECT-03: the `CHECKED_IN` readiness guard now also rejects `!existing.room.isActive`, so a deactivated room returns `409 ROOM_NOT_READY` even when `operationalStatus: ACTIVE` and `housekeepingStatus: CLEAN`.
- Not touched: `API_CONTRACT.md`, `DECISIONS.md`, `WORKLOG.md`, `backend/prisma/**`, `backend/tests/**`, `frontend/**`.

### Decision for the Lead to record in `DECISIONS.md`

Price snapshot on edit: keep the rate that was booked at creation and re-price only when the room type changes. `API_CONTRACT.md` §4.8 says "recalculate nights and total" but not "re-read the base price", and the snapshot invariant (PRODUCT Story 2, `AGENT_ORCHESTRATOR.md` §4.2) requires a later rate change not to alter an existing booking. Changing rooms within the same type therefore keeps the old rate; moving to another type takes that type's current rate. No contract text change is strictly required, but the rule is worth recording.

### Tests executed (all against PostgreSQL `pms_test`)

| Command (in `backend/`) | Result | Evidence |
|---|---|---|
| `npx tsc --noEmit` | PASS | exit 0 |
| `TEST_DATABASE_URL=<pms_test> npx tsx --test --test-concurrency=1 tests/reservations-pricing.test.ts tests/availability-concurrency.test.ts tests/lifecycle-housekeeping-csv.test.ts` | PASS | 56 pass / 0 fail, 15 suites, 10.15s; exit 0 (was 53 pass / 3 fail before the fixes) |

The QA files are still untracked in this working tree; they were run read-only and were not committed or edited.

### Tests not executed

- No new tests were added: `backend/tests/**` is QA-owned and untracked here. The three failing QA tests are the regression coverage for these fixes.
- The dev server on `:4000` was not restarted.

### Known limitations / risks

- `details` on `ROOM_NOT_READY` still reports `roomNumber`, `housekeepingStatus` and `operationalStatus` only (per §4.9); an inactive room shows `operationalStatus: "ACTIVE"`, so `isActive` was added to the guard but not to the error details. Tell me if the frontend needs it there.
- The room-type comparison uses the existing reservation's `roomTypeId`; a reservation whose type was repriced after booking keeps its snapshot, which is the intended behaviour.
