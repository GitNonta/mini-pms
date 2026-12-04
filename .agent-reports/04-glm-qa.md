# Agent Handoff Report

> Save one report per agent. Do not edit `WORKLOG.md`; the Lead updates the central tracker.

- **Agent / Role:** QA & Test Automation Engineer (Step 3B — Backend)
- **Model / Runtime:** Antigravity (orchestrator + sub-agents)
- **Task ID:** Step 3B — Backend QA Test Suite (`backend/tests/**`)
- **Status:** `REVIEW` (re-verified after defect fixes: **56/56 PASS, 0 FAIL** against `pms_test`; ready for Lead integration & PR review)
- **Contract version:** `API_CONTRACT v1` revision `r2` (including ADR-012–ADR-018)
- **Schema version / migration:** `20261203102829_init` (verified on `pms_test` with `btree_gist` + `EXCLUDE` + `CHECK` constraints)

## Scope completed

- Built independent Backend QA integration & concurrency test suite under `backend/tests/` using Node.js built-in `node:test` + `node:assert/strict` executed via `tsx`.
- Added strict `_test` database safety guard in `backend/tests/helpers/test-env.ts` checking both URL pathname and `SELECT current_database()` before truncating/seeding `pms_test`.
- Covered the full Backend Test Matrix in `04-glm-qa.md` and Stories 1–6 in `PRODUCT.md` (initial run caught 3 real backend defects at 53/56; after fixes and `"test"` script addition, re-verified at **56/56 PASS, 0 FAIL**):
  1. `backend/tests/reservations-pricing.test.ts` (20 tests — **20 PASS / 0 FAIL**, initially 18/20): 30-room seed integrity, room/room-type CRUD, server-side pricing, price snapshot stability, input validation (`400`/`404`/`409`), error envelope sanitization.
  2. `backend/tests/availability-concurrency.test.ts` (16 tests — **16 PASS / 0 FAIL**): real PostgreSQL `btree_gist` + `EXCLUDE` (`reservations_no_overlap`) + `CHECK` constraint verification, direct DB-level `23P01` test, all 5 overlap patterns, same-day turnover, `CANCELLED` release, `GET /api/rooms/available` (`OUT_OF_SERVICE`/`isActive=false` excluded, `DIRTY` retained), edit self-exclusion & conflict, and real 2-way & 5-way concurrent booking against PostgreSQL `pms_test`.
  3. `backend/tests/lifecycle-housekeeping-csv.test.ts` (20 tests — **20 PASS / 0 FAIL**, initially 19/20): Front Desk Today (`checkInOn`, `checkOutOn`, pagination), reservation status lifecycle & check-in readiness (`DIRTY`, `CLEANING`, `OUT_OF_SERVICE`, `isActive=false`), check-out atomicity (`checkoutAt` + `DIRTY` + `housekeeping_logs`), housekeeping board & transitions, CSV preview (`samples/reservations-template.csv` → 9 rows, 4 VALID, 5 INVALID), commit idempotency, late conflict row isolation, `CHECKED_OUT` no housekeeping replay, 400/413/415 validation.

## Files created or changed

- QA-owned files created/updated:
  - `backend/tests/helpers/test-env.ts` (created)
  - `backend/tests/reservations-pricing.test.ts` (created)
  - `backend/tests/availability-concurrency.test.ts` (created)
  - `backend/tests/lifecycle-housekeeping-csv.test.ts` (created)
  - `.agent-reports/04-glm-qa.md` (created, updated after re-verification)
- Other uncommitted working-tree edits on `agent/backend/be-02-qa-defects` (from second-pass Backend/Lead sub-agents):
  - `backend/package.json` (`"test"` script added by `Lead Config: Backend Test Script`)
  - `backend/src/reservations.ts` (`isActive: existing.room.isActive` added to `ROOM_NOT_READY` details by `Backend Fix: Reservations`)
- Not touched: `backend/prisma/**`, `frontend/**`, `WORKLOG.md`, `API_CONTRACT.md`, `DECISIONS.md`

