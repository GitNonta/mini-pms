# Mini PMS: ลำดับความสำคัญ, เส้นทางการทำงาน และการออกแบบฐานข้อมูล

> เอกสารนี้ **ปรับให้ตรงกับ `PRODUCT.md`, `API_CONTRACT.md` (r2) และ `DECISIONS.md`** แล้ว: ใช้ PostgreSQL, ตาราง `reservations`, Enum ตัวพิมพ์ใหญ่ และเงินแบบ `NUMERIC`
> หากเอกสารขัดแย้งกัน ให้ยึด `PRODUCT.md` และ `DECISIONS.md` ตาม `AGENT_ORCHESTRATOR.md` §2

---

## 1. หลักคิดในการจัดลำดับ

ใช้ 3 คำถามตัดสินแต่ละคำขอ (รายละเอียดและตารางแมปคำขอเดิมอยู่ใน `PRODUCT.md` §1):

1. แก้ปัญหาที่ทำให้เสียเงินหรือเสียหน้าอยู่ตอนนี้หรือไม่
2. เป็นเงื่อนไขที่ต้องมีก่อนระบบใช้งานจริงได้หรือไม่ (เช่น ย้ายข้อมูล 400 รายการ)
3. ต้นทุนเทียบกับเวลา 1 วันคุ้มหรือไม่

---

## 2. ลำดับความสำคัญ

| ลำดับ | คำขอ | ผู้ขอ | ปัญหาที่แก้ | ขนาด | การตัดสินใจ |
|:-:|---|---|---|:-:|---|
| 1 | ค้นหาห้องว่าง/ดูห้องทั้ง 30 ห้องในหน้าเดียว | พนักงานต้อนรับ | หาห้องว่างช้า ต้นเหตุจองซ้อน | M | MVP (P0) |
| 2 | สร้าง/แก้/ยกเลิกการจอง + กันจองซ้อน | แกนหลัก | จองซ้อน 2–3 ครั้ง/เดือน | M | MVP (P0) |
| 3 | เปลี่ยนสถานะ + คำนวณยอด + เช็คอินเร็ว (รายการแขกวันนี้) | พนักงานต้อนรับ | แขกรอ, ยอดผิด | M | MVP (P0) |
| 4 | นำเข้า 400 รายการจาก CSV | ผู้จัดการ | ถ้าไม่ย้าย ระบบไม่รู้การจองเดิม | M | MVP (P0) |
| 5 | Housekeeping Board | แม่บ้าน | ห้องพร้อมช้า | S–M | MVP (P1 แต่ต้องส่งพร้อม MVP เพราะ Check-in ต้องการห้อง `CLEAN` — ADR-009) |
| 6 | รายงาน Occupancy/รายได้รายเดือน | ผู้จัดการ | เสีย 3 ชม./เดือน | S | Phase 2 (มี Stretch ถ้าเหลือเวลาและตกลงนิยามแล้ว) |
| 7 | ใบเสร็จ | ฝ่ายบัญชี | ทำใบเสร็จด้วยมือ | M | Phase 2 (ต้องยืนยันภาษี/เลขที่เอกสาร) |
| 8 | หน้าจองตรงสำหรับแขก | ฝ่ายการตลาด | ช่องทางขายตรง | L | Phase 3 (ต้องมี Auth/ชำระเงิน) |
| 9 | เชื่อม Agoda / Booking.com | เจ้าของ | ลดการคีย์ซ้ำ | XL | Phase 3 (ต้องมีสิทธิ์ API/Channel Manager) |

ขนาด: S ≤ 1 ชม., M = 1–2 ชม., L = ครึ่งวัน, XL = หลายวัน (เวลาของคนเดียวทำเอง ไม่ใช่เวลาจริงเมื่อแบ่งงานให้ Agent)

