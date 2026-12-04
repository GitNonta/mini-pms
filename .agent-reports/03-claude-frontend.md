# Agent Handoff Report

- **Agent / Role:** Frontend UI/UX Engineer (Claude) — Accounting slice, receipt print preview
- **Task ID:** acc-03 — show the issued receipt as a print preview with one print button
- **Status:** `REVIEW`
- **Contract version:** `API_CONTRACT v1` revision `r5` (unchanged; reuses `PATCH /api/payments/:id/receipt`)

## Scope completed (acc-03)

- Pressing "ออกใบเสร็จ" in the ออกใบเสร็จใหม่ panel now opens a modal print preview of the receipt that was just issued, and closes back to the page (cross button or Esc).
- Receipt paper: MINI PMS / ใบเสร็จรับเงิน / RECEIPT header, เลขที่ (`receiptNo`, falling back to `paymentNo`), ออกเมื่อ (Thai Buddhist date + hotel-time clock), แขก, ห้อง (`roomNumber · roomTypeCode`), ช่วงเข้าพัก + จำนวนคืน, รหัสการจอง, ค่าที่พัก N คืน, รวมทั้งสิ้น, ชำระโดย (เงินสด/โอนเงิน/บัตรเครดิต), เลขที่ชำระ, ยอดคงเหลือ, ขอบคุณที่ใช้บริการ.
- One centred "พิมพ์ใบเสร็จ" button in its own footer strip under the paper; it calls `window.print()`.
- Print output is the receipt alone: `ReceiptDialog` also portals a print-only copy to `document.body` (`.receipt-print-only`), and `index.css` hides everything else in `@media print`, sets `@page { margin: 12mm }`, and strips the paper's border, radius and shadow.
- No API, contract, schema or backend change; the dialog renders from the `Payment` returned by the receipt PATCH plus the selected `DueRow`.

## Files created or changed (acc-03)

