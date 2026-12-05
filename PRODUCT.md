# PRODUCT.md — ระบบจัดการห้องพักโรงแรม (Mini PMS)

> **สถานะเอกสาร:** อัปเดตล่าสุด 2026-12-05 (สะท้อนขอบเขต MVP ที่วางแผนไว้และฟีเจอร์ Phase 2–3 ที่พัฒนาส่งมอบจริงในโค้ดเบสปัจจุบัน)
>
> **เป้าหมาย:** สร้างระบบหลังบ้านสำหรับโรงแรมขนาด 30 ห้อง เพื่อแทน Excel และไวท์บอร์ด ลดการจองซ้ำ ทำให้พนักงานเห็นสถานะห้องตรงกัน ลดงานประสานงานระหว่าง Front Desk กับ Housekeeping และต่อยอดสู่รายงานรายเดือน การรับชำระเงิน/ใบเสร็จ การจองตรงผ่านเว็บ และช่องทาง OTA บนฐานข้อมูลเดียวกัน
>
> **หลักการตัดสินใจ:** วางขอบเขต MVP (Phase 1) ให้แก้ปัญหาที่สร้างความเสียหายจริงก่อน — การจอง การป้องกันจองซ้ำระดับ API + Database งานแม่บ้าน และการย้ายข้อมูลเดิม 400 รายการ — จากนั้นจึงต่อยอด Phase 2 และ Phase 3 บนโครงสร้างข้อมูลและกฎป้องกันการจองซ้ำชุดเดียวกัน

---

## 0. ที่มาและเงื่อนไขจากโจทย์งาน

### 0.1 ปัญหาจริงของโรงแรมและวิธีที่ระบบตอบ

| ปัญหาที่โรงแรมเจอ | ตัวเลขจากโจทย์ | ระบบตอบด้วย | วัดผลที่ |
| --- | --- | --- | --- |
| จองห้องเดียวกันซ้อนวัน ต้องย้ายแขกและจ่ายค่าชดเชย | 2–3 ครั้ง/เดือน | ตรวจใน API + PostgreSQL Exclusion Constraint (§6.4) | §4 ข้อ 1 |
| แม่บ้านไม่รู้ว่าห้องไหนเช็คเอาท์ ห้องพร้อมช้า แขกใหม่ต้องรอ | ไม่มีตัวเลข ต้องเก็บ Baseline | Housekeeping Board + เช็คเอาท์เปลี่ยนห้องเป็น `DIRTY` อัตโนมัติ | §4 ข้อ 2 |
| ผู้จัดการทำรายงาน occupancy/รายได้ด้วยมือ | 3 ชั่วโมง/เดือน | เก็บข้อมูลต้นทางให้ถูกต้องใน MVP และส่งมอบรายงานรายเดือน + CSV Export ใน Phase 2 | §4 ข้อ 3 |
| การจองล่วงหน้าอยู่ใน Excel | ประมาณ 400 รายการ | CSV Import แบบ Preview/Commit พร้อมรายงานผลรายแถว | §4 ข้อ 3 |

### 0.2 สรุปส่วนที่ส่งมอบใน Repository

| ส่วนตามโจทย์งาน | ตำแหน่งใน Repo | หมายเหตุ |
| --- | --- | --- |
| A1 Backlog & Prioritization | `PRODUCT.md` §1 | ครบทุกคำขอผู้เกี่ยวข้อง พร้อมเหตุผลและตารางแมปคำขอเดิม |
| A2 ขอบเขต MVP, สิ่งที่ส่งมอบเพิ่ม และแผนถัดไป | `PRODUCT.md` §2 | แยก MVP (Phase 1) vs Delivered Post-MVP (Phase 2–3) vs Deferred พร้อมแนวทางสื่อสาร |
| A3 Acceptance Criteria (≥ 3 Story) | `PRODUCT.md` §3 | 6 User Stories ที่ทดสอบได้จริงและตรงกับพฤติกรรม API ปัจจุบัน |
| A4 Success Metrics (2–3 ตัวชี้วัด) | `PRODUCT.md` §4 | 3 KPI หลักหลังใช้งานจริง 1 เดือน |
| A5 คำถามค้าง สมมติฐาน และเหตุผลโครงสร้างข้อมูล | `PRODUCT.md` §5 และ §6 | อธิบายการปรับ Schema และ Constraint ระดับ PostgreSQL |
| B ระบบที่ใช้งานได้จริง | `backend/`, `frontend/` | REST API + PostgreSQL + Prisma + Next.js Frontend + Test Suite |
| C คู่มือการติดตั้งและใช้งาน | `README.md`, `samples/reservations-template.csv` | คำสั่งรันจริงและไฟล์ตัวอย่างสำหรับทดสอบ CSV Import |

---

## 1. Product Backlog (เรียงตามความสำคัญทางธุรกิจ)

คำจำกัดความ Priority:

- **P0 — Must:** จำเป็นต่อ MVP และต้องผ่านก่อนนำระบบไปใช้รับจองจริง
- **P1 — Should:** มีคุณค่าต่อการทำงานสูงและเชื่อมกับ Core Flow โดยตรง ส่งพร้อม MVP
- **P2 — Could:** มีประโยชน์สูงต่อการบริหารและบัญชี ทำต่อใน Phase 2 หลังข้อมูลต้นทางเสถียร
- **P3 — Later:** ขอบเขตใหญ่หรือมีความเสี่ยงด้านการเชื่อมต่อภายนอก ทำต่อใน Phase 3