**ที่มาของรายงานรายเดือนที่ไม่ได้อยู่ใน MVP:** เอกสารรุ่นก่อนเสนอให้ทำเวอร์ชันเล็กใน MVP แต่ `PRODUCT.md` กำหนด Phase 2 เพราะ Occupancy/Revenue ยังไม่มีนิยามที่ตกลงกัน (§5.1 ข้อ 7) จึงปรับให้เป็น **Stretch ที่ต้องขออนุมัติ** และเก็บ query ที่ทดสอบแล้วไว้ใน §4.6

---

## 3. เส้นทางการทำงาน (Work Path)

ตารางนี้ใช้เป็นแผน commit ทีละขั้น (Conventional Commits) และจับคู่กับ Pipeline ใน `WORKLOG.md` เวลาคือเวลาทำงานต่อขั้นโดยประมาณ ไม่ใช่ระยะเวลาจริง เพราะ Backend, Frontend และ QA ทำคู่ขนานได้หลัง Contract freeze

| ขั้น | Pipeline | ผู้รับผิดชอบ | งาน | เวลา | เสร็จเมื่อ | Commit |
|:-:|:-:|---|---|:-:|---|---|
| 0 | 0–1 | Lead | Reconnaissance, ตรวจ `PRODUCT.md`/Contract, ตั้ง Git | 0.5 ชม. | ไม่มีข้อขัดแย้งค้าง | `docs: add product, contract and decisions` |
| 1 | 1 | Lead | โครงโปรเจกต์: `docker-compose.yml` (PostgreSQL 16), `.env.example`, `package.json`, Prisma schema | 1 ชม. | `docker compose up -d` แล้วต่อฐานข้อมูลได้ | `chore: scaffold monorepo and postgres` |
| 2 | 2 | Backend | Migration (btree_gist, CHECK, EXCLUDE) + Seed 30 ห้อง | 1 ชม. | Fresh migrate + seed ได้ 30 ห้องตรงตาราง | `feat: schema, constraints and seed` |
| 3 | 2 | Backend | API ประเภทห้อง/ห้อง พร้อม validation (Zod) | 0.5 ชม. | CRUD ห้องผ่านด้วย curl | `feat: rooms API` |
| 4 | 2+3B | Backend + QA | ฟังก์ชันตรวจห้องว่าง + Unit test (เคสใน `PRODUCT.md` §6.8) | 1 ชม. | Test ครอบคลุมเคสชนขอบวัน | `feat: availability check with tests` |
| 5 | 2 | Backend | API การจอง: สร้าง/แก้/ยกเลิก + คำนวณยอด + จับ `23P01` เป็น 409 | 1.5 ชม. | จองซ้อนพร้อมกัน 2 คำขอ สำเร็จ 1 | `feat: reservations API with overlap guard` |
| 6 | 2 | Backend | เปลี่ยนสถานะ + Check-out เป็น Transaction เดียวกับ Housekeeping | 1 ชม. | ข้ามสถานะไม่ได้ เช็คเอาท์แล้วห้อง `DIRTY` + มี log | `feat: reservation status and housekeeping` |
| 7 | 2 | Backend | `GET /rooms/available`, ตัวกรอง `checkInOn`/`checkOutOn`, `GET /reservations/:id` | 0.5 ชม. | ผลตรงกับ test ขั้น 4 | `feat: availability search and filters` |
| 8 | 3A | Frontend | Room Matrix + ฟอร์มจอง/แก้/ยกเลิก | 2 ชม. | จองและเห็นผลบน Matrix ครบ | `feat: room matrix and reservation form` |
| 9 | 3A | Frontend | Front Desk Today + Housekeeping Board (polling 5 วินาที) | 1 ชม. | เช็คเอาท์แล้วห้องขึ้นหน้าแม่บ้านภายใน 10 วินาที | `feat: front desk today and housekeeping board` |
| 10 | 2+3A | Backend + Frontend | CSV Import (Preview/Commit/ผลรายแถว) + หน้าอัปโหลด | 2.5 ชม. | ไฟล์ `samples/reservations-template.csv` ได้ 4 VALID / 5 INVALID | `feat: csv import preview and commit` |
| 11 | 3B | QA | Integration + Concurrency กับ PostgreSQL จริง รายงานผล | 1.5 ชม. | รายงานมีคำสั่งและผลจริง | `test: integration and concurrency` |
| 12 | 4 | Lead | Integrate, ตรวจ Acceptance Criteria, README | 1 ชม. | คนอื่นรันตาม README บนเครื่องใหม่ได้ | `docs: README` |
| 13 | 4 | Lead | (ถ้าเหลือเวลา) deploy หรือทำลิงก์ที่เปิดดูได้ | — | เปิดลิงก์แล้วใช้งานได้ | `chore: deploy config` |