## Decisions or contract changes requested

- `"test"` script (`"test": "tsx --test --test-concurrency=1 tests/*.test.ts"`) added to `backend/package.json` in the second pass.
- All 3 backend defects resolved and verified with no contract weakening.

## Sub-agents used

- `QA Test Harness Author` — created `backend/tests/helpers/test-env.ts` — verified by orchestrator (`npx tsc --noEmit` exit 0; executed against `pms_test`)
- `QA: Reservations & Pricing` — created `backend/tests/reservations-pricing.test.ts` — verified by orchestrator (`npx tsc --noEmit` exit 0; initially 18/20 PASS exposing DEFECT-01 & DEFECT-02; re-verified 20/20 PASS)
- `QA: Availability & Concurrency` — created `backend/tests/availability-concurrency.test.ts` — verified by orchestrator (`npx tsc --noEmit` exit 0; 16/16 PASS)
- `QA: Lifecycle, Housekeeping & CSV` — created `backend/tests/lifecycle-housekeeping-csv.test.ts` — verified by orchestrator (`npx tsc --noEmit` exit 0; initially 19/20 PASS exposing DEFECT-03; re-verified 20/20 PASS)
- `Backend Fix: Room Types` — verified DEFECT-01 already fixed in `cda5d8a` (`backend/src/routes/room-types.ts`), ran `npx tsc --noEmit` (exit 0)
- `Backend Fix: Reservations` — verified DEFECT-02/03 in `cda5d8a` and added `isActive` to `ROOM_NOT_READY` details in `backend/src/reservations.ts`, ran `npx tsc --noEmit` (exit 0)
- `Lead Config: Backend Test Script` — added `"test": "tsx --test --test-concurrency=1 tests/*.test.ts"` to `backend/package.json`
- `QA Report Writer` — wrote and updated `.agent-reports/04-glm-qa.md` — verified by orchestrator

## Tests executed

### Latest verified run (on branch `agent/backend/be-02-qa-defects`, post-fix)

| Command (in `backend/`) | Result | Evidence / Notes |
|---|---|---|
| `npx tsc --noEmit` | PASS | exit 0 |
| `npm run build` | PASS | exit 0 |
| `npm test` (`tsx --test --test-concurrency=1 tests/*.test.ts`) | **PASS (56 pass, 0 fail, 15 suites, 10.76s)** | exit 0; ran against PostgreSQL `pms_test`; all 3 previously failing defect cases now PASS |

### Initial run (pre-fix baseline)

| Command (in `backend/`) | Result | Evidence / Notes |
|---|---|---|
| `npx tsc --noEmit` | PASS | exit 0 |
| `npx tsx --test --test-concurrency=1 tests/reservations-pricing.test.ts tests/availability-concurrency.test.ts tests/lifecycle-housekeeping-csv.test.ts` | FAIL (53 pass / 3 fail, 56 total, 15 suites, 11.15s) | Ran against PostgreSQL `pms_test`; exposed DEFECT-01, DEFECT-02, DEFECT-03 |

### Test matrix summary (latest run)

| Suite file | Pass | Fail | Total | Notes |
|---|---:|---:|---:|---|
| `backend/tests/reservations-pricing.test.ts` | 20 | 0 | 20 | DEFECT-01 and DEFECT-02 resolved & verified PASS |
| `backend/tests/availability-concurrency.test.ts` | 16 | 0 | 16 | All DB constraint, overlap, availability, and 2-way/5-way concurrency tests PASS |
| `backend/tests/lifecycle-housekeeping-csv.test.ts` | 20 | 0 | 20 | DEFECT-03 resolved & verified PASS |
| **Total** | **56** | **0** | **56** | **15 suites, 10.76s against `pms_test` (`npm test` exit 0)** |

## Defects found & resolution status (all 3 RESOLVED & VERIFIED)