| ลำดับ | Priority | User Story | ผู้ขอ | สถานะปัจจุบัน | เหตุผลในการจัดลำดับ |
| :---: | :---: | --- | --- | --- | --- |
| 1 | **P0** | **ในฐานะพนักงานต้อนรับ** ฉันต้องการเห็นห้องพักทั้ง 30 ห้องและค้นหาห้องว่างตามวันที่เข้าพัก เพื่อแจ้งห้องว่างให้แขกได้จากหน้าเดียว | พนักงานต้อนรับ | ส่งมอบแล้ว (MVP) | เป็นจุดเริ่มต้นของการรับจอง และแทนที่ Excel/ไวท์บอร์ดที่ใช้อยู่ |
| 2 | **P0** | **ในฐานะพนักงานต้อนรับ** ฉันต้องการสร้าง แก้ไข และยกเลิกการจอง โดยระบบต้องป้องกันห้องเดียวกันมีการจองช่วงวันที่ทับซ้อน แม้มีคำขอพร้อมกัน เพื่อไม่ให้โรงแรมต้องย้ายแขกหรือจ่ายค่าชดเชย | พนักงานต้อนรับ / ระบบบังคับ | ส่งมอบแล้ว (MVP) | แก้ปัญหาที่สร้างความเสียหายโดยตรง (2–3 ครั้ง/เดือน) การป้องกันต้องอยู่ทั้ง Backend และ Database |
| 3 | **P0** | **ในฐานะพนักงานต้อนรับ** ฉันต้องการเปลี่ยนสถานะการจองจากยืนยันแล้วเป็นเช็คอินและเช็คเอาท์ได้ พร้อมคำนวณยอดค่าห้องอัตโนมัติ เพื่อให้ขั้นตอนหน้าเคาน์เตอร์รวดเร็วและข้อมูลไม่คลาดเคลื่อน | พนักงานต้อนรับ | ส่งมอบแล้ว (MVP) | เป็นวงจรการเข้าพักหลักของ PMS และเป็นข้อมูลตั้งต้นของงานแม่บ้านและรายงาน |
| 4 | **P0** | **ในฐานะผู้จัดการโรงแรม** ฉันต้องการนำเข้าการจองล่วงหน้าประมาณ 400 รายการจาก Excel เพื่อให้เริ่มใช้ระบบใหม่ได้โดยไม่ต้องเปิดดูข้อมูลสองระบบ | ผู้จัดการโรงแรม | ส่งมอบแล้ว (MVP) | จำเป็นต่อการ Go-Live หากไม่ย้ายข้อมูล การค้นหาห้องว่างในระบบใหม่จะไม่สะท้อนภาระการจองจริงและเสี่ยงจองซ้ำ |
| 5 | **P1** | **ในฐานะแม่บ้าน** ฉันต้องการเห็นห้องที่เช็คเอาท์แล้วและต้องทำความสะอาด รวมถึงเปลี่ยนสถานะเมื่อทำเสร็จ เพื่อให้ห้องพร้อมรับแขกคนถัดไปโดยไม่ต้องรอโทรศัพท์จาก Front Desk | แม่บ้าน | ส่งมอบแล้ว (MVP) | แก้คอขวดการเตรียมห้องและเป็นเงื่อนไขจำเป็นร่วมกับกฎ Check-in ที่ต้องรอห้อง `CLEAN` |
| 6 | **P2** | **ในฐานะผู้จัดการโรงแรม** ฉันต้องการดูอัตราการเข้าพักและรายได้รายเดือนอัตโนมัติ (รวมแยกตามช่องทาง) และส่งออกเป็น CSV ได้ เพื่อลดเวลาทำรายงานด้วยมือ 3 ชั่วโมงต่อเดือน | ผู้จัดการโรงแรม | ส่งมอบแล้ว (Phase 2) | ทำหลังข้อมูลการจองและสถานะการเข้าพักถูกต้องแล้ว เพื่อลดงานซ้ำซ้อนรายเดือน |
| 7 | **P2** | **ในฐานะฝ่ายบัญชี** ฉันต้องการบันทึกการรับชำระเงินและออกใบเสร็จรับเงินจากระบบได้ เพื่อให้ลดการกรอกข้อมูลซ้ำและจัดเก็บเอกสารเป็นระบบ | ฝ่ายบัญชี | ส่งมอบแล้ว (Phase 2 — ใบเสร็จภายใน; e-Tax เลื่อน) | แยกการรับชำระและออกเลขใบเสร็จภายในก่อน ส่วนใบกำกับภาษี/e-Tax รอข้อกำหนดทางบัญชีและภาษี |
| 8 | **P3** | **ในฐานะฝ่ายการตลาด** ฉันต้องการให้แขกจองห้องผ่านเว็บไซต์โรงแรมโดยตรง เพื่อเพิ่มยอดจองตรง | ฝ่ายการตลาด | ส่งมอบแล้ว (Phase 3 — ใช้ `PENDING` hold + `confirm-and-pay`; Payment Gateway เลื่อน) | ใช้สต็อกห้องว่างชุดเดียวกับหลังบ้านและมีระบบถือห้อง 15 นาทีป้องกันการจองซ้อน |
| 9 | **P3** | **ในฐานะเจ้าของโรงแรม** ฉันต้องการเชื่อมต่อ Agoda และ Booking.com เพื่อซิงก์ห้องว่างและการจองโดยอัตโนมัติ | เจ้าของโรงแรม | ส่งมอบแล้ว (Phase 3 — Webhook/HMAC/iCal/Simulated Sync; Live Partner API เลื่อน) | วางโครงสร้างการรับจองแบบ Idempotent และกันจองซ้อนด้วย Constraint เดียวกัน ก่อนเชื่อม Production Credentials จริง |

### หลักคิดการจัดลำดับ

ใช้ 3 คำถามตัดสินแต่ละคำขอตามลำดับ:

1. **แก้ปัญหาที่ทำให้เสียเงินหรือเสียหน้าอยู่ตอนนี้หรือไม่** (จองซ้อน, ห้องพร้อมช้า, ทำรายงานมือ)
2. **เป็นเงื่อนไขที่ต้องมีก่อนระบบจะใช้งานจริงได้หรือไม่** (ย้ายข้อมูล 400 รายการจาก Excel และ Housekeeping Board เพื่อให้เปลี่ยนห้องจาก `DIRTY` เป็น `CLEAN` ก่อน Check-in ได้)
3. **ต้นทุนและความเสี่ยงเทียบกับเวลาเริ่มต้นคุ้มหรือไม่** (แยก Core ให้เสถียรก่อน แล้วค่อยต่อยอดรายงาน ใบเสร็จ Direct Booking และ OTA บนฐานข้อมูลเดียวกัน)

### การแมปคำขอเดิมของผู้เกี่ยวข้อง → Backlog

| คำขอเดิม (ตามที่แต่ละคนพูด) | ผู้ขอ | Backlog ข้อที่ | แผนเดิม (MVP) | สถานะปัจจุบัน |
| --- | --- | :---: | --- | --- |
| "อยากเห็นในหน้าเดียวว่าวันไหนห้องไหนว่าง" | พนักงานต้อนรับ | 1 | MVP | ส่งมอบแล้ว (MVP) |
| "อยากเช็คอินให้เสร็จเร็วๆ แขกจะได้ไม่ต้องรอ" | พนักงานต้อนรับ | 3 | MVP | ส่งมอบแล้ว (MVP) |
| "อยากรู้ทันทีว่าห้องไหนเช็คเอาท์แล้ว ต้องทำความสะอาด" | แม่บ้าน | 5 | MVP | ส่งมอบแล้ว (MVP) |
| "การจองล่วงหน้า 400 รายการใน Excel ต้องย้ายเข้ามาด้วย" | ผู้จัดการ | 4 | MVP | ส่งมอบแล้ว (MVP) |
| "อยากเห็น occupancy และรายได้รายเดือนโดยไม่ต้องทำ Excel เอง" | ผู้จัดการ | 6 | Phase 2 | ส่งมอบแล้ว (Phase 2) |
| "อยากออกใบเสร็จจากระบบได้เลย" | ฝ่ายบัญชี | 7 | Phase 2 | ส่งมอบแล้ว (Phase 2 — ใบเสร็จภายใน) |
| "อยากมีหน้าให้แขกจองตรงบนเว็บโรงแรม" | ฝ่ายการตลาด | 8 | Phase 3 | ส่งมอบแล้ว (Phase 3 — `/book`) |
| "อยากให้เชื่อมกับ Agoda และ Booking.com" | เจ้าของ | 9 | Phase 3 | ส่งมอบแล้ว (Phase 3 — `/channels`) |

### ข้อขัดแย้งระหว่างคำขอและวิธีตัดสิน