**ถ้าเวลาไม่พอ ตัดจากท้าย:** ขั้น 13 → Stretch report → ความสวยงามของ UI **ห้ามตัด:** ขั้น 4–6, 9 (Housekeeping), 10 (CSV)

```mermaid
flowchart LR
  A[0 Recon] --> B[1 Scaffold]
  B --> C[2 Schema + Seed]
  C --> D[3 Rooms API]
  D --> E[4 Availability + Test]
  E --> F[5 Reservations API]
  F --> G[6 Status + Housekeeping]
  E --> H[7 Search + Filters]
  F --> J[10 CSV Import]
  G --> I[9 Today + Housekeeping UI]
  H --> K[8 Matrix + Form]
  K --> I
  G --> L[11 QA]
  J --> L
  I --> M[12 README]
  L --> M
  M --> N[13 Deploy]
```

---

## 4. การออกแบบฐานข้อมูล (PostgreSQL 16)

### 4.1 หลักการ

| การตัดสินใจ | เหตุผล |
|---|---|
| PostgreSQL | มี Exclusion Constraint ที่กันจองซ้อนได้ในฐานข้อมูล (ADR-002) |
| แยก `room_types` จาก `rooms` | ราคาอยู่ที่ประเภทห้อง แก้ราคาที่เดียว |
| `nightly_rate` เป็น Snapshot ใน `reservations` | ขึ้นราคาแล้วยอดการจองเดิมต้องไม่เปลี่ยน |
| `NUMERIC(10,2)` และ Decimal String ใน API | หลีกเลี่ยงทศนิยมลอยตัว (ADR-004) |
| `DATE` สำหรับวันเข้าพัก | เป็นวันที่ปฏิทิน ไม่ใช่ UTC timestamp (ADR-003) |
| ช่วงเข้าพัก `[check_in, check_out)` | ตรงกับกฎ "เช็คเอาท์และเช็คอินวันเดียวกันได้" |
| ไม่เก็บ `nights` | คำนวณจาก `check_out - check_in` ไม่ให้ข้อมูลซ้ำขัดกัน |
| แยกสถานะ 3 ชุด (การจอง / ความสะอาด / การใช้งานห้อง) | ADR-005 |
| ไม่กำหนดจำนวนผู้เข้าพักสูงสุด | โจทย์ไม่ได้ระบุ ต้องรอข้อมูลจากโรงแรม (§5.1 ข้อ 2) |

> หมายเหตุแก้ไข: เอกสารรุ่นก่อนใส่ `max_guests` = 2/3/4 ซึ่งเป็นตัวเลขที่ไม่มีในโจทย์ ได้ตัดออกแล้ว

### 4.2 ER Diagram

```mermaid
erDiagram
  ROOM_TYPES ||--o{ ROOMS : contains
  ROOMS ||--o{ RESERVATIONS : has
  GUESTS ||--o{ RESERVATIONS : makes
  ROOMS ||--o{ HOUSEKEEPING_LOGS : tracks
  IMPORT_BATCHES ||--o{ IMPORT_BATCH_ROWS : contains
  IMPORT_BATCHES ||--o{ RESERVATIONS : imports
  RESERVATIONS ||--o{ IMPORT_BATCH_ROWS : result_of
```

ฟิลด์ทั้งหมดดูใน DDL ด้านล่างและ `PRODUCT.md` §6.1

