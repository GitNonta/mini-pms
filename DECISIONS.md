# Mini PMS — Architecture Decision Log

บันทึกการตัดสินใจที่มีผลต่อหลาย Agent ทุกการเปลี่ยนแปลงสำคัญต้องเพิ่มรายการใหม่ ห้ามแก้ประวัติเก่าแบบเงียบ ๆ

## ADR-024 — Direct booking P3.2 first slice: guest hold on the existing admin API, pay at property

- **Status:** Accepted for a local prototype (Lead scope decision, 2026-12-04); public launch still blocked by ADR-023 gates G1–G3, G4 (policy), G5 (payments) and G6 (PDPA)
- **Context:** `DIRECT_BOOKING_SPEC.md` §8 วาง P3.2 = hold + ฟอร์มแขก + ยืนยันแบบ pay-at-property + อีเมลยืนยัน แต่ G1 (auth), G2 (public surface แยก), G3 (abuse protection), G4 (นโยบายมัดจำ/ยกเลิก), G5 (ผู้ให้บริการเงิน) และ G6 (PDPA) ยังไม่มีคำตอบ จึงยังเปิด public endpoint ไม่ได้ อย่างไรก็ตามสเปก §12 ระบุว่าการเตรียม migration `source=DIRECT` ทำได้ทันที และกลไก hold 15 นาที (ADR-020) มีอยู่แล้วในสัญญา §4.7
- **Decision:**
  - ทำ P3.2 เฉพาะส่วนที่ไม่ต้องมี public surface: หน้า `/book` เพิ่มฟอร์มแขกและปุ่ม “ถือห้องไว้ 15 นาที” ซึ่งเรียก `POST /api/reservations` ตัวเดิม (§4.7) ด้วย `status=PENDING` + `source=DIRECT` — ไม่มี route ใหม่ ไม่มี `/public/*`
  - เพิ่ม `DIRECT` ใน `reservations_source_check` (migration `20261204160000_direct_source`) และให้ `source` เป็นฟิลด์เสริมของ create body ที่รับเฉพาะ `MANUAL`/`DIRECT`; `EXCEL_IMPORT` ยังตั้งได้ทาง import เท่านั้น
  - การชำระเงินรอบนี้เป็น **pay at property**: ไม่มีใบเสร็จ/ชำระออนไลน์ และ `PENDING` ยังชำระไม่ได้ตาม §4.14; เจ้าหน้าที่เปลี่ยน `PENDING → CONFIRMED` หลังรับเงินด้วย transition เดิม (§4.9)
  - **ไม่มีอีเมลยืนยัน** รอบนี้ เพราะยังไม่มีผู้ให้บริการอีเมลและยังไม่ผ่าน G6 — แขกเห็นรหัสการจองและเวลาหมด hold บนหน้าจอแทน
  - หน้านี้ต้องไม่ถูก deploy สู่สาธารณะก่อน G1–G3 ผ่าน (เหมือน `AGENTS.md`) และไม่เพิ่ม idempotency key/rate limit เพราะยังไม่มี public surface ให้ป้องกัน — ทั้งสองอย่างเป็นเงื่อนไขของ P3.2 เต็มรูปแบบ
- **Reason:** ได้ขั้นตอนจองจริง (ล็อกห้อง, กันจองซ้อนด้วย exclusion constraint เดิม, คืนห้องอัตโนมัติ, วัดผลด้วย `source`) โดยไม่สร้างพื้นผิวความปลอดภัยใหม่หรือรับเงินก่อนมีนโยบาย ตรงกับลำดับที่ปลอดภัยในสเปก §8
- **Impact:** `API_CONTRACT.md` (r7: enum + ฟิลด์ `source` ของ §4.7), migration ใหม่, `backend/src/validation.ts`, `backend/tests/pending-hold.test.ts`, `frontend/src/features/direct-booking/**`, `frontend/src/api/{types,mutations}.ts`; ไม่แตะ schema.prisma
- **Open questions (ต้องตอบก่อนเปิดใช้จริง):** G4 มัดจำ/ยกเลิก/คืนเงิน, G6 ระยะเวลาเก็บข้อมูลแขกและผู้รับผิดชอบ, จำนวน hold ต่อ IP/อีเมล, และใครเป็นผู้ยืนยัน hold เมื่อแขกไม่มาชำระ

## ADR-022 — Booking wizard (Stay → Guest → Payment) and deposits on `CONFIRMED`

