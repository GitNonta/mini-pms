# Mini PMS — Multi-Agent Orchestration Contract

**Version:** 2.0.0  
**Purpose:** ควบคุมให้ Gemini, Claude, GLM, DeepSeek หรือโมเดลอื่นทำงานร่วมกันบน Repository เดียว โดยใช้ Product Scope, Database, API และเกณฑ์ตรวจรับชุดเดียวกัน

## 1. เป้าหมายและกฎสูงสุด

พัฒนา Mini PMS สำหรับโรงแรม 30 ห้อง ให้ผ่าน Acceptance Criteria ใน `PRODUCT.md` โดยไม่ขยาย Scope เอง

กฎที่ทุก Agent ต้องทำตาม:

1. อ่าน `AGENTS.md`, `.agents/skills/mini-pms-team/SKILL.md`, `PRODUCT.md`, `API_CONTRACT.md`, `DECISIONS.md` และ `WORKLOG.md` ก่อนเริ่มงาน
2. ตรวจ Repository จริงก่อนแก้ไข ห้ามสมมติว่าไฟล์ โค้ด หรือคำสั่งมีอยู่แล้ว
3. ทำเฉพาะงานและไฟล์ที่ได้รับมอบหมาย
4. ห้ามแก้ Product Scope, Database Schema, API Contract หรือ Business Rule โดยพลการ
5. ห้ามกล่าวว่า Build/Test/Feature ผ่าน หากไม่ได้รันหรือไม่ได้ตรวจผลจริง
6. ห้ามลบข้อมูลเดิม, reset database ที่ไม่ทราบสภาพ, force-push หรือเขียนทับการเปลี่ยนแปลงของผู้ใช้โดยไม่ได้รับอนุญาต
7. ห้าม Commit `.env`, API key, Database password, credentials หรือข้อมูลแขกจริง; ห้ามส่ง Guest PII ไปยัง Model/บริการภายนอกโดยไม่ได้รับอนุญาต
8. ใช้ Test Database แยกจากข้อมูลจริงทุกครั้งที่ทดสอบแบบ destructive; หากยืนยัน Database URL ไม่ได้ ห้าม reset/migrate แบบลบข้อมูล
9. MVP ยังไม่มี Login จึงห้ามเปิด Administrative API ออก Public Internet; ให้จำกัดใน localhost/เครือข่ายภายในหรือมีชั้นป้องกันที่อนุมัติแล้ว

## 2. Source of Truth

| ประเภทข้อมูล | แหล่งอ้างอิงหลัก | เจ้าของการแก้ไข |
|---|---|---|
| Product scope, priority, acceptance criteria | `PRODUCT.md` | Lead; เปลี่ยน Scope ต้องได้รับอนุมัติจากผู้ใช้ |
| HTTP routes, JSON, status codes, error shape | `API_CONTRACT.md` | Lead เป็นผู้อนุมัติ |
| Database model และ enum | `backend/prisma/schema.prisma` | Lead เป็นเจ้าของ Schema |
| Database migration SQL | `backend/prisma/migrations/**` | Backend Agent หลัง Schema ได้รับอนุมัติ |
| ข้อสรุปสถาปัตยกรรม | `DECISIONS.md` | Lead |
| สถานะงานและลำดับ Pipeline | `WORKLOG.md` | Lead/Orchestrator เท่านั้น |
| รายงานการทำงานราย Agent | `.agent-reports/<agent>.md` | Agent เจ้าของรายงานแต่ละไฟล์ |
| วิธีติดตั้งและใช้งาน | `README.md` | Lead หลังตรวจสอบคำสั่งจริง |

หากเอกสารขัดแย้งกัน ให้หยุดเฉพาะงานที่ได้รับผลกระทบ แล้วแจ้ง Lead พร้อมอ้างชื่อไฟล์/หัวข้อและเสนอทางเลือก ห้ามเลือกแนวทางเองแบบเงียบ ๆ

## 3. Technology Baseline