### 4.3 DDL (ผ่านการรันจริง)

> อัปเดตตาม ADR-012: primary key เป็น `SERIAL`/`INTEGER` (ไม่ใช่ `BIGSERIAL`/`INTEGER`) เพราะ API ส่ง `id` เป็น JSON number

```sql
CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE room_types (
  id         SERIAL PRIMARY KEY,
  code       VARCHAR(20)   NOT NULL UNIQUE,
  name       VARCHAR(50)   NOT NULL,
  base_price NUMERIC(10,2) NOT NULL CHECK (base_price >= 0)
);

CREATE TABLE rooms (
  id                  SERIAL PRIMARY KEY,
  room_number         VARCHAR(10) NOT NULL UNIQUE,
  room_type_id        INTEGER      NOT NULL REFERENCES room_types(id),
  is_active           BOOLEAN     NOT NULL DEFAULT TRUE,
  operational_status  VARCHAR(20) NOT NULL DEFAULT 'ACTIVE'
    CHECK (operational_status IN ('ACTIVE','OUT_OF_SERVICE')),
  housekeeping_status VARCHAR(20) NOT NULL DEFAULT 'CLEAN'
    CHECK (housekeeping_status IN ('DIRTY','CLEANING','CLEAN'))
);

CREATE TABLE guests (
  id         SERIAL PRIMARY KEY,
  full_name  VARCHAR(200) NOT NULL CHECK (btrim(full_name) <> ''),
  phone      VARCHAR(50),
  email      VARCHAR(200),
  created_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

CREATE TABLE import_batches (
  id            SERIAL PRIMARY KEY,
  file_name     VARCHAR(255) NOT NULL,
  status        VARCHAR(20)  NOT NULL DEFAULT 'PREVIEWED'
    CHECK (status IN ('PREVIEWED','COMMITTED')),
  total_rows    INT NOT NULL DEFAULT 0,
  imported_rows INT NOT NULL DEFAULT 0,
  failed_rows   INT NOT NULL DEFAULT 0,
  created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
  committed_at  TIMESTAMPTZ
);

CREATE TABLE reservations (
  id                  SERIAL PRIMARY KEY,
  reservation_code    VARCHAR(30)  NOT NULL UNIQUE,
  room_id             INTEGER       NOT NULL REFERENCES rooms(id),
  guest_id            INTEGER       NOT NULL REFERENCES guests(id),
  guest_name_snapshot VARCHAR(200) NOT NULL CHECK (btrim(guest_name_snapshot) <> ''),
  phone_snapshot      VARCHAR(50),
  email_snapshot      VARCHAR(200),
  check_in            DATE         NOT NULL,
  check_out           DATE         NOT NULL,
  guest_count         INT          NOT NULL CHECK (guest_count > 0),
  nightly_rate        NUMERIC(10,2) NOT NULL CHECK (nightly_rate >= 0),
  total_amount        NUMERIC(12,2) NOT NULL CHECK (total_amount >= 0),
  status              VARCHAR(20)  NOT NULL DEFAULT 'CONFIRMED'
    CHECK (status IN ('CONFIRMED','CHECKED_IN','CHECKED_OUT','CANCELLED')),
  source              VARCHAR(20)  NOT NULL DEFAULT 'MANUAL'
    CHECK (source IN ('MANUAL','EXCEL_IMPORT')),
  notes               TEXT,
  checkin_at          TIMESTAMPTZ,
  checkout_at         TIMESTAMPTZ,
  import_batch_id     INTEGER REFERENCES import_batches(id),
  created_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at          TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT chk_reservation_dates CHECK (check_out > check_in),
  CONSTRAINT chk_reservation_total CHECK (total_amount = (check_out - check_in) * nightly_rate),
  CONSTRAINT ex_reservation_no_overlap
    EXCLUDE USING gist (room_id WITH =, daterange(check_in, check_out, '[)') WITH &&)
    WHERE (status <> 'CANCELLED')
);

CREATE INDEX idx_reservations_room_dates ON reservations (room_id, check_in, check_out);
CREATE INDEX idx_reservations_check_in   ON reservations (check_in);
CREATE INDEX idx_reservations_check_out  ON reservations (check_out);
CREATE INDEX idx_reservations_status     ON reservations (status);

CREATE TABLE housekeeping_logs (
  id              SERIAL PRIMARY KEY,
  room_id         INTEGER      NOT NULL REFERENCES rooms(id),
  previous_status VARCHAR(20),
  new_status      VARCHAR(20) NOT NULL,
  changed_by      VARCHAR(100),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX idx_hk_logs_room_time ON housekeeping_logs (room_id, created_at DESC);

CREATE TABLE import_batch_rows (
  id             SERIAL PRIMARY KEY,
  batch_id       INTEGER NOT NULL REFERENCES import_batches(id) ON DELETE CASCADE,
  row_number     INT    NOT NULL,
  raw_data       JSONB  NOT NULL,
  result         VARCHAR(20) NOT NULL
    CHECK (result IN ('VALID','INVALID','IMPORTED','FAILED')),
  error_codes    TEXT[] NOT NULL DEFAULT '{}',
  error_message  TEXT,
  reservation_id INTEGER REFERENCES reservations(id),
  UNIQUE (batch_id, row_number)
);
```

