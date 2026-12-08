# Mini PMS — ระบบจัดการห้องพักโรงแรม 30 ห้อง

ระบบบริหารจัดการห้องพักสำหรับโรงแรมขนาดเล็ก (30 ห้อง) ครอบคลุม Front Desk, Housekeeping, บัญชี/ใบเสร็จ, รายงานรายเดือน, ช่องทาง OTA (Agoda & Booking.com โหมดจำลอง + Webhook + iCal) และหน้าจองตรงสำหรับแขก (`/book`)

- **Frontend:** React 19 + Vite + TypeScript + Tailwind CSS + TanStack Query (`frontend/`)
- **Backend:** Node.js + Express 5 + TypeScript + Zod + Prisma (`backend/`)
- **Database:** PostgreSQL 16 (Exclusion Constraint กันจองซ้อนที่ระดับฐานข้อมูล)

> ⚠️ ระบบนี้ **ยังไม่มีระบบ Login / RBAC** ตามขอบเขตปัจจุบัน จึงควรรันบน `localhost` หรือเครือข่ายภายในที่เชื่อถือได้เท่านั้น ห้ามเปิด REST API สู่อินเทอร์เน็ตสาธารณะโดยไม่มีชั้นยืนยันตัวตน

---

## 1. ติดตั้งและรันบนเครื่องใหม่ (ทีละขั้น)

### 1.1 สิ่งที่ต้องมี

| สิ่งที่ต้องมี | เวอร์ชันที่ทดสอบ | หมายเหตุ |
|---|---|---|
| Node.js + npm | Node `v26.13.1`, npm `12.2.3` | ใช้ `npm ci` ตาม lockfile ของแต่ละโฟลเดอร์ |
| PostgreSQL | 16 (ทดสอบ 16.16) | บน Windows ใช้ service `postgresql-x64-16` |
| `psql` | มาจาก PostgreSQL | ถ้าไม่อยู่ใน PATH ใช้ `"C:\Program Files\PostgreSQL\16\bin\psql.exe"` |

ไม่มี `package.json` ที่ root — ติดตั้งและรันแยกที่ `backend/` และ `frontend/`

### 1.2 สร้างฐานข้อมูลและ role

เปิด `psql` ด้วยผู้ใช้ superuser (`postgres`) แล้วรัน:

```sql
CREATE ROLE pms LOGIN PASSWORD 'pms_dev_password';
CREATE DATABASE pms OWNER pms;
CREATE DATABASE pms_test OWNER pms;
```

- `pms` = ฐานข้อมูลพัฒนา/ใช้งาน (รหัสผ่านในตัวอย่างเป็นค่า dev เท่านั้น — เปลี่ยนได้ตามเครื่อง และต้องแก้ให้ตรงกับ `backend/.env`)
- `pms_test` = ฐานข้อมูลสำหรับเทสต์ (ชื่อฐานข้อมูลต้องลงท้ายด้วย `_test` เสมอ เพราะ `backend/tests/helpers/test-env.ts` จะปฏิเสธฐานข้อมูลชื่ออื่น)

### 1.3 ตั้งค่า Backend

```bash
cd backend
npm ci
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
```

ตรวจและแก้ `backend/.env` ให้ตรงกับเครื่องคุณ (ค่าเริ่มต้นตรงกับขั้น 1.2):

```dotenv
DATABASE_URL="postgresql://pms:pms_dev_password@localhost:5432/pms?schema=public"
PORT=4000
TEST_DATABASE_URL="postgresql://pms:pms_dev_password@localhost:5432/pms_test?schema=public"

# Optional OTA Partner API credentials (เว้นว่างไว้เพื่อรันในโหมดจำลอง)
# AGODA_API_KEY=""
# AGODA_WEBHOOK_SECRET=""
# BOOKING_COM_API_KEY=""
# BOOKING_COM_WEBHOOK_SECRET=""
```

จากนั้นสร้าง Prisma Client, รัน migration และ seed ข้อมูลห้อง:

```bash
npx prisma generate
npx prisma migrate deploy
npm run db:seed
```

ผลที่ต้องเห็นจาก seed:

```text
Seeded 30 rooms: { STANDARD: 18, DELUXE: 10, SUITE: 2 }
```

