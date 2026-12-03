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
| 2 | Backend / DeepSeek | Backend API, migrations, seed, CSV import | Step 1 | IN_PROGRESS | migration + exclusion constraint + seed 30 ห้อง เสร็จและ verify แล้ว; REST API / CSV import ยังไม่เริ่ม |
| 3A | Frontend / Claude | Room Matrix, Reservation UI, Housekeeping, CSV UI | API Contract v1; can build shell during Step 2 | TODO | — |
| 3B | QA / GLM | Test matrix, unit/integration/concurrency tests | Test design after Step 1; integration after Step 2 | TODO | — |
| 4 | Lead / Gemini | Integrate, full review, Acceptance Audit, README | Steps 2, 3A, 3B | TODO | — |

## Shared contract baseline

- API Contract: `API_CONTRACT.md` v1 revision `r2` — ไม่มีการเปลี่ยนสัญญาในรอบนี้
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

<!-- Lead appends verified handoff entries below. -->