| คำขอที่ขัดกัน | วิธีตัดสิน |
| --- | --- |
| พนักงานต้อนรับอยากเช็คอินเร็ว ↔ ห้องต้อง `CLEAN` ก่อนเช็คอิน (ฝั่งแม่บ้าน) | คงกฎ `CLEAN` ก่อนเช็คอิน เพราะการให้แขกเข้าห้องที่ยังไม่สะอาดเสียหายกว่าการรอ และแก้ความเร็วด้วยรายการ "แขกที่มาถึงวันนี้" + ข้อความ `ROOM_NOT_READY` ที่บอกสถานะห้องชัดเจน |
| เจ้าของอยากเชื่อม OTA ↔ ต้องลดการจองซ้อน | ทำระบบกันจองซ้อนใน PMS ให้แน่นก่อน จากนั้นจึงเพิ่ม OTA Ingestion ที่ผ่าน Exclusion Constraint เดียวกันและใช้ `(source, external_booking_id)` ป้องกันซ้ำ |
| ฝ่ายการตลาดอยากเปิดหน้าจองสาธารณะ ↔ ระบบยังไม่มี Payment Gateway จริง | ใช้กลไกถือห้อง `PENDING` 15 นาที (`hold_expires_at`) ร่วมกับ `confirm-and-pay` เพื่อให้จองตรงบนสต็อกเดียวกันได้โดยไม่ค้างห้องว่างทิ้งไว้ และพร้อมต่อ Payment Gateway ในอนาคต |
| ผู้จัดการอยากได้รายงานเร็ว ↔ นิยาม occupancy/รายได้ต้องชัดเจน | กำหนดนิยามมาตรฐาน (Booked Occupancy จากรายการที่ไม่ใช่ `CANCELLED` และรายได้ตามคืนที่เข้าพักในเดือนนั้น) และแสดงแยกตามช่องทางอย่างโปร่งใส |

---

## 2. ขอบเขต MVP, สิ่งที่ส่งมอบเพิ่ม และแผนพัฒนาถัดไป

### 2.1 MVP Scope (Phase 1: P0 + P1 — แกนหลักที่ต้องมีก่อน Go-Live)

1. **จัดการประเภทห้องและห้องพัก 30 ห้อง**
   - Standard: ห้อง 101–118 จำนวน 18 ห้อง ราคาตั้งต้น 1,200 บาท/คืน
   - Deluxe: ห้อง 201–210 จำนวน 10 ห้อง ราคาตั้งต้น 1,800 บาท/คืน
   - Suite: ห้อง 301–302 จำนวน 2 ห้อง ราคาตั้งต้น 3,500 บาท/คืน
   - ห้องแต่ละห้องมีเลขห้องไม่ซ้ำ ประเภทห้อง และสถานะเปิด/ปิดให้บริการ (`ACTIVE` / `OUT_OF_SERVICE`)
2. **ค้นหาห้องว่างและ Room Matrix**
   - ค้นหาตามช่วงวันเช็คอิน/เช็คเอาท์ และดูตารางห้องพักทั้ง 30 ห้องในหน้าเดียว
   - รายการ `CANCELLED` ไม่นับเป็นการจองที่ครอบครองห้อง และอนุญาต Same-day Turnover (วันเช็คเอาท์ของรายการหนึ่งตรงกับวันเช็คอินของรายการถัดไปได้)
3. **จัดการการจอง (CRUD) และป้องกันการจองซ้ำระดับ API + Database**
   - สร้าง ดู แก้ไข และยกเลิกการจอง พร้อมตรวจข้อมูลทั้ง Frontend และ Backend
   - ตรวจการจองทับซ้อนใน Backend และป้องกันขั้นสุดท้ายด้วย PostgreSQL Exclusion Constraint ภายใต้ Database Transaction
4. **วงจรสถานะการเข้าพัก (Check-in / Check-out)**
   - รองรับ `CONFIRMED → CHECKED_IN → CHECKED_OUT` และ `CONFIRMED → CANCELLED`
   - มีรายการ "แขกที่มาถึงวันนี้" และ "แขกที่ออกวันนี้" (`checkInOn` / `checkOutOn`) ให้ทำรายการได้จากแถวเดียว
   - ห้ามย้อน `CHECKED_OUT` กลับเป็นสถานะก่อนหน้าโดยตรง
5. **การคำนวณราคาและ Price Snapshot**
   - จำนวนคืน = วันเช็คเอาท์ − วันเช็คอิน และยอดค่าห้อง = จำนวนคืน × ราคาต่อคืน ณ เวลาที่จอง
   - Backend เป็นผู้คำนวณราคาทั้งหมด ไม่เชื่อถือยอดรวมที่ส่งมาจาก Client
6. **CSV Import สำหรับข้อมูลเดิม 400 รายการ**
   - รองรับไฟล์ CSV ตาม Template (`samples/reservations-template.csv`)
   - มีขั้นตอน Preview และตรวจข้อมูลก่อน Commit แสดงผลทุกแถวว่า `IMPORTED` หรือ `FAILED` พร้อมเหตุผล ตรวจห้อง/วันซ้ำทั้งภายในไฟล์และกับข้อมูลในระบบ
7. **Housekeeping Board**
   - แสดงห้อง `DIRTY`, `CLEANING`, `CLEAN` และเปลี่ยนสถานะได้
   - เมื่อ Check-out สำเร็จ ห้องเปลี่ยนเป็น `DIRTY` ใน Transaction เดียวกัน พร้อมบันทึก `housekeeping_logs`
   - หน้าจออัปเดตอัตโนมัติผ่าน Polling ทุก 5 วินาที และห้าม Check-in แขกใหม่จนกว่าห้องจะเป็น `CLEAN`

### 2.2 สิ่งที่ส่งมอบเพิ่มหลัง MVP (Delivered Post-MVP: Phase 2 & Phase 3)

หลังจากแกนหลัก MVP เสถียรและผ่านการทดสอบครบถ้วน ระบบได้พัฒนาต่อยอดและส่งมอบฟีเจอร์ Phase 2–3 เพิ่มเติมบนโครงสร้างเดียวกัน:

1. **Overview Dashboard & Monthly Reports (`/reports`) + CSV Export (Phase 2)**
   - สรุปภาพรวมการดำเนินงานรายวันและรายงานรายเดือน (Booked Occupancy, Room Nights, Revenue) พร้อมส่งออกเป็นไฟล์ CSV เพื่อลดเวลาทำรายงานมือของผู้จัดการ
2. **Payments & Receipts (`/accounting`) (Phase 2)**
   - บันทึกการรับชำระเงินรองรับวิธี `CASH`, `CARD`, `TRANSFER` พร้อมเชื่อมกับรายการจอง
   - ออกใบเสร็จรับเงินภายในพร้อมเลขที่เอกสารรันตามวัน (`RCP-YYYYMMDD-NNNN` ผ่าน `receipt_counters`) และมุมมองสำหรับพิมพ์
3. **Direct Guest Booking (`/book`) (Phase 3)**
   - หน้าจองสำหรับแขกภายนอกพร้อมแกลเลอรีรูปห้องพักและ UX ที่ปรับให้ใช้งานบนมือถือได้สะดวก
   - ใช้กลไกถือห้องชั่วคราว `PENDING` 15 นาที (`hold_expires_at`) หากไม่ยืนยันทันเวลาระบบจะยกเลิกเป็น `CANCELLED` และคืนห้องอัตโนมัติ
   - รองรับขั้นตอน `confirm-and-pay` แบบ Atomic เพื่อยืนยันการจองและบันทึกการชำระเงินในคราวเดียว
4. **OTA Channel Integration (`/channels`) (Phase 3)**
   - รองรับช่องทาง **Agoda** และ **Booking.com** ผ่านตาราง `ota_channels`, `ota_room_mappings`, `ota_sync_logs`
   - รองรับ Inbound Webhook พร้อมตรวจลายเซ็น HMAC, การซิงก์จำลอง (Simulated Sync), การส่งออกปฏิทิน iCal และป้องกันการนำเข้าซ้ำด้วย `(source, external_booking_id)`