คำสั่งฐานข้อมูลอื่น ๆ:

| คำสั่ง | ทำอะไร |
|---|---|
| `npm run db:migrate` | `prisma migrate dev` — สร้าง migration ใหม่ตอนแก้ schema (เฉพาะ dev) |
| `npm run db:deploy` | `prisma migrate deploy` — ใช้ migration ที่มีอยู่ (เครื่องใหม่/CI) |
| `npm run db:reset` | **ลบข้อมูลทั้งฐานข้อมูล** แล้ว migrate + seed ใหม่ (ใช้เฉพาะฐานข้อมูลพัฒนา) |
| `npm run db:studio` | เปิด Prisma Studio ดูข้อมูล |

### 1.4 รัน Backend

```bash
npm run dev        # http://localhost:4000/api
```

ตรวจว่า API ขึ้น:

```bash
curl http://localhost:4000/api/rooms
```

### 1.5 รัน Frontend

เปิด terminal อีกหน้าต่าง:

```bash
cd frontend
npm ci
npm run dev        # http://localhost:5173
```

Vite proxy ส่ง `/api/*` ไปที่ `http://localhost:4000` ตาม `frontend/vite.config.ts` จึงไม่ต้องตั้งค่า API URL ฝั่ง frontend

### 1.6 ข้อมูลตัวอย่างห้อง (จาก seed) และไฟล์ CSV

| ประเภท | เลขห้อง | จำนวน | ราคา/คืน | `code` |
|---|---|---:|---:|---|
| Standard | 101–118 | 18 | THB 1,200 | `STANDARD` |
| Deluxe | 201–210 | 10 | THB 1,800 | `DELUXE` |
| Suite | 301–302 | 2 | THB 3,500 | `SUITE` |

ทุกห้องเริ่มที่ `housekeepingStatus = CLEAN` และ `operationalStatus = ACTIVE` พร้อมขายทันที

ตัวอย่างไฟล์ CSV สำหรับทดลองนำเข้า: `samples/reservations-template.csv` (ข้อมูลสมมติ 4 แถวที่ผ่าน และ 5 แถวที่ควรถูกปฏิเสธเพื่อทดสอบการตรวจสอบความถูกต้อง)

### 1.7 หน้าที่มีในระบบ

| Path | หน้า |
|---|---|
| `/` | ตารางห้อง/ปฏิทินการจอง (คลิกช่องว่างสร้างจอง, ลากย้ายห้อง, แก้ไข/ยกเลิก, เช็คอิน–เช็คเอาท์, นำเข้า CSV) |
| `/dashboard` | แดชบอร์ดรวม + สัดส่วนรายได้แยกตามช่องทาง |
| `/today` | Front Desk วันนี้ (arrivals / departures / in-house) |
| `/housekeeping` | กระดานแม่บ้าน (`DIRTY → CLEANING → CLEAN`) |
| `/rooms` | จัดการห้องพัก (แก้ไขเลขห้อง, ประเภทห้อง, จำนวนแขกสูงสุด, สถานะปฏิบัติการ, ปิด/เปิดใช้งาน และแก้ไขประเภทห้อง: ชื่อ, ราคา/คืน, จำนวนแขกเริ่มต้น) |
| `/accounting` | บัญชี รับชำระ ออกใบเสร็จ + สัดส่วนรายได้ตามช่องทาง |
| `/reports` | รายงานรายเดือน (occupancy/รายได้, แยกตามช่องทาง + ส่งออก CSV) |
| `/channels` | เชื่อมต่อช่องทาง OTA (Agoda & Booking.com: แมปประเภทห้อง, ซิงก์โหมดจำลอง, รับ Webhook, ส่งออก iCal `.ics` และบันทึกประวัติซิงก์) |
| `/book` | หน้าจองตรงสำหรับแขก (ค้นหาห้องว่าง, เลื่อนลงแสดงห้องอัตโนมัติ, แสดงรูปห้อง, ฟอร์มจองพร้อมข้อผูกพันชำระภายใน 15 นาที และ `confirm-and-pay`) |

### 1.8 รันเทสต์และ build

