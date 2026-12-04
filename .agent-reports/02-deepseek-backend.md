# Agent Handoff Report

> Previous Step 2 report (REST API §4.1–4.12) is preserved at the bottom of this file.

- **Agent / Role:** Backend & Database Engineer (Payments & Accounting)
- **Model / Runtime:** OpenHands local sub-agent (orchestrated by Lead session)
- **Task ID:** acc-01 — Payments & Accounting API per `API_CONTRACT.md` §4.14 (ADR-020)
- **Status:** `REVIEW`
- **Contract version:** `API_CONTRACT v1` revision `r4` (adds §4.14, committed by the Lead on this branch)
- **Schema version / migration:** new hand-written migration `backend/prisma/migrations/20261204130000_payments/migration.sql` (tables `payments`, `receipt_counters`; CHECK constraints hand-written per the init-migration convention)

## Scope completed (acc-01)

- `GET /api/payments` — filters `from`/`to` (UTC date of `paid_at`, inclusive) and `reservationId`, `page`/`pageSize` (1..500, default 50) with §4.6-style `meta`; ordered `paidAt` desc, `id` desc.
- `POST /api/payments` — `{ reservationId, amount (decimal string > 0), method (CASH|CARD|TRANSFER, default CASH) }`; 404 `NOT_FOUND` for a missing reservation; 409 `INVALID_STATUS_TRANSITION` unless the reservation is `CHECKED_IN`/`CHECKED_OUT`; `paymentNo` = `PAY-<YYYYMMDD>-<5 hex>` (ADR-017 pattern).
- `PATCH /api/payments/:id/receipt` — idempotent receipt issue; one transaction row-locks the payment (`SELECT … FOR UPDATE`), upserts the per-UTC-day counter (`INSERT … ON CONFLICT … RETURNING counter`), stamps `RCP-<YYYYMMDD>-<0001…>`; unique-violation maps to 409 `RECEIPT_NUMBER_CONFLICT`.
- `GET /api/accounting/summary?from&to` — totals (collected / receiptsIssued / paymentsCount / uncollected floored at 0), deltas vs the previous equal-length window (`null` when the previous value is 0), `byMethod` (all three methods always present), `byMonth` (last 4 calendar months ending with the month of `to`; bookings/occupancy use the §4.13 stay-overlap semantics, satang integer math), `recent` (≤20 newest in range).
- `GET /api/accounting/due?date` — non-cancelled reservations with `checkIn <= date < checkOut` (statuses CONFIRMED/CHECKED_IN/CHECKED_OUT), per-row `paidAmount`/`balance` (min 0)/`status` PAID|UNPAID/`lastPaymentId`/receipt fields, ordered `checkIn` asc, id asc.
- Prisma models `Payment`, `ReceiptCounter` added to `backend/prisma/schema.prisma` (approved by the Lead); `Reservation.payments` relation added.
- Zod schemas in `backend/src/validation-payments.ts`; satang helpers in `backend/src/money.ts`; routes wired in `backend/src/app.ts`; `npm test` script added (`tsx --test --test-concurrency=1 tests/*.test.ts`).
- New `backend/tests/helpers/test-env.ts` — real-app test harness binding `DATABASE_URL` to `pms_test` (refuses to run against `pms`), truncates and re-seeds 30 rooms per suite.

## Files created or changed (acc-01)