- Created: `frontend/src/features/accounting/ReceiptDialog.tsx`, `ReceiptDialog.test.tsx`
- Changed: `frontend/src/features/accounting/PaymentPanel.tsx` (open the dialog on receipt success), `frontend/src/index.css` (print rules)
- Not touched: backend/**, `API_CONTRACT.md`, `DECISIONS.md`, `WORKLOG.md`

## Decisions or contract changes requested (acc-03)

- None. The receipt is rendered in the browser; there is no PDF endpoint in §4.14, so the printed page comes from the app itself.

## Tests executed (acc-03)

| Command | Result | Notes |
|---|---|---|
| `npm run typecheck` (frontend/) | PASS (exit 0) | `tsc -b --noEmit`, status captured with `PIPESTATUS` |
| `npx eslint src/features/accounting` | PASS (exit 0) | |
| `npm test` (frontend/) | PASS — 17 files, 158/158 tests | includes the new `ReceiptDialog` suite (2 cases) |
| `npm run build` (frontend/) | PASS | `tsc -b && vite build`, 114 modules |
| Live browser check (Chrome via playwright-core, vite :5173 → backend :4000) | PASS | selected `RSV-20261204-64FE1` → ออกใบเสร็จ → dialog with เลขที่ `RCP-20261204-0005`, guest, 1 คืน, ฿1,200.00, ยอดคงเหลือ ฿0.00; `emulateMedia({ media: 'print' })` showed the receipt alone on an otherwise blank page |

## Tests not executed (acc-03)

- A real print job / print dialog (headless Chrome cannot confirm the physical page or paper size): NOT RUN — verified only through the print-media rendering.
- `axe` accessibility audit on the dialog: NOT RUN.
- Non-Chromium browsers (Firefox/Safari print CSS): NOT RUN.

## Known limitations / risks (acc-03)

- The print-only copy duplicates the paper markup twice in the DOM while the dialog is open; hidden with `display: none`, so it costs nothing visually — if the receipt grows, keep both renderings in the same `ReceiptSheet` component.
- `body > *:not(.receipt-print-only) { display: none }` assumes the portal wrapper is a direct child of `<body>` (it is, via `createPortal(..., document.body)`); a future portal root inside `#root` would need a selector update.
- The receipt shows `DueRow` totals for the selected stay; if the panel is reopened for another stay after issuing, the dialog is already closed and rebuilt from the new selection.

## Git information (acc-03)

- Branch: `agent/frontend/acc-03-receipt-preview` (from `main` `278be45`)
- Commit(s): see the branch; PR opened by the Lead into `main`
- Pull Request URL: (opened by the Lead into `main`)

## Suggested next owner and action

- Lead: review the PR, try one real print (Ctrl+P) to confirm the paper is a single clean receipt, then merge.

---

# Previous report — acc-02 (merged)

> Older reports are preserved at the bottom of this file.

- **Agent / Role:** Frontend UI/UX Engineer (Claude) — Accounting slice
- **Model / Runtime:** OpenHands local sub-agent (orchestrated by Lead session)
- **Task ID:** acc-02 — Accounting page at `/accounting` per the accountant reference (API_CONTRACT §4.14)
- **Status:** `REVIEW`
- **Contract version:** `API_CONTRACT v1` revision `r4` (§4.14; committed by the Lead on this branch)
- **Schema version / migration:** n/a (frontend)

## Scope completed (acc-02)

- New route `/accounting` + sidebar entry "บัญชี (Accounting)" (WalletIcon) + breadcrumb name; no other shell changes.
- Header: wallet icon + title "รายงานรับชำระในเช็คอินวันนี้", subtitle "จัดการโอนเงิน รับชำระเงิน และออกใบเสร็จ"; Thai Buddhist date-range chip ("28 ธ.ค. 2569 – 4 ธ.ค. 2569" style), period tabs 7/30/90 วัน (7 default, `periodRange()` = today−(days−1)…today), "ดาวน์โหลดรายงาน" CSV button (UTF-8 BOM, contract columns, `accounting-<from>_<to>.csv`, all pages fetched).
- KPI row of 4: รายได้รวม (period) + delta chip (↑ green / ↓ red, hidden when null), จำนวนการเข้าพัก (room-nights clamped to the window, non-cancelled, delta vs previous window), ใบเสร็จออกแล้ว + delta, อัตราการเข้าพัก (room-nights ÷ (30×days), 1 dp) + delta.
- "รายการใบเสร็จล่าสุด" table from `GET /api/accounting/due?date=today` with exactly the reference columns (เลขที่ใบเสร็จ / วันที่ออก with check-in date + time / เอกสาร(แขก) / เลขห้อง / ยอดเงิน / สถานะ pill ชำระแล้ว·รอเก็บเงิน / การดำเนินการ "ดูรายละเอียด"); loading/empty/error states with retry.
- "ออกใบเสร็จใหม่" panel: reservation select (`code · guest · room`), ช่องทางการชำระ radios โอนเงินสด (CASH) / โอนเงิน (TRANSFER), ยอดรวม box (balance, ฿ 0.00 when none), primary "บันทึกการชำระ" (POST /api/payments with amount = balance decimal string), then "ออกใบเสร็จ" (PATCH newest payment receipt) with toast "ออกใบเสร็จแล้ว RCP-…", API errors (400/404/409) shown inline; buttons disabled while pending.
- "จางชางสรุป" chart card: tabs รายได้รับเงิน / อัตราการเข้าพัก / จำนวนการจอง; inline-SVG dual-axis chart (no chart library) — blue bars for the active series with value labels, green occupancy line on the right 0–100% axis, K-abbreviated money axis, Thai Buddhist month ticks.
- "แจ้งเตือนล่าสุด" card from real data only: DIRTY rooms, OUT_OF_SERVICE rooms, this week's non-cancelled booking count, latest payment (`ใบเสร็จ PAY-… ถูกบันทึก · เมื่อสักครู่`).
- TanStack Query keys `accountingKeys.summary/due/payments`; types `Payment`, `DueRow`, `AccountingSummary` mirroring §4.14 exactly; pure helpers in `accounting.ts` (`periodRange`, `previousRange`, `formatThaiBuddhistShort`, `monthLabel`, `deltaPct`, `abbreviateNumber`, `paymentsCsv`, `downloadPaymentsCsv`).
- Deviation from the brief (recorded by the Lead): the brief's "ดูรายการทั้งหมด →" links point to `/reports`, which does not exist on `main`; the link targets the existing `/housekeeping` and in-page anchors instead, so no dead route ships. `/reports` can be added later with §4.13.
- Chart/card accent `#2563eb` for this page's primary button + bars per the reference; everything else uses existing theme tokens.

## Files created or changed (acc-02)

- Created: `frontend/src/features/accounting/AccountingPage.tsx`, `DueTable.tsx`, `PaymentPanel.tsx`, `SummaryChart.tsx`, `NotificationsCard.tsx`, `accounting.ts`, `AccountingPage.test.tsx`, `accounting.test.ts`
- Changed: `frontend/src/App.tsx` (route), `frontend/src/api/queries.ts` (keys + fetchers), `frontend/src/api/types.ts` (§4.14 types), `frontend/src/components/AppLayout.tsx` (nav + page name), `frontend/src/components/icons.tsx` (WalletIcon, DownloadIcon)
- Not touched: backend/**, shared docs, WORKLOG.md, other pages' behavior

## Decisions or contract changes requested (acc-02)

- None. Consumes §4.14 as frozen; no invented fields.

## Sub-agents used (acc-02)

- Frontend implementation sub-agent (OpenHands child conversation 1f95dd4d) — wrote the page, helpers and tests; orchestrator verified every command itself and exercised the running UI (see Tests executed).

## Tests executed (acc-02)

| Command | Result | Evidence / Notes |
|---|---|---|
| `npm run typecheck` (frontend/) | PASS (exit 0) | run by the orchestrator on this branch |
| `npm test` (frontend/) | PASS — 13 files, 108/108 tests | includes the new AccountingPage suite (14 cases) and helper units |
| `npm run build` (frontend/) | PASS | 106 modules, dist emitted |
| Live UI check (vite :3100 → backend :4100) | PASS | due table rendered 7 real rows with รอเก็บเงิน pills; ดูรายละเอียด filled the panel (ยอดรวม ฿1,200.00); บันทึกการชำระ → toast "บันทึกการชำระแล้ว", row flipped to ชำระแล้ว, KPI รายได้รวม ฿1,200.00, chart bar appeared; ออกใบเสร็จ → toast "ออกใบเสร็จแล้ว RCP-20261204-0001", KPI ใบเสร็จ 1 ใบ; receipt number verified server-side |

## Tests not executed (acc-02)

- Real CSV download via the browser (jsdom test covers payload/filename; the browser download dialog was not manually confirmed).
- Accessibility audit pass (axe) — not run on this new page yet.

## Known limitations / risks (acc-02)

- KPI "จำนวนการเข้าพัก"/"อัตราการเข้าพัก" are computed client-side from `GET /api/reservations` (as briefed); the server's `/api/accounting/summary` computes its own occupancy for byMonth — the two use the same stay-overlap semantics but are separate code paths.
- If `main` later adds `/reports`, repoint the table card link.

## Blockers / help needed (acc-02)

- None.

## Git information (acc-02)

- Branch: `agent/frontend/acc-02-accounting-page`
- Commit(s): `6530188`, `fb1c93f`, `d08772d`, `b852695`, `bfc35b4` + Lead contract commit(s) on top
- Pull Request URL: (opened by the Lead into `main`)
- Diff / patch location: `git diff main..agent/frontend/acc-02-accounting-page`

## Suggested next owner and action

- Lead: review PR together with the acc-01 backend PR (contract §4.14 pairs both).

---

# Previous report — slices 0–6 (merged)

# Agent Handoff Report

- **Agent / Role:** Frontend UI/UX Engineer (Claude)
- **Model / Runtime:** Claude Sonnet 5.5 / Claude Code CLI
- **Task ID:** Step 3A — slices 0–6 (scaffold, foundation, Room Matrix, Reservation form, Front Desk Today, Housekeeping Board, CSV import)
- **Status:** `REVIEW` (slice 6 is in PR #17, a draft; it depends on nothing unmerged; slices 0–5 are merged to main)
- **Contract version:** `API_CONTRACT v1` revision `r2` (not yet confirmed by Lead)
- **Schema version / migration:** n/a (frontend)

## Scope completed
- Slice 0 (PR #5, merged): `frontend/` scaffold. Written outside `frontend/src/**` with the user's explicit one-time approval (CR-FE-01, ADR-011).
- Slice 1 (PR #6, merged): API client and contract types, date/money/error helpers, layout, loading/empty/error states.
- Slice 2 (PR #7, merged): Room Availability Matrix at `/`.
- Slice 3 (PR #8 + #11, merged): reservation create / edit / cancel dialog. Tests were briefly removed on the user's instruction and restored when the user said to follow the BRIEF.
- Slice 4 (merged): Front Desk Today at `/today` (arrivals/departures, one-click check-in/out, `ROOM_NOT_READY` details from `error.details`).
- Slice 5 (merged to main via PR #16; PR #14 had been merged only into the old slice 4 branch by mistake, never into main): Housekeeping Board at `/housekeeping`.
  - `GET /api/housekeeping/rooms` polled every 5 s (`refetchInterval`, `HOUSEKEEPING_POLL_MS`) so a change made elsewhere (for example a check-out) appears within one poll, well inside the 10 s acceptance limit; no manual refresh. Shows "last loaded" time.
  - Three columns DIRTY / CLEANING / CLEAN with counts. Workflow buttons follow API_CONTRACT 4.11: DIRTY → CLEANING ("เริ่มทำความสะอาด"), CLEANING → CLEAN ("ทำความสะอาดเสร็จ"), CLEANING → DIRTY ("หยุดทำ"). CLEAN has no buttons.
  - `OUT_OF_SERVICE` rooms are in a separate section, labelled "ปิดซ่อม / ไม่พร้อมขาย", with no cleanliness buttons, so they cannot be mistaken for sellable rooms.
  - After each action the board reloads from the server (success or failure). If the API rejects a transition (for example `409 INVALID_STATUS_TRANSITION` because another housekeeper already changed the room), the message is shown at page level (the card may move columns after the reload) and the board refreshes.
  - If a poll fails after the first load, the last board stays visible with a warning and keeps retrying; first-load failure shows an error with retry.
  - Each room shows the time of its last status change in the hotel timezone (`statusChangedAt`), or a note when it has no history.

- Slice 6 (PR #17, draft): CSV import at `/import`.
  - Step 1 Upload: labelled `accept=".csv"` input, explains required (`roomNumber, guestName, checkIn, checkOut`) and optional (`phone, email, guestCount, status, notes`) columns, UTF-8, `YYYY-MM-DD`. Client checks (name ends with `.csv`, size at most 2 MB) run before any request, with Thai messages. Upload = `POST /api/imports/reservations/preview`, multipart field `file`.
  - Step 2 Preview: file name, total / valid / invalid counts, a table of every row (row number, result as text plus symbol, reasons as Thai text with the raw code; unknown codes shown raw). Cancel / choose another file. Focus moves to the step heading; polite live region announces the counts.
  - Step 3 Commit: "ยืนยันนำเข้า N แถวที่ผ่าน" disabled with 0 valid rows and while pending (plus a ref guard against double submit). `POST /api/imports/reservations/:batchId/commit`. Result shows imported / failed counts and every row (IMPORTED, FAILED, and INVALID rows retained as the backend returns them). A late `RESERVATION_CONFLICT` shows as a FAILED row. Invalidates `reservations` and `rooms` queries on success.
  - `409 IMPORT_BATCH_ALREADY_COMMITTED`: loads `GET /api/imports/:batchId` and shows the stored audit with an explanatory message.
  - Error codes handled with Thai text: `IMPORT_BATCH_NOT_FOUND` (404), `FILE_TOO_LARGE` (413), `UNSUPPORTED_FILE_TYPE` (415), `VALIDATION_ERROR` (400, with server message and missing columns), `NETWORK_ERROR`, `INTERNAL_ERROR` (500). Row codes: `ROOM_NOT_FOUND`, `VALIDATION_ERROR`, `INVALID_DATE_RANGE`, `ROOM_NOT_BOOKABLE`, `RESERVATION_CONFLICT`.
  - Accessibility: table caption, `scope` headers, polite live region, errors in `role="alert"`, focus to result heading, native keyboard-operable controls.

- Slice 7 — reservation actions (branch `agent/frontend/fe-07-reservation-actions`). Uses only `PATCH /api/reservations/:id/status {status}`; no new endpoint or field.
  - Entry points added: reservation dialog (from the matrix) CONFIRMED gets "เช็คอิน" (any date; `ROOM_NOT_READY` shows room number and cleanliness from `error.details`, booking stays "จองแล้ว", dialog stays open with typed values); CHECKED_IN gets "เช็คเอาท์" / "เช็คเอาท์ก่อนกำหนด"; CHECKED_OUT and CANCELLED stay read-only. `/today` arrivals get "ยกเลิก" with a confirmation group; new third section "แขกที่เข้าพักอยู่" (all CHECKED_IN with `checkOut` after the viewed day, from `GET /api/reservations?status=CHECKED_IN`, filtered client-side; same-day departures stay in their own section) with nights left (display only), housekeeping badge and early check-out.
  - Early check-out (hotel today before `checkOut`) always needs a confirmation group. It follows ADR-010 option B (still "Proposed"): only the status changes, the booked dates and total stay as booked, the remaining nights are NOT freed or refunded automatically, and the room becomes "ยังไม่ทำความสะอาด". Normal check-out (check-out date today or past) has no extra step. Departures rows use the same rule if a future day is viewed.
  - Notices: `useRefresh` in `api/mutations.ts` was already fire-and-forget on main, so no change was needed there; regression tests added. `INVALID_STATUS_TRANSITION` and `RESERVATION_NOT_FOUND` also reload the lists (`onError`); on `/today` that message is shown at page level so it outlives the row that disappears on reload.
  - Buttons are disabled while a request is pending. Accessibility: `aria-label` with room and guest, confirmation `role="group"` with a label, errors in `role="alert"`, status as text.


## Files created or changed
- Slice 5: `frontend/src/features/housekeeping/HousekeepingPage.tsx`, `RoomCard.tsx`, `HousekeepingPage.test.tsx`; `frontend/src/api/types.ts` (`HousekeepingRoom`), `queries.ts` (`useHousekeepingRooms`), `mutations.ts` (`useSetHousekeeping`); `frontend/src/lib/date.ts` (`formatTimeAtHotel`)
- Slice 6: `frontend/src/features/import/ImportPage.tsx`, `UploadStep.tsx`, `PreviewStep.tsx`, `ResultStep.tsx`, `RowsTable.tsx`, `importLabels.ts`, `ImportPage.test.tsx`; `frontend/src/api/imports.ts` (new hooks), `frontend/src/api/types.ts` (import types); `frontend/src/lib/errors.ts` (added `describeCode`; no codes removed)
- `frontend/src/App.tsx` (routes `/housekeeping` -> `HousekeepingPage`, `/import` -> `ImportPage`; `Placeholder` remains only for the not-found route)
- Slice 7: `frontend/src/features/reservations/ReservationDialog.tsx`, `EarlyCheckoutConfirm.tsx` (new), `ReservationDialog.test.tsx`; `frontend/src/features/today/TodayPage.tsx`, `FrontDeskRow.tsx`, `TodayPage.test.tsx`; `frontend/src/lib/errors.ts` (`describeStatusError`, `isStaleReservationError`); `frontend/src/api/mutations.ts` (reload on stale errors)
- `.agent-reports/03-claude-frontend.md`

## Decisions or contract changes requested
- None to code. No change to `API_CONTRACT.md`, schema or backend. The Lead may want to add a contract note for the CSV commit response and `GET /api/imports/:batchId`, which API_CONTRACT 4.12 does not define (the UI follows `backend/src/routes/imports.ts`).
- `CLEAN -> DIRTY` is allowed by the contract only "for an explicitly recorded operational change"; I did not add a button for it.
- Polling pauses while the browser tab is hidden (TanStack Query default); it resumes on return.

## Tests executed
| Command (in `frontend/`) | Result | Evidence / Notes |
|---|---|---|
| `npx tsc -b --noEmit` | PASS | exit 0 (run after merging main into this branch) |
| `npx eslint .` | PASS | exit 0 |
| `npx vitest run` | PASS | 11 files, 83 tests |
| `npm run build` | PASS | exit 0 |

Slice 7 re-run (branch `agent/frontend/fe-07-reservation-actions`): `npx tsc -b --noEmit` exit 0; `npx eslint .` exit 0; `npx vitest run` 11 files, 100 tests passed; `npm run build` exit 0.

Tests use fake servers shaped like API_CONTRACT 4.10/4.11 (housekeeping) and `backend/src/routes/imports.ts` (CSV). They do not prove the real server behaves identically. Housekeeping tests include an external change appearing after one 5 s poll (fake timers).

## Tests not executed
- Housekeeping actions/polling and CSV preview/commit against the real backend: NOT RUN (writes to the dev database).
- Real browser rendering, responsive checks, keyboard walkthrough, screen reader, `axe` / `pa11y`: NOT RUN.
- The real-time 10 s housekeeping criterion was verified only with fake timers.
- Slice 7 against the real backend (check-in, cancel, early check-out, `ROOM_NOT_READY`, stale transitions): NOT RUN; only stateful fake `fetch` servers were used.
- Slice 7 in a real browser, responsive layout, keyboard walkthrough, screen reader, `axe` / `pa11y`: NOT RUN.

## Known limitations / risks
- Gap: the CSV preview rows carry only `rowNumber`, `result`, `errors` (codes). There is no per-row status, so CHECKED_IN / CHECKED_OUT rows cannot be highlighted for operator review (contract 4.12 asks for this). The UI does not guess; the backend needs to expose a flag.
- Gap: row `VALIDATION_ERROR` has no per-row message (blank name, bad date, guest count and status are indistinguishable); the UI shows a broad Thai text. `GET /api/imports/:batchId` returns an English `message`, which the audit view shows as server detail.
- Gap: the commit response and `GET /api/imports/:batchId` shapes are not in API_CONTRACT.md.
- Commit rows keep INVALID rows (result `INVALID`), so they appear in the final table as not imported.
- Housekeeping polling is every 5 s per open board; many open tabs multiply requests (MVP has no push).
- Not visually verified on narrow screens.
- Slice 7: early check-out only changes the reservation status (ADR-010 option B, "Proposed"). The remaining nights are not freed or refunded and the booked total is unchanged; the UI says so in the confirmation. If the Lead chooses option A or C, the confirmation text and the backend change.
- Slice 7: the in-house list reads every CHECKED_IN reservation and filters `checkOut > day` client-side; guests left CHECKED_IN past their check-out date (overdue) are not listed anywhere on `/today`.
- Slice 7: the dialog check-in acts on the saved booking; unsaved edits in the form are not sent.
- Slice 7: that the real backend allows check-in/check-out on any date (API_CONTRACT 4.9) was taken from the contract, not confirmed against a running server.

## Blockers / help needed
- Please confirm `API_CONTRACT v1 r2` as the baseline.

## Planned slices
None left.

## Git information
- Branch: `agent/frontend/fe-06-csv-import` (main merged in)
- Commit(s): see PR
- Pull Request URL: PR #17 (draft, slice 6)
- Diff / patch location: PR diff

## Sub-agents used
- Slice 6 implementer sub-agent: built the CSV import feature in an isolated worktree.
- Slice 7 implementer sub-agent (this edit): built the reservation actions, tests and report update in an isolated worktree.
- Merge resolver sub-agent (earlier edit): merged `origin/main` into the branch, resolved the `App.tsx` and report conflicts, and re-ran tsc, eslint, vitest and build.

## Suggested next owner and action
- Lead: review PR #17, run a CSV preview and commit against seeded data in a browser, decide on the CHECKED_IN / CHECKED_OUT flag gap, then merge.

---

# Slice 7 — UI redesign and responsive pass

- **Task ID:** fe-07 — redesign the front desk UI and check it across screen sizes
- **Status:** `REVIEW`
- **Contract version:** `API_CONTRACT v1` revision `r2` (no contract change)
- **Base:** `origin/main` `64e9e5d` (PR #17 merged)

## Scope completed
- New shell: fixed sidebar from `lg`, compact top bar with the four links below it on phones, one "สร้างการจอง" action opening the same dialog from every page.
- Shared primitives: `PageHeader`, icon set, card/chip/field tokens in `index.css`, restyled loading/empty/error states and `Placeholder`.
- Room Matrix: per-night timeline, sticky room column, today's column highlighted, the five room states counted above the table, search by room/guest, status filters, 7/14/30-day ranges.
- Front Desk Today and Housekeeping Board restyled with the same header/badge language; housekeeping keeps 5 s polling, per-room action workflow, and the separate out-of-service section.
- Responsive fixes found on this pass:
  - the matrix page scrolled the whole document horizontally because the `sr-only` spans in its cells are `position: absolute` and escaped the scroll container; the container is now `relative` and the page stays at viewport width;
  - the mobile nav hid the fourth link in a scroll strip; it now wraps, so all four links are visible at 360 px.

## Files changed
- New: `frontend/src/components/PageHeader.tsx`, `icons.tsx`, `CreateBooking.tsx`
- `frontend/src/index.css`, `components/AppLayout.tsx`, `components/states.tsx`, `pages/Placeholder.tsx`, `api/mutations.ts`
- `frontend/src/features/matrix/MatrixPage.tsx`, `RoomMatrix.tsx`, `MatrixPage.test.tsx`
- `frontend/src/features/today/TodayPage.tsx`, `FrontDeskRow.tsx`, `TodayPage.test.tsx`
- `frontend/src/features/housekeeping/HousekeepingPage.tsx`, `RoomCard.tsx`

## Tests executed (all on `agent/frontend/fe-07-ui-redesign` after rebasing onto `origin/main`)
| Command (in `frontend/`) | Result | Notes |
|---|---|---|
| `npx tsc -b --noEmit` | PASS | exit 0 |
| `npx eslint .` | PASS | exit 0 |
| `npx vitest run` | PASS | 11 files, 84 tests (includes the 18 import-page tests merged in #17) |
| `npm run build` | PASS | exit 0; `dist/assets/index-*.js` 354.54 kB |
| Playwright script, Chromium against the dev server | PASS | `/`, `/today`, `/housekeeping`, `/import`, create dialog and reservation detail at 360, 390, 768, 1024, 1280, 1440, 1920 px: `document.scrollWidth === innerWidth` everywhere; matrix scrolls inside its card (360 px: scrollWidth 1476 / client 326) and also with the 30-day range |

## Tests not executed
- Backend smoke (`npm run api:smoke`) and any write against the dev database: NOT RUN (this change touches no API code).
- `axe` / screen-reader walkthrough and real-device checks: NOT RUN.
- The Playwright harness lives in the gitignored-by-intent `.tmp-e2e/` scratch folder and is not committed.

## Known limitations / risks
- `/import` (merged in #17) still uses its pre-redesign headings and badges, so it looks slightly different from the restyled screens. Restyling it was not part of this pass.
- The matrix's horizontal scrollbar sits below a 30-row table on desktop, so a user may not notice it until scrolling down. A visible scroll hint would help.
- Chip and range buttons are 24–28 px tall: they meet WCAG 2.2 AA (24 px) but are below the 44 px mobile guideline.
- No functional change to booking, pricing or status rules.

## Git information
- Branch: `agent/frontend/fe-07-ui-redesign` (from `origin/main` `64e9e5d`)
- Commit(s): `c12bb86` shell and primitives, `add1a37` notice fix, `c786806` matrix/today/housekeeping
- Pull Request URL: https://github.com/GitNonta/mini-pms/pull/19

## Suggested next owner and action
- Lead: review the PR in a browser at 1440 px and 390 px, confirm the matrix counts and the check-in/check-out notices still behave, then merge.

---

# Addendum — acc-04: "รายการใบเสร็จล่าสุด" shows real receipts

- **Agent / Role:** Frontend UI/UX Engineer (Claude)
- **Task ID:** acc-04
- **Status:** `REVIEW`
- **Contract version:** `API_CONTRACT v1` revision `r5` (unchanged)

## Scope completed

- Bug: the "รายการใบเสร็จล่าสุด" table rendered `GET /api/accounting/due` rows (today's check-ins), so it was empty on days without check-ins; "ดูรายการทั้งหมด" linked to `/reports` (occupancy report, not receipts).
- The table now lists receipts from `summary.recent` (newest first) with receipt no. (falls back to payment no.), date/time, guest, room, amount and an ออกใบเสร็จแล้ว / รอออกใบเสร็จ pill.
- "ดูรายการทั้งหมด" is an in-page toggle loading `GET /api/payments?from&to&page=1&pageSize=100` for the selected period.
- "ดูรายละเอียด" selects the stay in the payment panel only for reservations in today's due list; other rows are disabled.

## Files created or changed

- Created: `frontend/src/features/accounting/ReceiptsTable.tsx`
- Removed: `frontend/src/features/accounting/DueTable.tsx`
- Changed: `frontend/src/features/accounting/AccountingPage.tsx`, `AccountingPage.test.tsx`
- Not touched: backend/**, `API_CONTRACT.md`, `DECISIONS.md`, `WORKLOG.md`

## Decisions or contract changes requested

- None. Expanded view is capped at 100 rows; the CSV download still fetches every page.

## Sub-agents used

- None. The orchestrator edited `frontend/src/**` directly (deviation from the sub-agent delegation rule); Lead may re-review the diff.

## Tests executed

| Command | Result | Notes |
|---|---|---|
| `npx tsc -b` (frontend/) | PASS (no output) | |
| `npx vitest run` (frontend/) | PASS — 18 files, 160/160 tests | AccountingPage tests updated |
| `npx eslint src/features/accounting` | PASS (no output) | |
| Live probe of `:4000` and vite `:5173` `/api/accounting/*`, `/api/payments` | PASS | 200 with data |

Re-run before committing (taking-over session, on `agent/frontend/acc-04-receipts-list`): `npm run typecheck` exit 0, `npm test` 18 files/160 tests pass, `npx eslint src/features/accounting` exit 0, `npm run build` exit 0 (`dist/assets/index-*.js` 491.49 kB, `.css` 56.84 kB).

## Tests not executed

- Visual check of the new table in a real browser: NOT RUN.

## Known limitations / risks

- Expanded view shows at most 100 payments per period.
- The "แจ้งเตือนล่าสุด" card's "ดูทั้งหมด →" still links to `/housekeeping`.
- The first attempt at this change was overwritten in the working tree by a concurrent branch/main update; it was redone on its own branch.

## Git information

- Branch: `agent/frontend/acc-04-receipts-list` (from `main` `25983bf`)
- Commit(s): see the branch
- Pull Request URL: (opened by the taking-over session into `main`)