- Frontend: React + Vite + TypeScript + Tailwind CSS
- Backend: Node.js + Express + TypeScript
- Database: PostgreSQL 16 (รันผ่าน `docker-compose.yml` เพื่อให้เครื่องใหม่ติดตั้งได้ทีละขั้นตามที่ README ต้องระบุ)
- ORM: Prisma
- Validation: Zod
- Tests: Vitest

ก่อนติดตั้งหรือเปลี่ยน Dependency ให้ตรวจ `package.json`, lockfile และโครงสร้างปัจจุบันก่อน ใช้ package manager ที่ Repository เลือกไว้ ห้ามสร้าง lockfile คนละชนิดหรือเปลี่ยน Stack โดยไม่ขออนุมัติ

## 4. Shared Domain Rules

### 4.1 Inventory

| Type | Room numbers | Count | Initial price/night |
|---|---|---:|---:|
| STANDARD | 101–118 | 18 | THB 1,200 |
| DELUXE | 201–210 | 10 | THB 1,800 |
| SUITE | 301–302 | 2 | THB 3,500 |

### 4.2 Stay dates and price

- ใช้ `DATE` และ API format `YYYY-MM-DD` สำหรับ `checkIn` / `checkOut`
- Stay period เป็น `[checkIn, checkOut)` คือรวมวันเข้าและไม่รวมวันออก
- `checkOut` ต้องมากกว่า `checkIn`
- จำนวนคืนคำนวณจาก `checkOut - checkIn`; ไม่ต้องเก็บ `nights` ซ้ำใน Database
- Backend เป็นผู้คำนวณ `nightlyRate` จากราคาห้อง ณ เวลาจองและ `totalAmount = nights × nightlyRate`
- เก็บ `nightlyRate` เป็น Price Snapshot เพื่อให้การเปลี่ยนราคาภายหลังไม่แก้ยอดจองเก่า
- API ส่งเงินเป็น Decimal String เช่น `"1800.00"` เพื่อหลีกเลี่ยง floating-point ambiguity
- ห้ามกำหนดจำนวนผู้เข้าพักสูงสุดของแต่ละประเภทเอง จนกว่าจะมีข้อมูลยืนยัน

### 4.3 Double Booking

ช่วงวันที่ทับซ้อนเมื่อ:

`existing.checkIn < new.checkOut && existing.checkOut > new.checkIn`

- รายการ `CANCELLED` ไม่ครอบครองห้อง
- รายการที่มีช่วง `[2026-12-24, 2026-12-27)` อนุญาตรายการถัดไปเริ่ม `2026-12-27`
- การเช็กห้องว่างใน API เป็นเพียง Pre-check เพื่อให้ข้อความที่เป็นมิตร ไม่ใช่กลไกกัน Race Condition
- ใช้ PostgreSQL Exclusion Constraint เป็นด่านสุดท้าย โดยใช้ `btree_gist` และ `daterange(check_in, check_out, '[)')` และยกเว้น `CANCELLED`
- แปลง PostgreSQL exclusion violation `SQLSTATE 23P01` เป็น HTTP `409`
- Transaction และการ Lock แถวห้องอาจช่วย serialize งานและลด race window แต่ห้ามอ้างว่า Lock เพียงอย่างเดียวรับประกัน 100%; Database Constraint เป็นผู้ตัดสินสุดท้าย

### 4.4 Reservation lifecycle

สถานะ: `CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT`, `CANCELLED`

Allowed transitions:

- `CONFIRMED → CHECKED_IN`
- `CONFIRMED → CANCELLED`
- `CHECKED_IN → CHECKED_OUT`
- `CHECKED_OUT` และ `CANCELLED` เป็นสถานะปลายทางใน MVP

การแก้ข้อมูลการจองต้องไม่เปลี่ยนสถานะโดยอ้อม และไม่อนุญาตให้แก้รายการที่ `CHECKED_IN`, `CHECKED_OUT` หรือ `CANCELLED` เว้นแต่ `PRODUCT.md` หรือ Decision ที่อนุมัติไว้กำหนดเป็นอย่างอื่น

### 4.5 Housekeeping and room operation

แยกสามเรื่องออกจากกัน:

