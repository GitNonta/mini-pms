# Audit Report — เอกสาร Mini PMS Multi-Agent Kit

**วันที่ตรวจ:** 2026-12-03
**ขอบเขต:** ไฟล์ทั้งหมดใน `mini-pms.zip` (19 ไฟล์) เทียบกับโจทย์ (`BRIEF.md`) และกับเอกสารลำดับความสำคัญ/ออกแบบฐานข้อมูล (`ROADMAP_AND_DB_DESIGN.md`)
**สิ่งที่ตรวจไม่ได้:** ใน zip ยังไม่มีโค้ด (`backend/`, `frontend/`), migration หรือ `README.md` จึงตรวจได้เฉพาะเอกสารและตรวจ DDL ที่เขียนใหม่

## 1. สรุป

เอกสารชุดเดิมมีโครงดีและสอดคล้องกันเป็นส่วนใหญ่ (ชื่อ route, enum, ADR) แต่พบช่องโหว่ที่ทำให้ Agent ทำงานต่อไม่ได้หรือตีความต่างกัน 12 จุด แก้แล้วทั้งหมด ยกเว้น 1 เรื่องที่ต้องให้โรงแรม/ผู้ใช้ตัดสินใจ (ADR-010)

## 2. สิ่งที่พบและการแก้ไข