5. **Unified Channel Revenue Attribution (Phase 3)**
   - จำแนกแหล่งที่มาของการจองและรายได้ครบทุกช่องทาง: `DIRECT` (เว็บโรงแรม), `MANUAL` (เคาน์เตอร์/โทรศัพท์), `WALK_IN` (แขกเดินเข้ามาหน้าเคาน์เตอร์), `AGODA`, `BOOKING_COM` (และ `EXCEL_IMPORT` สำหรับข้อมูลที่ย้ายมาจาก Excel เดิม)

### 2.3 สิ่งที่ยังเลื่อนไว้ (Future Roadmap) และแนวทางสื่อสารกับผู้เกี่ยวข้อง

รายการที่ยังไม่รวมในเวอร์ชันปัจจุบัน เนื่องจากต้องอาศัยข้อมูลธุรกิจ สัญญาคู่ค้า หรือข้อกำหนดกฎหมายเพิ่มเติม:

- **Authentication & Role-Based Access Control (RBAC):** แยกสิทธิ์ Front Desk, Housekeeping, Manager, Accounting และ Audit Log รายบุคคล (ปัจจุบันแนะนำให้รันในเครือข่ายภายในหรือหลัง Reverse Proxy ที่มี Access Control)
- **Live Production OTA Partner Credentials:** การเชื่อมต่อ API จริงของ Agoda/Booking.com หรือ Channel Manager เชิงพาณิชย์ (ต้องมี Partner Contract, Credentials และ Certification)
- **Online Payment Gateway:** การตัดบัตรเครดิต/PromptPay QR อัตโนมัติพร้อม Webhook ยืนยันยอดจากผู้ให้บริการชำระเงิน
- **Official Thai Tax Invoice / e-Tax Invoice:** ใบกำกับภาษีเต็มรูป/อย่างย่อ VAT 7%, Service Charge และ e-Tax ตามข้อกำหนดกรมสรรพากร
- **Early Check-out Policy & Operational Enhancements:** กติกาการคืนห้อง/คำนวณเงินคืนเมื่อเช็คเอาท์ก่อนกำหนด, สถานะ No-show, Maintenance Calendar แบบระบุช่วงวันล่วงหน้า และ Rate Periods ตามฤดูกาล

**แนวทางสื่อสารกับผู้เกี่ยวข้องสำหรับส่วนที่ยังเลื่อนไว้:**

- **ผู้บริหาร / ฝ่ายไอที (Authentication & RBAC):**
  > "ระบบตอนนี้พร้อมใช้งานครบทั้ง Front Desk, แม่บ้าน, รายงาน, การรับชำระ และช่องทางจองแล้วครับ แต่ยังไม่ได้แยกบัญชีผู้ใช้และสิทธิ์ตามตำแหน่ง จึงแนะนำให้ใช้งานในเครือข่ายภายในก่อน แล้วเพิ่มระบบ Login/RBAC เป็นลำดับแรกก่อนเปิดใช้งานสาธารณะเต็มรูปแบบครับ"
- **ฝ่ายบัญชี (ใบกำกับภาษี / e-Tax):**
  > "ตอนนี้ระบบบันทึกการรับชำระและออกใบเสร็จรับเงินภายในพร้อมเลขที่เอกสารรันอัตโนมัติได้แล้วครับ ส่วนใบกำกับภาษีเต็มรูป การคิด VAT/Service Charge และ e-Tax จะเพิ่มเติมทันทีหลังฝ่ายบัญชียืนยันแบบฟอร์มและเงื่อนไขทางภาษีครับ"
- **ฝ่ายการตลาด (Online Payment Gateway):**
  > "หน้าจองตรง `/book` พร้อมให้แขกเลือกห้องและถือห้อง 15 นาทีเพื่อกันจองซ้อนแล้วครับ ขั้นถัดไปคือเชื่อมต่อ Payment Gateway จริง (เช่น PromptPay QR หรือบัตรเครดิต) เมื่อโรงแรมเปิดบัญชีร้านค้ากับผู้ให้บริการเรียบร้อยครับ"
- **เจ้าของโรงแรม (Live OTA Credentials):**
  > "ระบบรองรับการผูกประเภทห้อง Agoda/Booking.com, Webhook, HMAC, iCal และป้องกันการจองซ้ำข้ามช่องทางครบแล้วครับ เมื่อโรงแรมได้สิทธิ์ Partner API หรือ Channel Manager จริง ก็สามารถเสียบ Credentials เข้ากับโครงสร้างเดิมได้ทันทีโดยไม่ต้องรื้อระบบครับ"

---

## 3. Acceptance Criteria (เงื่อนไขการตรวจรับงาน)

### Story 1: ค้นหาห้องว่างและป้องกันการจองซ้อน

- **Given:** ห้อง `205` มีรายการจอง `CONFIRMED` (หรือ `PENDING` ที่ยังไม่หมดอายุ) วันที่ `2026-12-24` ถึง `2026-12-27`
- **When:** พนักงานส่ง API เพื่อจองห้อง `205` วันที่ `2026-12-26` ถึง `2026-12-28`
- **Then:** API ตอบ `409 Conflict` พร้อมข้อความว่าห้องไม่ว่าง และไม่มีรายการใหม่ถูกบันทึก
- **And — Same-day Turnover:** เมื่อจองห้อง `205` วันที่ `2026-12-27` ถึง `2026-12-30` ระบบอนุญาตให้สร้างการจองได้ หากไม่มีรายการอื่นทับซ้อน
- **And — Cancelled:** เมื่อรายการเดิมถูกยกเลิกเป็น `CANCELLED` (หรือ `PENDING` หมดอายุ 15 นาทีและถูกปรับเป็น `CANCELLED`) ห้องสามารถถูกจองในช่วงวันดังกล่าวได้
- **And — Concurrent Request:** เมื่อมีคำขอจองห้องเดียวกันและช่วงวันที่ทับซ้อนกันเข้ามาพร้อมกัน 2 คำขอ ต้องมีเพียง 1 คำขอที่สำเร็จ อีกคำขอต้องได้ `409 Conflict` โดยไม่มีข้อมูลจองซ้อนในฐานข้อมูล

### Story 2: สร้างการจองและคำนวณยอดรวม

- **Given:** ห้อง `301` (Suite) มีราคาตั้งต้น 3,500 บาท/คืน และว่างในช่วงวันที่ `2026-12-20` ถึง `2026-12-23`
- **When:** พนักงานกรอกชื่อ `สมชาย ใจดี`, เช็คอิน `2026-12-20`, เช็คเอาท์ `2026-12-23` และจำนวนผู้เข้าพัก `2` แล้วบันทึก
- **Then:** ระบบคำนวณ 3 คืน และบันทึก `nightly_rate = 3500.00` และ `total_amount = 10500.00`
- **And — Price Snapshot:** หากราคามาตรฐานของ Suite เปลี่ยนภายหลัง รายการจองเดิมยังคงใช้ `nightly_rate` ที่บันทึกไว้
- **And — Validation:** หากชื่อแขกว่าง วันเช็คเอาท์ไม่หลังวันเช็คอิน หรือจำนวนผู้เข้าพักน้อยกว่า 1 ทั้ง Frontend และ API ต้องปฏิเสธข้อมูล โดย API ตอบ `400 Bad Request`