- **Status:** Accepted (user-requested feature, 2026-12-04)
- **Context:** ผู้ใช้ขอให้ popup สร้างการจองเป็นตัวช่วย 3 หน้าตามภาพอ้างอิง: (1) เลือกวันเข้า/ออก + จำนวนผู้ใหญ่/เด็ก แล้วระบบแนะนำห้องที่ว่างให้เลือก (2) ฟอร์มข้อมูลผู้ใช้ (3) หน้าชำระเงิน. ปัญหาคือ `POST /api/payments` เดิม (ADR-021) รับเฉพาะการจองสถานะ `CHECKED_IN`/`CHECKED_OUT` ทำให้เก็บเงินตอนจองไม่ได้
- **Decision:**
  - หน้า Stay ใช้ endpoint เดิมทั้งหมด: `GET /api/rooms/available?checkIn&checkOut` (§4.5) เพื่อกรองห้องว่างตามช่วงวัน, ราคา/คืนจาก `basePrice` ของห้อง, ระบบจัดกลุ่มตามประเภทห้องฝั่ง client (ไม่มี endpoint ใหม่); จำนวนผู้ใหญ่/เด็กเป็นข้อมูล UI ที่รวมเป็น `guestCount` ตอนบันทึก (contract ไม่มีฟิลด์แยก adult/child — ไม่ invent field ใหม่)
  - หน้า Guest คือฟอร์มเดิม (`guestName`, `phone`, `email`, `notes`) ส่ง `POST /api/reservations` ตาม §4.7 ปกติ (สถานะ `CONFIRMED` ยกเว้นติ๊ก "รอยืนยันการจอง" → `PENDING` ตาม ADR-020)
  - หน้า Payment เรียก `POST /api/payments` (§4.14) ทันทีหลังสร้างการจองสำเร็จ — **ขยายกฎสถานะ: `CONFIRMED` ชำระได้** (เงินมัดจำ/ชำระตอนจอง) ขณะที่ `PENDING` ยังต้อง `409 INVALID_STATUS_TRANSITION` เหมือนเดิม (ต้องยืนยันก่อน); กฎ `CHECKED_IN`/`CHECKED_OUT` เดิมคงอยู่ → สถานะที่ชำระได้คือ `CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT`
  - ขั้นตอนชำระเงิน**ข้ามได้** ("เก็บเงินภายหลัง") — การสร้างการจองไม่เคยถูกบล็อกด้วยการชำระเงิน; ถ้าชำระไม่สำเร็จ (เช่น 409 จาก race) ให้ผู้ใช้ยืนยันตัวเลือกปิด wizard โดยการจองยังอยู่
  - ไม่เพิ่ม endpoint/field ใหม่ใดๆ; contract §4.14 แก้เฉพาะประโยคกฎสถานะ (r6)
- **Reason:** ตรงกับภาพอ้างอิงที่ผู้ใช้ให้ และทำให้เก็บเงินตอน check-in หน้าเคาน์เตอร์ได้จริงโดยไม่แตะ schema; การจำกัดการชำระไว้ที่ `CONFIRMED` ขึ้นไป ป้องกันการรับเงินสำหรับการจองที่ยังเป็นแค่ hold และยังคงความสอดคล้องกับรายงานบัญชี (`paidAmount`/`balance` ใน §4.14 due) ซึ่งนับยอดรับจากการจองที่ไม่ cancel อยู่แล้ว
- **Impact:** `API_CONTRACT.md` §4.14 (r6, แก้ 1 ประโยค), `backend/src/routes/payments.ts` (เงื่อนไขสถานะ), `backend/tests/accounting-payments.test.ts` (เคส CONFIRMED ชำระได้ / PENDING ยัง 409), frontend wizard ใหม่ใน `frontend/src/features/reservations/**` และ `frontend/src/components/CreateBooking.tsx`; ไม่มี migration/Prisma change


## ADR-023 — Direct Booking (Phase 3) must be a separate public surface on top of `PENDING` holds

- **Status:** Proposed (2026-12-04) — ต้อง Accepted ก่อน implement; รายละเอียดอยู่ใน `DIRECT_BOOKING_SPEC.md`
- **Context:** ฝ่ายการตลาดขอหน้าจองตรงบนเว็บโรงแรม (PRODUCT.md backlog ข้อ 8, P3) แต่ MVP ไม่มี Authentication และ `AGENTS.md` ห้ามเปิด API ที่ไม่มี auth สู่สาธารณะ ระบบปัจจุบันมีกลไกที่ใช้ต่อได้แล้ว: `PENDING` hold 15 นาทีที่ยกเลิกเอง (ADR-020, contract §4.7) และ PostgreSQL exclusion constraint กันจองซ้อน (ADR-002)
- **Decision:**
  - ห้ามใช้ `/api/*` เดิมกับแขกภายนอก ให้ทำ public surface แยก (ข้อเสนอชื่อ `/public/*`) ที่ตอบเฉพาะข้อมูลที่แขกต้องเห็น และต้องเปิดหลังผ่านเกต Authentication (G1) และการแยก deployment/ขอบเขตเครือข่าย (G2) เท่านั้น
  - การจองจากเว็บใช้ `PENDING` hold เดิมเป็นกลไกจองชั่วคราว ไม่สร้างระบบ hold ตัวที่สอง และไม่เพิ่มตารางห้องว่างสำรอง
  - ต้องมี idempotency key, rate limit, และรหัสอ้างอิงแบบสุ่ม (ไม่ใช้ `id` เรียงลำดับ) เพื่อกันการสร้างซ้ำและการเดาการจองคนอื่น
  - รอบแรกเสนอ “จองแล้วชำระที่โรงแรม” ก่อน; การรับเงินออนไลน์เป็นขั้นถัดไปเมื่อเลือกผู้ให้บริการได้ (ยังไม่ตัดสิน)
  - ต้องเพิ่มค่า `DIRECT` ใน CHECK ของ `reservations.source` (ปัจจุบัน `MANUAL`, `EXCEL_IMPORT`) เพื่อวัดผลการตลาด
