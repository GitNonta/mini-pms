# WORKLOG — Mini PMS Multi-Agent Execution Tracker

> **Concurrency rule:** Lead/Orchestrator เป็นผู้แก้ไขไฟล์นี้เพียงคนเดียว Agent อื่นอ่านได้แต่ห้ามแก้ตรง ๆ ให้ส่งรายงานที่ `.agent-reports/<agent>.md` แล้ว Lead เป็นผู้ Update สถานะกลาง

## Status legend

- `TODO` — ยังไม่เริ่ม
- `IN_PROGRESS` — กำลังดำเนินการ
- `BLOCKED` — ติด Dependency/Decision
- `REVIEW` — Agent ส่งงานแล้ว รอ Lead ตรวจ/Integrate
- `DONE` — Lead Integrate และ Verify ผ่านแล้ว

## Pipeline

| Step | Owner / Suggested Model | Deliverable | Depends on | Status | Branch / Commit |
|---|---|---|---|---|---|
| 0 | Lead / Gemini | Repo reconnaissance, ตรวจของเดิมและ Git status | None | DONE | `main` — recon พบว่า repo มีแต่เอกสาร ไม่มีโค้ด/ไม่มี `.git` |
| 1 | Lead / Gemini | `API_CONTRACT.md`, `DECISIONS.md`, `backend/prisma/schema.prisma`, Schema freeze | Step 0 | DONE | Prisma schema freeze แล้ว (ADR-012); PostgreSQL 16.16 ติดตั้งในเครื่องแทน Docker |
| 2 | Backend / DeepSeek | Backend API, migrations, seed, CSV import | Step 1 | DONE | migration + constraint + seed บน `main`; REST API §4.1–4.12 + CSV import เข้า `main` แล้วผ่าน PR #2 (`14f44e3`) และ verify ซ้ำบน `main`: tsc, build, reset+seed, smoke 53/53 |
| 3A | Frontend / Claude | Room Matrix, Reservation UI, Housekeeping, CSV UI | API Contract v1; can build shell during Step 2 | DONE | ครบทุก slice บน `main`: foundation/matrix/reservation (PR #6–#8), today, housekeeping, CSV import (ย้ายเข้า toolbar ของ matrix), accounting (PR #37), reports, dashboard; ตรวจซ้ำรอบ 2026-12-04: typecheck/lint/build ผ่าน, vitest 18 ไฟล์/161 เทสต์ |
| 3B | QA / GLM | Test matrix, unit/integration/concurrency tests | Test design after Step 1; integration after Step 2 | DONE | `backend/tests/**` มี 6 ไฟล์ (availability-concurrency, reservations-pricing, lifecycle-housekeeping-csv, pending-hold, accounting-payments, monthly-report) รวม 89 เทสต์ ผ่าน 28 suites; frontend tests 18 ไฟล์/161 เทสต์ ผ่าน |
| 4 | Lead / Gemini | Integrate, full review, Acceptance Audit, README | Steps 2, 3A, 3B | DONE | `README.md` (3 หัวข้อตามโจทย์) + `backend/.env.example` เพิ่มแล้วรอบ 2026-12-04; full checks บน `main` ผ่านทุกชุด (ดู handoff ท้ายไฟล์) |

## Shared contract baseline

- API Contract: `API_CONTRACT.md` v1 revision `r5` (เพิ่ม §4.13 monthly report, §4.14 payments/accounting, `PENDING` + `holdExpiresAt`)
- Database owner: Lead (Prisma Schema); Backend (migrations/seed only after approval)
- Business rules: `PRODUCT.md` + `AGENT_ORCHESTRATOR.md`
- Architecture decisions: `DECISIONS.md`
- Agent handoffs: `.agent-reports/`
- Original brief: `BRIEF.md`; work path, time estimates and verified DDL: `ROADMAP_AND_DB_DESIGN.md`
- Database runtime (verified on this machine): PostgreSQL 16.16 local service `postgresql-x64-16`, databases `pms` and `pms_test`, role `pms`
- Document audit: `AUDIT_REPORT.md`

## Handoff log

### [INIT] Agent system v2
- **Status:** READY FOR REPOSITORY RECONNAISSANCE
- **Notes:** File ownership is separated. `WORKLOG.md` has one writer (Lead) to prevent merge/write conflicts. API Contract v1 is the integration baseline.

### Step 0–2 (database) — verified 2026-12-03
- **Status:** Step 0 DONE, Step 1 DONE, Step 2 IN_PROGRESS (migrations + seed only)
- **Owner:** Lead / Integrator acting as Backend for the assigned database scope
- **What is verified (commands actually run):**
  - `npx prisma migrate dev` → `20261203102829_init` applied on `pms`; `npx prisma migrate deploy` applied on `pms_test`
  - `npx prisma db seed` → `Seeded 30 rooms: { STANDARD: 18, DELUXE: 10, SUITE: 2 }` on both databases
  - `psql -f backend/scripts/verify-constraints.sql` → 14/14 PASS (overlap ทั้ง 4 แบบ, same-day turnover, ห้องอื่น, ช่วงว่าง/กลับด้าน, แก้ไขตัวเอง, แก้ไปชนรายการอื่น, total ไม่ตรง, ชื่อว่าง, ยกเลิกแล้วปล่อยห้อง)
  - `psql -f backend/scripts/concurrency-session-b.sql` ขนานกับ session A → `ERROR: 23P01 ... exclusion constraint "reservations_no_overlap"`; แถวที่บันทึกได้มี 1 แถว
- **Deviation recorded:** ADR-012 (SERIAL/INTEGER แทน BIGSERIAL/BIGINT), และไม่ได้สร้าง `docker-compose.yml` เพราะเครื่องนี้ไม่มี Docker — ใช้ PostgreSQL 16.16 ที่ติดตั้งใน Windows service ซึ่งทดสอบจริงแล้ว
- **Not done / next:** REST API ตาม `API_CONTRACT.md`, CSV import, frontend, QA tests, README

### Step 2 (REST API + CSV import) — verified after merge 2026-12-03
- **Status:** Step 2 DONE (integrated and re-verified by the Lead on `main`)
- **Owner:** Backend & Database Engineer — ทำใน session ที่รับมอบหมาย Step 2 จากผู้ใช้
- **Integrated:** PR #2 `feat: backend rest api for step 2` → merge commit `14f44e3` (ผู้ใช้ merge เอง; Lead ไม่ merge PR ของตัวเอง)
- **What is verified (commands actually run on merged `main`):**
  - `npx tsc --noEmit` → PASS
  - `npm run build` → PASS, emits `dist/src/server.js`
  - `DATABASE_URL=<pms_test> npx prisma migrate reset --force` → `20261203102829_init` applied on a clean database; `npx prisma db seed` → `Seeded 30 rooms: { STANDARD: 18, DELUXE: 10, SUITE: 2 }`
  - `DATABASE_URL=<pms_test> npx tsx scripts/api-smoke.ts` → **53 passed, 0 failed** (exit 0): overlap `409 RESERVATION_CONFLICT`, same-day turnover, concurrent booking (1×201 + 1×409), check-in on `DIRTY` → `ROOM_NOT_READY`, check-out → room `DIRTY` + log, housekeeping transitions, CSV 4 VALID / 5 INVALID, 4 imported, repeat commit `409`, 413/415 upload errors
- **Decisions recorded (2026-12-03):** dependency ใหม่ (express/zod/multer) → ADR-013; generic `NOT_FOUND` → ADR-014; `guestCount` default 1 ใน CSV → ADR-015; `roomTypeId` ที่ไม่มีจริง → `400 VALIDATION_ERROR` → ADR-016; รูปแบบ `reservationCode` → ADR-017; จำกัด CSV 2 MB และ de-dup error รายแถว → ADR-018
- **Not done / next:** Step 3A frontend (Room Matrix, Front Desk Today, Housekeeping Board, CSV upload), Step 3B QA `backend/tests/**`, Step 4 README + acceptance audit

### Docs — ADR-013…018 merged 2026-12-03
- **Status:** DONE (integrated และตรวจรูปแบบเอกสารแล้ว)
- **Integrated:** PR #9 `docs: record six backend deviations as ADR-013 to ADR-018` → merge commit `314d397`
- **What was recorded:** ADR-013 dependency/script ที่เพิ่มใน backend, ADR-014 generic `NOT_FOUND`, ADR-015 `guestCount` default 1 ใน CSV, ADR-016 `roomTypeId` ที่ไม่มีจริง → `400 VALIDATION_ERROR`, ADR-017 รูปแบบ `reservationCode`, ADR-018 CSV รับเฉพาะ `.csv` ไม่เกิน 2 MB และ de-dup error รายแถว
- **Correction to the backend handoff:** suffix ของ `reservationCode` เป็น hex 5 ตัวจาก `randomUUID()` ไม่ใช่ base36; เมื่อรหัสชนจะไม่มี retry และ `P2002` ที่ไม่ถูก map จะกลายเป็น `500 INTERNAL_ERROR` (Known limitation)
- **What is verified:** docs-only — ตรวจ heading/ลำดับ ADR ครบ 18 รายการ, ไม่มีหมายเลขซ้ำ และ `git diff --check` สะอาด; ไม่ได้รัน build/test ในรอบนี้

### Step 3A slices 1–3 — merged 2026-12-03
- **Status:** Step 3A IN_PROGRESS — merge แล้ว 3 จาก 6 slice
- **Integrated:** PR #6 `feat: frontend foundation (api client, helpers, layout, states)` → `31af95f`; PR #7 `feat: room availability matrix (Step 3A slice 2)` → `1c42480`; PR #8 `feat: reservation form - create, edit, cancel (Step 3A slice 3)` → `be4cbe9` (9 ไฟล์, +487/−34)
- **รายงานของผู้ทำ:** `.agent-reports/03-claude-frontend.md` (สถานะในรายงานยังเป็น `REVIEW`; tsc/eslint/build และ vitest 50 tests ผ่านในเครื่องผู้ทำ — Lead ยังไม่ได้รันซ้ำเอง)
- **Contract:** ไม่มีการเปลี่ยน `API_CONTRACT.md`, schema หรือ backend ในทั้ง 3 PR
- **Not done:** Front Desk Today (`/today`), Housekeeping Board (`/housekeeping`, polling 5 วินาที), CSV import (`/import`) ยังเป็น `Placeholder` บน `main`; หน้า matrix ยังไม่ใช้ `GET /api/rooms/available` จึงยังไม่มีช่องค้นหาช่วงเช็คอิน–เช็คเอาท์แบบตรง ๆ
- **Tests:** PR #8 ไม่มีไฟล์เทส (เขียนแล้วลบก่อน commit) → PR #11 `agent/frontend/fe-03-restore-tests` เปิดค้างเพื่อเอาเทส slice 3 (`ReservationDialog.test.tsx`, `reservationForm.test.ts`, `MatrixPage.test.tsx`) กลับมา; ยังไม่ merge
- **Next:** merge PR #11 → slice 4 `today` → slice 5 `housekeeping` → slice 6 `import` → Step 3B `backend/tests/**` → Step 4 README + acceptance audit

### Reservation hold (PENDING, 15 นาที) — 2026-12-04
- **Status:** DONE — merged เข้า `main` ผ่าน PR #35 (`90fe49c`), Lead verify แล้ว
- **Request:** ผู้ใช้ขอให้ปฏิทินมีสถานะ “รอยืนยันการจอง” 15 นาที และรายการหายเองถ้าไม่ยืนยัน
- **What changed:** `PENDING` + `hold_expires_at` (migration `20261204103000_pending_hold`), sweeper ก่อนทุกคำขอ `/api` ที่เปลี่ยน hold หมดอายุเป็น `CANCELLED`, `POST /api/reservations` รับ `status: "PENDING"` (default ยังเป็น `CONFIRMED`), แก้ไขรายละเอียดได้ทั้ง `PENDING`/`CONFIRMED`, ปฏิทินแสดงแถบเส้นประพร้อมเวลาที่เหลือและ poll ทุก 15 วินาที, dialog มีปุ่ม “ยืนยันการจอง”
- **Contract:** `API_CONTRACT.md` r4 (เพิ่ม enum `PENDING`, field `holdExpiresAt`, กติกา hold/expiry/transition); ADR-020
- **Docs:** `PRODUCT.md` §2.1 ข้อ 4 เพิ่มกติกา hold; ไม่เปลี่ยนกติการายงาน (hold นับเป็น inventory)
- **Checks (รันจริงใน worktree `agent/fullstack/reservation-hold`, 2026-12-04):** backend `npx tsc -p tsconfig.json --noEmit` exit 0, `npm test` 69/69 ผ่าน (เพิ่ม 6 เคสใน `tests/pending-hold.test.ts`), `prisma migrate deploy` สำเร็จทั้งฐาน `pms` และ `pms_test`; frontend `typecheck` exit 0, `lint` exit 0, `npx vitest run` 15 ไฟล์/134 เทสต์ ผ่าน, `npm run build` สำเร็จ; merge `main` (หลัง #33) เข้า branch แล้วและรันเช็คซ้ำทั้งหมด

### Accounting (รับชำระ/ใบเสร็จ) + รวม worktree ทั้งหมดเข้า main — 2026-12-04
- **Status:** DONE — PR #36 (backend) และ PR #37 (frontend) merged เข้า `main` แล้ว (`main` = `61152c7`); ปิดงานรวม worktree ที่เหลือทั้งหมด
- **Request:** ความต้องการของบัญชี — หน้า Accounting ครบ 100% พร้อมใช้งานจริง แยก PR ระหว่าง front กับ back; ต่อมาอนุมัติ “รวมงานของ work tree ทั้งหมดเข้างานโปรเจคหลัก”
- **Backend (PR #36, branch `agent/backend/acc-01-payments-api`):** API §4.14 Accounting (summary, dues, POST payments, PDF receipt), `payments` + `receipt_counters` tables, method enum ตามสัญญา, ADR-021 (renumber จาก ADR-019 ชั่วคราวหลัง main มี ADR-019/020 จากเซสชันอื่น), contract r4 → r5; merge `origin/main` เข้า branch แก้ conflict `API_CONTRACT.md` (เรียง §4.13 monthly report ก่อน §4.14) และ `DECISIONS.md` (ลบ ADR-020 ซ้ำ, renumber)
- **Frontend (PR #37, branch `agent/frontend/acc-02-accounting-page`):** หน้า `/accounting` ตามภาพอ้างอิง (KPI cards, ตารางใบเสร็จล่าสุด, ออกใบเสร็จใหม่, จางานเสร็จสิ้น, แจ้งเตือนสำคัญ), types/queries ฝั่ง accounting; merge `origin/main` เข้า branch แก้ conflict 7 ไฟล์ (App.tsx, queries.ts, types.ts, icons.tsx, AppLayout.tsx, API_CONTRACT.md, DECISIONS.md) และปรับตาม UI redesign ของ main (import dialog อยู่ใน matrix toolbar แทนหน้า `/import`, เติม `holdExpiresAt` ใน fixture)
- **Checks (รันจริงโดย Lead หลัง resolve conflict):** backend `npx tsc --noEmit` exit 0, `npm test` 89/89 ผ่าน (28 suites), `npm run build` exit 0, `prisma migrate deploy` ไม่มี pending ทั้ง `pms`/`pms_test`; frontend `tsc -b` exit 0, `vitest run` 17 ไฟล์/158 เทสต์ ผ่าน, `npm run build` exit 0
- **Worktree ที่เหลือ (ตรวจแล้ว 2026-12-04):** งาน QA glm-01 (backend test suites) และ worktree `openhands/*` ถูกรวมเข้า `main` แล้วทาง PR #35 ก่อนหน้านี้ — ไม่มี commit ค้างนอก `main`; branch `agent/frontend/fe-09c-housekeeping-week` เป็น WIP ที่มี commit revert ค้าง (จุดประสงค์เดิมถูกยกเลิก) — เก็บไว้ที่ branch + stash `wip: parked fe-09c` ไม่รวมเข้า `main`; ลบไฟล์ชั่วคราว `vite.config.acc-verify.ts` และปิด vite preview ทดสอบ (port 3100) แล้ว

<!-- Lead appends verified handoff entries below. -->

### ไอคอนโหลดจาก Iconify Public API + รวม PR #39/#40 เข้า main — 2026-12-04
- **สถานะ:** DONE (ผู้ใช้อนุมัติ merge บน local ทันที — "บน local ให้แสดงเข้าโปรเจคหลักเลย ไม่ต้องรอ")
- **PR #40 (`agent/frontend/fe-icons-public-api`):** เปลี่ยนไอคอน UI ทั้ง 28 ตัวจาก inline SVG ใน `frontend/src/components/icons.tsx` ให้โหลดแบบ on-demand จาก Iconify Public API (`https://api.iconify.design`, ชุด `lucide`) ผ่าน `@iconify/react`; คง export/props เดิมทั้งหมด (`size`, `className`, `strokeWidth`), เพิ่ม `makeIcon()`/`IconName`/`ICONIFY_COLLECTION` เป็นจุดเปลี่ยนเดียวของระบบ; checks: `tsc -b` exit 0, vitest 158/158 ผ่าน, build ผ่าน, lint exit 0, `GET api.iconify.design/lucide/wallet.svg` 200
- **PR #39 (`agent/frontend/acc-03-receipt-preview`, ของเซสชันอื่น):** merge ตามข้อผูกพันเดิมของเซสชันนั้น (preview/พิมพ์ใบเสร็จหลังออกใบเสร็จ) — Lead ตรวจว่าไม่ชนกับ PR #40 (ไม่แตะ `icons.tsx`)
- **Integration (Lead):** merge PR #39 (077591d) และ PR #40 (f86d15a) เข้า `main` แล้ว fast-forward local main; uncommitted changes ในเครื่องก่อน ff ตรวจแล้วเป็นเนื้อหาชุดเดียวกับที่ขึ้น PR #39 แล้ว (ไม่มีงานสูญหาย) — เก็บสำรองไว้ใน stash `duplicate of merged PR #39 content` ก่อนลบออกจาก working tree
- **Local dev:** รีสตาร์ท vite dev server (พอร์ต 5173, PID เดิมเริ่มก่อน merge และไม่รีโหลดโมดูลที่เปลี่ยนผ่าน git) — ยืนยันโมดูลที่เสิร์ฟ import `@iconify/react` แล้ว, `GET /dashboard` 200; ตรวจซ้ำบน main: `tsc -b` exit 0, vitest 18 ไฟล์/160 เทสต์ ผ่าน
- **หมายเหตุ:** ไอคอนต้องการเน็ตเวิร์กที่เข้าถึง `api.iconify.design` (ยิงครั้งแรกแล้วแคชในเบราว์เซอร์); Iconify แนะนำแอป production ขนาดใหญ่ใช้แบบ bundle/self-host — สลับได้ที่จุดเดียวใน `icons.tsx`


### ช่องติ๊ก "รอยืนยันการจอง" ใน dialog สร้างการจอง — 2026-12-04
- **สถานะ:** DONE (PR #43 merged เข้า `main` @ `f5ecb0f` ตามอนุมัติเดิมของผู้ใช้ "บน local แสดงเข้าโปรเจคหลักเลย")
- **ขอบเขต (FE only):** เพิ่ม checkbox "รอยืนยันการจอง" + hint "ถ้าไม่ติ๊ก การจองจะถูกยืนยันทันที" ใต้ช่องหมายเหตุของ dialog สร้างการจอง; ค่าเริ่มต้น (ไม่ติ๊ก) สร้างเป็น `CONFIRMED` ทันที, ติ๊ก = `PENDING` ถือห้อง 15 นาที (ADR-020); แสดงเฉพาะโหมดสร้าง ไม่แสดงในโหมดแก้ไข; ไม่แตะ backend/contract (`POST /api/reservations` รับ `status` อยู่แล้ว)
- **ไฟล์:** `ReservationForm.tsx` (+21), `ReservationDialog.tsx` (+16/−15), `ReservationDialog.test.tsx` (+30/−5, +1 เคส, assert ไม่แสดงใน edit mode)
- **Sub-agent:** implement โดย sub-agent ใน worktree `c81b221f` ตาม brief; Lead รีวิว diff ทีละไฟล์ นำผลมาลง branch `agent/frontend/fe-05-confirm-checkbox` และรันเวอริฟิเคชันเอง; worktree ลบไม่สำเร็จชั่วคราว (file lock) — ลบ branch `openhands/c81b221f` แล้ว
- **Checks (Lead รันเอง):** `tsc -b` exit 0, vitest **18 ไฟล์/161 เทสต์** ผ่าน (+1 จากเดิม 160), lint exit 0, build exit 0
- **PR:** #43 → main (merge commit `f5ecb0f`); ลบ branch ต้นทาง local+remote แล้ว

### รอบเก็บงาน: README + `.env.example` + full checks — 2026-12-04
- **สถานะ:** DONE — PR #44 merged เข้า `main` แล้ว (`fcf8b7d` เป็น commit สุดท้ายของ branch; merge เข้า `main` หลัง PR #45) ตามคำสั่งผู้ใช้ "Merge PR #44 เข้า main"
- **สิ่งที่พบจากการตรวจทั้ง repo:** ไม่มี `README.md` (โจทย์บังคับ 3 หัวข้อ), `backend/.env.example` มีอยู่แต่ไม่มีคำอธิบายว่าค่าไหนใช้ทำอะไรและสัมพันธ์กับ README ที่ยังไม่มี, สถานะ Step 3A/3B/4 ใน WORKLOG ค้างที่ `IN_PROGRESS`/`TODO`, และ revision ในหัว `API_CONTRACT.md` ค้างที่ `r3` ทั้งที่ Changelog ถึง `r5` แล้ว
- **ไฟล์ที่เพิ่ม/แก้:** `README.md` (ใหม่), `backend/.env.example` (เพิ่มคำอธิบายภาษาไทย + ระเบียบ `TEST_DATABASE_URL`; **ค่า connection/รหัสผ่านเดิมไม่เปลี่ยน**), `WORKLOG.md`, `API_CONTRACT.md` (แก้เฉพาะบรรทัด revision เป็น `r5`; ไม่เปลี่ยนสัญญา/route/field ใด ๆ)
- **Checks (Lead รันจริงบน `main` 2026-12-04 16:27):** backend `npx tsc --noEmit` exit 0, `npm run build` exit 0, `npm test` **89/89 ผ่าน 28 suites**; frontend `npm run typecheck` exit 0, `npm run lint` exit 0, `npm test` **161/161 ผ่าน 18 ไฟล์**, `npm run build` exit 0; `npx prisma generate` exit 0
- **Not run:** browser E2E (ยังไม่มี Playwright/Cypress), `npm run api:smoke` (ไม่ได้รันในรอบนี้ — integration tests ชุด `backend/tests/**` ครอบเส้นทางเดียวกัน), และไม่ได้ทดสอบติดตั้งบนเครื่องใหม่จริง (ขั้นตอนใน README อ้างคำสั่งที่เคยรันบนเครื่องนี้)
- **Next:** E2E เส้นทางหลัก, ชั้นควบคุมการเข้าถึงก่อนใช้งานจริง, ตัดสิน ADR-010

### ออกใบเสร็จในคลิกเดียว → ลบการ์ด "ออกใบเสร็จใหม่" และย้ายไปปุ่มในตาราง (PR #46, #47) — 2026-12-04
- **สถานะ:** DONE — PR #46 merged @ `8ab6ed1`, PR #47 merged @ `798e8c6` (ผู้ใช้สั่ง merge ทั้งสองครั้ง); `main` ในเครื่องซิงก์ตามแล้ว
- **บริบท:** ผู้ใช้ส่งภาพ dialog "ออกใบเสร็จใหม่" (มีช่องทางการชำระ เงินสด/โอนเงิน + ปุ่ม "บันทึกการชำระ") แล้วสั่ง "ลบส่วนนี้ออกแล้วเปลี่ยนการดำเนินการเป็นออกใบเสร็จ" — รอบแรกเข้าใจว่าให้ตัดเฉพาะช่องทางการชำระ จึงต้องแก้รอบสองเมื่อผู้ใช้ชี้ว่ายังไม่ได้ลบทั้งส่วน (วงการ์ดขวาในภาพ)
- **PR #46 (`agent/frontend/acc-05-receipt-only-panel`):** `PaymentPanel.tsx` เขียนใหม่เป็น dropdown เลือกการจอง + ยอดรวม + ปุ่มเดียว "ออกใบเสร็จ" (ตัด fieldset ช่องทางการชำระ); ถ้ามีการชำระล่าสุดที่ยังไม่ออกใบเสร็จ → `PATCH /api/payments/:id/receipt`; ถ้าไม่มีและ balance > 0 → `POST /api/payments` (CASH) แล้ว `PATCH` ต่อในคลิกเดียว; ลบ prop `onPaid`/`afterPaid` ที่ไม่ใช้แล้ว
- **PR #47 (`agent/frontend/acc-06-receipt-from-table`):** **ลบ `PaymentPanel.tsx` ทั้งไฟล์** และเอาการ์ดขวาออกจากหน้า `/accounting`; ปุ่มในตาราง "รายการใบเสร็จล่าสุด" เปลี่ยนจาก `ดูรายละเอียด` เป็น `ออกใบเสร็จ` (แถวที่ `รอออกใบเสร็จ` → `PATCH /api/payments/:id/receipt` แล้วเปิดพรีวิวพิมพ์; แถวที่ออกแล้ว → `ดูใบเสร็จ` เปิดพรีวิวเดิมไม่ยิง API ซ้ำ); ลบ `selectedId`/`selectableIds`/`receiptCandidate`; error จาก API แสดงเป็นแถบ `role="alert"` เหนือตาราง; ตารางขยายเต็มความกว้าง
- **ไฟล์ (PR #47):** 4 ไฟล์เปลี่ยน — `ReceiptsTable.tsx` (เขียนใหม่), `AccountingPage.tsx`, `AccountingPage.test.tsx`, ลบ `PaymentPanel.tsx`; รวม +88/−202
- **Checks (รันจริงบนเครื่องนี้):** frontend `npm run typecheck` exit 0, `npm run lint` exit 0, `npx vitest run` **18 ไฟล์ผ่าน** (accounting 13 เทสต์), `npm run build` exit 0 — รันทั้งบน branch และซ้ำบน `main` หลัง merge; CI ของ PR #46/#47 ผ่านทั้ง `Node.js (backend)` และ `Node.js (frontend)`
- **ตรวจด้วยตา:** Chrome headless (โปรไฟล์ใหม่ ไม่มี cache) ถ่ายหน้า `localhost:5173/accounting` — การ์ดขวาหายจริง, ปุ่มในตารางเป็น `ออกใบเสร็จ`/`ดูใบเสร็จ`; ระหว่างทางยืนยันว่า dev server เดิมไม่ได้ค้างโค้ดเก่า (ไม่มี service worker, `dist` ว่าง, ไฟล์ที่ Vite เสิร์ฟตรงกับ `main`) และรีสตาร์ท vite หนึ่งครั้ง
- **ข้อมูลทดสอบใน DB dev (ไม่ใช่โค้ด):** สร้างการจอง `RSV-20261204-B6728` (id 122, ห้อง 104) เช็คอินแล้ว ชำระบางส่วน `PAY-20261204-490AB` ฿1,200 จาก ฿2,400 เพื่อให้เห็นแถว "รอออกใบเสร็จ" — ลบได้ด้วยการเช็คเอาท์/ยกเลิกภายหลัง
- **ยังค้าง:** `API_CONTRACT.md` หัวไฟล์ยังเป็น `Revision: r5` แต่ Changelog มีถึง `r6` (มาจาก PR #45) — ยังไม่ได้แก้; หน้าไม่ออกใบเสร็จให้ยอดค้างที่ยังไม่มีการชำระเงิน (เดิมการ์ดทำได้) ตามที่ผู้ใช้กำหนดให้ใช้ปุ่มในตาราง

### Wizard สร้างการจอง 3 หน้า (Stay → Guest → Payment) + มัดจำตอน CONFIRMED — 2026-12-04
- **สถานะ:** DONE — contract PR #45 (`f1acb27`), backend PR #49, frontend PR #53 (`5bcdd14`) merged เข้า `main` ตามอนุมัติของผู้ใช้ (merge ทันที ไม่ต้องรอ)
- **บริบท:** ความต้องการของฝ่ายบัญชี — popup สร้างการจองเป็น wizard 3 หน้าตามภาพ: เลือกวันก่อน + จำนวนผู้ใหญ่/เด็ก → ระบบคัดห้องว่างให้ → กรอกข้อมูลแขก → หน้าชำระเงิน (รับมัดจำตอนจองได้)
- **Contract (PR #45, docs):** §4.14 r6 — `POST /api/payments` รับสถานะ `CONFIRMED` (เก็บมัดจำตอนจอง), `PENDING` ยังตอบ `409 INVALID_STATUS_TRANSITION`; เพิ่ม ADR-022 (wizard 3 ขั้น, ผู้ใหญ่+เด็กรวมเป็น `guestCount` ตามสัญญาเดิม, ขั้นชำระเงินข้ามได้ → "เก็บเงินภายหลัง")
- **Backend (PR #49):** `payments.ts` เปิด gate รับ `CONFIRMED` (ข้อความ 409 ใหม่ครอบคลุม), เทสต์อัปเดต: มัดจำ CONFIRMED 201 + สะท้อนใน due report (paidAmount/balance), PENDING/CANCELLED ยัง 409; รวม migration/เทสต์จากงาน direct-booking ที่ merge มาพร้อมกัน
- **Frontend (PR #53):** `CreateReservationWizard.tsx` (ใหม่, step indicator + 3 ขั้น), `RoomTypeList.tsx` (จัดกลุ่มห้องว่างต่อประเภทจาก `useAvailableRooms`, แสดง "N ห้องว่าง" จริง ไม่เดาข้อมูลที่สัญญาไม่มี), `ReservationForm.tsx` เพิ่มโหมด `guestOnly`, `CreateBooking.tsx` ชี้ wizard (edit mode ของ `ReservationDialog` ไม่ถูกแตะ), `mutations.ts` เพิ่ม `useCreatePayment` (amount เป็น decimal string); ชำระโดนปฏิเสธ (PENDING) → การจองที่สร้างแล้วไม่ถูกลบ + ปุ่ม "ปิดโดยการจองยังอยู่"
- **หมายเหตุการทำงานร่วมกัน:** FE sub-agent (worktree e3525016) ร่าง wizard คู่ขนานกับที่ PR #52 (เซสชันอื่น) เพิ่ม `useAvailableRooms` บน main — Lead รีวิวทุกบรรทัด ปรับให้ตรง signature (เพิ่มพารามิเตอร์ `enabled`) และนำมาลง branch เอง; BE sub-agent (worktree 1abff75c) ทำชุดเดียวกับ PR #49 ที่ merge ก่อนแล้ว จึงไม่นำมาซ้ำ
- **Checks (Lead รันเองบน branch + main @ `5bcdd14`):** frontend `tsc -b` exit 0, vitest **20 ไฟล์/174 เทสต์** ผ่าน (+13 wizard), lint exit 0, build exit 0; dev server `localhost:5173` เสิร์ฟ wizard module แล้ว (200)
- **Not run:** browser E2E แบบ interactive บน wizard (เบราว์เซอร์ของเซสชันนี้เปิดไม่ได้ — ตรวจผ่าน module fetch + เทสต์ testing-library 13 เคส), backend suite รอบนี้ไม่ได้รันซ้ำบน main (PR #49 ผ่าน CI แล้วและไม่มีการแก้ backend เพิ่ม)
- **ยังค้าง:** หัวไฟล์ `API_CONTRACT.md` revision ยังไม่ตรง Changelog (r5 vs r6) ค้างจากรอบก่อน; worktree ของ sub-agent (1abff75c, e3525016) รอเก็บเมื่อเซสชันลูกปิดสนิท

### P3.2 หน้าแขกขอถือห้อง 15 นาที + `source=DIRECT` — 2026-12-04
- **สถานะ:** DONE — PR #54 merged เข้า `main` ตามแนวทางเดิมของ session (merge เมื่อ CI เขียว)
- **บริบท:** ต่อจาก P3.1 (หน้าค้นหาห้องว่างอ่านอย่างเดียว) ตามคำขอ "เริ่ม P3.2" ของ `DIRECT_BOOKING_SPEC.md` §8 — แต่เกต G1 (auth), G2 (public surface), G3 (abuse protection), G4 (มัดจำ/ยกเลิก), G5 (ผู้ให้บริการเงิน) และ G6 (PDPA) ยังไม่ผ่าน จึงทำเฉพาะส่วนที่สเปก §12 อนุญาตให้ทำได้ทันที และบันทึกเป็น ADR-024
- **สิ่งที่ทำ (FE + BE + contract):** หน้า `/book` เพิ่มปุ่ม "เลือกห้องนี้" ต่อประเภทห้อง → ฟอร์มแขก (ชื่อ + เบอร์บังคับ, อีเมลไม่บังคับ, จำนวนผู้เข้าพัก) → `POST /api/reservations` ตัวเดิมด้วย `status=PENDING` + `source=DIRECT` (§4.7) แล้วแสดงรหัสการจอง เวลาหมด hold และยอดรวม พร้อมข้อความให้ชำระที่เคาน์เตอร์; ข้อความ 409 เป็นภาษาแขก; ไม่มี route ใหม่ ไม่มี `/public/*` ไม่มีการชำระออนไลน์/อีเมล
- **Contract (r7, additive):** §2 `ReservationSource` เพิ่ม `DIRECT`; §4.7 รับ `source` เสริมเฉพาะ `MANUAL`/`DIRECT` (`EXCEL_IMPORT` ยังตั้งได้ทาง import เท่านั้น); แก้บรรทัด revision ที่ค้าง `r5` เป็น `r7` พร้อมแถว Changelog r7
- **Backend:** migration `20261204160000_direct_source` ขยาย `reservations_source_check`; `validation.ts` เพิ่ม `source`; เทสต์ใหม่ 2 เคส (hold DIRECT ติด tag จริง, client ส่ง `EXCEL_IMPORT` → 400)
- **Checks (รันจริง):** backend `npx tsc --noEmit` 0, `npm test` **92/92 ผ่าน 28 suites**; frontend `npm run typecheck` 0, `npm run lint` 0, `npx vitest run` **20 ไฟล์/177 เทสต์ผ่าน**, `npm run build` 0; migration apply สำเร็จทั้ง `pms` และ `pms_test`
- **ตรวจกับระบบที่รันอยู่:** `POST /api/reservations` (PENDING + DIRECT) → `201 RSV-20270601-F1EAE`, `holdExpiresAt` +15 นาที, `totalAmount 2400.00`; ปรากฏใน `GET /api/reservations?status=PENDING` พร้อม `source=DIRECT`; ยกเลิกแล้วปล่อยห้อง; `GET localhost:5173/book` = 200
- **ยังค้าง (ต้องผ่านเกตก่อน):** เปิดหน้านี้สู่สาธารณะ, idempotency key + rate limit, อีเมลยืนยัน (G6), ชำระออนไลน์ (G5), นโยบายมัดจำ/ยกเลิก/คืนเงิน (G4) — หน้าแขกยังเรียก Admin API จึงต้องรันในเครื่อง/เครือข่ายที่เชื่อถือได้เท่านั้น
### popup ใบเสร็จหลังชำระใน wizard (PR #55) — 2026-12-04
- **สถานะ:** DONE — PR #55 merged เข้า `main` @ `8eeabdf` ตามโจทย์ผู้ใช้ "หลังชำระเงินแล้วระบบแสดง popup พิมพ์ใบเสร็จ ซึ่งฟีเจอร์นี้มีอยู่แล้วในบัญชี นำมาใช้ได้เลย"
- **ขอบเขต (FE only):** ขั้น 3 ของ wizard — ถ้า `POST /api/payments` สำเร็จ ให้ออกใบเสร็จต่อในคลิกเดียวด้วย `PATCH /api/payments/:id/receipt` (idempotent ตาม §4.14) แล้วเปิด `ReceiptDialog` ตัวเดิมของหน้าบัญชีทับฟอร์มทันที (ปุ่ม "พิมพ์ใบเสร็จ" + สำเนา print-only ทำงานเหมือนเดิมทุกอย่าง); ปิดใบเสร็จ = ปิด wizard ตาม (การจองถูกสร้างแล้ว); ถ้าออกใบเสร็จไม่สำเร็จ การจองยังอยู่และไปออกภายหลังที่หน้าบัญชีได้; "เก็บเงินภายหลัง" และกรณีชำระโดนปฏิเสธ (PENDING) ไม่เปลี่ยนพฤติกรรม
- **ไฟล์:** `CreateReservationWizard.tsx` (+35/−2), `CreateReservationWizard.test.tsx` (+37/−2, +1 เคส: PATCH ใบเสร็จถูกเรียกหลังชำระ → พรีวิวเด้ง → ปิดใบเสร็จแล้ว wizard ปิดตาม); ไม่แตะ backend/contract (ใช้ PATCH เดิมที่มีอยู่แล้ว)
- **Checks (Lead รันเอง):** `tsc -b` exit 0, vitest **20 ไฟล์/178 เทสต์** ผ่าน (+1), lint exit 0, build exit 0
- **หมายเหตุ:** ยอดคงเหลือในใบเสร็จแสดง 0 สำหรับการจองใหม่ที่ชำระเต็ม (ยังไม่มี due row ของวันนั้นในหน้า wizard) — ถ้าต้องการยอดคงเหลือจริงต้องเรียก `GET /api/accounting/due` เพิ่ม (ยังไม่จำเป็นสำหรับ flow มัดจำ/ชำระเต็มตอนจอง)

### เก็บกวาดเอกสารซ้ำซ้อน (doc cleanup) — 2026-12-05
- **สถานะ:** `REVIEW` — branch `docs/doc-cleanup` รอ Lead merge (ปิดงานค้างข้อ 3 "เก็บกวาดเอกสาร" ใน backlog บางส่วน)
- **บริบท:** ผู้ใช้ขอให้ลบไฟล์ `.md` ที่ไม่จำเป็น เหลือเฉพาะที่รีโพต้องใช้จริง ตรวจ reference graph ทั้งรีโพแล้วพบ 4 ไฟล์ที่ไม่มีใครใช้หรือเป็นสำเนาเก่า
- **ลบ (git rm):** `PRODUCT_REFERENCE.md` (สำเนา `PRODUCT.md` เก่ากว่า 203 บรรทัด), `MINI_PMS_SKILL.md` (สำเนา `.agents/skills/mini-pms-team/SKILL.md`), `AGENT_KIT_README.md` (คู่มือติดตั้งคิตรอบเดียว ไม่มีผู้เรียกใช้), `SUBAGENT_TASKS.md` (role prompt ซ้ำ ถูกอ้างถึงจาก `AGENT_KIT_README.md` ที่ลบไปพร้อมกัน)
- **ไม่แตะ:** `PRODUCT.md`, `API_CONTRACT.md`, `DECISIONS.md`, `AGENTS.md`, `AGENT_ORCHESTRATOR.md`, role files 4 ไฟล์, `BRIEF.md`, `ROADMAP_AND_DB_DESIGN.md`, `DIRECT_BOOKING_SPEC.md`, `AUDIT_REPORT.md`, `README.md`, `WORKLOG.md`, `.agents/skills/**`, `.agent-reports/**` (ทั้งหมดยังถูกอ้างถึงหรือเป็นสัญญา/ความจำของรีโพ)
- **ไฟล์ที่แก้:** `AUDIT_REPORT.md` เพิ่มบันทึกการลบ 1 ประโยคใน §5 (ไม่แก้เนื้อหาเดิม); `WORKLOG.md` เพิ่มบันทึกนี้
- **Checks (Lead รันเอง):** สแกนทั้งรีโพ (ยกเว้น `node_modules/.git/dist/.agent_tmp/.tmp-e2e`) หาชื่อ 4 ไฟล์ที่ลบ → ไม่พบอ้างอิงตกค้าง (เหลือเฉพาะบรรทัดประวัติใน `AUDIT_REPORT.md` §5); ไม่มี markdown link เสีย; เป็น docs-only ไม่ต้องรัน build/test; `git diff --stat` = 5 ไฟล์ลบ/แก้ (+1/−549) บวกบันทึกใน `WORKLOG.md`