### Story 3: เปลี่ยนสถานะการจองและอัปเดตงานแม่บ้าน

- **Given:** ห้อง `101` มีรายการจอง `CHECKED_IN` และสถานะความสะอาดเป็น `CLEAN`
- **When:** พนักงานทำ Check-out สำเร็จ
- **Then:** สถานะการจองเปลี่ยนเป็น `CHECKED_OUT` และสถานะห้องเปลี่ยนเป็น `DIRTY` พร้อมบันทึกประวัติใน `housekeeping_logs` โดยทั้งสองการเปลี่ยนต้องสำเร็จหรือ Rollback พร้อมกัน
- **When:** แม่บ้านเปลี่ยนสถานะจาก `DIRTY` เป็น `CLEANING` และต่อมาเป็น `CLEAN`
- **Then:** Housekeeping Board แสดงสถานะใหม่ภายใน 10 วินาทีโดยไม่ต้องให้ผู้ใช้กด Refresh เอง (Polling ทุก 5 วินาที)
- **And:** ระบบไม่อนุญาตให้ Check-in แขกใหม่จนกว่าห้องจะเป็น `CLEAN` โดย API ตอบ `409 ROOM_NOT_READY` พร้อมเลขห้องและสถานะความสะอาดปัจจุบันใน `error.details` และไม่เปลี่ยนสถานะการจอง

### Story 4: นำเข้าการจองจาก CSV

- **Given:** ผู้จัดการอัปโหลด CSV ที่มีข้อมูลการจอง 400 แถว
- **When:** ระบบตรวจสอบไฟล์และแสดง Preview
- **Then:** ระบบแสดงจำนวนแถวทั้งหมด แถวที่ผ่าน แถวที่มีข้อผิดพลาด และสาเหตุของแต่ละแถวก่อนยืนยัน
- **And:** หลังยืนยันนำเข้า ทุกแถวต้องมีผลลัพธ์ตรวจสอบได้ว่า `IMPORTED` หรือ `FAILED` พร้อมเหตุผล โดยไม่ปล่อยให้แถวหายไปเงียบ ๆ
- **And:** หากพบห้องหรือช่วงวันที่ซ้ำกับข้อมูลที่มีอยู่หรือซ้ำกันเองในไฟล์ ระบบต้องไม่สร้างรายการจองซ้อน

### Story 5: เช็คอินจากรายการแขกที่มาถึงวันนี้

- **Given:** วันที่ `2026-12-27` มีรายการ `CONFIRMED` ที่ `checkIn` เป็นวันนั้น 2 รายการ (ห้อง `205` สถานะ `CLEAN` และห้อง `206` สถานะ `DIRTY`) และรายการ `CONFIRMED` ที่ `checkIn` เป็นวันอื่น 1 รายการ
- **When:** พนักงานเปิดรายการแขกที่มาถึงวันนี้ (`GET /api/reservations?checkInOn=2026-12-27&status=CONFIRMED`)
- **Then:** เห็นเฉพาะ 2 รายการของวันนั้น พร้อมเลขห้องและสถานะความสะอาดของห้อง
- **When:** กดเช็คอินห้อง `205`
- **Then:** สถานะเป็น `CHECKED_IN` และบันทึก `checkinAt`
- **When:** กดเช็คอินห้อง `206`
- **Then:** API ตอบ `409 ROOM_NOT_READY` หน้าจอแสดงว่าห้อง `206` ยัง `DIRTY` และรายการยังเป็น `CONFIRMED`

### Story 6: ข้อมูลผิดไม่ทำให้ระบบพัง

- **Given:** ระบบมีห้อง `101`–`302` ตาม Seed และห้อง `107` ถูกตั้งเป็น `OUT_OF_SERVICE`
- **When:** ส่ง `POST /api/reservations` ด้วยวันที่ `2026-13-45` หรือรูปแบบวันที่ผิด
- **Then:** API ตอบ `400 VALIDATION_ERROR` ไม่ใช่ `500` และไม่มีรายการถูกสร้าง
- **When:** ส่งจองด้วย `roomId` ที่ไม่มีอยู่
- **Then:** API ตอบ `404 ROOM_NOT_FOUND`
- **When:** ส่งจองห้อง `107`
- **Then:** API ตอบ `409 ROOM_NOT_BOOKABLE`
- **When:** ส่ง `nightlyRate`, `totalAmount` หรือ `status` ที่ผิดกฎมาจาก Client
- **Then:** ระบบไม่เชื่อถือยอดรวมจาก Client และคำนวณจากราคาห้องและวันที่ที่ฝั่ง Server

---

## 4. ตัวชี้วัดความสำเร็จ (Success Metrics หลังใช้งาน 1 เดือน)

1. **Double Booking = 0 เหตุการณ์/เดือน**
   - วัดจำนวนเหตุการณ์ที่มีการจองซ้อนในข้อมูลจริง (จากเดิม 2–3 ครั้ง/เดือน) ไม่นับจำนวนคำขอ API ที่ถูกปฏิเสธด้วย `409 Conflict` เพราะการปฏิเสธคำขอชนกันคือการทำงานที่ถูกต้องของระบบ
2. **Room Turnaround Time ลดลงอย่างน้อย 50%**
   - วัดเวลาเฉลี่ยตั้งแต่ Front Desk ทำ Check-out (`checkout_at`) จนแม่บ้านเปลี่ยนห้องเป็น `CLEAN` (`housekeeping_logs.created_at`) เปรียบเทียบกับค่า Baseline ที่เก็บก่อน Go-Live
3. **ประสิทธิภาพรายงานรายเดือนและความสมบูรณ์ของการย้ายข้อมูล**
   - **Monthly Report Time:** ลดเวลาจัดทำรายงาน Occupancy และรายได้รายเดือนของผู้จัดการจาก 3 ชั่วโมง/เดือน เหลือไม่เกิน 15 นาที/เดือน ผ่านหน้า `/reports` และ CSV Export
   - **CSV Migration & Adoption:** ข้อมูลเดิมทั้ง 400 แถวถูกจัดประเภทครบ 100% (`IMPORTED` หรือ `FAILED` พร้อมเหตุผล ไม่มีแถวตกหล่น) และหลัง Go-Live อย่างน้อย 95% ของการจองใหม่ถูกบันทึกใน PMS โดยไม่ต้องบันทึกซ้ำใน Excel/ไวท์บอร์ด

---

## 5. คำถามที่ยังค้างและสมมติฐานที่ใช้

### 5.1 คำถามที่จะถามผู้เกี่ยวข้องเพิ่มเติม