- **Reason:** ใช้ของที่พิสูจน์แล้ว (hold + exclusion constraint) แทนการสร้างกลไกจองใหม่ และคงเส้นแบ่งความปลอดภัยเดิมไว้ ไม่ให้การตลาดกลายเป็นช่องเปิดข้อมูลทั้งโรงแรม
- **Impact:** ยังไม่มีการแก้โค้ดใน ADR นี้; เมื่อ Accepted ต้องแก้ `API_CONTRACT.md` (surface ใหม่), migration `reservations_source_check`, frontend route ฝั่งแขกแยกจาก Admin, และขั้นตอน deploy ที่จำกัดการเข้าถึง


## ADR-001 — Single API vocabulary

- **Status:** Accepted
- **Decision:** ใช้คำว่า `reservations` สำหรับ REST resource และ `reservations` สำหรับตารางฐานข้อมูล ไม่ใช้ `/api/bookings` สลับกัน
- **Reason:** ลดความสับสนระหว่าง Domain, API, Prisma และ Test
- **Impact:** Frontend, Backend, QA อ้างอิง `API_CONTRACT.md` v1

## ADR-002 — PostgreSQL is the final overbooking guard

- **Status:** Accepted
- **Decision:** ใช้ PostgreSQL Exclusion Constraint กับ `room_id` และ `daterange(check_in, check_out, '[)')` โดยยกเว้น `CANCELLED`
- **Reason:** API availability check อย่างเดียวไม่ป้องกัน concurrent requests ได้
- **Implementation:** Migration ต้องติดตั้ง `btree_gist`; map SQLSTATE `23P01` เป็น HTTP `409`
- **Note:** Transaction/row lock เป็นชั้นเสริม ไม่กล่าวอ้างว่าเป็นตัวรับประกันเพียงชั้นเดียว

## ADR-003 — Calendar date vs event timestamp

- **Status:** Accepted
- **Decision:** `checkIn`/`checkOut` ใช้ SQL `DATE` และ string `YYYY-MM-DD`; event timestamps ใช้ `TIMESTAMPTZ`
- **Reason:** Stay dates เป็นวันที่ปฏิทิน ไม่ใช่เวลา UTC

## ADR-004 — Money is serialized as decimal strings

- **Status:** Accepted
- **Decision:** Database ใช้ `NUMERIC`; API serialize เงินเป็น Decimal String เช่น `"1800.00"`
- **Reason:** หลีกเลี่ยงการพึ่งพา floating-point ในการคำนวณเงิน

## ADR-005 — Keep status domains separate

- **Status:** Accepted
- **Decision:** แยก Reservation Status, Housekeeping Status และ Operational Status ออกจากกัน
- **Reason:** ห้องอาจไม่มีการจองแต่ยังสกปรกหรือปิดซ่อมได้

## ADR-006 — Lead owns shared files and integration

- **Status:** Accepted
- **Decision:** Lead เป็นผู้แก้ `WORKLOG.md`, API Contract, Schema และเป็นผู้ Integrate; Worker เขียนรายงานเฉพาะไฟล์ตนเอง
- **Reason:** ป้องกันการเขียนไฟล์เดียวกันพร้อมกันและ Contract Drift

## ADR-007 — CSV import records every row outcome

- **Status:** Accepted
- **Decision:** Preview ก่อน Commit และเก็บผลรายแถว `IMPORTED` หรือ `FAILED` พร้อมเหตุผล
- **Reason:** ข้อมูล 400 รายการต้องตรวจสอบย้อนหลังได้ ไม่มีแถวหายเงียบ ๆ

## ADR-008 — API Contract r2 (pre-freeze gap fixes)

- **Status:** Accepted (applied during the user-requested document audit on 2026-12-03; Lead re-confirms at Step 1 before Schema/Contract freeze)
- **Decision:** แก้ `API_CONTRACT.md` เป็น revision `r2` โดยยังใช้ `v1` เพราะยังไม่ Freeze: เพิ่ม `GET /api/reservations/:id`, ตัวกรอง `checkInOn`/`checkOutOn`, `pageSize` สูงสุด 500, response shape ของ endpoint ที่ยังไม่ระบุ, และ error code `ROOM_NOT_BOOKABLE`, `RESERVATION_NOT_EDITABLE`, `IMPORT_BATCH_NOT_FOUND`
- **Reason:** (1) `PRODUCT.md` ระบุ "ดู" การจอง แต่ไม่มี endpoint ดูรายการเดียว (2) คำขอ "เช็คอินเร็ว" ต้องมีรายการแขกที่มาถึงวันนี้ ซึ่งตัวกรอง `from/to` แบบ overlap ให้ไม่ได้ (3) Room Matrix 30 วันอาจมีการจองเกิน 100 รายการต่อหน้า (4) Frontend ต้องมี shape และ error code ที่ชัดเจน ไม่ต้องเดา
- **Impact:** Backend, Frontend และ QA ใช้ r2 เป็น baseline เดียวกัน

## ADR-009 — Housekeeping ships with the Core flow