> Prisma ไม่รองรับ `EXCLUDE` และ `CHECK` ใน `schema.prisma` ให้สร้าง migration ด้วย `prisma migrate dev --create-only` แล้วเพิ่ม SQL ส่วน extension, `CHECK` และ `EXCLUDE` ด้วยมือ และให้ QA ตรวจว่า constraint มีอยู่จริงในฐานข้อมูลทดสอบ

### 4.4 Seed

```sql
INSERT INTO room_types (code, name, base_price) VALUES
  ('STANDARD','Standard',1200.00),('DELUXE','Deluxe',1800.00),('SUITE','Suite',3500.00);
INSERT INTO rooms (room_number, room_type_id)
  SELECT n::text, (SELECT id FROM room_types WHERE code='STANDARD') FROM generate_series(101,118) n;
INSERT INTO rooms (room_number, room_type_id)
  SELECT n::text, (SELECT id FROM room_types WHERE code='DELUXE') FROM generate_series(201,210) n;
INSERT INTO rooms (room_number, room_type_id)
  SELECT n::text, (SELECT id FROM room_types WHERE code='SUITE') FROM generate_series(301,302) n;
```

(ในโค้ดจริงให้ Seed ผ่าน `backend/prisma/seed.ts` ตามไฟล์ role ของ Backend)

### 4.5 กันจองซ้อนหลายชั้น

เงื่อนไขชนกัน: `existing.check_in < new.check_out AND existing.check_out > new.check_in` เฉพาะรายการที่ไม่ใช่ `CANCELLED`

| ชั้น | วิธี | ป้องกันอะไร |
|:-:|---|---|
| 1 | API ตรวจก่อนบันทึกและตอบ `409 RESERVATION_CONFLICT` พร้อมข้อความชัดเจน | ให้ผู้ใช้ได้ข้อความที่เข้าใจได้ |
| 2 | ทำใน Transaction เดียว อาจ `SELECT ... FOR UPDATE` แถวห้อง | ลดช่วงที่ 2 คำขอชนกัน (ไม่ใช่ตัวรับประกัน) |
| 3 | `EXCLUDE USING gist` ในฐานข้อมูล แปลง SQLSTATE `23P01` เป็น `409` | ตัวตัดสินสุดท้าย แม้โค้ดมีบั๊กหรือคำขอมาพร้อมกัน |