| # | ระดับ | พบอะไร | แก้อย่างไร | ไฟล์ |
|:-:|:-:|---|---|---|
| 1 | สูง | ไม่มี Agent ใดมีสิทธิ์เขียน `package.json`, `tsconfig`, `vite.config`, `docker-compose.yml`, `.env.example`, `.gitignore` จึงสร้างโครงโปรเจกต์ไม่ได้ และเครื่องใหม่รัน PostgreSQL ไม่ได้ตามที่ README ต้องมี | ให้ Lead เป็นเจ้าของไฟล์เหล่านี้ เพิ่ม `docker-compose.yml` ใน Step 1 (ADR-011) | `01-gemini-architect.md`, `AGENT_ORCHESTRATOR.md`, `DECISIONS.md` |
| 2 | สูง | Housekeeping เป็น P1 "ทำถ้าเวลาเหลือ" แต่ Check-in ต้องการห้อง `CLEAN` และ Check-out ทำให้ห้องเป็น `DIRTY` หากไม่ทำหน้าจอแม่บ้าน แขกคนถัดไปเช็คอินไม่ได้เลย และ Story 3 ซึ่งเป็นเกณฑ์ตรวจรับก็ครอบคลุมส่วนนี้ | บังคับ Housekeeping เข้า MVP (ยังเป็น P1 ด้านคุณค่า) (ADR-009) | `PRODUCT.md` §1–2, `DECISIONS.md` |
| 3 | สูง | CSV Import เป็น P0 และมี Story 4 แต่ `PRODUCT.md` §2.2 จัดไว้ใต้หัวข้อ "MVP Extension — ทำเมื่อ Core Flow เสถียร" ทำให้ตีความว่าตัดได้ | เปลี่ยนหัวข้อ §2.2 และระบุลำดับตัดงานที่ห้ามตัด P0 | `PRODUCT.md` §2.2 |
| 4 | สูง | แขกที่เช็คเอาท์ก่อนกำหนดยังถือครองห้องตามช่วงเดิม เพราะ Constraint ยกเว้นเฉพาะ `CANCELLED` และ MVP แก้การจองที่ไม่ใช่ `CONFIRMED` ไม่ได้ | บันทึกเป็น ADR-010 สถานะ **Proposed** พร้อม 3 ตัวเลือก ใช้ตัวเลือก B ชั่วคราว และเพิ่มในคำถามค้าง | `DECISIONS.md`, `PRODUCT.md` §5, §7 |
| 5 | กลาง | `PRODUCT.md` ให้ "ดู" การจองได้ แต่ Contract ไม่มี `GET /api/reservations/:id` | เพิ่ม endpoint | `API_CONTRACT.md` §4.6.1 |
| 6 | กลาง | คำขอ "เช็คอินให้เร็ว" ต้องมีรายการแขกที่มาถึงวันนี้ แต่ตัวกรอง `from/to` เป็นแบบ overlap ให้รายการที่พักอยู่ปนมาด้วย | เพิ่มตัวกรอง `checkInOn`, `checkOutOn`, เพิ่ม Story 5 และหน้า Front Desk Today | `API_CONTRACT.md` §4.6, `PRODUCT.md`, `03-claude-frontend.md` |
| 7 | กลาง | `pageSize` สูงสุด 100 แต่ Room Matrix ช่วง 30 วันอาจมีการจองเกิน 100 รายการ | เพิ่มเพดานเป็น 500 และกำหนดให้ตามหน้าถัดไปด้วย `meta.totalPages` | `API_CONTRACT.md` §4.6 |
| 8 | กลาง | Contract ไม่ระบุ response shape ของ `PATCH` ต่างๆ และ `GET /housekeeping/rooms` และไม่มี error code สำหรับเช็คอินห้องไม่พร้อม, ห้องปิดบริการ, แก้การจองที่แก้ไม่ได้, batch ไม่พบ | ระบุ shape และเพิ่ม `ROOM_NOT_READY` (ระบุเงื่อนไข), `ROOM_NOT_BOOKABLE`, `RESERVATION_NOT_EDITABLE`, `IMPORT_BATCH_NOT_FOUND` | `API_CONTRACT.md` |
| 9 | กลาง | Polling "ไม่เกิน 10 วินาที" กับเกณฑ์ "เห็นผลภายใน 10 วินาที" ขัดกัน ถ้า poll ทุก 10 วินาทีเต็มจะเกินเกณฑ์เมื่อรวมเวลา request | กำหนด polling ทุก 5 วินาที | `PRODUCT.md`, `03-claude-frontend.md` |
| 10 | กลาง | ไฟล์ role ของ Backend ระบุ "Required tests" แต่ห้ามเขียน `backend/tests/**` (เป็นของ QA) | ชี้แจงว่า QA เป็นเจ้าของไฟล์ test Backend ทำให้ผ่านและใช้ smoke script; เพิ่มหมายเหตุว่า Prisma ไม่รองรับ `EXCLUDE`/`CHECK` | `02-deepseek-backend.md` |
| 11 | ต่ำ | `01-gemini-architect.md` ไม่มี `PRODUCT.md` ใน `write_paths` แต่ `AGENT_ORCHESTRATOR.md` ให้ Lead แก้ได้เมื่ออนุมัติ | เพิ่มพร้อมเงื่อนไขอนุมัติ | `01-gemini-architect.md` |
| 12 | ต่ำ | มีตัวอักษร `a` หลุดท้ายไฟล์ | ลบออก (ไม่แก้เนื้อหา ADR เดิม) | `DECISIONS.md` |

เพิ่มเติมที่ไม่ใช่ข้อผิดพลาดแต่โจทย์กำหนดและยังไม่มีในชุดเดิม: การ commit ทีละขั้น (`AGENT_ORCHESTRATOR.md` §11), เนื้อหา 3 หัวข้อที่ README ต้องมี (`AGENT_ORCHESTRATOR.md` §9), ตารางตรวจข้อบังคับของโจทย์ (`PRODUCT.md` §0.3), เหตุผลที่ปรับโครงสร้างข้อมูลจากตัวอย่างในโจทย์ (`PRODUCT.md` §6.6) และคำถามเรื่อง CSV ปี พ.ศ./No-show/เช็คอินก่อนวัน

## 3. ข้อผิดพลาดของเอกสาร ROADMAP AND DB DESIGN รุ่นแรก (ที่แก้ตอนรวมเข้า repo)