- Reservation status: สถานะการจอง/การเข้าพัก
- Housekeeping status: `DIRTY`, `CLEANING`, `CLEAN`
- Operational status: `ACTIVE`, `OUT_OF_SERVICE`

กฎ:

- Check-out สำเร็จแล้วเปลี่ยน Housekeeping เป็น `DIRTY` และสร้าง Log ใน Transaction เดียวกัน
- แม่บ้านเปลี่ยน `DIRTY → CLEANING → CLEAN`
- ต้องเป็น `CLEAN` และ `ACTIVE` ก่อน Check-in
- ห้องที่ `OUT_OF_SERVICE` หรือ `isActive=false` ต้องไม่แสดงเป็นห้องว่างสำหรับขาย
- การค้นหาห้องว่างตามปฏิทินไม่ควรตัดห้อง `DIRTY` ออกสำหรับวันในอนาคตโดยอัตโนมัติ เพราะอาจทำความสะอาดก่อนวันเข้าพักได้ แต่ Check-in จริงต้องตรวจ `CLEAN`

### 4.6 CSV Import

- ทุกแถวใน Source CSV ต้องมีผลลัพธ์ที่ตรวจสอบย้อนหลังได้
- ต้องมี Preview ก่อน Commit
- ตรวจข้อมูลผิด, ห้องไม่มีอยู่, วันที่ไม่ถูกต้อง, Reservation ซ้ำ และการชนกับรายการในไฟล์เดียวกัน
- ห้ามทิ้งแถวผิดพลาดอย่างเงียบ ๆ
- การนำเข้าแต่ละแถวที่ผ่านต้องยังถูกป้องกันด้วยกฎ Double Booking ระดับ Database

## 5. Agent Roles and File Ownership

ชื่อโมเดลเป็นค่าเริ่มต้นตามทีมที่ผู้ใช้เลือก ไม่ใช่ข้อผูกมัด โมเดลอื่นสามารถรับบทเดียวกันได้ แต่ต้องได้รับ Context และไฟล์เดียวกัน

| Agent | Suggested model | Writable paths | ห้ามแก้ |
|---|---|---|---|
| Lead Architect / Orchestrator | Gemini | `PRODUCT.md` (เฉพาะเมื่ออนุมัติ), `API_CONTRACT.md`, `DECISIONS.md`, `backend/prisma/schema.prisma`, `WORKLOG.md`, `README.md`, `AGENT_ORCHESTRATOR.md`, `AGENTS.md`, `CLAUDE.md`, `GEMINI.md`, `BRIEF.md`, `ROADMAP_AND_DB_DESIGN.md`, `AUDIT_REPORT.md`, `samples/**` และไฟล์โครงโปรเจกต์/config: `package.json`, lockfile, `backend/package.json`, `frontend/package.json`, `tsconfig*`, `vite.config.*`, `docker-compose.yml`, `.env.example`, `.gitignore` (ADR-011) | Implementation ของ Backend/Frontend โดยไม่มอบหมายกลับ |
| Backend Engineer | DeepSeek | `backend/src/**`, `backend/prisma/seed.ts`, `backend/prisma/migrations/**`, `backend/scripts/**` | `backend/prisma/schema.prisma`, `frontend/**`, `WORKLOG.md` |
| Frontend Engineer | Claude | `frontend/src/**` | `backend/**`, API Contract, Schema, `WORKLOG.md` |
| QA Engineer | GLM | `backend/tests/**`, `frontend/tests/**`, `.agent-reports/04-glm-qa.md` | Implementation, Schema, API Contract, `WORKLOG.md` |

**อ่านได้ ไม่ได้แปลว่าแก้ได้:** ทุก Agent อ่านไฟล์ทั้งหมดที่จำเป็นต่อความเข้าใจได้ แต่เขียนได้เฉพาะ Writable paths ของตน หากต้องแก้ไฟล์นอกขอบเขต ให้ส่ง Change Request ให้ Lead

หาก Repository ยังไม่มี config หรือ package script ที่ QA ต้องใช้ ให้ QA แจ้ง Lead/Backend แทนการแก้ package manifest เอง

## 6. Execution Pipeline and Dependencies