1. **เวลา Check-in / Check-out และ Late Check-out:** โรงแรมกำหนดเวลากี่โมง และกรณี Late Check-out ต้องบล็อกห้องหรือคิดค่าบริการเพิ่มอย่างไร?
2. **จำนวนผู้เข้าพักสูงสุด:** Standard, Deluxe และ Suite รองรับผู้เข้าพักสูงสุดกี่คน? (โจทย์ไม่ได้ระบุ จึงยังไม่ล็อกเพดานเอง)
3. **ค่าใช้จ่ายเพิ่มเติมและภาษี:** เตียงเสริม, VAT 7% และ Service Charge คิดอย่างไร และใบกำกับภาษี/e-Tax ต้องรองรับรูปแบบใด?
4. **ไฟล์ Excel เดิม:** มีหัวคอลัมน์และรูปแบบวันที่อย่างไร ใช้ปี ค.ศ. หรือ พ.ศ. และมีรายการซ้อนกันอยู่เดิมกี่รายการ?
5. **Housekeeping SLA และอุปกรณ์:** แม่บ้านใช้มือถือหรือแท็บเล็ต และตั้งเป้าทำความสะอาดหลัง Check-out ภายในกี่นาที?
6. **สิทธิ์การเข้าถึงระบบ:** ต้องการแยกสิทธิ์ Front Desk, Housekeeping, Manager, Accounting อย่างไร และจะติดตั้งระบบบนเครือข่ายภายในหรือคลาวด์?
7. **นิยามรายงานทางบัญชี:** Occupancy ต้องการนับเฉพาะห้องที่เข้าพักจริง (Actual) ควบคู่กับ Booked Occupancy หรือไม่ และรายได้ต้องการนับตามคืนที่เข้าพักหรือตามวันที่รับชำระเงิน?
8. **OTA Production & Payment Gateway:** โรงแรมมีสัญญา Partner API ของ Agoda/Booking.com (หรือ Channel Manager) และบัญชี Payment Gateway เจ้าใดอยู่แล้วหรือไม่?
9. **แขกเช็คเอาท์ก่อนกำหนด (Early Check-out):** ต้องคืนห้องให้ขายต่อได้ทันทีหรือไม่ และคิดค่าห้องตามคืนที่อยู่จริงหรือตามที่จองไว้?
10. **แขกไม่มาตามนัด (No-show) และการขยายวันพัก:** โรงแรมมีนโยบายเก็บค่าปรับหรือต้องการสถานะ `NO_SHOW` แยกจาก `CANCELLED` หรือไม่?

### 5.2 สมมติฐานที่ใช้แทนไปก่อน

- **ราคาและภาษี:** ระบบคิดค่าห้อง = จำนวนคืน × ราคาต่อคืน ยังไม่รวมเตียงเสริม VAT หรือ Service Charge จนกว่าจะยืนยันเงื่อนไขทางบัญชี
- **Price Snapshot:** คัดลอกราคาต่อคืนไปเก็บในรายการจอง (`nightly_rate`) เพื่อไม่ให้การเปลี่ยนราคาห้องในอนาคตกระทบรายการจองเดิม
- **จำนวนคืน:** คำนวณจาก `check_out - check_in` ไม่เก็บคอลัมน์ `nights` ซ้ำ เพื่อหลีกเลี่ยงข้อมูลไม่ตรงกัน
- **วันที่และเวลา:** ใช้ชนิด `DATE` และรูปแบบ `YYYY-MM-DD` สำหรับวัน Check-in/Check-out เพื่อไม่ให้เกิดปัญหา Timezone Shift ส่วนเวลาเหตุการณ์จริง (`checkin_at`, `checkout_at`, `paid_at`, `hold_expires_at`) ใช้ `TIMESTAMPTZ` แสดงผลตาม Timezone ของโรงแรม (`Asia/Bangkok`)
- **การจองซ้อน:** ใช้ช่วงวันที่แบบ `[check_in, check_out)` รวมวันเข้าพักแต่ไม่รวมวันเช็คเอาท์ จึงรองรับ Same-day Turnover ได้โดยธรรมชาติ
- **การถือห้องชั่วคราว (`PENDING`):** การจองที่ถือห้องชั่วคราวมีอายุ 15 นาที (`hold_expires_at`) และบล็อกห้องเหมือน `CONFIRMED` เพื่อกันจองซ้อน เมื่อหมดอายุระบบจะปรับเป็น `CANCELLED` เพื่อคืนสต็อกอัตโนมัติ
- **การติดต่อแขกและจำนวนผู้เข้าพัก:** ชื่อแขกเป็นข้อมูลบังคับ เบอร์โทร/อีเมลเป็นข้อมูลเสริม และตรวจจำนวนผู้เข้าพักมากกว่า 0 โดยยังไม่ล็อกเพดานสูงสุดต่อประเภทห้อง
- **ห้องปิดปรับปรุง:** ใช้สถานะ `OUT_OF_SERVICE` ปิดห้องจากการจองแบบง่าย หากต้องบล็อกห้องเฉพาะช่วงวันในอนาคตจะเพิ่มตาราง `maintenance_blocks`
- **เช็คเอาท์ก่อนกำหนด / ไม่มาตามนัด:** คงช่วงวันและยอดเดิมของการจองเมื่อเช็คเอาท์ก่อนกำหนด (คืนที่เหลือยังไม่เปิดขายอัตโนมัติ) และใช้การยกเลิกด้วยมือ (`CONFIRMED → CANCELLED`) สำหรับ No-show
- **CSV Import:** รองรับไฟล์ UTF-8 (มีหรือไม่มี BOM) รูปแบบวันที่ `YYYY-MM-DD` ตามตัวอย่างใน `samples/reservations-template.csv` แถวที่รูปแบบผิดจะถูกทำเครื่องหมายไม่ผ่านพร้อมเหตุผลโดยไม่เดาค่าแทนผู้ใช้
- **Authentication:** ยังไม่มีระบบ Login ตามเงื่อนไข MVP จึงไม่ควรเปิด Backend สู่สาธารณะโดยไม่มีชั้นป้องกันเครือข่ายหรือ Reverse Proxy Auth

---

## 6. Database Design และกฎข้อมูลสำคัญ

ใช้ **PostgreSQL** เป็น Relational Database โดยออกแบบให้แต่ละตารางมีหน้าที่ชัดเจน และให้ Database เป็นด่านสุดท้ายในการป้องกันการจองซ้ำและความถูกต้องของยอดเงิน

### 6.1 ตารางหลักในระบบปัจจุบัน

| ตาราง | หน้าที่ | ฟิลด์สำคัญ |
| --- | --- | --- |
| `room_types` | ประเภทห้องและราคามาตรฐาน | `id`, `code`, `name`, `base_price` |
| `rooms` | ห้องพักจริงแต่ละห้อง | `id`, `room_number`, `room_type_id`, `is_active`, `operational_status`, `housekeeping_status` |
| `guests` | ข้อมูลแขก | `id`, `full_name`, `phone`, `email` |
| `reservations` | การจองและการเข้าพัก | `id`, `reservation_code`, `room_id`, `guest_id`, `guest_name_snapshot`, `phone_snapshot`, `email_snapshot`, `check_in`, `check_out`, `guest_count`, `nightly_rate`, `total_amount`, `status`, `source`, `external_booking_id`, `notes`, `hold_expires_at`, `checkin_at`, `checkout_at`, `import_batch_id` |
| `housekeeping_logs` | ประวัติการเปลี่ยนสถานะความสะอาด | `id`, `room_id`, `previous_status`, `new_status`, `changed_by`, `created_at` |
| `import_batches` | สรุปการนำเข้า CSV แต่ละครั้ง | `id`, `file_name`, `status`, `total_rows`, `imported_rows`, `failed_rows`, `committed_at` |
| `import_batch_rows` | ผลตรวจสอบแถว CSV แต่ละแถว | `id`, `batch_id`, `row_number`, `raw_data`, `result`, `error_codes`, `error_message`, `reservation_id` |
| `payments` | รายการรับชำระเงินและการออกใบเสร็จ | `id`, `payment_no`, `reservation_id`, `amount`, `method`, `paid_at`, `receipt_issued`, `receipt_no`, `receipt_issued_at` |
| `receipt_counters` | ตัวนับเลขใบเสร็จรายวัน (`RCP-YYYYMMDD-NNNN`) | `day`, `counter` |
| `ota_channels` | การตั้งค่าและสถานะซิงก์ของช่องทาง OTA | `id`, `code`, `name`, `enabled`, `property_id`, `last_sync_at`, `last_sync_status` |
| `ota_room_mappings` | การจับคู่ประเภทห้อง PMS กับ OTA | `id`, `channel_id`, `room_type_id`, `external_room_type_id`, `external_rate_plan_id` |
| `ota_sync_logs` | ประวัติการรับ/ส่งข้อมูล OTA | `id`, `channel_id`, `direction`, `status`, `external_booking_id`, `reservation_id`, `summary`, `error_code`, `payload` |

