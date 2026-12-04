# Mini PMS — ระบบจัดการห้องพักโรงแรม 30 ห้อง

ระบบหลังบ้านสำหรับ Front Desk และ Housekeeping แทน Excel/ไวท์บอร์ด: ตารางห้องและปฏิทินการจอง, สร้าง/แก้ไข/ยกเลิกการจอง, เช็คอิน–เช็คเอาท์, กระดานแม่บ้าน, นำเข้าข้อมูลจาก CSV, บัญชี/ใบเสร็จ และรายงานรายเดือน

- Frontend: React 19 + Vite + TypeScript + Tailwind CSS (`frontend/`)
- Backend: Node.js + Express 5 + TypeScript + Zod + Prisma (`backend/`)
- Database: PostgreSQL 16 (Exclusion Constraint เป็นด่านกันจองซ้อน)
- เอกสารสัญญา API: `API_CONTRACT.md` · การตัดสินใจ: `DECISIONS.md` · สถานะงาน: `WORKLOG.md`

> ⚠️ MVP นี้ **ไม่มีระบบ Login** ตามขอบเขตของโจทย์ จึงต้องรันบน localhost หรือเครื่องในเครือข่ายที่เชื่อถือได้เท่านั้น ห้ามเปิด REST API สู่อินเทอร์เน็ตสาธารณะ

---

## 1. ติดตั้งและรันบนเครื่องใหม่ (ทีละขั้น)

### 1.1 สิ่งที่ต้องมี

| สิ่งที่ต้องมี | เวอร์ชันที่ทดสอบ | หมายเหตุ |
|---|---|---|
| Node.js + npm | Node `v26.13.1`, npm `12.2.3` | ใช้ npm ตาม lockfile ของแต่ละโฟลเดอร์ |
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

- `pms` = ฐานข้อมูลพัฒนา/ใช้งาน (รหัสผ่านในตัวอย่างเป็นค่า dev เท่านั้น — เปลี่ยนได้ตามเครื่อง และต้องแก้ให้ตรงกับ `.env`)
- `pms_test` = ฐานข้อมูลสำหรับเทสต์ (ต้องลงท้ายด้วย `_test` เสมอ เพราะ `backend/tests/helpers/test-env.ts` จะปฏิเสธฐานข้อมูลชื่ออื่น)

### 1.3 ตั้งค่า Backend

```bash
cd backend
npm ci
cp .env.example .env      # Windows PowerShell: Copy-Item .env.example .env
```

แก้ `backend/.env` ให้ตรงกับเครื่องคุณ (ค่าเริ่มต้นตรงกับขั้น 1.2):

```dotenv
DATABASE_URL="postgresql://pms:pms_dev_password@localhost:5432/pms?schema=public"
PORT=4000
TEST_DATABASE_URL="postgresql://pms:pms_dev_password@localhost:5432/pms_test?schema=public"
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
| `npm run db:reset` | **ลบข้อมูลทั้งฐานข้อมูล** แล้ว migrate + seed ใหม่ ใช้เฉพาะฐานข้อมูลพัฒนา |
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

### 1.6 ข้อมูลตัวอย่างห้อง (จาก seed)

| ประเภท | เลขห้อง | จำนวน | ราคา/คืน | `code` |
|---|---|---:|---:|---|
| Standard | 101–118 | 18 | THB 1,200 | `STANDARD` |
| Deluxe | 201–210 | 10 | THB 1,800 | `DELUXE` |
| Suite | 301–302 | 2 | THB 3,500 | `SUITE` |

ทุกห้องเริ่มที่ `housekeepingStatus = CLEAN` และ `operationalStatus = ACTIVE` พร้อมขายทันที

ตัวอย่างไฟล์ CSV สำหรับทดลองนำเข้า: `samples/reservations-template.csv` (ข้อมูลสมมติ 4 แถวที่ผ่าน และ 5 แถวที่ควรถูกปฏิเสธ)

### 1.7 หน้าที่มีในระบบ

| Path | หน้า |
|---|---|
| `/` | ตารางห้อง/ปฏิทินการจอง (สร้าง แก้ไข ยกเลิก เช็คอิน–เช็คเอาท์ นำเข้า CSV) |
| `/dashboard` | แดชบอร์ดรวม |
| `/today` | Front Desk วันนี้ ( arrivals / departures / in-house ) |
| `/housekeeping` | กระดานแม่บ้าน (`DIRTY → CLEANING → CLEAN`) |
| `/accounting` | บัญชี รับชำระ และออกใบเสร็จ |
| `/reports` | รายงานรายเดือน (occupancy/รายได้) |

### 1.8 รันเทสต์และ build

```bash
# Backend
cd backend
npx tsc --noEmit
npm test                                   # ต้องมี TEST_DATABASE_URL ชี้ฐานข้อมูล *_test
npm run build