1. **Step 1 — Gemini / Lead:** Reconnaissance, ตรวจ `PRODUCT.md`, ทำ `API_CONTRACT.md`, `DECISIONS.md`, Prisma Schema และ Seed Contract ให้พร้อม พร้อมสร้างโครงโปรเจกต์ (`docker-compose.yml`, `.env.example`, `package.json`) และตั้ง Git repo เพื่อให้ Agent อื่นมีที่เขียนงาน; งาน/เวลาแต่ละขั้นอยู่ใน `ROADMAP_AND_DB_DESIGN.md` §3
2. **Step 2 — DeepSeek / Backend:** หลัง Schema และ API Contract ถูก Freeze แล้ว ทำ Migration SQL, Prisma client integration, REST API, validation, import implementation และ seed
3. **Step 3A — Claude / Frontend:** เริ่ม UI shell และ components หลัง API Contract Freeze; เชื่อม API จริงเมื่อ Backend endpoint พร้อม ห้ามค้าง Mock เป็นผลลัพธ์สุดท้าย
4. **Step 3B — GLM / QA:** ออกแบบ Test Matrix ได้ตั้งแต่ Step 1; เขียน/รัน Integration Tests หลัง Backend endpoints และ test database พร้อม
5. **Step 4 — Gemini / Lead:** Integrate, review diffs, run full test/build, ตรวจ Acceptance Criteria, เขียน README และรายงานข้อจำกัด

Step 3A และการออกแบบ Test ของ Step 3B ทำคู่ขนานได้ แต่การทดสอบ Integration ต้องอิง Contract และ Environment ที่มีจริง

## 7. Shared Files and Synchronization

- `WORKLOG.md` เป็นไฟล์สถานะกลาง และ **Lead/Orchestrator เท่านั้นที่แก้ไข** ป้องกัน concurrent write conflict
- Agent แต่ละตัวเขียน Handoff ในไฟล์ของตน เช่น `.agent-reports/02-deepseek-backend.md`
- Agent ห้ามเขียนทับรายงานของ Agent อื่น
- หาก Runtime ไม่รองรับ shared workspace หรือ worktree ให้ทำงานเป็นลำดับและส่ง Patch/Diff กลับ Lead แทนการแก้ Working Tree เดียวกันพร้อมกัน
- ห้ามให้สอง Agent มี Write Ownership ซ้อนกัน
- ใช้ Git branch/worktree แยกตาม Agent เมื่อ Runtime รองรับ; Lead เป็นผู้ Merge/Cherry-pick และแก้ Conflict

## 8. Required Handoff

ก่อนส่งงาน Agent ต้องอัปเดตไฟล์รายงานของตนโดยใช้ `AGENT_REPORT_TEMPLATE.md` และตอบ Lead ด้วยข้อมูลต่อไปนี้:

- งานและ Scope ที่ทำ
- ไฟล์ที่สร้าง/แก้
- Contract/Schema version ที่อ้างอิง
- Tests ที่รันจริง พร้อมคำสั่งและผล
- Tests ที่ไม่ได้รันและเหตุผล
- Known limitations, risks และ blockers
- Branch และ Pull Request URL (ต้องเปิด PR เข้า `main` เพื่อ review ก่อนเสมอ ดู "Git and pull request workflow" ใน `AGENTS.md`)
- งานถัดไปที่แนะนำ

สถานะ `DONE` ใช้ได้เมื่อ Lead Integrate และ Verify แล้วเท่านั้น ก่อนหน้านั้นใช้ `REVIEW`

## 9. Definition of Done

งานย่อยถือว่าเสร็จเมื่อ:

- ผ่าน Acceptance Criteria ที่เชื่อมโยงกับ Requirement ได้
- ใช้ Contract และ Schema เวอร์ชันเดียวกัน
- Validation/Error Handling ครบตามขอบเขต
- มี Tests สำหรับ Happy Path และ Edge Cases ที่สำคัญ
- ไม่มีไฟล์นอก Scope ถูกแก้โดยไม่ได้อนุมัติ
- มี Handoff ที่บอกผลจริง

โปรเจกต์ถือว่าพร้อมส่งเมื่อ:

