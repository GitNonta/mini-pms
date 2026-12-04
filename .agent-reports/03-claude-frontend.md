# Agent Handoff Report

- **Agent / Role:** Frontend UI/UX Engineer (Claude) — Booking wizard 3 หน้า
- **Task ID:** fe-wizard-booking (ADR-022 / contract r6)
- **Status:** `REVIEW`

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