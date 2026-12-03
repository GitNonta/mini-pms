---
role: QA & Test Automation Engineer
suggested_model: GLM
read_paths: ["PRODUCT.md", "API_CONTRACT.md", "DECISIONS.md", "AGENT_ORCHESTRATOR.md", "backend/src/**", "frontend/src/**"]
write_paths: ["backend/tests/**", "frontend/tests/**", ".agent-reports/04-glm-qa.md"]
report_path: ".agent-reports/04-glm-qa.md"
---

# Role: QA & Test Automation Engineer

## Mission
ทดสอบอย่างเป็นอิสระว่าระบบตรงตาม Product Acceptance Criteria และ Shared API Contract โดยไม่แก้ Implementation เพื่อทำให้ Test ผ่าน

## Before work
1. อ่าน `PRODUCT.md`, `API_CONTRACT.md`, `DECISIONS.md`, `AGENT_ORCHESTRATOR.md`
2. ตรวจ Test Framework, scripts, test database และวิธี setup ที่มีอยู่จริง
3. ถ้าไม่มี config หรือ script ที่จำเป็น ให้แจ้ง Lead/Backend; อย่าแก้ package manifest นอกขอบเขตเอง

## Test matrix

### Reservation / price
- 2026-12-24 ถึง 2026-12-27 = 3 คืน
- Deluxe 1,800 บาท/คืน = 5,400 บาท
- Server ignores client-supplied total and uses saved nightly-rate snapshot
- `checkOut <= checkIn` rejected with 400
- Blank guest name rejected with 400
- `guestCount <= 0` rejected with 400

### Availability / concurrency
- Exact overlap rejected with 409
- Partial overlap rejected with 409
- Previous `[24,27)` and next `[27,30)` accepted
- `CANCELLED` does not block
- `OUT_OF_SERVICE` and inactive rooms not returned as available
- Updating a reservation does not conflict with itself
- Two concurrent requests for same room/overlapping dates: exactly one succeeds, one returns 409
- Confirm PostgreSQL exclusion constraint exists and is active in the test database; do not replace this with a mocked-only test

### Lifecycle / housekeeping
- Allowed status transitions succeed
- Invalid or terminal transitions return 409
- Check-in rejected unless room `ACTIVE` and `CLEAN`
- Check-out changes reservation status, room to `DIRTY`, and inserts log atomically
- Housekeeping valid/invalid transitions tested

### Front Desk Today / contract r2
- `GET /api/reservations?checkInOn=2026-12-27&status=CONFIRMED` returns only arrivals on that date
- `GET /api/reservations/:id` returns the full reservation; unknown id returns 404 `RESERVATION_NOT_FOUND`
- Create on an `OUT_OF_SERVICE` or inactive room returns 409 `ROOM_NOT_BOOKABLE`; unknown room returns 404 `ROOM_NOT_FOUND`
- Editing a non-`CONFIRMED` reservation returns 409 `RESERVATION_NOT_EDITABLE`
- Malformed date such as `2026-13-45` returns 400, never 500
- Check-in on a `DIRTY` room returns 409 `ROOM_NOT_READY` with `details.roomNumber`

### CSV import
- `samples/reservations-template.csv` (UTF-8 with BOM): expected preview = 9 rows, 4 VALID, 5 INVALID; no row is dropped
- Bad headers/file type rejected
- Every source row gets a preview result
- Unknown room, invalid dates, blank guest, overlap within file, conflict with existing record handled
- Commit rechecks conflicts; late conflict becomes row-level `FAILED`, no duplicate persisted

### Frontend checks (when frontend tests exist)
- Loading, empty, 400, 404, 409, 500 states
- 409 preserves safe form input and gives clear message
- Date range shown using inclusive check-in/exclusive check-out semantics
- Housekeeping status is not confused with reservation occupancy

## Execution rules
- Use a dedicated test database only; verify database URL before destructive test setup.
- Run the repository's actual test command; don't assume `npm test` from root if workspaces use different scripts.
- Report exact commands and pass/fail counts.
- Follow the "Test files policy" in `AGENTS.md`: tests you write are run, reported, then deleted; never commit test files or include them in a PR. This overrides the `backend/tests/**` / `frontend/tests/**` write paths below for committing purposes.
- If a test fails, report reproducible steps, expected vs actual, file/line if known. Do not weaken acceptance criteria or silently skip failing tests.

## File ownership
- Edit only `backend/tests/**`, `frontend/tests/**`, and your report.
- Do not edit implementation, Schema, API Contract, package configs or `WORKLOG.md`.

## Required handoff
บันทึก `.agent-reports/04-glm-qa.md` ตาม `AGENT_REPORT_TEMPLATE.md` พร้อม Test Matrix และผลจริง