1. **DEFECT-01 (Medium) — `PATCH /api/room-types/:id` rejected name-only updates (`400` instead of `200`) — RESOLVED & VERIFIED:**
   - **Test:** `backend/tests/reservations-pricing.test.ts:295` (`PATCH /api/room-types/:id updates name ONLY without supplying basePrice (§4.2)`)
   - **Backend source:** `backend/src/routes/room-types.ts`
   - **Original issue:** `decimalString.parse(patch.basePrice)` threw `ZodError` when `basePrice` was omitted, returning `400 VALIDATION_ERROR` instead of `200`.
   - **Resolution & verification:** Resolved in commit `cda5d8a` (removed redundant `decimalString.parse(patch.basePrice)`). Re-verified → **PASS**.

2. **DEFECT-02 (High) — `PATCH /api/reservations/:id` broke Price Snapshot when editing non-room fields after a rate increase — RESOLVED & VERIFIED:**
   - **Test:** `backend/tests/reservations-pricing.test.ts:408` (`preserves booked price snapshot (3500.00 / 10500.00) after Suite basePrice rises to 4200.00 on both GET and non-room PATCH (notes only)`)
   - **Backend source:** `backend/src/reservations.ts`
   - **Original issue:** `updateReservation` unconditionally overwrote `nightlyRate` from `room.roomType.basePrice` (changing `"3500.00"` to `"4200.00"`) even when only `notes` was edited.
   - **Resolution & verification:** Resolved in commit `cda5d8a` (`updateReservation` preserves `existing.nightlyRate` when `room.roomTypeId === existing.room.roomTypeId`). Re-verified → **PASS**.

3. **DEFECT-03 (Medium) — `PATCH /api/reservations/:id/status` permitted `CHECKED_IN` on deactivated (`isActive: false`) room — RESOLVED & VERIFIED:**
   - **Test:** `backend/tests/lifecycle-housekeeping-csv.test.ts:362` (`rejects CONFIRMED -> CHECKED_IN on an inactive (isActive=false) room even if ACTIVE and CLEAN`)
   - **Backend source:** `backend/src/reservations.ts`
   - **Original issue:** Readiness guard checked `operationalStatus !== "ACTIVE" || housekeepingStatus !== "CLEAN"` without checking `!existing.room.isActive`, returning `200` instead of `409 ROOM_NOT_READY`.
   - **Resolution & verification:** Resolved in commit `cda5d8a` + working tree (`!existing.room.isActive` check plus `isActive: existing.room.isActive` added to `ROOM_NOT_READY` details). Re-verified → **PASS**.

## Tests not executed

- `frontend/tests/**`: Step 3A Slice 5/6 not yet merged into `main`; user requested backend QA suite first.

## Known limitations / risks

- Tests require `--test-concurrency=1` (configured in `backend/package.json` `"test"` script) because all suites share one PostgreSQL test database (`pms_test`) and truncate/seed in `beforeEach`.
- Working tree currently holds uncommitted edits spanning `backend/package.json`, `backend/src/reservations.ts`, `backend/tests/**`, and `.agent-reports/04-glm-qa.md` on `agent/backend/be-02-qa-defects`; branch/PR split needs Lead/user confirmation before committing and pushing.

## Blockers / help needed

- Awaiting Lead/user confirmation on branch/PR split before committing, pushing, and opening PR(s) into `main`.

## Git information

- Branch: `agent/backend/be-02-qa-defects` (HEAD `af0672d`)
- Commit(s): None yet by QA — uncommitted edits in `backend/package.json`, `backend/src/reservations.ts`, `backend/tests/**`, and `.agent-reports/04-glm-qa.md` (not yet committed/pushed; awaiting Lead/user confirmation on branch/PR split)
- Pull Request URL (PR into `main` is required before review): Pending Lead/user confirmation on branch/PR split
- Diff / patch location: Local working tree on `agent/backend/be-02-qa-defects`

## Suggested next owner and action

- Lead / user: confirm branch/PR split for backend/config edits and QA test suite, review PR(s), merge into `main`, and update `WORKLOG.md`.

---