### 6.2 ER Diagram

```mermaid
erDiagram
    ROOM_TYPES ||--o{ ROOMS : contains
    ROOMS ||--o{ RESERVATIONS : has
    GUESTS ||--o{ RESERVATIONS : makes
    ROOMS ||--o{ HOUSEKEEPING_LOGS : tracks
    IMPORT_BATCHES ||--o{ IMPORT_BATCH_ROWS : contains
    IMPORT_BATCHES ||--o{ RESERVATIONS : imports
    RESERVATIONS ||--o{ IMPORT_BATCH_ROWS : result_of
    RESERVATIONS ||--o{ PAYMENTS : paid_by
    OTA_CHANNELS ||--o{ OTA_ROOM_MAPPINGS : maps
    ROOM_TYPES ||--o{ OTA_ROOM_MAPPINGS : mapped_to
    OTA_CHANNELS ||--o{ OTA_SYNC_LOGS : records
    RESERVATIONS ||--o{ OTA_SYNC_LOGS : referenced_by

    ROOM_TYPES {
        int id PK
        varchar code UK
        varchar name
        numeric base_price
    }
    ROOMS {
        int id PK
        varchar room_number UK
        int room_type_id FK
        varchar operational_status
        varchar housekeeping_status
    }
    GUESTS {
        int id PK
        varchar full_name
        varchar phone
        varchar email
    }
    RESERVATIONS {
        int id PK
        varchar reservation_code UK
        int room_id FK
        int guest_id FK
        date check_in
        date check_out
        numeric nightly_rate
        numeric total_amount
        varchar status
        varchar source
        varchar external_booking_id
        timestamptz hold_expires_at
    }
    HOUSEKEEPING_LOGS {
        int id PK
        int room_id FK
        varchar previous_status
        varchar new_status
    }
    IMPORT_BATCHES {
        int id PK
        varchar file_name
        varchar status
    }
    IMPORT_BATCH_ROWS {
        int id PK
        int batch_id FK
        int reservation_id FK
        int row_number
        varchar result
    }
    PAYMENTS {
        int id PK
        varchar payment_no UK
        int reservation_id FK
        numeric amount
        varchar method
        varchar receipt_no UK
    }
    OTA_CHANNELS {
        int id PK
        varchar code UK
        varchar name
        boolean enabled
    }
    OTA_ROOM_MAPPINGS {
        int id PK
        int channel_id FK
        int room_type_id FK
        varchar external_room_type_id
    }
    OTA_SYNC_LOGS {
        int id PK
        int channel_id FK
        int reservation_id FK
        varchar direction
        varchar status
    }
```

### 6.3 กฎระดับ Database และ Backend

1. `rooms.room_number`, `reservations.reservation_code`, `payments.payment_no` และ `payments.receipt_no` ต้องไม่ซ้ำ
2. `reservations.check_out > reservations.check_in`
3. `guest_count > 0`, `nightly_rate >= 0`, `total_amount >= 0` และ `payments.amount > 0`
4. `total_amount` ต้องเท่ากับจำนวนคืนคูณ `nightly_rate` โดย Backend เป็นผู้คำนวณ และ Database มี `CHECK` constraint ตรวจซ้ำ
5. ใช้ PostgreSQL `EXCLUDE USING gist` ร่วมกับ `btree_gist` และ `daterange(check_in, check_out, '[)')` เพื่อห้ามห้องเดียวกันมีรายการที่ไม่ใช่ `CANCELLED` ทับซ้อนกัน (ครอบคลุมทั้ง `PENDING`, `CONFIRMED`, `CHECKED_IN`, `CHECKED_OUT`)
6. มี `CHECK` constraint บังคับให้ `(status = 'PENDING') = (hold_expires_at IS NOT NULL)` เพื่อไม่ให้เกิดรายการถือห้องค้างโดยไม่มีเวลาหมดอายุ
7. เมื่อ Constraint ปฏิเสธการจองซ้ำ Backend แปลง Database Error เป็น HTTP `409 Conflict`
8. การ Check-out และการเปลี่ยนห้องเป็น `DIRTY` รวมถึงการบันทึก `housekeeping_logs` ทำใน Transaction เดียวกัน เพื่อป้องกันข้อมูลไม่ตรงกัน
9. `housekeeping_status` แยกจากสถานะการจอง ห้องอาจยังจองล่วงหน้าได้แม้ปัจจุบันเป็น `DIRTY` แต่ห้าม Check-in จนกว่าจะ `CLEAN`
10. มี Partial Unique Index บน `reservations (source, external_booking_id) WHERE external_booking_id IS NOT NULL` เพื่อรับประกัน Idempotency เมื่อรับ Webhook จาก OTA ซ้ำ
11. เก็บ `guest_name_snapshot`, `phone_snapshot`, `email_snapshot` และ `nightly_rate` ใน `reservations` เพื่อรักษาข้อมูล ณ เวลาที่จอง แม้ข้อมูลแขกหรือราคามาตรฐานถูกแก้ภายหลัง

### 6.4 นิยามสถานะและแหล่งที่มาของการจอง

**Reservation Status**

| Status | ความหมาย | การเปลี่ยนสถานะที่อนุญาต |
| --- | --- | --- |
| `PENDING` | ถือห้องชั่วคราว (อายุ 15 นาที มี `hold_expires_at`) | ไป `CONFIRMED` (ยืนยัน/ชำระเงิน) หรือ `CANCELLED` (ยกเลิก/หมดอายุ) |
| `CONFIRMED` | ยืนยันการจอง | ไป `CHECKED_IN` หรือ `CANCELLED` |
| `CHECKED_IN` | แขกเข้าพักแล้ว | ไป `CHECKED_OUT` |
| `CHECKED_OUT` | แขกเช็คเอาท์แล้ว | สถานะสิ้นสุด |
| `CANCELLED` | ยกเลิกการจอง | สถานะสิ้นสุด (คืนสต็อกห้องว่าง) |

**Reservation Source (`reservations.source`)**

| Source | ความหมาย |
| --- | --- |
| `MANUAL` | พนักงานรับจองผ่านเคาน์เตอร์หรือโทรศัพท์ |
| `WALK_IN` | แขกเดินเข้ามาติดต่อเข้าพักหน้าเคาน์เตอร์โดยตรง |
| `DIRECT` | แขกจองตรงผ่านหน้าเว็บไซต์โรงแรม (`/book`) |
| `AGODA` | การจองจากช่องทาง Agoda |
| `BOOKING_COM` | การจองจากช่องทาง Booking.com |
| `EXCEL_IMPORT` | การจองเดิมที่นำเข้าผ่านระบบ CSV Import |

