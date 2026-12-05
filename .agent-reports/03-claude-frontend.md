# Agent Handoff Report

- **Agent / Role:** Frontend UI/UX Engineer (Claude) — fe-14 หน้าแขก: ปุ่ม "จอง" แทน "ถือห้องไว้ 15 นาที" พร้อมข้อผูกพันชำระเงินภายใน 15 นาที
- **Task ID:** fe-14 (ADR-025, ตามคำขอผู้ใช้ 2026-12-05) — งานก่อนหน้า: fe-13 (ป็อปอัป wizard บน /book), fe-12 (PR #74)
- **Status:** `REVIEW` — รอ Lead รีวิว/merge PR
- **Branch:** `agent/frontend/fe-14-guest-book-pay-15min`
- **PR:** (ดู Git section ด้านล่าง)

## Scope completed (fe-14)

ตามคำขอผู้ใช้: "ถือห้องไว้ 15 นาที เปลี่ยนเป็นปุ่มจอง และบังคับเป็นชำระเงินภายใน 15 นาทีแทน ในหน้าผู้ใช้ (หน้าจองตรง /book)"

- **ปุ่มยื่นฟอร์มแขกในป็อปอัป wizard (โหมดแขกเท่านั้น)** เปลี่ยนจาก "ถือห้องไว้ 15 นาที" เป็น **"จอง"** (busy: "กำลังจอง…")
- **ข้อความบังคับชำระเงินภายใน 15 นาที** ทุกจุดที่แขกเห็น:
  - ในป็อปอัป (ขั้นผู้เข้าพัก): "กด 'จอง' เพื่อล็อกห้องนี้ให้คุณ แล้วชำระเงินภายใน 15 นาที มิฉะนั้นระบบจะยกเลิกการจองและคืนห้องโดยอัตโนมัติ"
  - แถบยืนยันหลังจองสำเร็จบน /book: หัวข้อ "จองสำเร็จ" + "กรุณาชำระเงินภายใน 15 นาที (ถึงเวลา HH:MM น.) มิฉะนั้นระบบจะยกเลิกการจองนี้และคืนห้องโดยอัตโนมัติ" (เวลาจาก `holdExpiresAt` จริงของ API)
  - แถบหมายเหตุท้ายหน้า /book
- **กลไกไม่เปลี่ยน** (ตาม API_CONTRACT §4.7 + ADR-020/024): ยังยื่น `POST /api/reservations` ด้วย `status=PENDING` + `source=DIRECT` — PENDING ที่ไม่ถูกยืนยันภายใน 15 นาทีถูกยกเลิกอัตโนมัติและคืนห้องโดย backend อยู่แล้ว ข้อความใหม่เป็นการสื่อสารข้อผูกพันต่อแขก ไม่มี endpoint/field/สถานะใหม่
- ไม่แตะ flow หน้าเคาน์เตอร์: ปุ่ม "ถือห้องไว้ 15 นาที" ใน `ReservationForm` (ติ๊ก "รอยืนยันการจอง") และ wizard 3 ขั้นของพนักงานคงเดิมทุกประการ

## Decision / contract alignment

- บันทึกเป็น **ADR-025 ใน `DECISIONS.md`** (ข้อความเปลี่ยนเฉพาะฝั่งแขก; supersede CTA wording ของ ADR-024 เฉพาะ guest surface) — ไม่แก้ `API_CONTRACT.md` เพราะ wire format ไม่เปลี่ยน

## Files changed

- `frontend/src/features/reservations/CreateReservationWizard.tsx` — ปุ่มโหมดแขก "จอง" + ข้อความข้อผูกพัน + คอมเมนต์/JSDoc
- `frontend/src/features/direct-booking/BookingSearchPage.tsx` — แถบยืนยัน "จองสำเร็จ / ชำระภายใน 15 นาที (ถึงเวลา …)" + หมายเหตุท้ายหน้า + คอมเมนต์
- `frontend/src/features/direct-booking/BookingSearchPage.test.tsx` — ปรับ 3 เคสตามปุ่ม/ข้อความใหม่, rename helper `openHoldPopup` → `openBookingPopup`, เปลี่ยนชื่อเคสให้ตรงพฤติกรรม
- `DECISIONS.md` — เพิ่ม ADR-025 (ที่เดียวนอก frontend/src ที่แตะ ตามกลไกอนุมัติของทีม)

## Tests run

- `npm test -- --run` (vitest, frontend/) → **22 files, 190/190 passed**
- `npx tsc -b` → 0 error
- `npx eslint src` → 0 problems
- `npx vite build` → สำเร็จ (560ms; chunk-size warning เดิม)

## Tests not run

- ยังไม่ได้ smoke test บนเบราว์เซอร์จริง (backend ไม่มีการเปลี่ยนแปลง — api-smoke ไม่จำเป็น)

## Risks / limitations

- ข้อผูกพัน "ชำระภายใน 15 นาที" เป็นข้อความสื่อสารต่อแขก — การบังคับจริงยังคือการยกเลิกอัตโนมัติของ backend (§4.7); ยังไม่มีการชำระเงินออนไลน์ (G5 ยังไม่ผ่านตาม ADR-023/024)
- หน้า /book ยังคงเป็น local prototype เท่านั้น — ห้าม expose สาธารณะก่อนเกต G1–G3 ผ่าน

## Sub-agents used

- (runtime นี้ไม่มีกลไก sub-agent แยก — ผู้เขียนรายงานทำงานเองตามข้อยกเว้นใน AGENTS.md §"If the runtime has no sub-agent mechanism")

## Git

- Branch: `agent/frontend/fe-14-guest-book-pay-15min` (จาก `agent/frontend/fe-13-guest-wizard-popup` ที่ Lead merge แล้ว)
- Commits: `8eb7f37` feat: guest booking page requires payment within 15 minutes after booking
- PR: https://github.com/GitNonta/mini-pms/pull/77 (base `main`, state OPEN — รอ Lead รีวิว/merge)


## ตรวจประเมินหน้าแม่บ้าน (2026-12-04, ตามคำขอผู้ใช้)

**สรุป: หน้าแม่บ้านครบตามสัญญาและพร้อมใช้งานแล้ว — ไม่มีงานค้างใน MVP scope**

สิ่งที่หน้ามีอยู่แล้ว (เทียบกับ API_CONTRACT 4.11, PRODUCT §2.2 ข้อ 5, ADR-009):
- สถิติ 4 การ์ด (ห้องทั้งหมด/พร้อมเข้าพัก/รอทำความสะอาด/ปิดปรับปรุง)
- ตารางงาน "ห้องที่ต้องทำความสะอาด" + กรองตามประเภทห้อง + คอลัมน์เวลาเปลี่ยนสถานะล่าสุด
- ปุ่ม transition ครบตามสัญญา: เริ่มทำความสะอาด (DIRTY→CLEANING) → ทำความสะอาดเสร็จ (CLEANING→CLEAN), หยุดทำ (CLEANING→DIRTY), ไม่อนุญาตข้ามขั้น
- แผนที่ห้องทุกห้อง (RoomMap) + legend 4 สถานะ + วงแหวนไฮไลต์ "แขกออกในช่วงที่เลือก"
- สลับมุมมอง: รายสัปดาห์ (เลื่อนสัปดาห์ได้) / วันนี้ / เฉพาะห้องรอทำความสะอาด
- Poll อัตโนมัติ 5 วินาที (ADR-020) — เปลี่ยนแปลงจากหน้าอื่น (เช็คเอาท์ → ห้อง DIRTY อัตโนมัติจาก backend) โผล่เองใน ≤5 วิ
- Error/พลาดระหว่าง poll แสดงข้อมูลเดิม + คำเตือน, โหลดแรกพลาดมีปุ่ม retry, 409 จากคนอื่นแก้ก่อนแสดงข้อความ API + โหลดใหม่
- Toast แจ้งสำเร็จ (aria-live), aria-label ครบทุกปุ่ม, เข้าถึงได้ด้วยคีย์บอร์ด

การเชื่อมโยงวงจรงาน (ปลายทางปิดสนิท): เช็คเอาท์ → backend ตั้งห้อง DIRTY + เขียน housekeepingLog → poll ดึงมาแสดง → แม่บ้านทำจน CLEAN → Check-in ผ่าน (backend บังคับห้อง CLEAN เท่านั้น — api-smoke ยืนยัน ROOM_NOT_READY บนห้อง DIRTY)

การทดสอบที่ผ่านแล้ว: HousekeepingPage.test.tsx 8 เคส (บอร์ด/แผนที่/transition 2 ทิศ/409/poll/error states) อยู่ในชุด 190/190 ที่รันบน main ล่าสุด + api-smoke 53 ข้อครับข้อ

**เหนือ scope MVP (ทำได้ถ้าผู้ใช้ต้องการ, ต้องขออนุมัติ contract จาก Lead ก่อน):** มอบหมายงานรายแม่บ้าน/assignee, รูปห้องก่อน-หลังทำ, ตัวจับเวลาทำความสะอาด, ฟิลด์ priority

## งานพักไว้หลัง (Backlog — ผู้ใช้ขอเก็บไว้ก่อน, 2026-12-04)

1. **ปลดล็อก Direct Booking (`/book`) ให้แขกใช้จริง (US8, Phase 3)** — หน้าเสร็จแล้วบน main แต่ MVP ไม่มี auth, AGENTS.md ห้าม expose API สาธารณะ → ต้องมี external access layer ที่อนุมัติก่อน
2. **OTA Integration (Phase 3)** — เชื่อม Agoda/Booking.com ยังไม่เริ่ม
3. **เก็บกวาดเอกสาร** — หัวไฟล์ `API_CONTRACT.md` revision r5 vs Changelog r6 (ค้างจาก PR #45); ใบเสร็จการจองใหม่ที่ชำระเต็มแสดงยอดคงเหลือ 0 (จำกัดเพราะยังไม่มี due row ของวันนั้นใน wizard)
4. **ฟีเจอร์แม่บ้านเหนือ MVP** — มอบหมายงานรายแม่บ้าน/assignee, รูปห้องก่อน-หลังทำ, ตัวจับเวลาทำความสะอาด, ฟิลด์ priority (ต้องเพิ่ม field/contract ใหม่ ผ่าน Lead ก่อน)

ทุกข้อ **ไม่ได้ถูกสัญญาใน MVP scope ที่เหลืออยู่** — P0–P2 ครบแล้วบน main; สถานะผู้ใช้: "เก็บไว้เป็นงานหลัง"

## Task ID
fe-12: คลิกช่องว่างในตารางห้องเพื่อเริ่มสร้างการจอง — เติมห้อง + วันที่ให้อัตโนมัติ

## Scope completed (fe-12)
- ช่องว่างทุกช่องในตารางห้องกลายเป็นปุ่ม (ไอคอน + ตอน hover, มี aria-label ไทยระบุห้อง/วันที่): คลิกแล้วเปิด wizard "สร้างการจอง" โดยเติมวันเช็คอิน = วันของช่อง, เช็คเอาท์ = คืนถัดไป, และห้องของช่องนั้นถูกเลือกไว้ก่อน (การ์ดประเภทห้องไฮไลต์) ให้ต่อที่กรอกข้อมูลแขกได้เลย
- ระหว่างลากแถบการจองเพื่อย้ายห้อง (fe-11) ปุ่มคลิกสร้างจะปิดอัตโนมัติ ช่องกลับไปเป็น drop target ทันที — สองพฤติกรรมไม่ชนกัน
- ปิด wizard ที่เปิดจากช่องว่างโดยยังไม่ได้กรอกอะไรเอง → ปิดเงียบ ๆ ไม่เด้งถาม "จะทิ้งข้อมูลหรือไม่" (ข้อมูล seed ไม่ใช่ข้อมูลผู้ใช้)
- `CreateBooking.tsx`: useCreateBooking(seed?) — context เดิมรองรับค่าเติมเริ่มต้น ปุ่ม "สร้างการจอง" บน header/ไซด์บาร์ยังทำงานเหมือนเดิม (ไม่มี seed)
- `CreateReservationWizard.tsx`: รับ seed prop → init stay state; tryClose แยกกรณี seeded-empty
- `RoomMatrix.tsx`: FreeCell เป็นปุ่มคลิกได้ (onCreate) + คง drop target ของ fe-11 + สีคอลัมน์วันนี้
- `MatrixPage.tsx`: onCreateRequest → openCreate({ roomId, checkIn: day, checkOut: day+1 })

## Tests run (fe-12)
- `npx vitest run` → 22 files, 190/190 passed (เพิ่ม 2 เคส: คลิกช่องว่างเปิด wizard พร้อมห้อง+วันที่+การ์ดถูกเลือก, ปิด seeded wizard เงียบ ๆ; ปรับ assertion ช่องว่าง 1 เคสเป็น role=button)
- `npx tsc -b` → 0 error
- `npx eslint src` → 0 problems
- `npx vite build` → สำเร็จ (532ms)

## Tests not run
- ยังไม่ได้ smoke test บนเบราว์เซอร์จริง (แตะได้ทั้ง hover ไอคอน + กับ drag mode)
- backend ไม่มีการเปลี่ยนแปลง

## Files changed (fe-12)
- frontend/src/components/CreateBooking.tsx
- frontend/src/features/reservations/CreateReservationWizard.tsx
- frontend/src/features/reservations/CreateReservationWizard.test.tsx (แก้ host button ให้เรียก openCreate() แบบไม่ส่ง event)
- frontend/src/features/matrix/RoomMatrix.tsx
- frontend/src/features/matrix/MatrixPage.tsx
- frontend/src/features/matrix/MatrixPage.test.tsx
- frontend/src/components/AppLayout.tsx (แก้ onClick={() => openCreate()} ให้ตรง type หลัง context รับ seed)

## Git
- Branch: `agent/frontend/fe-12-click-empty-create-v2` — **ตัดจาก `agent/frontend/fe-11-move-room-drag` (PR #73)** ไม่ใช่ main เพราะต้องต่อจาก FreeCell ที่ fe-11 สร้างไว้ (stacked PR, merge fe-11 ก่อนแล้ว fe-12 จะไม่มี conflict)
- PR: **#74** — https://github.com/GitNonta/mini-pms/pull/74

## Risks / Blockers
- PR นี้ merge ต่อจาก PR #73 — ต้องรอ fe-11 เข้า main ก่อน (หรือ Lead merge พร้อมกันตามลำดับ)
- ไม่มี blocker

## Sub-agents used
- ไม่มี (run-time นี้ไม่มีกลไก sub-agent, ทำงานตรงตามข้อยกเว้นใน AGENTS.md ข้อ 7)

---

# รายงานงานก่อนหน้า (fe-11)

- **Agent / Role:** Frontend UI/UX Engineer (Claude) — fe-11 ย้ายห้องด้วยการลาก + booking wizard
- **Task ID:** fe-11 — งานก่อนหน้า: fe-wizard-booking (ADR-022 / contract r6)
- **Status:** `DONE` — PR #73 ถูก merge เข้า main แล้ว (2026-12-04)

## Task ID
fe-11: ย้ายห้องพักด้วยการลากแถบการจอง (drag-to-move) + แก้แถบ compact ไม่แสดงรายละเอียดครบ

## Scope completed (fe-11)
- ลากแถบการจอง (เฉพาะ CONFIRMED/PENDING ตามสัญญา 4.8) ไปวางบนช่องว่างของห้องอื่นใน RoomMatrix → เด้งป็อปอัป "ยืนยันการย้ายห้อง" → PATCH `/reservations/:id` ด้วย `{ roomId }` เท่านั้น
- `RoomMatrix.tsx`: BookedCell draggable, FreeCell เป็น drop target (ไฮไลต์ ring เมื่อ dragover, ปิดรับ drop บนห้องของตัวเอง), dragging state
- `MoveReservationDialog.tsx` (ใหม่): แสดงแขก/ช่วงพัก/ห้องเดิม→ใหม่/reprice เมื่อข้ามประเภทห้อง (nightlyRate ใหม่ × คืน), ข้อผิดพลาดไทยในกล่อง (409 conflict → "ห้อง X มีการจองในช่วงวันนี้อยู่แล้ว", ROOM_NOT_BOOKABLE → ห้องปิดซ่อม), กล่องค้างเปิดให้เลือกห้องใหม่
- `MatrixPage.tsx`: state move + mount MoveReservationDialog
- `mutations.ts`: useUpdateReservation รับ Partial payload (PATCH บางส่วนตามสัญญา)
- งานเสริมจาก feedback บัญชี: แถบ compact (มุมมอง 30 วัน, `p-0.5`) เดิมซ่อนบรรทัดสถานะ/จำนวนคืนเมื่อ span < 3 → แสดงครบทุกแถบแล้ว

## Tests run (fe-11)
- `npx vitest run` → 22 files, 188/188 passed (รวม 4 เคส DnD ใหม่: ลาก→ป็อปอัปก่อน PATCH, PATCH ส่งแค่ roomId, drop ห้องเดิมไม่เด้งกล่อง, 409 แสดงข้อความไทย)
- `npx tsc -b` → 0 error
- `npx eslint src/features/matrix src/api/mutations.ts` → 0 problems
- `npx vite build` → สำเร็จ

## Tests not run
- Backend 97/97 (be-08, PR #72 merged) — ไม่ได้รันซ้ำใน session นี้
- ยังไม่ได้ smoke test DnD บนจอสัมผัส/อุปกรณ์จริง

## Files changed (fe-11)
- frontend/src/features/matrix/RoomMatrix.tsx
- frontend/src/features/matrix/MoveReservationDialog.tsx (ใหม่)
- frontend/src/features/matrix/MatrixPage.tsx
- frontend/src/features/matrix/MatrixPage.test.tsx
- frontend/src/api/mutations.ts

## Git
- Branch: `agent/frontend/fe-11-move-room-drag` (จาก origin/main หลัง merge PR #72)
- PR: **#73** (front) — backend แยกเป็น PR #72 (merge แล้ว) ตามข้อกำหนดแยก PR หน้า/หลัง

## Risks / Blockers
- DnD ใช้ HTML5 drag events — ควร smoke test บนจอสัมผัสอีกครั้ง
- ไม่มี blocker

## Sub-agents used
- ไม่มี (run-time นี้ไม่มีกลไก sub-agent, ทำงานตรงตามข้อยกเว้นใน AGENTS.md ข้อ 7)

---

# รายงานงานก่อนหน้า (fe-wizard-booking)

- **Agent / Role:** Frontend UI/UX Engineer (Claude) — Booking wizard 3 หน้า
- **Task ID:** fe-wizard-booking (ADR-022 / contract r6)

## Task ID
fe-wizard-booking (ADR-022 / contract r6)
## Scope completed
- wizard 3 หน้าแทน popup สร้างการจองเดิม: ขั้น 1 ที่พัก (เช็คอิน/เช็คเอาท์ + จำนวนผู้ใหญ่/เด็ก + รายการประเภทห้องว่างจาก GET /api/rooms/available จัดกลุ่มต่อประเภท เลือกห้องก่อนกดถัดไปได้) ขั้น 2 ผู้เข้าพัก (ชื่อ/โทร/อีเมล/หมายเหตุ + checkbox รอยืนยันการจอง คงพฤติกรรม PENDING ถือห้อง 15 นาที) ขั้น 3 ชำระเงิน (สรุปยอด + ยอดชำระ default เต็ม + ช่องทาง CASH/CARD/TRANSFER)
- โหมดแก้ไขการจองเดิม (ReservationDialog edit mode) ไม่ถูกแตะ — ปุ่มสร้างการจองชี้มาที่ wizard ใหม่เท่านั้น
- useCreatePayment mutation (POST /api/payments, amount เป็น decimal string ห้าม float)
- กรณีชำระเงินโดนปฏิเสธ (เช่น PENDING ตาม ADR-022): การจองถูกสร้างแล้ว ห้ามลบ — แจ้งเตือน + ปุ่ม "ปิดโดยการจองยังอยู่"
- เทสต์ใหม่ 13 เคสครอบคลุมทั้ง 3 ขั้น + การนำทาง + ลำดับ POST (สร้างก่อนชำระ) + amount format
## Files changed
- ใหม่: `frontend/src/features/reservations/CreateReservationWizard.tsx`, `CreateReservationWizard.test.tsx`, `RoomTypeList.tsx`
- แก้: `frontend/src/components/CreateBooking.tsx` (ชี้ wizard), `frontend/src/features/reservations/ReservationForm.tsx` (เพิ่มโหมด guestOnly), `frontend/src/api/mutations.ts` (useCreatePayment)
## Tests run
- `npx tsc -b` → exit 0
- `npm test -- --run` → 20 files / 174 tests passed (เดิม 161 + เพิ่ม wizard 13)
- `npm run lint` → exit 0
- `npm run build` → exit 0
## Tests not run
- Playwright E2E บน dev server (ยังไม่มีชุดทดสอบ E2E ใน repo)
## Risks / blockers
- ประเภทห้องแสดงจำนวน "N ห้องว่าง" จริงต่อประเภท แต่ไม่มีข้อมูลความจุ/ตร.ม. (contract ไม่มี) — แสดงเฉพาะที่สัญญากำหนด
- Rate plan แสดง "Room only" อย่างเดียวตาม contract (ไม่มีฟิลด์ breakfast)
## Sub-agents used
- FE sub-agent worktree e3525016 ร่างโครง wizard / Lead รีวิวทุกบรรทัด ปรับ useAvailableRooms ให้ตรง signature บน main (PR #52) แล้วเวอริฟิเคชันเอง (tsc/vitest/lint/build ผ่านทั้งหมด)
---

## 2026-12-04 — fe-hotel-gallery (สไลด์พรีวิวโรงแรมบน /book)

- **Status:** `REVIEW`
- **Scope:** การ์ดสไลด์รูปโรงแรมเหนือแบบฟอร์มค้นหาบนหน้าจองตรง — ปุ่มก่อนหน้า/ถัดไป, จุดนำทาง, ลูกศรซ้าย/ขวา, เลื่อนเองทุก 6 วิ (หยุดเมื่อชี้/โฟกัส และไม่เลื่อนเมื่อระบบขอ reduce motion), caption + ตัวนับ 1/4
- **Files:** ใหม่ `frontend/src/features/direct-booking/HotelGallery.tsx`, `HotelGallery.test.tsx`, รูป `frontend/public/hotel/{exterior,lobby,room,pool}.jpg`; แก้ `BookingSearchPage.tsx` (วาง `<HotelGallery />` ใต้คำโปรย) และ `BookingSearchPage.test.tsx` (ยืนยันว่าแกลเลอรีอยู่บนหน้า)
- **หมายเหตุรูป:** เป็นภาพสร้างขึ้นเพื่อเดโม เพราะ `DIRECT_BOOKING_SPEC.md` §133 ยังไม่ระบุแหล่งรูป/คำอธิบายห้องจริง — เปลี่ยนไฟล์ชื่อเดิมได้โดยไม่ต้องแก้โค้ด
- **Tests run:** `npm run typecheck` 0 · `npm run lint` 0 · `npx vitest run src/features/direct-booking` 11/11 (2 ไฟล์) · `npm run build` 0
- **Tests not run:** E2E/Playwright (repo ยังไม่มีชุดทดสอบ); ตรวจภาพด้วย Chrome headless ที่ 1280 และ 390 px แล้ว
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`

---

## 2026-12-04 — fe-book-fullwidth (หน้า /book เต็มความกว้าง + เอาลิงก์หลังบ้านออก)

- **Status:** `REVIEW`
- **Scope:** ผู้ใช้ขอให้หน้าจองตรงแสดงเต็มจอ และไม่ต้องมีปุ่มพนักงานบนหน้าแขก — เอากรอบ `max-w-4xl` (896px) ออกจาก header และ main ของ `/book` แล้วใช้ padding ตาม breakpoint (`px-4 sm:px-6 lg:px-10`), สไลด์โรงแรมเปลี่ยนสัดส่วนเป็นแบนเนอร์กว้างบนจอใหญ่ (`aspect-[4/3] sm:aspect-[16/9] lg:aspect-[2.4/1]`), ลบ `Link` "หน้าหลังบ้าน (พนักงาน)" ออกจาก header แขก
- **Files:** `frontend/src/features/direct-booking/BookingSearchPage.tsx`, `HotelGallery.tsx`
- **Tests run:** `npm run typecheck` 0 · `npm run lint` 0 · `npx vitest run src/features/direct-booking src/App.test.tsx` 16/16 (3 ไฟล์) · `npm run build` 0 (warning chunk >500 kB เดิม)
- **Tests not run:** E2E/Playwright (repo ยังไม่มีชุดทดสอบ); ตรวจภาพด้วย Chrome headless ที่ 1600 และ 390 px — ไม่มี scroll แนวนอนทั้งสองขนาด
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`; พนักงานยังเข้าหลังบ้านได้ที่ `/` ตามเดิม

---

## 2026-12-04 — fe-book-hero-compact (ลดขนาดภาพโรงแรมบน /book)

- **Status:** `REVIEW`
- **Scope:** ผู้ใช้ติงว่าภาพใหญ่กินพื้นที่เกินไป — จอใหญ่ (`lg` ขึ้นไป) เปลี่ยนเป็น 2 คอลัมน์: สไลด์ซ้าย 1.4fr / การ์ดฟอร์มค้นหาขวา 1fr, ความสูงสไลด์ล็อกไว้ `clamp(220px, 32vh, 340px)` (เดิมสูงตามสัดส่วน 2.4:1 ≈ 590px ที่จอ 1600px) ภาพยังเต็มความกว้างของคอลัมน์ด้วย `object-cover`; มือถือ/แท็บเล็ตยังเรียงลงและคงสัดส่วน 4:3 / 16:9
- **Files:** `frontend/src/features/direct-booking/BookingSearchPage.tsx` (ครอบ gallery + ฟอร์มด้วย grid), `HotelGallery.tsx` (ความสูงกล่องภาพ)
- **ผลที่วัดได้ (Chrome headless 1600×1000):** ภาพสูง 320px (เดิม ~590px), ความสูงหน้าโดยรวม 1000px — ทั้งหน้าเห็นครบในจอเดียวโดยไม่ต้องเลื่อน
- **Tests run:** `npm run typecheck` 0 · `npm run lint` 0 · `npx vitest run src/features/direct-booking src/App.test.tsx` 16/16 (3 ไฟล์) · `npm run build` 0 (warning chunk >500 kB เดิม)
- **Tests not run:** E2E/Playwright (repo ยังไม่มีชุดทดสอบ)
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`

## 2026-12-04 — fe-book-hero-searchbar (แถบค้นหาซ้อนบนภาพสไลด์)

- **Status:** `REVIEW`
- **Scope:** ตามคำสั่งผู้ใช้ ให้ย้ายการ์ดค้นหาวันเข้าพัก "ไปไว้ในส่วนของรูปสไลด์" และ "ทับในรูปตรงกลาง" — `HotelGallery` รับ `children` แล้ววางเป็นแถบค้นหาซ้อนบนภาพ (กลางแนวนอน, ขอบล่างของภาพ) บนจอ `lg`; จอเล็กยังเรียงใต้ภาพใน card เดียวกัน มีเส้นคั่น
- **สัดส่วนภาพ:** `aspect-[4/3]` มือถือ · `aspect-[16/9]` แท็บเล็ต · จอใหญ่ `h-[clamp(260px,28vw,420px)]` (ที่ 1600px = 420px สูง, 1366px = 382px) — ไม่ใช่แบนเนอร์ยาวเตี้ยอีก
- **แคปชันภาพ:** ย้ายไปมุมบนซ้ายบนจอใหญ่ (`lg:top-0`) เพื่อไม่ถูกแถบค้นหาทับ ตัวนับ 1/4 ยังอยู่มุมขวาบน
- **Files:** `HotelGallery.tsx` (children slot, ระดับความสูง, ตำแหน่งแคปชัน), `BookingSearchPage.tsx` (ฟอร์มย้ายเข้า `<HotelGallery>` และตัดสไตล์ `card` เดิมออก)
- **Tests run:** `npx eslint src/features/direct-booking` 0 · `npx vitest run src/features/direct-booking` 11/11 · `npx vitest run src/features/direct-booking src/App.test.tsx` 16/16 (รันก่อนย้ายฟอร์มเข้า slot)
- **Tests not run / blockers:** `npm run typecheck` และ `npm run lint` ทั้งโปรเจกต์ล้มจากไฟล์ที่ agent อื่นแก้ค้างใน working tree (`CreateReservationWizard*.tsx`: TS6133 unused) — ไม่ใช่ไฟล์ของผู้เขียนรายงานนี้ และไม่ได้ถูกแตะ; ตรวจภาพด้วย Chrome headless 1600px และ 1366px แล้ว
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`

## 2026-12-04 — fe-book-glass-search (ย้ายแถบค้นหากลางภาพ + พื้นหลังโปร่งแสง)

- **Status:** `REVIEW`
- **Scope:** ตามที่ผู้ใช้วงตำแหน่งไว้ — การ์ดค้นหาวันเข้าพักย้ายจากขอบล่างขึ้นมากลางภาพแนวตั้ง (`lg:top-1/2 -translate-y-1/2`, กว้าง `min(92%, 46rem)`) และเปลี่ยนพื้นหลังเป็นกระจกฝ้าโปร่งแสง: `lg:bg-white/15` + `lg:backdrop-blur-md` + ขอบ `white/25` + เงา `shadow-lift`; ป้ายกำกับวันเช็คอิน/เช็คเอาท์เป็นสีขาวบนภาพ (`lg:text-white/90`) ส่วนช่องกรอกยังเป็นพื้นขาว `.field` ตามดีไซน์เดิม
- **Files:** `HotelGallery.tsx` (ตำแหน่ง + สไตล์กระจกของ slot), `BookingSearchPage.tsx` (สีป้ายกำกับบนจอใหญ่)
- **ตรวจด้วย Chrome headless 1500×900:** การ์ดกว้าง 736px, อยู่กลางภาพแนวตั้งพอดี, `background-color: rgba(255,255,255,0.15)`, `backdrop-filter: blur(12px)`
- **Tests run:** `npx eslint frontend/src/features/direct-booking` 0 · `npx vitest run src/features/direct-booking src/App.test.tsx` 16/16
- **Tests not run / blockers:** typecheck/lint ทั้งโปรเจกต์ยังแดงจากไฟล์ที่ agent อื่นแก้ค้าง (`CreateReservationWizard*.tsx`) — ไม่ได้แตะ; CI เป็นตัวยืนยัน
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`

---


## 2026-12-04 — acc-10 fix: popup ใบเสร็จไม่ขึ้นหลังกด "ชำระเงิน & สร้างการจอง" ใน wizard
- **Status:** `REVIEW`
- **Root cause (ยืนยันด้วยการอ่านโค้ด + test จำลอง):** `CreateBookingProvider` (CreateBooking.tsx) เรียก `setOpen(false)` ทันทีเมื่อ wizard ส่ง `onSaved` หลังชำระเงินสำเร็จ — การถอด wizard ในเฟรมเดียวกันดึง `ReceiptDialog` (ซึ่ง mount อยู่ในต้นไม้ JSX ของ wizard) หายไปด้วย ทำให้ popup ใบเสร็จที่จะเด้งขึ้นไม่เคยแสดง (เงื่อนไข `if (receiptPayment) setReceipt(...)` แล้ว `onSaved(...)` รันติดกัน — state set แต่ tree หายก่อน commit การแสดงผลที่มองเห็น)
- **Fix:** ยก state ใบเสร็จออกจาก wizard ขึ้นไปอยู่ที่ `CreateBookingProvider` ผ่าน context ใหม่ (`useSaveReceipt`) และ render `ReceiptDialog` ที่ระดับ provider (นอกต้นไม้ wizard) — ใบเสร็จจึงอยู่รอดแม้ wizard ถูกถอด, ปิดใบเสร็จปุ่มเดียวจบ flow ตามเดิม
- **Files:** แก้ `frontend/src/components/CreateBooking.tsx` (context + provider-level ReceiptDialog), `frontend/src/features/reservations/CreateReservationWizard.tsx` (เรียก `saveReceipt` ผ่าน context แทน state ในตัว, ตัด nested ReceiptDialog + import ที่ไม่ใช้), `frontend/src/features/reservations/CreateReservationWizard.test.tsx` (เปิด wizard ผ่าน provider จริงด้วย TestHost/useCreateBooking เพื่อทดสอบ unmount จริง; เคสใบเสร็จเขียนใหม่เป็น "ใบเสร็จอยู่รอดแม้ wizard ถูกปิด" + ปิดใบเสร็จแล้วหน้าจอกลับสู่ปกติ)
- **Tests run:** `npx vitest run` → 21 files / 182 tests passed (รวมเคสใหม่) · `npx tsc --noEmit` → 0 error · `npx eslint src --max-warnings 0` → 0 · `npm run build` → exit 0
- **Tests not run:** คลิกจริงบนเบราว์เซอร์ (browser tooling ของ session นี้ใช้ไม่ได้และ repo ไม่มี Playwright) — ครอบคลุมด้วย jsdom test ที่เปิด wizard ผ่าน provider และ assert ว่าใบเสร็จยังอยู่หลัง wizard ถูกถอด; ควรทดสอบซ้ำด้วยมือหลัง merge
- **ไม่แตะ:** backend, `API_CONTRACT.md`, schema, `WORKLOG.md`
---

## 2026-12-04 — fe-book-dots-overlay (จุดนำทางสไลด์ซ้อนบนภาพ)

- **Status:** `REVIEW`
- **Scope:** แถว `flex items-center gap-1.5 px-3 py-2.5` (จุดนำทาง + “Mini Hotel · 30 ห้อง”) ย้ายมา **ซ้อนบนขอบล่างของภาพ** บนจอ `lg`: พื้นหลังโปร่งใส (`lg:bg-transparent`), จุดอยู่กึ่งกลาง (`lg:justify-center`), ข้อความชิดขวาเป็นสีขาว (`lg:text-white/85`), จุดที่ไม่ active เป็น `white/55`; จอเล็กยังเรียงใต้ภาพเหมือนเดิม
- **ผลที่ตั้งใจ:** แถวจุดไม่กินพื้นที่แนวตั้งอีก การ์ดสไลด์เหลือเฉพาะภาพ หน้ารวมสั้นลง
- **Files:** `frontend/src/features/direct-booking/HotelGallery.tsx` (PR #60, merge `3cb0e56`)
- **Tests run:** `npx eslint src/features/direct-booking` 0 · CI PR #60 เขียว (frontend 46s, backend 1m8s) · ตรวจภาพ Chrome headless 1500×900
- **Tests not run:** E2E/Playwright (repo ยังไม่มี)
- **หมายเหตุสภาพแวดล้อม:** working tree นี้ถูก agent อื่นสลับ branch ระหว่างทาง การแก้ที่ยังไม่ commit เคยหายหนึ่งครั้ง — รอบนี้ commit ทันที
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`

## 2026-12-04 — fe-book-room-photos (รูปห้องในการ์ดห้อง + ดูรูปเต็ม)

- **Status:** `REVIEW`
- **Scope:** การ์ดห้องแต่ละประเภท (Standard / Deluxe / Suite) ในการ์ดห้องของหน้า `/book` มีรูปห้อง 3 รูปต่อประเภท เลื่อนเองทุก 4 วินาทีแบบ cross-fade (หยุดเมื่อชี้/โฟกัส และเคารพ `prefers-reduced-motion`) พร้อมจุดนำทางและตัวนับ `1 / 3`; คลิกรูป = เปิดตัวดูรูปเต็มจอ (ลูกศรก่อนหน้า/ถัดไป, Esc หรือคลิกพื้นหลังเพื่อปิด, ล็อกการเลื่อนหน้า, คืนโฟกัสกลับปุ่มเดิม)
- **Files:** ใหม่ `frontend/src/features/direct-booking/RoomPhotoStrip.tsx` + `.test.tsx`; แก้ `BookingSearchPage.tsx` (การ์ดห้องเป็น `card overflow-hidden` + `<RoomPhotoStrip>` เหนือเนื้อหา) และ `BookingSearchPage.test.tsx` (assert ว่าการ์ดมีปุ่มเปิดรูปเต็ม); รูปใหม่ 9 ไฟล์ใน `frontend/public/hotel/rooms/` (standard-1..3, deluxe-1..3, suite-1..3)
- **หมายเหตุรูป:** เป็นภาพเดโมที่สร้างขึ้น (เหมือน `public/hotel/*.jpg` เดิม) เพราะ `DIRECT_BOOKING_SPEC.md` §133 ยังรอรูปจริงจากเจ้าของ — แค่แทนไฟล์ชื่อเดิมได้โดยไม่ต้องแก้โค้ด
- **Tests run:** `npx vitest run src/features/direct-booking` 14/14 · `npm run typecheck` 0 · `npm run lint` 0 · `npm run build` exit 0 · Chrome headless 1400×1000: 3 การ์ดมีรูปครบ, รูปโหลดจริง (`naturalWidth 1184`, broken 0), ตัวดูรูปเต็มเปิดทับหน้าได้
- **Tests not run:** E2E/Playwright (repo ยังไม่มี) — ตรวจด้วยภาพนิ่งเท่านั้น ไม่ได้ทดสอบการปัดบนมือถือ
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`, `DateRangeField.tsx` (ไฟล์ WIP ของ agent อื่นที่ค้างใน working tree)
---

## 2026-12-04 — fe-book-card-glass (ย่อรูปการ์ดห้อง + เนื้อหาทับบนรูป)

- **Status:** `REVIEW`
- **Scope:** ตามคำสั่งผู้ใช้ — รูปในการ์ดห้องเล็กลง (`aspect-[4/3]` มือถือ, `sm:aspect-[16/10]`; การ์ด 427px = 268px สูง จากเดิม ~495px) และย้ายเนื้อหาทั้งหมด (รหัสประเภท, ชื่อห้อง, ราคา/คืน, ยอดรวม, ปุ่ม “เลือกห้องนี้”) ขึ้นไปอยู่บนรูปในแผงกระจกโปร่งแสง `bg-black/35 + backdrop-blur-md + border-white/25` ที่ขอบล่างของภาพ; ตัวอักษรเป็นสีขาว, “ดูรูปเต็ม” ย้ายไปมุมซ้ายบน, จุดนำทางอยู่กลางขอบบน, ตัวนับอยู่ขวาบน เพื่อไม่ทับแผง
- **ผลข้างเคียงที่ตั้งใจ:** การ์ดเหลือเฉพาะภาพ การ์ดจึงสั้นลงและกวาดตาได้เร็วขึ้น; ปุ่มเลือกห้องยังเข้าถึงได้ด้วยคีย์บอร์ด เพราะแผงอยู่เหนือปุ่มคลิกดูรูป (`z-20`)
- **Files:** `RoomPhotoStrip.tsx` (prop `children` + แผงกระจก + ตำแหน่งชิป/จุด/ตัวนับ), `BookingSearchPage.tsx` (เนื้อหาการ์ดย้ายเข้า `RoomPhotoStrip`)
- **Tests run:** `npx vitest run src/features/direct-booking` 14/14 · `npm run typecheck` 0 · `npm run lint` 0 · `npm run build` exit 0 · Chrome headless 1400×900 และ 420px: การ์ดสูง 268px (เดสก์ท็อป) / 292px (มือถือ), แถบรูปที่มองเห็นเหนือแผง 126px, รูปไม่เสีย (`broken: 0`)
- **Tests not run:** E2E/Playwright (repo ไม่มี)
- **หมายเหตุสภาพแวดล้อม:** งานรอบนี้ทำใน git worktree แยก (`.agent_tmp/wt-card`) เพราะ working tree หลักถูก agent อื่นสลับ branch — ไม่ได้แตะไฟล์ของ agent อื่น
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`
---

## 2026-12-04 — fe-book-card-clear (แผงโปร่งใสล้วน + ตัวอักษรเด่น + จุดนำทางใต้ปุ่ม)

- **Status:** `REVIEW`
- **Scope:** ตามคำสั่งผู้ใช้ — เอา “เปลือก” ของแผงออกทั้งหมด (`bg-black/35`, `border-white/25`, `backdrop-blur-md`, `shadow-lift`) เหลือแผงโปร่งใสจริง (computed `background-color: rgba(0,0,0,0)`, `backdrop-filter: none`); ตัวอักษรเด่นกว่ารูปด้วยน้ำหนักที่เพิ่ม (ชื่อห้อง 17px/700, ราคา 13px/600, จำนวนห้อง 600, รหัสประเภท 700) + เงาน้ำหนัก 3 ชั้น + เส้นขอบตัวอักษรบาง (`-webkit-text-stroke: 0.5px` เฉพาะ `<p>` ในแผง, `paint-order: stroke fill`); แถวจุดนำทาง (`flex items-center gap-1.5 rounded-full bg-black/30 px-2 py-1 backdrop-blur-sm`) ย้ายจากขอบบนของภาพมาไว้ **ใต้ปุ่ม “เลือกห้องนี้”** ในแผงเดียวกัน (ห่างจากปุ่ม 10px)
- **ผลที่ตั้งใจ:** เห็นรูปต่อเนื่องทั้งการ์ด ข้อความยังอ่านได้บนรูปสว่างโดยไม่ต้องมีกล่องพื้นหลัง
- **Files:** `RoomPhotoStrip.tsx` (แผงโปร่งใส, ตำแหน่งจุด, เงา/ขอบตัวอักษร), `BookingSearchPage.tsx` (น้ำหนัก/ขนาดตัวอักษร)
- **Tests run:** `npx vitest run src/features/direct-booking` 14/14 · `npm run typecheck` 0 · `npm run lint` 0 · `npm run build` exit 0 · Chrome headless 1400×900 + 420px: การ์ด 268px, แผงโปร่งใสจริง, จุดอยู่ใต้ปุ่ม, รูปไม่เสีย
- **Tests not run:** E2E/Playwright (repo ไม่มี)
- **หมายเหตุสภาพแวดล้อม:** ทำใน worktree แยก `.agent_tmp/wt-clear` เพราะ working tree หลักมีไฟล์ WIP (`AppLayout.tsx`) ของ agent อื่น
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`
---

## 2026-12-04 — fix: การ์ดห้องล้นออกนอกภาพช่วง 640–900px

- **Status:** `REVIEW`
- **Root cause:** `sm:grid-cols-3` เริ่มที่ 640px ทำให้การ์ดกว้างเพียง ~190–347px สูง ~119–217px แต่แผงข้อความต้องการ ~150px เนื้อหาจึงล้นขึ้นไปนอกภาพ (เห็นข้อความ/ราคาลอยเหนือการ์ด)
- **Fix:** `mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3` — 2 คอลัมน์ที่ 640–1023px, 3 คอลัมน์ที่ ≥1024px
- **Files:** `frontend/src/features/direct-booking/BookingSearchPage.tsx`
- **Tests run:** `npx vitest run src/features/direct-booking` 14/14 · `npm run typecheck` 0 · `npm run lint` 0 · `npm run build` exit 0 · Chrome 615/768/1400px: แผงอยู่ในกรอบการ์ดทุกความกว้าง (`fitsInside: true`), จุดอยู่ใต้ปุ่ม, พื้นหลังแผงโปร่งใส
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`
---

## 2026-12-04 — fe-book-hero-heading (ย้ายหัวข้อเข้าไปในฮีโร่ ใต้ชื่อโรงแรม)

- **Status:** `REVIEW`
- **Scope:** ตามคำสั่งผู้ใช้ — ย้ายบล็อกหัวเรื่อง (`MINI HOTEL · 30 ห้อง` + `h1` “จองห้องพักโดยตรงกับโรงแรม” + คำอธิบาย) จากเหนือสไลด์ เข้าไปอยู่บนรูป **กึ่งกลางด้านบน** ใต้ชื่อโรงแรม (ตามคำสั่ง “กำหนดอยู่กึ่งกลาง”); เอา `mt-5`/ระยะเหนือสไลด์เดิมออก (`main` เปลี่ยนเป็น `pt-5 lg:pt-6`)
- **การอ่านง่าย:** เพิ่มเฉดเงาโปร่งแสงด้านบนของภาพ (`h-3/5`, `from-black/70 via-black/30 to-transparent`) + เงาตัวอักษร ไม่ใช่กล่องพื้นหลัง เพื่อให้ตัวอักษรขาวตัดกับรูปสว่าง; ไม่ทับการ์ดค้นหา (วัดแล้ว `overlapsSearch: false` ที่ 1400px และ 615px)
- **ผลข้างเคียงที่ตั้งใจ:** แคปชันภาพย้ายกลับไปขอบล่าง (gradient ล่าง) ชื่อโรงแรม “Mini Hotel” ย้ายมาเป็นหัวเรื่องตัวใหญ่ (30px มือถือ / 38px จอใหญ่) และ **ตัดจำนวนห้อง (“30 ห้อง”) ออกทั้งหมด** ตามคำสั่งผู้ใช้ (ทั้งในหัวเรื่องและแถวจุด; แคปชันสไลด์เปลี่ยนเป็น “Standard / Deluxe / Suite”); แถวจุดจัดกึ่งกลางทุกขนาดจอ
- **Files:** `HotelGallery.tsx` (prop `heading` + scrim + ตำแหน่งแคปชัน/ชื่อ), `BookingSearchPage.tsx` (ย้ายหัวเรื่องเข้า `heading`, ปรับ padding ของ `main`)
- **Tests run:** `npx vitest run src/features/direct-booking` 14/14 (สวีตทั้งโปรเจกต์ในเครื่องนี้มี 9 เคสพังใน `CreateReservationWizard.test.tsx` จากไฟล์ WIP ที่ยังไม่ commit ของ agent อื่น — ไม่ได้แตะ; ให้ CI เป็นตัวตัดสินบน branch สะอาด) · `npm run typecheck` 0 · `npm run lint` 0 · `npm run build` exit 0 · Chrome 1400×900 + 615px: `h1` อยู่ใน region ภาพโรงแรม, ชื่อโรงแรมอยู่เหนือหัวข้อ, สีขาว, ไม่ทับฟอร์ม
- **Tests not run:** E2E/Playwright (repo ไม่มี)
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`; ไฟล์ WIP ของ agent อื่น (`DateRangeField.tsx`, `CreateReservationWizard*`) ไม่ถูกแตะ/ไม่ถูก commit
---

## 2026-12-04 — fe-book-mobile-search-hero (ฟอร์มค้นหาอยู่บนภาพสไลด์บนมือถือ)

- **Status:** `REVIEW`
- **Scope:** ตามคำสั่งผู้ใช้ — บนมือถือ ฟอร์มเลือกวันย้ายจากใต้ภาพ (แถบพื้นขาวมีเส้นคั่น) ขึ้นไป **อยู่บนภาพสไลด์** เป็นแผงโปร่งแสงเหมือนจอใหญ่ (`bg-white/15` + `backdrop-blur-md` + ขอบ `white/25` + `shadow-lift`)
- **การปรับที่จำเป็น:** ความสูงภาพบนมือถือเปลี่ยนจาก `aspect-[4/3]` เป็น `h-[clamp(400px,80vw,470px)]` เพื่อให้หัวเรื่องด้านบน ฟอร์มกลางภาพ และแคปชันล่างอยู่ร่วมกันได้โดยไม่ทับกัน (วัดแล้ว `formOverHeading:false`, `formOverCaption:false` ที่ 360/615/768px และไม่ทับที่ 1400px); `sm` ใช้ `aspect-[16/9]`, `lg` ใช้ความสูงเดิม
- **ตัวอักษรบนภาพ:** ป้าย “วันเช็คอิน/วันเช็คเอาท์” เป็นสีขาวทุกขนาดจอ + เงา; ข้อความ error มีพื้นขาวบาง ๆ ใต้ข้อความให้อ่านออกบนรูป; คำอธิบายใต้หัวเรื่องซ่อนบนมือถือเพื่อประหยัดที่
- **Files:** `HotelGallery.tsx` (ความสูงภาพ + children เป็น overlay ทุกขนาด), `BookingSearchPage.tsx` (สีป้าย/error, ซ่อนคำอธิบายบนมือถือ)
- **Tests run:** `npx vitest run src/features/direct-booking` 14/14 · `npm run typecheck` 0 · `npm run lint` 0 · `npm run build` exit 0 · Chrome 360/615/768/1400px: แผงอยู่ในภาพ (`panelInsideImage:true`), ไม่ทับหัวเรื่อง/แคปชัน, แผงโปร่งใส (`rgba(255,255,255,0.15)`, `blur(12px)`)
- **Tests not run:** E2E/Playwright (repo ไม่มี)
- **หมายเหตุสภาพแวดล้อม:** งานรอบแรกหายเพราะ working tree หลักถูกสลับ branch ระหว่างทาง จึงทำใหม่ใน worktree แยก `.agent_tmp/wt-mobile`
- **ไม่แตะ:** API, `API_CONTRACT.md`, schema, migration, `WORKLOG.md`
---