- **Status:** Accepted
- **Decision:** Housekeeping API และ Housekeeping Board (อย่างน้อยแบบรายการ DIRTY/CLEANING/CLEAN พร้อมปุ่มเปลี่ยนสถานะ) ต้องส่งมอบพร้อม Core Flow แม้ Backlog จัดเป็น P1
- **Reason:** กติกา Check-in ต้องการห้อง `CLEAN` และ Check-out ทำให้ห้องเป็น `DIRTY` หากไม่มีหน้าจอเปลี่ยนเป็น `CLEAN` พนักงานจะเช็คอินแขกคนถัดไปไม่ได้เลย ส่วนที่ตัดได้คือความสวยงามและ Polling แบบละเอียด ไม่ใช่ตัว workflow
- **Impact:** `PRODUCT.md` §2 ปรับให้ Housekeeping เป็นข้อบังคับของ MVP; ลำดับการทำงานยังทำหลัง Reservation Flow ได้

## ADR-010 — Early check-out policy (Proposed)

- **Status:** Proposed — รอผู้ใช้/โรงแรมตัดสิน
- **Problem:** แขกที่เช็คเอาท์ก่อนวันที่จองไว้ ยังคงถือครองห้องตามช่วงเดิมใน Exclusion Constraint (ยกเว้นเฉพาะ `CANCELLED`) และ MVP ห้ามแก้การจองที่ไม่ใช่ `CONFIRMED` ทำให้คืนที่เหลือขายไม่ได้
- **Options:** (A) ตอน Check-out ก่อนกำหนด ให้ server ตั้ง `checkOut` เป็นวันจริงและคำนวณยอดใหม่ (ต้องยืนยันนโยบายคืนเงิน/ไม่คืนเงินก่อน) (B) คงช่วงเดิมและยอดเดิม แล้วให้ผู้ดูแลจัดการกรณีพิเศษ (C) ยกเว้น `CHECKED_OUT` จาก constraint (ไม่แนะนำ เพราะลดความสามารถตรวจข้อมูลผิด)
- **MVP assumption until decided:** ใช้ (B) และบันทึกเป็นข้อจำกัดใน README/`PRODUCT.md`

## ADR-012 — Integer primary keys instead of BIGINT

- **Status:** Accepted (applied during database implementation, 2026-12-03)
- **Decision:** ตารางทั้งหมดใช้ `SERIAL`/`INTEGER` แทน `BIGSERIAL`/`BIGINT` ที่ระบุไว้ใน DDL ฉบับแรกของ `ROADMAP_AND_DB_DESIGN.md` §4.3 (แก้ DDL ในไฟล์นั้นให้ตรงแล้ว)
- **Reason:** `API_CONTRACT.md` กำหนด `id: number` และ JSON ไม่สามารถบรรจุ JS `BigInt` ได้ หากใช้ BIGINT ทุก layer ต้องแปลง id เองและเสี่ยงพังตอน `JSON.stringify` โรงแรม 30 ห้องไม่มีทางใช้ id เกิน 2^31
- **Impact:** Schema, migration, seed และ Prisma client ใช้ `Int`; ไม่กระทบ route, field หรือ payload ใด ๆ

## ADR-011 — Scaffolding ownership and Git workflow

- **Status:** Accepted
- **Decision:** Lead เป็นเจ้าของไฟล์โครงโปรเจกต์และ config (`package.json`, lockfile, `tsconfig*`, `vite.config.*`, `docker-compose.yml`, `.env.example`, `.gitignore`) และเป็นผู้เพิ่ม Dependency ตาม Change Request; ใช้ Git commit ทีละขั้นตาม `ROADMAP_AND_DB_DESIGN.md` §3 (Conventional Commits)
- **Reason:** ก่อนหน้านี้ไม่มี Agent ใดมีสิทธิ์เขียนไฟล์เหล่านี้ ทำให้ไม่มีใครสร้างโครงโปรเจกต์ได้ และโจทย์กำหนดให้ commit ทีละขั้น
- **Impact:** แก้ `AGENT_ORCHESTRATOR.md` §5, §6, §11 และ `01-gemini-architect.md`

## ADR-013 — Backend runtime dependencies and npm scripts

- **Status:** Accepted (อนุมัติระหว่าง review Step 2, 2026-12-03 — dependency ถูกใช้ในโค้ดที่ merge แล้ว)
- **Context:** `AGENT_ORCHESTRATOR.md` §3 กำหนด Express + Zod อยู่แล้ว แต่ไม่ได้ระบุ library สำหรับ `multipart/form-data` และ role file ห้าม Backend เพิ่ม dependency เองโดยไม่ผ่าน Lead
- **Decision:** Backend ใช้ `express` 5.3, `zod` 4.6, `multer` 2.5 พร้อม `@types/express` และ `@types/multer`; เพิ่ม script `dev` (`tsx watch src/server.ts`), `build` (`tsc`), `start` (`node dist/src/server.js`) และ `api:smoke` (`tsx scripts/api-smoke.ts`) ใน `backend/package.json`
- **Reason:** multer ต่อกับ Express สำหรับ multipart upload ได้ตรงตามสัญญา CSV import โดยไม่ต้องเขียน parser เอง; `tsx` รัน TypeScript ตรง ๆ ไม่ต้องเพิ่ม bundler; ไม่มี dependency อื่นถูกเพิ่ม และไม่ได้เปลี่ยน ORM หรือ test runner
- **Impact:** `backend/package.json`, `backend/package-lock.json`; Vitest ยังไม่ถูกติดตั้งเพราะเป็นงานของ Step 3B (QA)

