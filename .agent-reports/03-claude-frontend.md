# Agent Handoff Report

- **Agent / Role:** Frontend UI/UX Engineer (Claude)
- **Model / Runtime:** Claude Sonnet 5.5 / Claude Code CLI
- **Task ID:** Step 3A — slices 0–3 (scaffold, foundation, Room Matrix, Reservation form)
- **Status:** `REVIEW` (slice 3 in PR; slices 0–2 already merged)
- **Contract version:** `API_CONTRACT v1` revision `r2` (not yet confirmed by Lead)
- **Schema version / migration:** n/a (frontend)

## Scope completed
- Slice 0 (PR #5, merged): `frontend/` scaffold. Written outside `frontend/src/**` with the user's explicit one-time approval (CR-FE-01, ADR-011).
- Slice 1 (PR #6, merged): API client and contract types, date/money/error helpers, layout, loading/empty/error states.
- Slice 2 (PR #7, merged): Room Availability Matrix at `/` (rooms by type, one column per night, `[checkIn, checkOut)` semantics, reservation vs housekeeping vs out-of-service shown separately with text).
- Slice 3 (this PR): Reservation create / edit / cancel from the matrix.
  - "สร้างการจอง" button and clicking a booking open a native `<dialog>` (focus trap, Esc to close).
  - Client validation mirrors the rules: room required, guest name not blank, valid real dates, checkOut after checkIn, guest count integer ≥ 1, email format when given. Errors are linked with `aria-invalid`/`aria-describedby`; focus moves to the first invalid field.
  - Payload contains only contract fields (`roomId, guestName, phone, email, checkIn, checkOut, guestCount, notes`); `nightlyRate`, `totalAmount`, `nights`, `status` are never sent.
  - Nights and total estimate are shown while typing, computed with integer cents and labelled as an estimate; for an existing booking the server's `nights`, `nightlyRate`, `totalAmount` are displayed.
  - `409 RESERVATION_CONFLICT` (and any other API error) shows a Thai message in a focused `role="alert"`; everything the user typed stays so they can change room/dates and retry. The save button is not disabled to prevent conflicts; the API/database decide. `ROOM_NOT_BOOKABLE` is likewise returned by the API (closed rooms are labelled in the list, not blocked in the UI).
  - Cancel is `PATCH /reservations/:id/status {status:"CANCELLED"}` behind an explicit confirmation step, only for `CONFIRMED`. Bookings in other statuses open read-only.
  - After a successful write the `reservations` and `rooms` queries are invalidated so the matrix reloads from the server; a polite live region announces the result.

## Files created or changed
- `frontend/src/api/mutations.ts`
- `frontend/src/lib/reservationForm.ts`, `frontend/src/lib/money.ts` (adds `multiplyDecimal`)
- `frontend/src/features/reservations/ReservationDialog.tsx`, `ReservationForm.tsx`
- `frontend/src/features/matrix/RoomMatrix.tsx` (booking cells are buttons), `MatrixPage.tsx`
- `frontend/src/test-setup.ts` (jsdom `<dialog>` emulation for tests)
- `.agent-reports/03-claude-frontend.md`
- Slice 3 tests (`lib/reservationForm.test.ts`, `features/reservations/ReservationDialog.test.tsx`, an added case in `features/matrix/MatrixPage.test.tsx`) were briefly removed from PR #8 on the user's instruction, then restored in a follow-up PR when the user said to go back to the BRIEF conditions (BRIEF §3: unit tests are optional but useful; PRODUCT.md §2.2: do not cut availability/overlap tests). Tests are committed with the code.

## Decisions or contract changes requested
- None. No change to `API_CONTRACT.md`, schema or backend.
- Inactive rooms (`isActive=false`) are hidden from the matrix and the room picker.
- ADR-010 assumed option (B) (no early check-out editing).

## Tests executed
| Command (in `frontend/`) | Result | Evidence / Notes |
|---|---|---|
| `npx tsc -b --noEmit` | PASS | exit 0 |
| `npx eslint .` | PASS | exit 0 |
| `npx vitest run` | PASS | 8 files, 50 tests (re-run on the restore branch) |
| `npm run build` | PASS | exit 0 |

The slice 3 tests use a stubbed `fetch` with contract-shaped responses and covered: field validation and focus on first invalid field, payload contains only contract fields, estimate display, `409 RESERVATION_CONFLICT` keeps typed values, `ROOM_NOT_BOOKABLE` message, edit PATCH, cancel with confirmation, read-only for non-CONFIRMED, opening the dialog from the matrix. They did not prove the real server accepts the payload.
## Tests not executed
- Create/edit/cancel against the real backend: NOT RUN (would write to the dev database). The payload shape follows `API_CONTRACT` §4.7/§4.8/§4.9, which the Lead recorded as covered by the backend smoke (53/53).
- Real browser rendering, responsive checks at 320/768/1024/1440 px, keyboard walkthrough, screen reader, `axe`/`pa11y`: NOT RUN (no browser automation in this session). Native `<dialog>` behaviour is emulated in jsdom, not exercised in a real browser.

## Known limitations / risks
- Phone/email are stored as typed (no format normalisation beyond email shape).
- Changing a booking's room in the edit form relies on the server's availability check; the UI does not pre-filter occupied rooms.
- Not yet visually verified on narrow screens.

## Blockers / help needed
- None. Please confirm `API_CONTRACT v1 r2` as the baseline.

## Planned slices
4. Front Desk Today (check-in/out; `ROOM_NOT_READY` details) — next
5. Housekeeping Board (5 s polling; `OUT_OF_SERVICE` separate)
6. CSV import (preview, commit, row results)

## Git information
- Branch: `agent/frontend/fe-03-reservation-form`
- Commit(s): see PR
- Pull Request URL (PR into `main` is required before review): see PR description
- Diff / patch location: PR diff

## Suggested next owner and action
- Lead: review the PR, exercise create / conflict / cancel in a browser against seeded data, then merge so slice 4 can start.
