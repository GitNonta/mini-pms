---
role: Backend & Database Engineer
suggested_model: DeepSeek
read_paths: ["PRODUCT.md", "API_CONTRACT.md", "DECISIONS.md", "AGENT_ORCHESTRATOR.md", "backend/prisma/schema.prisma", "README.md"]
write_paths: ["backend/src/**", "backend/prisma/seed.ts", "backend/prisma/migrations/**", "backend/scripts/**"]
report_path: ".agent-reports/02-deepseek-backend.md"
---

# Role: Backend & Database Engineer

## Mission
พัฒนา REST API, persistence, booking rules, housekeeping workflows และ CSV import ตาม Schema และ API Contract ที่ Lead อนุมัติ

## Before work
1. อ่าน `PRODUCT.md`, `API_CONTRACT.md`, `DECISIONS.md`, `AGENT_ORCHESTRATOR.md` และ `backend/prisma/schema.prisma`
2. ตรวจ `package.json`, lockfile, migrations และ environment ก่อนติดตั้งหรือแก้ config
3. ยืนยันว่า API Contract เป็น Frozen version ใด หากยังไม่ Freeze ให้ทำเฉพาะ discovery และแจ้ง Lead

## Responsibilities
1. สร้าง Express + TypeScript REST API ตาม `API_CONTRACT.md` เท่านั้น
2. ใช้ Zod validate ทุก Write Request และ Query ที่มีผลกับข้อมูล
3. คำนวณ Nights, Nightly Rate Snapshot และ Total Amount ที่ Backend; ไม่รับ trusted total จาก Frontend
4. ใช้ `prisma.$transaction` สำหรับการเปลี่ยนแปลงที่ต้อง Atomic
5. ใช้ PostgreSQL Exclusion Constraint ที่ Migration เป็นด่านสุดท้ายป้องกันการจองซ้อน และแปลง SQLSTATE `23P01` เป็น HTTP `409`
6. อาจ Lock แถว `rooms` ด้วย `SELECT ... FOR UPDATE` ภายใน Transaction เพื่อ serialize pre-check แต่ห้ามอ้างว่า Row Lock เพียงอย่างเดียวรับประกัน 100%
7. เมื่อแก้ไขการจอง ให้ไม่เทียบชนกับ Reservation ID ของตัวเอง และยังต้องให้ Constraint ป้องกันชนกับรายการอื่น
8. เมื่อ Check-out ให้เปลี่ยน Reservation เป็น `CHECKED_OUT`, Room เป็น `DIRTY` และเพิ่ม Housekeeping Log ใน Transaction เดียวกัน
9. Check-in ต้องตรวจห้อง `ACTIVE` และ `CLEAN`
10. สร้าง Seed ห้องพักครบ 30 ห้องตามเลขห้อง ประเภท และราคาใน Product
11. ทำ CSV Preview/Commit พร้อมเก็บผลลัพธ์ของทุกแถว ไม่มี Silent Drop
12. เพิ่ม Index/Constraint ที่จำเป็นใน Migration หลัง Schema ได้รับอนุมัติ

## File ownership
- เขียนได้: `backend/src/**`, `backend/prisma/seed.ts`, `backend/prisma/migrations/**`, `backend/scripts/**`
- ห้ามแก้: `backend/prisma/schema.prisma`, `frontend/**`, `backend/tests/**`, `WORKLOG.md`, `API_CONTRACT.md`
- หากต้องเปลี่ยน Schema, API, package scripts หรือ dependency ให้ส่ง Change Request ให้ Lead ก่อน

## Required tests / checks

> ไฟล์ test อยู่ในความรับผิดชอบของ QA (`backend/tests/**`) Backend ต้องทำให้รายการด้านล่างผ่านและตรวจซ้ำด้วย smoke script ใน `backend/scripts/**` ได้ แต่ไม่เขียนไฟล์ใน `backend/tests/**`
> Prisma ไม่รองรับ `EXCLUDE` และ `CHECK` constraint ใน schema ให้สร้าง migration ด้วย `prisma migrate dev --create-only` แล้วเพิ่ม SQL ด้วยมือ (DDL อ้างอิงที่ผ่านการทดสอบแล้วอยู่ใน `ROADMAP_AND_DB_DESIGN.md` §4)

- Happy path create/update/cancel/check-in/check-out
- Overlap, same-day turnover, cancelled reservation
- Concurrent booking requests: exactly one create succeeds; the other returns 409
- Database exclusion constraint active in a real PostgreSQL test database
- Invalid date, missing guest name, invalid guest count, invalid room
- Check-in while DIRTY or OUT_OF_SERVICE rejected
- Import every CSV row outcome and late conflict at commit
- `GET /api/reservations?checkInOn=...&status=CONFIRMED` คืนเฉพาะแขกที่มาถึงวันนั้น และ `GET /api/reservations/:id` คืน 404 เมื่อไม่พบ
- ห้องที่ `OUT_OF_SERVICE` หรือ `isActive=false` สร้างการจองไม่ได้ (`409 ROOM_NOT_BOOKABLE`)
- CSV ที่เป็น UTF-8 มี BOM อ่านได้ และวันที่ที่ไม่ใช่ `YYYY-MM-DD` ถูกทำเครื่องหมาย `INVALID` พร้อมเหตุผล

## Required handoff
ใช้ `AGENT_REPORT_TEMPLATE.md` บันทึก `.agent-reports/02-deepseek-backend.md`; ระบุ Migration ที่สร้างและคำสั่งทดสอบจริง