## ADR-014 — Generic `NOT_FOUND` for cases the contract has no code for

- **Status:** Accepted (2026-12-03)
- **Decision:** route ที่ไม่ตรงกับ endpoint ใด และ `PATCH /api/room-types/:id` ที่ id ไม่มีจริง ตอบ `404` ด้วย code `NOT_FOUND`; กรณีที่ contract กำหนด code เฉพาะไว้แล้วยังใช้ code เดิม (`ROOM_NOT_FOUND`, `RESERVATION_NOT_FOUND`, `IMPORT_BATCH_NOT_FOUND`)
- **Reason:** contract ไม่มี code สำหรับสองกรณีนี้ การเพิ่ม code ใหม่จะขยาย surface ของสัญญาโดยไม่จำเป็น; `NOT_FOUND` ไม่ทับ code เฉพาะใด จึงยังแยกได้ว่า "ไม่มี route/room type นี้" ต่างจาก "ไม่มีห้อง/การจองนี้"
- **Impact:** ใช้ error envelope เดิม (`{ error: { code, message, details? }, requestId }`); ไม่แก้ `API_CONTRACT.md`

## ADR-015 — CSV `guestCount` is optional and defaults to 1

- **Status:** Accepted (2026-12-03)
- **Decision:** คอลัมน์ `guestCount` ใน CSV ไม่บังคับ; แถวที่ไม่มีคอลัมน์นี้หรือค่าว่างใช้ `1`; ค่าที่ไม่ใช่จำนวนเต็มบวก (เช่น `0`, `abc`) ยังเป็น `VALIDATION_ERROR` รายแถว และ preview/commit ใช้กติกาเดียวกัน
- **Reason:** contract ระบุว่าคอลัมน์นี้ optional แต่ไม่กำหนด default ขณะที่ `reservations.guest_count` เป็น `NOT NULL` และไม่มี default ใน schema จึงต้องมีค่าที่ backend เลือกให้; `1` ไม่ทำให้ยอดแขกเกินจริงและไม่ต้องทิ้งแถวที่ข้อมูลอื่นถูกต้อง
- **Impact:** `backend/src/routes/imports.ts` ทั้ง preview และ commit; ไม่กระทบ `POST /api/reservations` ซึ่งยังบังคับ `guestCount` ตาม §4.6

## ADR-016 — Unknown `roomTypeId` on room create/update returns 400

- **Status:** Accepted (2026-12-03)
- **Decision:** `POST /api/rooms` และ `PATCH /api/rooms/:id` ที่ `roomTypeId` ไม่มีจริง ตอบ `400 VALIDATION_ERROR` พร้อม `details.roomTypeId` ไม่ใช่ `404`
- **Reason:** contract ไม่มี code สำหรับ room type ที่ไม่มีจริง; ปัญหาอยู่ที่ค่าที่ client ส่งมาใน body ไม่ใช่ path resource ที่ถูกเรียก; ถ้าใช้ `404` จะซ้ำกับ `ROOM_NOT_FOUND` ซึ่งหมายถึงห้องใน path
- **Impact:** client แก้ payload จาก `details.roomTypeId`; ไม่มี error code ใหม่

## ADR-017 — `reservationCode` format

- **Status:** Accepted (2026-12-03)
- **Decision:** `reservationCode` มีรูปแบบ `RSV-<YYYYMMDD ของ checkIn>-<hex 5 ตัว>` (ตัวอักษร `0-9A-F` จาก `randomUUID()` ที่ตัดขีดแล้วตัด 5 ตัวแรก) รวม 18 ตัวอักษร; uniqueness บังคับด้วย unique index `reservations_reservation_code_key`
- **Reason:** counter ต่อวันต้องมี retry loop ซึ่งทำงานใน transaction ที่กำลังจะ abort ไม่ได้; ค่าสุ่มไม่ต้องอ่านค่าก่อนหน้าและไม่ต้องล็อกแถว; contract ระบุว่า code เป็น opaque และ client ห้าม parse
- **Known limitation:** ไม่มี retry เมื่อชนกัน — space ต่อวันคือ 16^5 = 1,048,576 ค่า หากชนจริง insert ล้มเหลวด้วย Prisma `P2002` ซึ่งยังไม่ถูก map จึงตอบ `500 INTERNAL_ERROR` ไม่ใช่ `409`; ความเสี่ยงต่ำมากที่ 30 ห้องและยอมรับใน MVP
- **Impact:** `backend/src/reservations.ts`; ตัวอย่าง `RSV-20261224-001` ใน `API_CONTRACT.md` §3 เป็นเพียงตัวอย่าง ไม่ใช่รูปแบบบังคับ

## ADR-018 — CSV upload limits and per-row error de-duplication