# Frontend
cd ../frontend
npm run typecheck
npm run lint
npm test
npm run build
```

ผลที่วัดได้บน `main` วันที่ 2026-12-04: backend `tsc` ผ่าน, build ผ่าน, `npm test` **89/89 ผ่าน (28 suites)**; frontend `typecheck`/`lint`/`build` ผ่าน, `vitest` **161/161 ผ่าน (18 ไฟล์)**

---

## 2. เหตุผลที่เลือกเทคโนโลยี และวิธีกันจองซ้อน

### 2.1 ทำไมเลือก stack นี้

โจทย์ให้เวลาพัฒนา 1 วัน และเน้น "ความถูกต้องของกระบวนการจอง" มากกว่าจำนวนฟีเจอร์ จึงเลือกเครื่องมือที่ลดโค้ดที่ต้องเขียนเองและตรวจสอบได้ง่าย:

| เทคโนโลยี | เหตุผล |
|---|---|
| **PostgreSQL 16** | ต้องการ `EXCLUDE USING gist` กับช่วงวันที่ ซึ่งเป็นกุญแจของการกันจองซ้อนที่ระดับฐานข้อมูล (ADR-002) และรองรับ `NUMERIC` สำหรับเงิน |
| **Prisma** | Schema เป็นแหล่งความจริงเดียวของโมเดล/enum, migration ตรวจสอบย้อนหลังได้ และสร้าง type ให้ TypeScript |
| **Express 5 + TypeScript** | REST API เล็ก ตรงไปตรงมา ไม่ต้องมีโครงสร้างหนักเกินงาน 1 วัน; typeช่วยจับ field ผิดตั้งแต่ compile |
| **Zod** | validate body/query ที่ขอบ API จุดเดียว และแปลง error เป็น `400 VALIDATION_ERROR` รูปแบบเดียวกัน |
| **React + Vite + TypeScript** | ปฏิทินห้องและกระดานแม่บ้านเป็น state ฝั่ง client หนาแน่น Vite ให้ dev server เร็วและ config น้อย |
| **TanStack Query** | จัดการ loading/error/refetch ของ API และ polling (กระดานแม่บ้าน/hold) โดยไม่เขียน state เอง |
| **Tailwind CSS** | ทำ UI หนาแน่นแบบตาราง/ปฏิทินได้เร็ว และคุมระยะห่างให้สม่ำเสมอ |
| **Vitest** (+ `node:test` ฝั่ง backend) | ใช้ตัวรันเดียวกับ Vite และรัน integration test ผ่าน HTTP จริงกับฐานข้อมูล `*_test` |

การเงินเก็บเป็น `NUMERIC` และ API ส่งเป็น decimal string (`"1800.00"`) เพื่อไม่ให้เกิดความคลาดเคลื่อนแบบ floating-point (ADR-004) และเซิร์ฟเวอร์เป็นผู้คำนวณ `nights × nightlyRate` พร้อมเก็บ snapshot ราคาไว้กับการจองเสมอ

### 2.2 กันจองซ้อนสองชั้น

1. **ชั้น UX — availability pre-check:** `GET /api/rooms/available?checkIn=...&checkOut=...` และการตรวจช่วงทับซ้อน `existing.checkIn < new.checkOut && existing.checkOut > new.checkIn` ใช้เพื่อให้ผู้ใช้เห็นห้องว่างและได้ข้อความที่อ่านรู้เรื่อง (HTTP `409 RESERVATION_CONFLICT`) แต่ **ไม่ใช่** ตัวรับประกัน
2. **ชั้นฐานข้อมูล — Exclusion Constraint:** migration ติดตั้ง `btree_gist` และสร้าง constraint บน `(room_id, daterange(check_in, check_out, '[)'))` โดยยกเว้นแถวที่ `CANCELLED` ฐานข้อมูลจึงปฏิเสธธุรกรรมที่ทับซ้อนแม้สองคำขอมาพร้อมกัน และ backend แปลง `SQLSTATE 23P01` เป็น `409 RESERVATION_CONFLICT`

กติกาที่เกี่ยวข้อง:

- ช่วงเข้าพักเป็น `[checkIn, checkOut)` จึงอนุญาตให้แขกใหม่เช็คอินวันเดียวกับวันที่แขกก่อนหน้าเช็คเอาท์ (same-day turnover)
- `CANCELLED` ไม่ถือครองห้อง; `PENDING` (hold 15 นาที) ถือครองห้องจนหมดอายุ (ADR-020)
- transaction/row lock เป็นเพียงตัวลดช่วงเวลาแข่งกัน ไม่ได้ถูกนับเป็นหลักประกันชั้นเดียว
- มีเทสต์ยิงสองคำขอที่ชนกันจริงบน PostgreSQL: ผลลัพธ์ต้องได้ `201` หนึ่งรายการและ `409` หนึ่งรายการ (`backend/tests/availability-concurrency.test.ts`)

---

## 3. สิ่งที่ทำไม่ทัน และงานต่อไป

### 3.1 สิ่งที่ยังไม่มีใน MVP

| เรื่อง | สถานะ |
|---|---|
| **ระบบ Login/สิทธิ์ผู้ใช้** | ไม่อยู่ในขอบเขต MVP — ต้องจำกัดการเข้าถึงด้วย localhost/เครือข่ายภายใน หรือชั้นป้องกันที่อนุมัติแล้ว ก่อนคิดเรื่อง deploy จริง |
| **Early check-out** | นโยบายยังเป็นข้อเสนอ (ADR-010) ระบบจึงยังไม่ปล่อยห้องคืนก่อนวันออกตามกำหนด |
| **ช่องทางขาย OTA / Direct booking / ใบกำกับภาษี** | ตัดออกจาก MVP ตาม `PRODUCT.md` (มีเฉพาะการรับชำระและใบเสร็จอย่างง่าย) |
| **Retry เมื่อ `reservationCode` ชนกัน** | ความน่าจะเป็นต่ำมาก แต่ถ้า `P2002` เกิดขึ้นจะได้ `500` (บันทึกเป็น known limitation) |
| **เทสต์เบราว์เซอร์อัตโนมัติ (E2E)** | ยังไม่มี Playwright/Cypress; ที่มีคือ component test ด้วย Testing Library และ integration test ฝั่ง API |
| **ไอคอนแบบ self-host** | ตอนนี้โหลดจาก Iconify Public API (`api.iconify.design`) ต้องมีเน็ตเวิร์กและเหมาะสมกับ MVP; production ควรเปลี่ยนไป bundle/self-host ที่ `frontend/src/components/icons.tsx` จุดเดียว |
| **`docker-compose.yml`** | ยังไม่มี เพราะเครื่องพัฒนาไม่มี Docker และใช้ PostgreSQL service ใน Windows แทน (ADR-012) — เครื่องใหม่ทำตามขั้น 1.2 ได้เลย |

### 3.2 งานต่อไปที่คุ้มที่สุด

1. **ชั้นยืนยันตัวตน/ควบคุมการเข้าถึง** (reverse proxy + basic auth หรือ session login) ก่อนเปิดให้ทีมอื่นใช้จริง
2. **ตัดสิน ADR-010 (early check-out)** แล้วเพิ่ม transition ที่ปล่อยห้องคืนพร้อมอัปเดต housekeeping
3. **E2E test เส้นทางหลัก** (สร้างจอง → เช็คอิน → เช็คเอาท์ → ใบเสร็จ) เพื่อกัน regression ข้าม frontend/backend
4. **Self-host ไอคอนและเพิ่ม health check endpoint** สำหรับการ deploy
5. **Docker Compose + คู่มือ deploy ภายในองค์กร** เมื่อมีเครื่องที่รัน Docker ได้

---

## เอกสารเพิ่มเติม

- `BRIEF.md` — โจทย์ตั้งต้น
- `PRODUCT.md` — ขอบเขต, acceptance criteria, กติกาธุรกิจ
- `API_CONTRACT.md` — สัญญา HTTP ที่ทุกฝ่ายใช้ร่วมกัน
- `DECISIONS.md` — ADR-001…ADR-021
- `WORKLOG.md` — สถานะงานและผลการตรวจของแต่ละรอบ
- `ROADMAP_AND_DB_DESIGN.md` — แผนงานและ DDL ที่ทดสอบแล้ว
- `.agent-reports/` — รายงานส่งงานราย Agent