**ผลทดสอบ:** รัน DDL ข้างบนบน PostgreSQL 16.15 ด้วย `psql` และทดสอบเคสทั้งหมดใน `PRODUCT.md` §6.8 รวมถึงสอง session ที่จองห้องเดียวกันช่วงทับกันพร้อมกัน: session ที่เริ่มก่อน commit สำเร็จ อีก session ได้ `exclusion_violation` และมีแถวเหลือ 1 แถว การทดสอบนี้ทำที่ระดับ SQL ยังไม่ได้ทดสอบผ่าน Prisma/API จริง เพราะโค้ดยังไม่ถูกเขียน (ให้ QA ยืนยันซ้ำผ่าน API)

**ข้อสังเกตเรื่อง Early check-out:** Constraint ยกเว้นเฉพาะ `CANCELLED` ดังนั้นการจองที่ `CHECKED_OUT` ก่อนกำหนดยังถือช่วงเดิมไว้ (ADR-010 ยังไม่ตัดสิน)

### 4.6 Query สำคัญ (ทดสอบแล้ว)

**ค้นหาห้องว่าง** (`:from`, `:to`)

```sql
SELECT r.id, r.room_number, t.code AS room_type, t.base_price, r.housekeeping_status
FROM rooms r
JOIN room_types t ON t.id = r.room_type_id
WHERE r.is_active AND r.operational_status = 'ACTIVE'
  AND NOT EXISTS (
    SELECT 1 FROM reservations x
    WHERE x.room_id = r.id
      AND x.status <> 'CANCELLED'
      AND x.check_in  < :to
      AND x.check_out > :from)
ORDER BY r.room_number;
```

**แขกที่มาถึง / ออกวันนี้**

```sql
SELECT x.*, r.room_number, r.housekeeping_status
FROM reservations x JOIN rooms r ON r.id = x.room_id
WHERE x.check_in = :today AND x.status = 'CONFIRMED'
ORDER BY r.room_number;

SELECT x.*, r.room_number
FROM reservations x JOIN rooms r ON r.id = x.room_id
WHERE x.check_out = :today AND x.status = 'CHECKED_IN'
ORDER BY r.room_number;
```

**Check-out ใน Transaction เดียว (ผลลัพธ์ต้องสำเร็จหรือ Rollback พร้อมกัน)**

```sql
BEGIN;
  SELECT housekeeping_status FROM rooms WHERE id = :room_id FOR UPDATE;
  UPDATE reservations
     SET status = 'CHECKED_OUT', checkout_at = now(), updated_at = now()
   WHERE id = :reservation_id AND status = 'CHECKED_IN';   -- ตรวจจำนวนแถวที่แก้ต้องเป็น 1
  UPDATE rooms SET housekeeping_status = 'DIRTY' WHERE id = :room_id;
  INSERT INTO housekeeping_logs (room_id, previous_status, new_status)
  VALUES (:room_id, :previous_status, 'DIRTY');
COMMIT;
```

**รายการสำหรับแม่บ้าน**

```sql
SELECT r.room_number, t.code, r.housekeeping_status, r.operational_status,
       (SELECT max(h.created_at) FROM housekeeping_logs h WHERE h.room_id = r.id) AS status_changed_at
FROM rooms r JOIN room_types t ON t.id = r.room_type_id
WHERE r.is_active AND r.housekeeping_status = :status
ORDER BY r.room_number;
```

**รายงานรายเดือน (Stretch / Phase 2)** `:m_start` = วันแรกของเดือน, `:m_end` = วันแรกของเดือนถัดไป

```sql
WITH n AS (
  SELECT r.nightly_rate,
         GREATEST(0, LEAST(r.check_out, :m_end) - GREATEST(r.check_in, :m_start)) AS nights
  FROM reservations r
  WHERE r.status <> 'CANCELLED' AND r.check_in < :m_end AND r.check_out > :m_start)
SELECT SUM(nights)                AS room_nights_sold,
       SUM(nights * nightly_rate) AS revenue,
       ROUND(100.0 * SUM(nights) /
         ((SELECT count(*) FROM rooms WHERE is_active AND operational_status = 'ACTIVE')
           * (:m_end - :m_start)), 2) AS occupancy_pct
FROM n;
```