- **Status:** Accepted (2026-12-03)
- **Decision:** รับเฉพาะไฟล์นามสกุล `.csv` (ไม่สนตัวพิมพ์) มิฉะนั้นตอบ `415 UNSUPPORTED_FILE_TYPE`; จำกัดขนาด 2 MB ต่อไฟล์ มิฉะนั้น `413 FILE_TOO_LARGE`; `errors[]` รายแถวถูก de-dup ให้ code ที่ซ้ำเหลือค่าเดียว
- **Reason:** ไฟล์ตามโจทย์ประมาณ 400 แถวคาดว่าต่ำกว่า 100 KB มาก ขีดจำกัด 2 MB จึงไม่ตัดการใช้งานจริง แต่กัน memory และการอัปโหลดผิดชนิด; de-dup ทำให้ผู้ใช้เห็นสาเหตุจริงโดยไม่เห็น code เดิมซ้ำหลายครั้ง (`message` ยังรวมข้อความของทุกสาเหตุ)
- **Impact:** `backend/src/routes/imports.ts` (multer config) และ `backend/src/api-error.ts` (mapping `MulterError`); ทุกแถวยังมีผลลัพธ์ตาม ADR-007

## ADR-019 — Monthly Occupancy & Revenue Report endpoint and dual mode

- **Status:** Accepted (user-requested feature, 2026-12-04)
- **Decision:** Add `GET /api/reports/monthly?month=YYYY-MM&mode=BOOKED|STAYED` (default `mode=BOOKED`) and Frontend `/reports` page with UTF-8 BOM CSV export.
- **Reason:** Solves the manager's 3-hour/month manual Excel reporting problem (`BRIEF.md` §1, `PRODUCT.md` Backlog #6 & §2.3 Stretch). Because `PRODUCT.md` §5.1 #7 noted Occupancy/Revenue definitions awaited manager confirmation, supporting both `BOOKED` (`CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT`) and `STAYED` (`CHECKED_IN`, `CHECKED_OUT`) answers both definitions without guessing. Cross-month stays pro-rate strictly by nights inside `[monthStart, nextMonthStart)` (`ROADMAP_AND_DB_DESIGN.md` §4.6), using `reservation.nightlyRate` snapshot and BigInt satang math serialized as decimal strings (ADR-004).
- **Impact:** Additive endpoint `GET /api/reports/monthly` in `API_CONTRACT.md` §4.13 (`v1` revision `r3`); no breaking changes to existing endpoints or Prisma schema.

## ADR-020 — 15-minute unconfirmed hold (`PENDING`)

- **Status:** Accepted (user-requested feature, 2026-12-04)
- **Decision:** `POST /api/reservations` รับ `status: "PENDING"` ได้; เซิร์ฟเวอร์ตั้ง `hold_expires_at = now + 15 นาที` และถือว่าห้องถูกจองระหว่างที่ยังไม่ยืนยัน. การยืนยัน (`PENDING → CONFIRMED`) ล้าง `hold_expires_at`; ถ้าไม่ยืนยัน ระบบเปลี่ยนเป็น `CANCELLED` เองและคืนห้อง
- **Reason:** ผู้ใช้ต้องการให้ปฏิทินมีสถานะ “รอยืนยัน” 15 นาทีสำหรับการจองที่ยังไม่ยืนยัน (เช่น รอโอนเงิน/ยืนยันทางโทรศัพท์) แล้วรายการหายไปเองถ้าไม่ยืนยัน
- **How expiry works:** `EXCLUDE` constraint ของ PostgreSQL อ้าง `now()` ไม่ได้ (ไม่ IMMUTABLE) จึงไม่ทำ partial index ตามเวลา; ใช้ sweeper `UPDATE reservations SET status='CANCELLED', hold_expires_at=NULL WHERE status='PENDING' AND hold_expires_at <= now()` ผ่าน middleware ของ `/api` ก่อนทุกคำขอ ทำให้ทุก response เห็นข้อมูลจริงโดยไม่ต้องมี background job; ฝั่งปฏิทิน poll ทุก 15 วินาที
- **Choices made:** ค่าเริ่มต้นของ API ยังเป็น `CONFIRMED` (ไม่ทำ breaking change ให้ CSV import และเทสต์เดิม); UI สร้างเป็นการถือห้องเสมอ. `PENDING` นับเป็น inventory ที่ถูกจองในรายงาน (ตัดเฉพาะ `CANCELLED`) และแก้ไขรายละเอียดได้ก่อนยืนยัน. CSV import ไม่รับ `PENDING` (`importableStatuses`)
- **Impact:** `backend/prisma/schema.prisma` + migration `20261204103000_pending_hold` (`hold_expires_at`, CHECK สถานะใหม่, CHECK ว่า PENDING ต้องมี deadline), `backend/src/reservations.ts`, `backend/src/app.ts`, `backend/src/validation.ts`, `backend/src/routes/imports.ts`, `API_CONTRACT.md` §2/§3/§4.7/§4.8/§4.9 (r4), frontend `ReservationDialog.tsx`, `RoomMatrix.tsx`, `MatrixPage.tsx`, `api/types.ts`, `api/queries.ts`, `api/mutations.ts`, `lib/labels.ts`; เทสต์ใหม่ `backend/tests/pending-hold.test.ts`

## ADR-021 — Payments & Accounting (tables `payments` + `receipt_counters`, receipt numbers from a per-UTC-day counter)