## Independent verification run — GLM session (2026-12-04)

- **Role:** QA & Test Automation Engineer (OpenHands/GLM session, per user assignment)
- **Purpose:** re-verify the whole suite against the current uncommitted working tree (monthly reports API, dashboard, import dialog, TodayPage rebuild — none of which were covered by the 56/56 run above).
- **Mode:** read-only verification; no implementation or test file was modified. Safety guard re-checked first: `tests/helpers/test-env.ts` refuses any database whose URL pathname or `SELECT current_database()` does not end with `_test`; pre-run connection probe showed only the probe's own connection on `pms_test` (8 public tables, migration already applied). Dev servers on :4000/:5173 were not touched; the suites run an ephemeral Express server.

### Tests executed

| Command (working dir) | Result | Evidence |
|---|---|---|
| `npx tsc --noEmit` (backend) | PASS | exit 0 |
| `npm test` → `tsx --test --test-concurrency=1 tests/*.test.ts` (backend, against `pms_test`) | **PASS — 63 pass / 0 fail, 21 suites, 12.92s, exit 0** | 4 suite files: `reservations-pricing` (20), `availability-concurrency` (16), `lifecycle-housekeeping-csv` (20), `monthly-report` (7) |
| `npx vitest run` (frontend) | **PASS — 125 pass / 0 fail, 15 files, 13.43s, exit 0** | includes matrix, reservation dialog, today, housekeeping, import dialog, reports, dashboard tests |
| `npm run typecheck` → `tsc -b --noEmit` (frontend) | PASS | exit 0 |

### New coverage since the 56/56 baseline

- `backend/tests/monthly-report.test.ts` (7 tests, all PASS): empty-month zeroed summary with 3 room-type rows and 31 daily rows; leap-year February 2028 (`daysInMonth=29`, `capacityRoomNights=870`); cross-month pro-rating (Suite 2026-12-30..2027-01-02 → 2 nights Dec / 1 night Jan); zero-night departure recorded without inflating reservationCount; `BOOKED` vs `STAYED` mode split with `CANCELLED` excluded; revenue from snapshot `nightlyRate` while `byRoomType` reflects updated `basePrice`/`sellableRooms`; `400 VALIDATION_ERROR` for missing/malformed `month` and invalid `mode` (§4.13).

### Tests not executed this run

- Browser/E2E walk (Playwright, axe): NOT RUN — requires dev servers; last full walk recorded 2026-12-04 in `.tmp-e2e/qa-report.md` (25 steps, 0 functional defects, axe 0 violations).
- Real screen reader / pa11y: NOT RUN (not installed; axe + CDP tree remain the proxy).
- Load test with a real ~400-row CSV: NOT RUN (9-row sample only).

### Status & handoff

- **Status:** `REVIEW` — all suites green against the current working tree; no defect found in this run.
- **Risks:** suites share one `pms_test` database (must keep `--test-concurrency=1`); `backend/tests/**` and `.agent-reports/04-glm-qa.md` are still untracked in git and need the Lead's branch/PR decision; new uncommitted features (reports/dashboard/import dialog) now have test coverage but no committed/merged baseline yet.

### Git information (glm-01)

- **Branch:** `agent/qa/glm-01-backend-test-suite` (from `origin/main` `d27212f`, prepared in an isolated git worktree so no uncommitted file of another role was touched)
- **Commits:** `b326ec8` test: add backend integration and concurrency suites (4 files, +2759); `d3d413e` docs: record qa verification run
- **Pull Request:** https://github.com/GitNonta/mini-pms/pull/32 (into `main`, state OPEN)
- **Scope note:** PR #32 carries the 3 suites + helper + this report only. `monthly-report.test.ts` intentionally travels with the Lead's `agent/lead/step4-monthly-report` PR (its endpoint is not on `main` yet); the `npm test` script entry in `backend/package.json` remains Lead-owned.
- **Status:** `REVIEW` — awaiting Lead review/merge; task becomes `DONE` only after the Lead integrates and verifies.
