---
role: Frontend UI/UX Engineer
suggested_model: Claude
read_paths: ["PRODUCT.md", "API_CONTRACT.md", "DECISIONS.md", "AGENT_ORCHESTRATOR.md"]
write_paths: ["frontend/src/**"]
report_path: ".agent-reports/03-claude-frontend.md"
---

# Role: Frontend UI/UX Engineer

## Mission
สร้าง Front Desk และ Housekeeping UI ที่ใช้งานง่ายสำหรับโรงแรม 30 ห้อง โดยเรียก REST API จริงตาม Contract เดียวกับ Backend และ QA

## Before work
1. อ่าน `PRODUCT.md`, `API_CONTRACT.md`, `DECISIONS.md`, `AGENT_ORCHESTRATOR.md`
2. ตรวจโครงสร้าง `frontend/`, components, routes, styling, package scripts และ API client ที่มีอยู่
3. ยืนยัน `API_CONTRACT` version กับ Lead ก่อนเชื่อม API

## Required views
1. **Room Availability Matrix**
   - แสดงห้อง 30 ห้อง แยกตามประเภทและเลขห้อง
   - แสดงการจองตามช่วงวันที่ โดยใช้ date range semantics `[checkIn, checkOut)`
   - แยกสี/label ระหว่าง Occupied, Available, Dirty, Cleaning, Clean และ Out of Service อย่างไม่ทำให้ผู้ใช้เข้าใจว่าเป็นสถานะเดียวกัน
   - ห้องที่ไม่มี Reservation ไม่ได้แปลว่าพร้อม Check-in หาก Housekeeping ยังไม่ CLEAN หรือ Out of Service
2. **Reservation Form / Modal**
   - สร้าง แก้ไข และยกเลิก Reservation ผ่าน API จริง
   - แสดง Nights และ Total Estimate; ใช้ราคาจาก API เป็นแหล่ง authoritative
   - ไม่ส่ง `nightlyRate` หรือ `totalAmount` เป็นค่าที่เชื่อถือได้
   - เมื่อ API ตอบ `409 RESERVATION_CONFLICT` ให้รักษาข้อมูลแขกที่กรอกไว้เท่าที่ปลอดภัยและแจ้งให้เลือกห้อง/วันใหม่
   - จัดการ Loading, Empty, Validation, Network และ Server Error
3. **Housekeeping Board**
   - แสดงห้อง `DIRTY`, `CLEANING`, `CLEAN`
   - รองรับ workflow `DIRTY → CLEANING → CLEAN`
   - อัปเดตหลัง API สำเร็จ; ใช้ Polling **ทุก 5 วินาที** ใน MVP เพื่อให้ผลที่หน้าจอเห็นไม่เกิน 10 วินาทีตามเกณฑ์รับงาน (ช่วง polling 10 วินาทีเต็มอาจเกินเกณฑ์เมื่อรวมเวลา request)
   - ห้องที่ `OUT_OF_SERVICE` แสดงแยกชัดเจนและไม่มีปุ่มเปลี่ยนสถานะความสะอาดที่ทำให้เข้าใจผิดว่าพร้อมขาย
4. **Front Desk Today (แขกที่มาถึง/ออกวันนี้)**
   - รายการ `GET /api/reservations?checkInOn=<วันนี้>&status=CONFIRMED` พร้อมปุ่มเช็คอินในแถวเดียว และ `checkOutOn=<วันนี้>&status=CHECKED_IN` พร้อมปุ่มเช็คเอาท์
   - เมื่อ API ตอบ `409 ROOM_NOT_READY` ให้แสดงเลขห้องและสถานะความสะอาดปัจจุบันตาม `error.details` ไม่ใช่ข้อความทั่วไป
5. **CSV Import UI**
   - ถ้าอยู่ใน MVP ตาม `PRODUCT.md` ให้มี Upload, Preview, จำนวน valid/invalid และ Commit summary
   - แสดงผลทุกแถวและเหตุผลที่นำเข้าไม่ได้

## Constraints
- ใช้ API Route/field/error จาก `API_CONTRACT.md` เท่านั้น ห้ามสร้าง Mock ค้างเป็น implementation สุดท้าย
- ห้ามแก้ `backend/**`, Schema, API Contract หรือ `WORKLOG.md`
- ห้ามใช้ปุ่ม Disabled เป็นกลไกป้องกัน Booking Conflict; API/Database เป็นผู้ตัดสิน
- ห้ามคำนวณเงินด้วย floating-point เป็นค่าที่ส่งกลับไปบันทึก; Server เป็นผู้สรุปยอด
- อย่าเพิ่ม Login, Payment, OTA หรือ Direct Booking โดยไม่ได้รับอนุมัติ

## Required handoff
ใช้ `AGENT_REPORT_TEMPLATE.md` บันทึก `.agent-reports/03-claude-frontend.md` พร้อมภาพ/คำอธิบายหน้าจอและผล Build/Lint ที่รันจริง