- **Status:** Accepted (2026-12-04)
- **Context:** ผู้ใช้ขอเวิร์กโฟลว์ฝ่ายบัญชีตาม mock อ้างอิง: บันทึกการชำระเงินและออกใบเสร็จ (PRODUCT.md story 7) สัญญาเพิ่ม §4.14 (revision r5) ส่วนอื่นของ MVP (§4.1–4.13) ไม่เปลี่ยน (หมายเหตุ: ร่างแรกของเอกสารนี้ใช้หมายเลข ADR-020/r4 ก่อนจะชนกับงาน hold ที่ลง main ก่อน จึงเลื่อนเป็น ADR-021/r5 เพื่อเลี่ยงหมายเลขซ้ำ)
- **Decision:**
  - ตารางใหม่: `payments` (แถวการชำระเงิน) และ `receipt_counters` (หนึ่งแถวต่อวัน UTC, PK `day VARCHAR(10)`, counter แบบ monotonic) migration เขียนมือ (`20261204130000_payments`) เพราะ CHECK constraints (`amount > 0`, `method IN (...)`, `counter >= 0`) ไม่สามารถแสดงใน `schema.prisma` ได้ — ตาม convention ของ init migration
  - เงินคงเป็น `NUMERIC(12,2)` เปิดออกเป็น decimal string (ADR-004) การคำนวณทั้งหมดเป็น integer satang ใน application layer
  - เลขใบเสร็จ `RCP-<YYYYMMDD ของ paid_at (UTC)>-<counter 4 หลักต่อวัน>` ถูกจัดสรรใน transaction เดียวกับการ stamp ใบเสร็จ: lock แถว payment (`SELECT … FOR UPDATE`), `INSERT … ON CONFLICT (day) DO UPDATE … RETURNING counter` บน `receipt_counters`, แล้วอัปเดต payment unique index ของ `receipt_no` เป็นเกราะสุดท้าย ถ้าชนจะ map เป็น `409 RECEIPT_NUMBER_CONFLICT` endpoint เป็น idempotent: `PATCH …/receipt` ครั้งที่สองคืน payment เดิมไม่เปลี่ยนแปลง
  - รหัสการชำระ `PAY-<YYYYMMDD>-<hex 5 ตัว>` ตาม pattern opaque suffix ของ ADR-017 (ไม่ใช้ counter ร่วมกัน)
  - Read side (`/api/accounting/summary`, `/api/accounting/due`) เป็น derived query จาก `payments` + `reservations` ไม่มี materialized view และไม่ denormalize ยอดคงเหลือ "Uncollected" = Σ totalAmount ของ reservation ที่ไม่ cancel และทับช่วงเวลา − ยอดรับแล้ว ปัดขึ้นที่ 0; "occupancy" ใช้นิยาม stay-overlap เดียวกับ §4.13 เพื่อให้ทุกรายงานตรงกัน
  - KPI ฝั่ง frontend (จำนวนคืน/occupancy) คำนวณ client-side จาก `GET /api/reservations` (ตาม brief) ส่วน `/api/accounting/summary` คำนวณ server-side สำหรับกราฟ ทั้งคู่ใช้ semantics เดียวกัน ยอมรับได้ใน MVP เพราะใช้ aggregation ของ reservation ซ้ำได้
- **Alternatives considered:**
  - Postgres sequence ใช้ร่วมทุกวันสำหรับเลขใบเสร็จ — ปฏิเสธ: รั่วปริมาณงานรวมทั้งระบบ และไม่ตรง format `RCP-<day>-<n>` ที่บัญชีคาดหวัง
  - เก็บยอดคงเหลือไว้ที่ reservation — ปฏิเสธ: derived state เสี่ยงเพี้ยน balance ต้องคำนวณจาก payments เสมอ
  - ให้ client ส่งเลขใบเสร็จเอง — ปฏิเสธเพื่อ auditability เซิร์ฟเวอร์ต้องเป็นเจ้าของการออกเลข
- **Consequences:** เลขใบเสร็จ unique ต่อวัน UTC เพิ่มขึ้นเคร่งครัด อาจมีช่องว่าง (gap) ถ้า transaction rollback หลังกิน counter (ยอมรับ: gap ไม่มีผลกับใบเสร็จ) การออกใบเสร็จพร้อมกันของ payment ต่างรายการในวันเดียวกันจะ serialize สั้น ๆ ที่แถว counter — ยอมรับได้ในปริมาณ MVP flow เติมเงินคืน/ยกเลิกใบเสร็จในอนาคตต้องเพิ่มคอลัมน์/สถานะใหม่ที่ `payments` (additive migration)

## ADR-027 — Future-ready OTA channel adapter (Agoda & Booking.com)