**Housekeeping Status:** `CLEAN` (พร้อม Check-in) · `DIRTY` (รอทำความสะอาด) · `CLEANING` (กำลังทำความสะอาด)

**Room Operational Status:** `ACTIVE` (เปิดให้บริการ) · `OUT_OF_SERVICE` (ปิดปรับปรุงชั่วคราว ไม่แสดงเป็นห้องว่างให้จอง)

**Payment Method:** `CASH` · `CARD` · `TRANSFER`

### 6.5 เหตุผลที่ปรับโครงสร้างข้อมูลจากตัวอย่างในโจทย์

โจทย์งานอนุญาตให้ปรับโครงสร้างข้อมูลได้โดยต้องอธิบายเหตุผล:

| ตัวอย่างในโจทย์ | ที่ใช้จริงใน PostgreSQL | เหตุผล |
| --- | --- | --- |
| ชื่อแขก, เบอร์/อีเมล เป็นฟิลด์ในการจอง | ตาราง `guests` + `guest_name_snapshot`, `phone_snapshot`, `email_snapshot` ใน `reservations` | รองรับแขกกลับมาจองซ้ำ ขณะเดียวกันรายการจองเก่ายังคงข้อมูล ณ วันที่จองแม้ข้อมูลแขกถูกแก้ภายหลัง |
| เลขห้องเป็นข้อความ | `room_id` อ้างอิง `rooms` (ซึ่งอ้างอิง `room_types`) | ป้องกันพิมพ์เลขห้องผิด และผูกกับประเภทห้อง ราคาตั้งต้น และสถานะห้องได้โดยตรง |
| ไม่มีราคาในการจอง | `nightly_rate` (Price Snapshot) + `total_amount` | การปรับราคามาตรฐานในอนาคตต้องไม่เปลี่ยนยอดของการจองเดิม |
| เงินเป็นตัวเลขทั่วไป | `NUMERIC(10,2)` / `NUMERIC(12,2)` ใน DB และ Decimal String ใน API | หลีกเลี่ยงปัญหาความคลาดเคลื่อนของ Floating-point ใน JavaScript/JSON |
| เบอร์โทร / อีเมล ช่องเดียว | แยก `phone` และ `email` | ค้นหา ตรวจรูปแบบ และติดต่อแขกได้แม่นยำกว่า |
| สถานะเป็นข้อความไทย | `VARCHAR` + `CHECK` constraint ภาษาอังกฤษตัวพิมพ์ใหญ่ | เทียบค่าในโค้ดและ Database Constraint ได้แน่นอน แล้วแปลเป็นภาษาไทยที่ชั้น UI |
| ไม่มีจำนวนคืน | คำนวณจาก `check_out - check_in` ไม่เก็บซ้ำ | ลดความเสี่ยงที่คอลัมน์จำนวนคืนไม่ตรงกับวันที่จริง |
| ไม่มีรหัสการจอง | `reservation_code` ไม่ซ้ำ | ใช้อ้างอิงกับแขก ใบเสร็จ และการตรวจสอบย้อนหลัง |
| ไม่มีสถานะห้อง | แยก `housekeeping_status` และ `operational_status` ออกจากสถานะการจอง | ห้องที่ไม่มีการจองอาจยังสกปรก (`DIRTY`) หรือปิดปรับปรุง (`OUT_OF_SERVICE`) ได้ |
| ไม่มีข้อมูลขยาย | เพิ่ม `source`, `external_booking_id`, `hold_expires_at`, `checkin_at`, `checkout_at`, `import_batch_id` และตาราง `payments`, `ota_*` | รองรับการวัด Turnaround Time, ตรวจสอบย้อนหลัง CSV Import, รับชำระ/ออกใบเสร็จ, ถือห้อง 15 นาที, OTA Idempotency และการวิเคราะห์รายได้แยกช่องทาง |
| Primary Key | `INTEGER` / `SERIAL` | สอดคล้องกับ JSON `number` โดยไม่ติดข้อจำกัด `BigInt` ใน JavaScript และเพียงพอต่อขนาดโรงแรม |

### 6.6 Index และเคสทดสอบการจองซ้อนที่ยืนยันบน PostgreSQL

**Index หลัก:**
- GiST Exclusion Constraint บน `(room_id, daterange(check_in, check_out, '[)')) WHERE status <> 'CANCELLED'` — ป้องกันจองซ้อนและเร่งการค้นหาช่วงวันที่ทับซ้อน
- `reservations (room_id, check_in, check_out)` — Room Matrix และรายการจองต่อห้อง
- `reservations (check_in)`, `reservations (check_out)`, `reservations (status)` — รายการแขกที่มาถึง/ออกวันนี้และการกรองสถานะ
- Partial Unique Index `reservations (source, external_booking_id) WHERE external_booking_id IS NOT NULL` — ป้องกันการนำเข้า OTA Booking ซ้ำ
- `housekeeping_logs (room_id, created_at DESC)` — ดึงเวลาเปลี่ยนสถานะความสะอาดล่าสุด
- `payments (reservation_id)`, `payments (paid_at)` และ `ota_sync_logs (channel_id, created_at DESC)` — รายงานบัญชีและประวัติการซิงก์ OTA

**เคสทดสอบการจองซ้อน (ช่วง `[check_in, check_out)` ห้อง `205` มีรายการเดิม 24→27 ธ.ค.):**

| เคส | ช่วงที่ขอ | ผลที่ต้องได้ |
| --- | --- | --- |
| เช็คอินวันเดียวกับที่คนก่อนเช็คเอาท์ (Same-day Turnover) | 27→30 | สำเร็จ |
| ทับบางส่วนท้ายช่วง / ต้นช่วง / ภายใน / คลุมทั้งหมด / ช่วงเดียวกันเป๊ะ | 26→28, 22→25, 25→26, 23→29, 24→27 | ชน (`409 Conflict`) |
| ห้องอื่นช่วงเดียวกัน | 24→27 ห้อง 206 | สำเร็จ |
| เช็คเอาท์ = เช็คอิน หรือ เช็คเอาท์ก่อนเช็คอิน | 24→24 หรือ 27→24 | ปฏิเสธ (`400 Bad Request`) |
| รายการเดิมถูกยกเลิก (`CANCELLED`) แล้วจองช่วงเดียวกัน | 24→27 | สำเร็จ |
| แก้ไขการจองเดิมโดยไม่เปลี่ยนวัน | — | สำเร็จ (ไม่ชนตัวเอง) |
| แก้ไขการจองให้ทับรายการอื่น | — | ชน (`409 Conflict`) |
| 2 คำขอเข้ามาพร้อมกัน ช่วงทับกัน (Concurrent) | 1→4 และ 2→5 (ห้องเดียวกัน) | สำเร็จ 1 คำขอ อีกคำขอได้ `409 Conflict` |
| `total_amount` ไม่เท่ากับ จำนวนคืน × `nightly_rate` หรือชื่อแขกว่าง | — | ปฏิเสธโดย Validation / `CHECK` constraint |

---

## 7. โครงสร้างระบบและวิธีตรวจสอบ

รายละเอียดการติดตั้ง การรัน Migration/Seed การเปิดใช้งาน Frontend/Backend และการรันชุดทดสอบอัตโนมัติ (Backend Integration/Concurrency Tests และ Frontend Tests) อยู่ใน `README.md` และโค้ดจริงในโฟลเดอร์ `backend/` และ `frontend/`