```bash
# Backend
cd backend
npx prisma generate
npm run build
npm test                                   # ต้องมี TEST_DATABASE_URL ชี้ฐานข้อมูล *_test

# Frontend
cd ../frontend
npm run typecheck
npm run lint
npm run build
npm test -- --run
```

ผลที่ตรวจวัดบน `main` วันที่ 2026-12-08:
- **Backend:** `npx prisma generate`, `npm run build`, `npm test` **126/126 ผ่าน (36 suites)**
- **Frontend:** `npm run typecheck`, `npm run lint`, `npm run build`, `npm test -- --run` **207/207 ผ่าน (24 ไฟล์)**

---

## 2. เหตุผลที่เลือกเทคโนโลยี และวิธีกันจองซ้อน

### 2.1 ทำไมเลือก stack นี้

ระบบเน้นความถูกต้องของกระบวนการจองและสถานะห้องมากกว่าความซับซ้อนของโครงสร้างพื้นฐาน จึงเลือกเครื่องมือที่ลดโค้ดซ้ำซ้อน ตรวจสอบ type ได้ตลอดทั้ง stack และทดสอบกับฐานข้อมูลจริงได้ตรงไปตรงมา:

| เทคโนโลยี | เหตุผล |
|---|---|
| **PostgreSQL 16** | รองรับ `btree_gist` และ `EXCLUDE USING gist` กับช่วงวันที่ ซึ่งเป็นหลักประกันกันจองซ้อนที่ระดับฐานข้อมูล และรองรับ `NUMERIC` สำหรับตัวเลขทางการเงิน |
| **Prisma** | Schema เป็นแหล่งความจริงเดียวของโมเดล/enum, migration ตรวจสอบย้อนหลังได้ และสร้าง type ให้ TypeScript โดยตรง |
| **Node.js + Express 5 + TypeScript** | REST API กระชับ ตรงไปตรงมา ไม่เพิ่ม overhead เกินจำเป็น; TypeScript ช่วยจับ field ผิดตั้งแต่ compile |
| **Zod** | validate body/query ที่ขอบ API จุดเดียว และแปลงข้อผิดพลาดเป็น `400 VALIDATION_ERROR` รูปแบบเดียวกัน |
| **React 19 + Vite + TypeScript** | ปฏิทินห้อง กระดานแม่บ้าน และหน้าจองตรงมี state ฝั่ง client หนาแน่น Vite ให้ dev server และ build ที่เร็วพร้อม config น้อย |
| **TanStack Query** | จัดการ loading/error/cache invalidation และ polling (เช่น กระดานแม่บ้านและ hold) โดยไม่ต้องเขียน state เอง |
| **Tailwind CSS** | จัดวาง UI หนาแน่นแบบตาราง/ปฏิทินและ responsive บนมือถือได้เร็วและสม่ำเสมอ |
| **Vitest** (+ `node:test` ฝั่ง backend) | ใช้ตัวรันเดียวกับ Vite สำหรับ component/unit test ฝั่ง frontend และรัน integration test ผ่าน HTTP จริงกับฐานข้อมูล `*_test` ฝั่ง backend |

ด้านการเงิน ฐานข้อมูลเก็บจำนวนเงินเป็น `NUMERIC` และ API ส่งเป็น decimal string (เช่น `"1800.00"`) เพื่อหลีกเลี่ยงความคลาดเคลื่อนแบบ floating-point โดยเซิร์ฟเวอร์เป็นผู้คำนวณ `nights × nightlyRate` และบันทึก snapshot ราคาไว้กับการจองทุกครั้ง

### 2.2 กันจองซ้อนสองชั้น

1. **ชั้น API pre-check (UX):** `GET /api/rooms/available?checkIn=...&checkOut=...` และการตรวจช่วงทับซ้อน `existing.checkIn < new.checkOut && existing.checkOut > new.checkIn` ช่วยให้ผู้ใช้เห็นห้องว่างและได้รับข้อความที่อ่านรู้เรื่อง (`409 RESERVATION_CONFLICT`) แต่ **ไม่ใช่** หลักประกันสุดท้ายเมื่อมีคำขอเข้ามาพร้อมกัน
2. **ชั้นฐานข้อมูล — Exclusion Constraint:** migration ติดตั้ง extension `btree_gist` และสร้าง constraint `EXCLUDE USING gist` บน `(room_id, daterange(check_in, check_out, '[)')) WHERE (status <> 'CANCELLED')` ฐานข้อมูลจึงปฏิเสธธุรกรรมที่ทับซ้อนแม้สองคำขอมาพร้อมกัน และ backend แปลง `SQLSTATE 23P01` เป็น HTTP `409 RESERVATION_CONFLICT`