- **Status:** Accepted (2026-12-05)
- **Context:** The hotel owner wants Mini PMS ready to connect with Agoda and Booking.com without storing third-party secrets in the database or duplicating inventory-locking logic. Full live OTA partner API certification requires partner credentials that may not be provisioned yet, while iCal calendar sync can be used in Agoda/Booking.com Extranets immediately.
- **Decision:**
  - **Environment-only credentials (never in DB or API responses):** All OTA secrets live strictly in server environment variables (`AGODA_API_KEY`, `AGODA_WEBHOOK_SECRET`, `BOOKING_COM_API_KEY`, `BOOKING_COM_WEBHOOK_SECRET`). They are never persisted in PostgreSQL, never accepted in `PATCH /api/ota/channels/:code`, and never returned in API responses or `ota_sync_logs`. Channel status endpoints expose only boolean readiness flags (`apiKeyConfigured`, `webhookSecretConfigured`) and derived mode (`LIVE_READY` vs `SANDBOX_SIMULATION`).
  - **Clean `OtaChannelAdapter` abstraction:** Isolate channel-specific transport, payload formatting, and signature verification behind an `OtaChannelAdapter` interface with concrete adapters for `AGODA` and `BOOKING_COM`. When an API key is absent, outbound sync runs in `SIMULATED` mode and records audit entries in `ota_sync_logs`; when configured, the same flow switches to `LIVE` mode without schema or route changes.
  - **Room-type mapping table (`ota_room_mappings`):** Map internal `room_types` (`roomTypeId`) to each OTA's `externalRoomTypeId` and optional `externalRatePlanId`, editable via `PATCH /api/ota/channels/:code`.
  - **Webhook idempotency via `(source, external_booking_id)` partial unique index:** Store `external_booking_id` (nullable) on `reservations` with a partial unique index on `(source, external_booking_id) WHERE external_booking_id IS NOT NULL`. Inbound `BOOKING_CREATED` webhooks verify HMAC-SHA256 `x-ota-signature` (`401 INVALID_WEBHOOK_SIGNATURE` when webhook secret is configured) and deduplicate retries cleanly (`200 { deduplicated: true, reservation }`).
  - **Shared PostgreSQL Exclusion Constraint (`23P01`) for cross-channel overbooking prevention:** OTA bookings write into the same `reservations` table and rely on the existing PostgreSQL `EXCLUDE` constraint rather than application-level locks. Any overlap with front-desk, direct, or other OTA bookings fails atomically with `409 RESERVATION_CONFLICT` and is recorded as `CONFLICT` in `ota_sync_logs`.
  - **Immediate RFC 5545 iCal (`.ics`) export:** Expose `GET /api/ota/ical/:roomId.ics` returning a standard `text/calendar` feed of non-cancelled reservations per room so the property can connect Agoda and Booking.com Extranet iCal sync right away before live API credentials are provisioned.
- **Impact:** Additive contract updates in `API_CONTRACT.md` §2 (`ReservationSource`), §3 (`Reservation.externalBookingId`), and §4.15 (`v1` revision `r9`). No breaking changes to existing front-desk, guest `/book`, or accounting endpoints.

## ADR-028 — Channel revenue attribution (`WALK_IN` source and `bySource` summaries)

- **Status:** Accepted (2026-12-05)
- **Context:** After adding direct guest bookings (`DIRECT`, ADR-024) and OTA channels (`AGODA`, `BOOKING_COM`, ADR-027), the hotel owner wants a single consistent view of revenue by booking channel across the Dashboard, Accounting, and Monthly Reports pages — distinguishing Hotel Web, Agoda, Booking.com, Counter/Phone, Walk-in, and Excel Import. Previously, walk-in guests were lumped together with phone/LINE/counter reservations under `MANUAL`, and neither `/api/reports/monthly` nor `/api/accounting/summary` returned a per-channel breakdown.
- **Decision:**
  - **Separate `WALK_IN` from `MANUAL`:** Extend `reservations.source` (`reservations_source_check` via hand-written migration `20261205140000_walk_in_source`) and `ReservationSource` with `"WALK_IN"`. `POST /api/reservations` accepts `"MANUAL"` (default), `"WALK_IN"`, or `"DIRECT"`. Front-desk staff can tag walk-in guests directly when creating a reservation without changing existing defaults.
  - **Add `bySource` to `GET /api/reports/monthly` (§4.13):** Return `bySource: Array<{ source, reservationCount, roomNightsSold, revenue, adr, revenueSharePct }>` using the same `BOOKED`/`STAYED` mode filter, cross-month night pro-rating, and integer-satang arithmetic (ADR-004) as `summary` and `byRoomType`.
  - **Add `bySource` to `GET /api/accounting/summary` (§4.14):** Return `bySource: Array<{ source, bookingCount, bookedTotal, paymentCount, collected, uncollected, sharePct }>` by joining payments to their reservation's `source` and pairing them with non-cancelled reservations overlapping `[from, to]`, using the same `uncollected = max(0, bookedTotal - collected)` rule as `totals`.
  - **One shared source taxonomy across all views:** Dashboard (`/dashboard`), Accounting (`/accounting`), and Monthly Reports (`/reports`) all consume the same six `ReservationSource` values (`DIRECT`, `AGODA`, `BOOKING_COM`, `MANUAL`, `WALK_IN`, `EXCEL_IMPORT`) so channel totals reconcile cleanly between operational, financial, and management views.
- **Impact:** Hand-written SQL migration `backend/prisma/migrations/20261205140000_walk_in_source/migration.sql` and additive contract updates in `API_CONTRACT.md` §2, §4.7, §4.13, and §4.14 (`v1` revision `r10`). No breaking changes to existing clients; `source` on `POST /api/reservations` still defaults to `"MANUAL"`.