รายได้และคืนที่ขายนับเฉพาะคืนที่อยู่ในเดือนนั้น (การจองข้ามเดือนแบ่งไปตามเดือน) ทดสอบแล้วว่าการจอง 30 ธ.ค.→2 ม.ค. นับเป็น 2 คืนในเดือนธันวาคมและ 1 คืนในเดือนมกราคม และนิยามนี้ยังรอผู้จัดการยืนยัน

### 4.7 รูปแบบ CSV สำหรับนำเข้า

ตามที่กำหนดใน `API_CONTRACT.md` §4.12 ตัวอย่างข้อมูลสมมติอยู่ที่ `samples/reservations-template.csv`

| คอลัมน์ | บังคับ | ตรวจ |
|---|:-:|---|
| `roomNumber` | ใช่ | ต้องมีในระบบ |
| `guestName` | ใช่ | ห้ามว่าง |
| `checkIn`, `checkOut` | ใช่ | `YYYY-MM-DD` เป็นวันที่จริง และ `checkOut` หลัง `checkIn` |
| `phone`, `email`, `notes` | ไม่ | — |
| `guestCount` | ไม่ | จำนวนเต็ม > 0 (ถ้าว่างใช้ 1 — สมมติฐานเพื่อให้ผ่านตรวจ `guest_count > 0`) |
| `status` | ไม่ | ค่าใน `ReservationStatus` (ว่าง = `CONFIRMED`) |

กติกา: ตรวจทีละแถว แถวผิดหรือชนกันถูกทำเครื่องหมายพร้อมเหตุผล ไม่ล้มทั้งไฟล์ ไม่มีแถวหาย Commit ซ้ำต้องถูกปฏิเสธ (`IMPORT_BATCH_ALREADY_COMMITTED`)

---

## 5. ความเสี่ยงและสิ่งที่ยังต้องตัดสินใจ

| เรื่อง | ความเสี่ยง | การจัดการ |
|---|---|---|
| Early check-out (ADR-010) | คืนที่เหลือขายไม่ได้ | ยังไม่ตัดสิน ใช้สมมติฐาน B ไปก่อน และถามโรงแรม |
| รูปแบบวันที่ใน Excel จริง | อาจเป็น พ.ศ. หรือ `dd/mm/yyyy` | Preview ทำเครื่องหมายแถวผิด ไม่เดา |
| ไม่มี Login | API เปิดสาธารณะไม่ได้ | จำกัดเครือข่าย (ดู `AGENTS.md`) |
| Prisma ไม่รู้จัก `EXCLUDE`/`CHECK` | Migration ถูกสร้างใหม่แล้ว constraint หาย | แก้ SQL ด้วยมือ และให้ QA ตรวจ constraint จริงในทุกครั้งที่รันชุดทดสอบ |
| การทดสอบแบบทำลายข้อมูล | ลบข้อมูลจริงโดยไม่ตั้งใจ | ใช้ฐานข้อมูลทดสอบแยกและตรวจ URL ก่อนทุกครั้ง |

---

## 6. สรุปสั้นสำหรับวันสัมภาษณ์

1. ลำดับ: สิ่งที่ทำให้เสียเงิน (จองซ้อน) → สิ่งที่แขกเจอ (เช็คอิน/ห้องพร้อม) → สิ่งที่ทำให้ใช้จริงได้ (ย้ายข้อมูล) → ประหยัดเวลาผู้จัดการ (รายงาน, Phase 2)
2. Housekeeping เป็น P1 แต่ถูกบังคับเข้า MVP เพราะ Check-in ต้องการ `CLEAN` (ADR-009)
3. เลื่อนใบเสร็จ หน้าจองตรง และ OTA เพราะต้องรู้ requirement เพิ่มและใหญ่เกิน 1 วัน
4. กันจองซ้อน 3 ชั้น โดยฐานข้อมูลเป็นตัวตัดสินสุดท้าย
5. เก็บราคาเป็น Snapshot ในการจอง ยอดเก่าไม่เปลี่ยนเมื่อขึ้นราคา
