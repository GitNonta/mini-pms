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

## Follow-up `be-01` — CSV preview row status (2026-12-03)

- **Task:** `API_CONTRACT.md` §4.12 requires the preview to flag `CHECKED_IN` / `CHECKED_OUT` rows for operator review; the row payload had no status, so the import UI could not warn.
- **Status:** `REVIEW`
- **Branch:** `agent/backend/be-01-import-preview-status` (base `origin/main` `24fba7f`)
- **PR:** https://github.com/GitNonta/mini-pms/pull/20

### Files changed

- `backend/src/routes/imports.ts` — preview rows now include `status: verdict.status` (+2 lines, one comment).
- Not touched: `API_CONTRACT.md`, `DECISIONS.md`, `WORKLOG.md`, `backend/prisma/**`, `backend/tests/**`, `frontend/**`.

### Change request for the Lead (contract §4.12)

Add `status` to the preview row shape:

```json
{ "rowNumber": 2, "result": "VALID", "errors": [], "status": "CHECKED_IN" }
```

- Value: the `status` cell read from the CSV; blank → `CONFIRMED`, the same default the commit path uses, so the warning matches what will actually be imported.
- Not validated in the preview payload: an unsupported value is echoed as-is while the row still carries `VALIDATION_ERROR`, so the operator sees the bad input rather than a silent `CONFIRMED`.
- Impact: additive field, no existing client breaks. Frontend needs `status?: string` on `ImportRow` and should warn when it is `CHECKED_IN` / `CHECKED_OUT` before commit.
- Lead action: update the §4.12 row example and the changelog (r3) in `API_CONTRACT.md`, record it in `DECISIONS.md`.

### Tests executed

| Command | Result | Evidence |
|---|---|---|
| `cd backend && npx tsc --noEmit -p tsconfig.json` | PASS | exit 0 |
| `cd backend && TEST_DATABASE_URL=<pms_test> npx tsx ../.tmp-e2e/preview-status-check.ts` | PASS | HTTP 200; rows came back as `CHECKED_IN`, `CHECKED_OUT`, blank → `CONFIRMED`, `BOGUS` on the INVALID row; exit 0 |

The check is an untracked throwaway (`.tmp-e2e/preview-status-check.ts`); it starts the real Express app against `pms_test` (the helper refuses any database whose name does not end in `_test`).

### Tests not executed

- `node --test backend/tests/**`: the whole `backend/tests/` directory is untracked in this working tree and owned by QA, so adding a committed regression test there would mean committing QA's uncommitted files. QA should assert `rows[].status` in the CSV section of `backend/tests/lifecycle-housekeeping-csv.test.ts`.
- The dev server on `:4000` was not restarted; it still serves the previous build, so the new field only appears there after a restart.

### Known limitations / risks

- `GET /api/imports/:batchId` audit rows still omit `status`; only preview was in scope.
- `status` is what the file says, not a server validation result: a `CANCELLED` row is valid and occupies no inventory, and `CHECKED_IN` / `CHECKED_OUT` rows import as-is without replaying historical housekeeping.