| ปัญหา | การแก้ |
|---|---|
| ใช้ SQLite, ตาราง `bookings`, เงินเป็น `INTEGER`, สถานะตัวพิมพ์เล็ก ซึ่งขัดกับ ADR-001/002/004 | เขียนใหม่เป็น PostgreSQL, `reservations`, `NUMERIC`, Enum ตัวพิมพ์ใหญ่ |
| ใส่ `max_guests` = 2/3/4 ทั้งที่โจทย์ไม่ได้ระบุและ `PRODUCT.md`/Orchestrator ห้ามกำหนดเอง | ตัดออก |
| เสนอรายงานรายเดือนเข้า MVP ขัดกับ `PRODUCT.md` ที่กำหนด Phase 2 | ปรับเป็น Stretch ที่ต้องขออนุมัติ |
| ใช้ `nights` เป็นคอลัมน์ ขัดกับสมมติฐานไม่เก็บซ้ำ | ตัดออก คำนวณจากวันที่ |
| ใช้ trigger กันจองซ้อน | เปลี่ยนเป็น Exclusion Constraint ตาม ADR-002 |

## 4. การตรวจสอบที่ทำและไม่ได้ทำ

| รายการ | สถานะ |
|---|---|
| DDL (PostgreSQL 16.15) รันสำเร็จ และ Seed ได้ 30 ห้อง เลข 101–302 | ทำแล้ว (ด้วย `psql`) |
| เคสชน/ไม่ชน 15 เคสใน `PRODUCT.md` §6.8 | ทำแล้ว ผลตรงที่คาดทุกเคส (ระดับ SQL) |
| จองห้องเดียวกันช่วงทับกันพร้อมกัน 2 session | ทำแล้ว ได้ 1 สำเร็จ อีก 1 ถูกปฏิเสธด้วย `exclusion_violation` |
| Query ห้องว่าง, แขกวันนี้, รายงานรายเดือน (รวมการจองข้ามเดือน), Check-out แบบ Transaction | ทำแล้ว ตัวเลขรายงานตรงกับที่คำนวณมือ |
| `samples/reservations-template.csv` ให้ 4 VALID / 5 INVALID ตามกติกาใน Contract | ตรวจด้วยสคริปต์จำลองกติกา ยังไม่ใช่ importer จริง (ยังไม่มีโค้ด) |
| การทำงานผ่าน Prisma / Express / React และการจับ SQLSTATE `23P01` | **ยังไม่ได้ตรวจ** ไม่มีโค้ดใน zip |
| `README.md` | **ยังไม่มี** ตามกติกาเดิม Lead เขียนหลังรันคำสั่งจริง |

## 5. สิ่งที่ตั้งใจไม่แก้

- `PRODUCT_REFERENCE.md` และ `MINI_PMS_SKILL.md` เป็นสำเนาเหมือนเดิมของ `PRODUCT.md` และ `.agents/skills/mini-pms-team/SKILL.md` (ก่อนแก้) เก็บไว้ไม่แตะ แต่ `PRODUCT_REFERENCE.md` **ไม่ตรงกับ `PRODUCT.md` ใหม่แล้ว** ควรลบหรือถือเป็น baseline เดิมเท่านั้น ต่อมาในวันที่ 2026-12-05 สำเนาทั้งสอง พร้อม `AGENT_KIT_README.md` และ `SUBAGENT_TASKS.md` ถูกลบออกเพราะซ้ำซ้อน (เวอร์ชันที่ใช้จริงคือ `PRODUCT.md` และ `.agents/skills/mini-pms-team/SKILL.md`)
- ADR-001 ถึง ADR-007 ไม่แก้เนื้อหา
- ไม่เปลี่ยนเทคโนโลยีหลัก (React + Vite + Express + Prisma + PostgreSQL)

## 6. สิ่งที่ต้องให้ผู้ใช้ตัดสิน

1. ADR-010: แขกเช็คเอาท์ก่อนกำหนดจะจัดการอย่างไร (ตัวเลือก A/B/C)
2. ยืนยัน API Contract r2 และการเปลี่ยนแปลง ADR-008–011 ก่อน Freeze
3. ต้องการให้ Stretch report อยู่ใน MVP หรือไม่ (ตอนนี้ไม่อยู่)
4. ลบ `PRODUCT_REFERENCE.md` หรือไม่