กติกาที่เกี่ยวข้อง:

- ช่วงเข้าพักเป็น half-open `[checkIn, checkOut)` จึงรองรับ **same-day turnover** (แขกใหม่เช็คอินวันเดียวกับที่แขกก่อนหน้าเช็คเอาท์ได้)
- `CANCELLED` ไม่ถือครองห้อง; `PENDING` (hold 15 นาที รวมถึงการจองตรงที่รอชำระ) ถือครองห้องจนกว่าจะหมดอายุหรือยืนยัน
- transaction/row lock ช่วยลดหน้าต่างการแข่งกัน แต่หลักประกันจริงอยู่ที่ Exclusion Constraint ของ PostgreSQL
- มี concurrency integration test ยิงสองคำขอที่ชนกันจริงบน PostgreSQL: ผลลัพธ์ต้องได้ `201` หนึ่งรายการและ `409` หนึ่งรายการ (`backend/tests/availability-concurrency.test.ts`)

### 2.3 แผนผังโค้ด — หาไฟล์และอธิบายได้ไว

| อยากแก้ / อธิบายเรื่องอะไร | เปิดไฟล์ไหน |
|---|---|
| โครงสร้างตารางฐานข้อมูล / migration / seed 30 ห้อง | `backend/prisma/schema.prisma`, `backend/prisma/migrations/`, `backend/prisma/seed.ts` |
| กฎการจอง, สูตรคิดราคา snapshot, ตรวจวันทับซ้อน, Hold 15 นาที | `backend/src/reservations.ts`, `backend/src/routes/reservations.ts` |
| จัดการห้องพัก, ราคาประเภทห้อง, สถานะแม่บ้าน | `backend/src/routes/rooms.ts`, `backend/src/routes/room-types.ts` |
| รับชำระเงิน, ออกใบเสร็จ (`RCP-YYYYMMDD-NNNN`), สรุปบัญชี | `backend/src/routes/payments.ts`, `backend/src/routes/accounting.ts` |
| รายงานรายเดือน + สัดส่วนรายได้แยกช่องทาง (`bySource`) | `backend/src/routes/reports.ts`, `frontend/src/components/ChannelMixCard.tsx`, `frontend/src/features/reports/ReportsPage.tsx` |
| นำเข้า CSV 400 รายการ (Preview/Commit) | `backend/src/routes/imports.ts`, `frontend/src/features/import/` |
| เชื่อมต่อ OTA (Agoda & Booking.com, Webhook, iCal) | `backend/src/routes/ota.ts` + `backend/src/ota/` (`schemas.ts`, `channels.ts`, `availability.ts`, `webhook.ts`, `adapter.ts`, `ical.ts`) และ `frontend/src/features/ota/` (`OtaChannelsPage.tsx`, `OtaChannelCard.tsx`, `OtaWebhookSimulator.tsx`, `OtaIcalExportCard.tsx`, `OtaSyncLogsTable.tsx`) |
| ฟอร์มสร้างการจอง 3 ขั้น (ใช้ร่วมกันทั้งเคาน์เตอร์และแขก) | `frontend/src/features/reservations/` (`CreateReservationWizard.tsx`, `WizardStayStep.tsx`, `WizardGuestStep.tsx`, `WizardPaymentStep.tsx`, `SelectedRoomSummary.tsx`, `RoomTypeList.tsx`) |
| หน้าจองตรงฝั่งแขก (`/book`) | `frontend/src/features/direct-booking/` (`BookingSearchPage.tsx`, `HotelGallery.tsx`, `RoomPhotoStrip.tsx`) |
| ตารางห้อง (Matrix ลากย้ายห้อง/คลิกช่องว่าง) | `frontend/src/features/matrix/RoomMatrix.tsx` |
| แผนที่ Route และ API client ฝั่งหน้าเว็บ | `frontend/src/App.tsx`, `frontend/src/api/` (`client.ts`, `queries.ts`, `mutations.ts`, `types.ts`) |