- Created: `backend/prisma/migrations/20261204130000_payments/migration.sql`, `backend/src/money.ts`, `backend/src/routes/payments.ts`, `backend/src/routes/accounting.ts`, `backend/src/validation-payments.ts`, `backend/tests/accounting-payments.test.ts`, `backend/tests/helpers/test-env.ts`
- Changed: `backend/prisma/schema.prisma`, `backend/src/app.ts`, `backend/package.json`, `API_CONTRACT.md` + `DECISIONS.md` (§4.14 / ADR-020 / changelog r4 — committed by the Lead only)
- Not touched: frontend/**, WORKLOG.md, PRODUCT.md, other routes

## Decisions or contract changes requested (acc-01)

- None beyond the pre-approved ADR-020. Note: `GET /api/payments/:id` (single payment) is NOT part of §4.14 and was not implemented; the UI needs only list + receipt endpoints.

## Sub-agents used (acc-01)

- Backend implementation sub-agent (OpenHands child conversation 95ee2b65) — wrote all files listed under "Created" and code changes; orchestrator verified every command itself (see Tests executed).

## Tests executed (acc-01)

| Command | Result | Evidence / Notes |
|---|---|---|
| `npx tsc --noEmit` (backend/) | PASS (exit 0) | run by the orchestrator on this branch |
| `npm test` (backend/) | PASS — 20/20 tests, 6 suites, 0 fail | node:test against real PostgreSQL `pms_test` via `tests/helpers/test-env.ts` |
| `npm run build` (backend/) | PASS (exit 0) | emits dist |
| `npx prisma migrate dev` | PASS — "Already in sync" | migration applied on `pms` |
| `$env:DATABASE_URL=<pms_test>; npx prisma migrate deploy` | PASS — "No pending migrations" | `pms_test` has both migrations |
| Live API check (browser + REST, backend on :4100) | PASS | created reservation → check-in → POST payment `PAY-20261204-CAEEF` → PATCH receipt `RCP-20261204-0001`; `summary` totals/byMethod/byMonth consistent (`collected 1200.00`, `receiptsIssued 1`) |

## Tests not executed (acc-01)

- `npx tsx scripts/api-smoke.ts` — not run on this branch; the smoke script predates §4.14 and its assertions target §4.1–4.12 only. New-surface coverage lives in `backend/tests/accounting-payments.test.ts`.
- Concurrent receipt issuance race (two parallel PATCH receipts) — only the sequential idempotency case is covered by tests; the counter upsert is transaction-serialized but an explicit concurrency test was not written.

## Known limitations / risks (acc-01)

- `deltas.collectedPct` is computed via `Number(satang)` (safe up to ~9e15 satang) — fine for MVP volumes.
- `uncollected` sums totalAmount of non-cancelled reservations overlapping the window regardless of payment timing; agreed definition per contract.
- The MVP API remains unauthenticated by design; keep deployment restricted to a trusted environment.

## Blockers / help needed (acc-01)

- None.

## Git information (acc-01)

- Branch: `agent/backend/acc-01-payments-api`
- Commit(s): `115cfba`, `0886c76`, `487aa32`, `2d2ad71` + Lead contract commit(s) on top
- Pull Request URL: (opened by the Lead into `main`)
- Diff / patch location: `git diff main..agent/backend/acc-01-payments-api`

## Suggested next owner and action

- Lead: review PR, merge, then QA frontend slice (acc-02) against the same contract.

---

# Previous report — Step 2 REST API (merged)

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

---

## Browser + accessibility verification (2026-12-03)

- **Status:** `REVIEW` (findings for the Frontend owner; no frontend file was edited by this session)
- **Environment:** dev backend on `:4000` (database `pms`, 30 seeded rooms + 1 existing reservation), Vite on `:5173`, real Chrome via `playwright-core` (`channel: "chrome"`), viewport 1440×900.
- **Tooling:** playwright-core 1.65 + axe-core 4.10.2 (WCAG 2.0/2.1/2.2 A+AA rule tags). pa11y was **not** run (not installed; axe covers the automated rule set it would check). No real screen reader (NVDA/VoiceOver) was run — the CDP accessibility tree is a proxy only.

### Result per route

| Route | Renders | axe violations | Notes |
|---|---|---|---|
| `/` (matrix) | yes, `h1` "ตารางห้องว่าง" | `color-contrast` (serious) ×27 nodes | no other rule violated |
| `/today` | yes, `h1` "แขกมาถึงและออกวันนี้" | `color-contrast` ×5 | |
| `/housekeeping` | yes, `h1` "งานแม่บ้าน" | `color-contrast` ×68 | most are room sub-labels |
| `/import` | yes, `h1` "นำเข้าการจองจาก CSV" | `color-contrast` ×3 | all three are shell text |

- Single root cause: the design token `--color-ink-mute: #8a91a0` (`frontend/src/index.css:12`) gives **3.16:1 on white** and **2.95:1 on the canvas `#f6f7f9`**, below the 4.5:1 AA threshold for the 10–12px text it is used on (MVP badge, hotel-time labels, hints, room sub-labels). Darkening the token (≈`#6a7280` reaches ≈4.6:1) fixes all four routes at once, but it is a visual change and belongs to the Frontend owner.
- Dialog (`สร้างการจอง`): axe **0 violations**; native `<dialog>` opens with focus on `#rf-roomId`, 6 Tabs stay inside, `Escape` closes, focus returns to the trigger.
- Keyboard: first Tab lands on the skip link "ข้ามไปยังเนื้อหา" and it is visible on focus; Enter moves to `#main` (`location.hash === "#main"`). The next 10 stops run toolbar → matrix cells → booked cell, each with a 2px focus outline, except one date-input stop that reported `outline: none` (worth a manual keyboard pass).
- Client validation: empty submit shows the alert "ข้อมูลไม่ครบถ้วน…" and moves focus to `#rf-roomId`.
- Real `409`: booking room 101 for 2026-12-03..05 (already `CHECKED_IN` 12-03..07) returned `409 RESERVATION_CONFLICT`; the dialog showed the Thai conflict message, moved focus to the alert, and kept the typed values.
- Accessibility tree: `main`, `navigation` ("เมนูหลัก"), `complementary` and `banner` present on every route; **no** unnamed button/link/textbox/combobox; heading order is `h1 → h2` on all routes.
- Console: one `404` — `/favicon.ico` (no icon is declared in `frontend/index.html`). The `409` console entry is the intentional conflict test above.

### CSV import end-to-end through the UI

| Step | Observed |
|---|---|
| Preview `samples/reservations-template.csv` | `200`, batch 4, 9 rows: 4 `VALID`, 5 `INVALID` (rows 5 `ROOM_NOT_FOUND`, 6 blank guest, 7 reversed dates, 9 in-file overlap, 10 bad date format) — exactly what the sample comments promise |
| Commit | `200`, `importedRows: 4`, `failedRows: 0`, every row `IMPORTED` or `INVALID` |
| Result screen | "สำเร็จ 4 แถว ไม่สำเร็จ 0 แถว", table shows every row with reason text |
| `GET /api/imports/4` | `200`, batch `COMMITTED`, per-row `reservationId` present |
| Cleanup | reservations 55–58 created by this run were set to `CANCELLED` via the API so the dev inventory is free again; the batch and its audit rows remain |

Artifacts (all untracked throwaways): `.tmp-e2e/a11y-audit.js`, `.tmp-e2e/a11y-report.json`, `.tmp-e2e/shots/a11y/*.png`.

## Change request for the Lead — commit and audit response shapes (contract §4.12)

`API_CONTRACT.md` §4.12 documents Preview with a JSON example but only describes commit/`GET` in prose, so `frontend/src/api/types.ts` says in a comment that its shapes were "taken from `backend/src/routes/imports.ts`". Proposed text to add after the commit bullet list:

~~~~markdown
Success `200`:

```json
{
  "data": {
    "batchId": 12,
    "fileName": "reservations.csv",
    "status": "COMMITTED",
    "totalRows": 400,
    "importedRows": 390,
    "failedRows": 10,
    "rows": [
      { "rowNumber": 2, "result": "IMPORTED", "errors": [] },
      { "rowNumber": 3, "result": "FAILED", "errors": ["RESERVATION_CONFLICT"] }
    ]
  }
}
```

`status` is `"COMMITTED"`; `rows[].result` is `IMPORTED` or `FAILED`; `errors` holds error codes (`RESERVATION_CONFLICT`, `ROOM_NOT_FOUND`, `INTERNAL_ERROR`).
~~~~

and for the audit endpoint:

~~~~markdown
Success `200`:

```json
{
  "data": {
    "batchId": 12,
    "fileName": "reservations.csv",
    "status": "PREVIEWED",
    "totalRows": 400,
    "importedRows": 0,
    "failedRows": 0,
    "createdAt": "2026-12-03T09:15:00.000Z",
    "committedAt": null,
    "rows": [
      { "rowNumber": 2, "result": "VALID", "errors": [], "message": null, "reservationId": null },
      { "rowNumber": 3, "result": "INVALID", "errors": ["ROOM_NOT_FOUND"], "message": "Unknown room number \"999\".", "reservationId": null }
    ]
  }
}
```

- `status` is `PREVIEWED` or `COMMITTED`; `rows[].result` is `VALID`, `INVALID`, `IMPORTED` or `FAILED`.
- `rows[].message` is nullable English server text; `rows[].reservationId` is `null` until the row is `IMPORTED`.
- `createdAt` / `committedAt` are ISO 8601 UTC; `committedAt` is `null` before commit.
~~~~

Error codes on these endpoints (verified in `backend/src/routes/imports.ts` and `backend/src/api-error.ts`): `400 VALIDATION_ERROR` (missing `file` field, empty CSV, missing required columns with `details.missing`, no data rows), `413 FILE_TOO_LARGE` (over 2 MB), `415 UNSUPPORTED_FILE_TYPE`, `404 IMPORT_BATCH_NOT_FOUND`, `409 IMPORT_BATCH_ALREADY_COMMITTED`.

This is Lead-owned; the shapes above are copied from the running handler and the live responses seen in the browser above. PR #20 additionally proposes `rows[].status` on the Preview payload.

## Working-tree check for the frontend hand-off claim

No frontend file is uncommitted: `git status` shows a clean `frontend/**`, and `PageHeader.tsx`, `icons.tsx` and `CreateBooking.tsx` are already committed in `c12bb86` ("feat: redesign the app shell and shared UI primitives", merged through PR #19). `git diff origin/main -- frontend` is empty, so there is no lost UI work waiting for a PR. What is still untracked: `docs/screenshots/2026-12-03/`, `.mcp.json`, `backend/tests/`, `.agent-reports/04-glm-qa.md`, `.tmp-e2e/`; `backend/package.json` is modified with QA's `test` script (not this session's change).

## Design pass `fe-08` — one theme across every screen (2026-12-03)

- **Task:** the user asked this session to restyle the whole frontend to the supplied reference app (Fixoria-style shell: warm neutral ground, floating app sheet, breadcrumb top bar, sidebar card, green primary, pastel calendar blocks), for every feature and every popup.
- **Ownership note:** this session's role file is Backend and `frontend/**` belongs to the Frontend owner. The user gave the instruction to this session directly, so the change was made in `frontend/src/**` only, on `agent/frontend/fe-08-fixoria-theme`, and is handed to the Lead for review/merge. No `API_CONTRACT.md`, `DECISIONS.md`, `WORKLOG.md`, Schema, backend or QA-owned file was touched.
- **Branch / PR:** `agent/frontend/fe-08-fixoria-theme` → PR into `main`.

### What changed

- One token set in `frontend/src/index.css`: warm canvas `#efeeea`, sheet `#faf9f6`, green brand `#2f7f5c` (+ dark `#276a4c`, soft `#e9f2ec`), state tints (`ok`/`warn`/`info`/`danger` with soft pairs), pastel reservation tints (`book`, `stay`, `past`), one radius scale (18/12/10/8) and three shadows. Component classes `card`, `btn`/`btn-primary`/`btn-quiet`/`btn-ghost`/`btn-danger`/`btn-icon`, `field`/`field-invalid`, `chip`/`chip-on`, `table-quiet`, `section-label`, `tile` are the only button/field/table styles now.
- Shell (`AppLayout`): rounded app sheet on the warm ground, sidebar as a light card with brand mark, hotel/time switcher, `ปฏิบัติการประจำวัน` label, white active nav pill, MVP note and a Front Office card; top bar with `หน้าหลัก / <page>` breadcrumb, date pill, green `สร้างการจอง` and avatar. Mobile keeps one row of nav links (short labels, full label as `aria-label`) and no horizontal page overflow.
- `PageHeader` gained a dark rounded page tile (calendar / sparkle / upload mark) used by all four screens.
- Matrix: stat strip, single toolbar, day strip with a green "today" pill, full-width grey room-group bars centred like the reference, and pastel blocks (booked pink, in-house blue, checked-out lavender) with an initial avatar, status and nights. Same accessible labels, same filters/behaviour.
- Today: avatar rows with soft room chip and housekeeping pill, green check-in/out action; Housekeeping: three columns with tinted status pills and quiet room cards; CSV import: card per step with a step badge, soft details panel and a quiet per-row table with result pills.
- Reservation dialog/form: 20px popup on a blurred scrim, `การจอง` eyebrow, soft details panel, mono reservation code, shared `field` controls with green focus ring, green save, quiet close, soft red cancel confirmation. All existing focus handling (open focus, error focus, Escape) is unchanged.

### Verification (all run in this session)

| Check | Result |
|---|---|
| `npx tsc -b --noEmit` (frontend) | PASS, exit 0 |
| `npx eslint .` (frontend) | PASS, exit 0 |
| `npx vitest run` (frontend) | PASS — 11 files, **84 tests**, exit 0 (test text/roles kept unchanged; only class names and wrappers moved) |
| `npm run build` (frontend) | PASS, exit 0 — `dist/assets/index-*.js` 360 kB / 108.7 kB gzip |
| axe-core 4.10.2 over `/`, `/today`, `/housekeeping`, `/import` (real Chrome, dev backend on `:4000`, seeded `pms`) | **0 violations on all four routes**; the earlier `color-contrast` findings (27/5/68/3 nodes) are gone — `--color-ink-mute` is now `#636866`, `ok` text `#256145`, brand-on-soft text uses `--color-brand-dark` |
| Visual check | screenshots at 1440×900 for all four routes + the create dialog, and 390×844 for the matrix: `document.scrollWidth === innerWidth`, no page errors |
| Tablet widths | 1024×768 and 768×1024 for all four routes plus the dialog at 768: `scrollWidth === innerWidth` on every route, no element crosses the viewport edge (`header`, `aside`, `main`, `.card`, `.btn` checked), no page errors |
| Desktop app frame | at 1024×768 the document no longer scrolls (`scrollHeight === clientHeight`); the content column scrolls, the sidebar and its Front Office card stay put and the top bar stays sticky while rooms 101–118 scroll by |
| CSV import through the UI during the axe run | preview batch 9 rows (4 VALID / 5 INVALID), commit 200 imported 4 / failed 0, `GET /api/imports/:id` 200; the 4 reservations it created were cancelled afterwards |

### Tests not executed / limitations

- No real screen reader (NVDA/VoiceOver) and no pa11y (not installed); the axe rule set plus the CDP accessibility tree remain the proxy.
- 1024×768 and 768×1024 were checked with screenshots and metrics, but not at 320 px; the smallest phone width was checked at 390 only.
- Range buttons in the matrix toolbar are 28–32 px tall: they meet WCAG 2.2 AA (24 px) but are below the 44 px mobile guideline, as the previous pass already noted.
- The screenshot script and images live in the throwaway `.tmp-e2e/` folder and are not committed.

### Housekeeping board `fe-09` — reference layout (2026-12-03)

The user sent a housekeeping-board reference and asked for that layout in the same theme, then pointed out the first attempt still did not match it. Rebuilt the page around the reference structure:

- Header: the page mark is a soft blue rounded tile (the shared `PageHeader` gained an `iconTone="soft"` option), 26 px title, and a right-side pill showing the 5 s auto-update (there is no date range to navigate on this board, so the reference's date pill has no honest equivalent).
- Four stat cards (ห้องทั้งหมด / พร้อมเข้าพัก / รอทำความสะอาด / ปิดปรับปรุง) with tinted icon tiles and 28 px counts.
- Left card **ห้องที่ต้องทำความสะอาด (n ห้อง)** with a warning mark, a room-type `<select>` and a four-column table: ห้อง / สถานะปัจจุบัน / เปลี่ยนสถานะเมื่อ / การดำเนินการ. Only ACTIVE rooms that are DIRTY or CLEANING appear, and the action follows the contract (เริ่มทำความสะอาด → ทำความสะอาดเสร็จ, with หยุดทำ while cleaning).
- Right card **สถานะห้องพัก (ทุกห้อง)**: legend of the four states, then rooms grouped by type with their number range (Standard 101–118, Deluxe 201–210, Suite 301–302) and coloured number chips. Each chip carries a screen-reader sentence such as “ห้อง 104 สะอาดพร้อมเข้าพัก”; the work list is the only place a status is changed.
- `คำแนะนำการใช้งาน` panel with the two workflow rules, and a dismissible success toast (`role="status"`) at the bottom right.
- Phone (< 640 px): the table becomes one card per room (room + status on one line, full-width actions below) via the `.hk-table` media query, so nothing is clipped and the page never scrolls sideways.

**Adapted, not copied:** the reference's single “ยืนยันเป็นเสร็จแล้ว” button would jump DIRTY → CLEAN, which `API_CONTRACT.md` §4.11 forbids; “เช็คเอาท์แล้วเมื่อ” and “หมายเหตุ” have no source in `GET /api/housekeeping/rooms`, so the table shows the room type and the last status change instead of inventing them.

**Tests:** `HousekeepingPage.test.tsx` was updated to the new DOM while keeping all eight behavioural cases (work list vs map, out-of-service excluded with no action, DIRTY → CLEANING → CLEAN, stop cleaning, 5 s polling, stale-transition 409 with reload, poll failure keeps the board, first-load error with retry). No assertion was dropped or loosened.

**Verified:** `npx tsc -b --noEmit`, `npx eslint .`, `npx vitest run` (84/84) and `npm run build` pass; axe-core 4.10.2 → 0 violations on `/`, `/today`, `/housekeeping`, `/import`; screenshots at 1440×900 (DIRTY room, toast) and 390×844 (`scrollWidth === innerWidth`). Room 105 was set DIRTY → CLEANING for the shots and restored to CLEAN through the API.