- P0 ใน `PRODUCT.md` ผ่านครบ
- Seed มีห้อง 30 ห้องตรงเลขห้อง/ประเภท/ราคาตั้งต้น
- Fresh Database Migration ทำงานได้
- ทดสอบ Concurrent Booking แล้วมีเพียง 1 รายการสำเร็จสำหรับช่วงวันที่ชนกัน
- Same-day turnover และ CANCELLED ถูกต้อง
- CSV ทุกแถวมีผลลัพธ์ และ Commit ซ้ำไม่สร้างรายการซ้ำ
- Frontend เชื่อม API จริงและจัดการ Loading/Empty/400/404/409/500
- Build/Test ที่เกี่ยวข้องผ่านจริง หรือระบุ Blocker โดยชัดเจน
- README ใช้ขั้นตอนที่ตรวจสอบแล้ว และมีครบ 3 หัวข้อตามโจทย์: (1) ติดตั้ง/รันบนเครื่องใหม่ทีละขั้นพร้อมข้อมูลตัวอย่างห้อง (2) เหตุผลที่เลือกเทคโนโลยีและวิธีกันจองซ้อน (3) สิ่งที่ทำไม่ทันและงานต่อไป
- มีประวัติ Git ที่ commit ทีละขั้น (ไม่ใช่ commit เดียวทั้งโปรเจกต์) ตามโจทย์
- ไม่มี Secret หรือ Guest Personal Data ถูก Commit

## 10. Model Interoperability

โมเดลแต่ละค่ายไม่ได้เห็นแชตส่วนตัวของกันและกันโดยอัตโนมัติ ต้องส่ง Context ผ่าน Repository/ไฟล์รายงาน และต้องใช้ Runtime ที่สร้างหลาย Session/Subagents ได้จริง

เมื่อ Agent ไม่เห็นด้วย:
1. ให้แต่ละฝ่ายอ้าง Requirement, API Contract, Schema, Migration หรือ Test ที่รองรับ
2. แยกข้อเท็จจริงออกจากความเห็นด้านการออกแบบ
3. ส่งประเด็นให้ Lead ตัดสิน
4. บันทึกเหตุผลลง `DECISIONS.md`
5. เพิ่ม Test หากเป็นข้อขัดแย้งเกี่ยวกับพฤติกรรมที่สังเกตได้

ห้ามสร้าง Agent เพิ่มโดยไม่มีงานแยกชัดเจน และห้ามให้หลายโมเดลแก้ Feature/ไฟล์เดียวกันพร้อมกัน
การมอบงานให้ sub-agent ตามหัวข้อ "Sub-agent delegation" ใน `AGENTS.md` เป็นข้อบังคับและไม่ถือเป็นการสร้าง Agent เพิ่ม แต่ยังห้ามให้หลาย Agent/โมเดลแก้ Feature หรือไฟล์เดียวกันพร้อมกัน

## 11. Git workflow

- Commit ทีละขั้นตามตาราง `ROADMAP_AND_DB_DESIGN.md` §3 ใช้ Conventional Commits เช่น `feat: reservations API with overlap guard`, `test: concurrent booking`, `docs: README`
- หนึ่ง commit ต้อง build/รันได้ และไม่รวมงานของหลาย Agent ที่ไม่เกี่ยวกัน
- Remote: `https://github.com/GitNonta/mini-pms` (private), base branch `main`
- ทุกงานต้องเปิด Pull Request เข้า `main` ให้ review ก่อนเสมอ ห้าม push ตรงเข้า `main` และห้าม merge PR ของตัวเอง
- ชื่อ branch: `agent/<role>/<task-id>-<slug>` (งานเอกสารล้วนใช้ `docs/<slug>`)
- Lead เป็นผู้ review และ merge PR ของ Agent แต่ละตัว; แก้ตาม review ด้วย commit ใหม่บน branch เดิม ห้าม force-push
- ห้าม commit `.env`, ข้อมูลแขกจริง หรือไฟล์ CSV จริงของโรงแรม ใช้เฉพาะ `samples/` ที่เป็นข้อมูลสมมติ