---

## 3. สิ่งที่ยังไม่เสร็จ และงานต่อไป

### 3.1 สิ่งที่ยังไม่มีในรุ่นปัจจุบัน

| เรื่อง | สถานะ |
|---|---|
| **Auth / RBAC (Login และสิทธิ์ผู้ใช้)** | ยังไม่ได้ทำ — ต้องจำกัดการเข้าถึงด้วย `localhost`/เครือข่ายภายใน หรือวางชั้นยืนยันตัวตนก่อนนำขึ้นใช้งานจริง |
| **OTA Partner API Credentials จริง (Agoda / Booking.com)** | หน้า `/channels`, การแมปห้อง, Webhook, iCal `.ics` และโหมดจำลองพร้อมแล้ว แต่ยังไม่มี credentials/sandbox จริงจากฝั่ง Agoda และ Booking.com |
| **Payment Gateway ออนไลน์ และใบกำกับภาษีไทยอย่างเป็นทางการ** | ปัจจุบันรองรับการบันทึกการรับชำระ ใบเสร็จอย่างง่าย และ `confirm-and-pay` ในระบบ ยังไม่ได้เชื่อมต่อ Payment Gateway ภายนอกหรือออกใบกำกับภาษีเต็มรูปตามกรมสรรพากร |
| **นโยบาย Early Check-out** | ยังไม่กำหนดนโยบายการคืนเงิน/ปล่อยห้องล่วงหน้า ระบบจึงยังไม่ปล่อยห้องคืนก่อนวันเช็คเอาท์ตามกำหนด |
| **Automated Browser E2E Tests** | ยังไม่มี Playwright/Cypress; ปัจจุบันครอบคลุมด้วย API integration test (113 tests) และ React component/unit test (207 tests) |
| **Self-hosted Icons** | ไอคอนโหลดผ่าน Iconify Public API (`api.iconify.design`) ซึ่งต้องพึ่งเครือข่ายภายนอก; สำหรับ production ควร bundle/self-host ที่ `frontend/src/components/icons.tsx` |
| **Docker Compose** | ยังไม่มี `docker-compose.yml` — เครื่องใหม่ตั้งค่า PostgreSQL 16 และรันตามขั้นตอนในหัวข้อ 1 ได้โดยตรง |

### 3.2 งานต่อไปที่คุ้มที่สุด

1. **เพิ่ม Auth / RBAC** (เช่น session login แยกสิทธิ์ Front Desk / Housekeeping / Accounting / Admin) ก่อนเปิดใช้งานจริงนอกเครือข่ายปิด
2. **เชื่อม OTA Production Credentials** สำหรับ Agoda และ Booking.com พร้อมทดสอบ Webhook signature และอัตราการซิงก์กับ sandbox จริง
3. **เชื่อม Payment Gateway (เช่น PromptPay/บัตรเครดิต) และออกใบกำกับภาษีไทย** ให้เชื่อมกับขั้นตอน `confirm-and-pay` ของหน้า `/book` และหน้า `/accounting`
4. **กำหนดนโยบายและเพิ่ม flow Early Check-out** เพื่อปล่อยห้องคืนพร้อมอัปเดตสถานะแม่บ้านและปรับยอดบิลอย่างถูกต้อง
5. **เพิ่ม Browser E2E Tests (Playwright)** ครอบคลุมเส้นทางหลัก (จองตรง `/book` → เช็คอิน → เช็คเอาท์ → รับชำระ/ใบเสร็จ) เพื่อกัน regression ข้าม frontend/backend
6. **Self-host ไอคอน** และเพิ่ม **Docker Compose** เพื่อให้ติดตั้งและ deploy บนเครื่องใหม่ได้ในคำสั่งเดียว

---

## เอกสารเพิ่มเติม

- `PRODUCT.md` — ขอบเขตผลิตภัณฑ์, acceptance criteria และกติกาธุรกิจ
- `samples/reservations-template.csv` — ไฟล์ตัวอย่างสำหรับทดลองนำเข้าการจองแบบ CSV
