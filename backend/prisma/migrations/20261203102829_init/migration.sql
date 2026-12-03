-- Hand-maintained migration: Prisma cannot express CHECK or EXCLUDE constraints,
-- so they are appended below and this file must never be regenerated.
-- Approved design: ROADMAP_AND_DB_DESIGN.md §4.3.
-- btree_gist is a trusted extension, so the database owner may install it.
CREATE EXTENSION IF NOT EXISTS btree_gist;

-- CreateTable
CREATE TABLE "room_types" (
    "id" SERIAL NOT NULL,
    "code" VARCHAR(20) NOT NULL,
    "name" VARCHAR(50) NOT NULL,
    "base_price" DECIMAL(10,2) NOT NULL,

    CONSTRAINT "room_types_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "rooms" (
    "id" SERIAL NOT NULL,
    "room_number" VARCHAR(10) NOT NULL,
    "room_type_id" INTEGER NOT NULL,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "operational_status" VARCHAR(20) NOT NULL DEFAULT 'ACTIVE',
    "housekeeping_status" VARCHAR(20) NOT NULL DEFAULT 'CLEAN',

    CONSTRAINT "rooms_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "guests" (
    "id" SERIAL NOT NULL,
    "full_name" VARCHAR(200) NOT NULL,
    "phone" VARCHAR(50),
    "email" VARCHAR(200),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "guests_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "reservations" (
    "id" SERIAL NOT NULL,
    "reservation_code" VARCHAR(30) NOT NULL,
    "room_id" INTEGER NOT NULL,
    "guest_id" INTEGER NOT NULL,
    "guest_name_snapshot" VARCHAR(200) NOT NULL,
    "phone_snapshot" VARCHAR(50),
    "email_snapshot" VARCHAR(200),
    "check_in" DATE NOT NULL,
    "check_out" DATE NOT NULL,
    "guest_count" INTEGER NOT NULL,
    "nightly_rate" DECIMAL(10,2) NOT NULL,
    "total_amount" DECIMAL(12,2) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'CONFIRMED',
    "source" VARCHAR(20) NOT NULL DEFAULT 'MANUAL',
    "notes" TEXT,
    "checkin_at" TIMESTAMPTZ(6),
    "checkout_at" TIMESTAMPTZ(6),
    "import_batch_id" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "reservations_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "housekeeping_logs" (
    "id" SERIAL NOT NULL,
    "room_id" INTEGER NOT NULL,
    "previous_status" VARCHAR(20),
    "new_status" VARCHAR(20) NOT NULL,
    "changed_by" VARCHAR(100),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "housekeeping_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batches" (
    "id" SERIAL NOT NULL,
    "file_name" VARCHAR(255) NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'PREVIEWED',
    "total_rows" INTEGER NOT NULL DEFAULT 0,
    "imported_rows" INTEGER NOT NULL DEFAULT 0,
    "failed_rows" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "committed_at" TIMESTAMPTZ(6),

    CONSTRAINT "import_batches_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "import_batch_rows" (
    "id" SERIAL NOT NULL,
    "batch_id" INTEGER NOT NULL,
    "row_number" INTEGER NOT NULL,
    "raw_data" JSONB NOT NULL,
    "result" VARCHAR(20) NOT NULL,
    "error_codes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "error_message" TEXT,
    "reservation_id" INTEGER,

    CONSTRAINT "import_batch_rows_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "room_types_code_key" ON "room_types"("code");

-- CreateIndex
CREATE UNIQUE INDEX "rooms_room_number_key" ON "rooms"("room_number");

-- CreateIndex
CREATE INDEX "rooms_room_type_id_idx" ON "rooms"("room_type_id");

-- CreateIndex
CREATE UNIQUE INDEX "reservations_reservation_code_key" ON "reservations"("reservation_code");

-- CreateIndex
CREATE INDEX "reservations_room_id_check_in_check_out_idx" ON "reservations"("room_id", "check_in", "check_out");

-- CreateIndex
CREATE INDEX "reservations_check_in_idx" ON "reservations"("check_in");

-- CreateIndex
CREATE INDEX "reservations_check_out_idx" ON "reservations"("check_out");

-- CreateIndex
CREATE INDEX "reservations_status_idx" ON "reservations"("status");

-- CreateIndex
CREATE INDEX "housekeeping_logs_room_id_created_at_idx" ON "housekeeping_logs"("room_id", "created_at" DESC);

-- CreateIndex
CREATE UNIQUE INDEX "import_batch_rows_batch_id_row_number_key" ON "import_batch_rows"("batch_id", "row_number");

-- AddForeignKey
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_room_type_id_fkey" FOREIGN KEY ("room_type_id") REFERENCES "room_types"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_guest_id_fkey" FOREIGN KEY ("guest_id") REFERENCES "guests"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_import_batch_id_fkey" FOREIGN KEY ("import_batch_id") REFERENCES "import_batches"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "housekeeping_logs" ADD CONSTRAINT "housekeeping_logs_room_id_fkey" FOREIGN KEY ("room_id") REFERENCES "rooms"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch_rows" ADD CONSTRAINT "import_batch_rows_batch_id_fkey" FOREIGN KEY ("batch_id") REFERENCES "import_batches"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "import_batch_rows" ADD CONSTRAINT "import_batch_rows_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- ---------------------------------------------------------------------------
-- Domain constraints (not expressible in schema.prisma)
-- ---------------------------------------------------------------------------

ALTER TABLE "room_types" ADD CONSTRAINT "room_types_base_price_check" CHECK ("base_price" >= 0);

ALTER TABLE "rooms" ADD CONSTRAINT "rooms_operational_status_check"
  CHECK ("operational_status" IN ('ACTIVE', 'OUT_OF_SERVICE'));
ALTER TABLE "rooms" ADD CONSTRAINT "rooms_housekeeping_status_check"
  CHECK ("housekeeping_status" IN ('DIRTY', 'CLEANING', 'CLEAN'));

ALTER TABLE "guests" ADD CONSTRAINT "guests_full_name_check" CHECK (btrim("full_name") <> '');

ALTER TABLE "reservations" ADD CONSTRAINT "reservations_guest_name_check"
  CHECK (btrim("guest_name_snapshot") <> '');
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_guest_count_check" CHECK ("guest_count" > 0);
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_nightly_rate_check" CHECK ("nightly_rate" >= 0);
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_total_amount_check" CHECK ("total_amount" >= 0);
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_status_check"
  CHECK ("status" IN ('CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED'));
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_source_check"
  CHECK ("source" IN ('MANUAL', 'EXCEL_IMPORT'));
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_dates_check" CHECK ("check_out" > "check_in");
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_total_check"
  CHECK ("total_amount" = ("check_out" - "check_in") * "nightly_rate");

-- Final double-booking guard (ADR-002). Cancelled reservations release inventory.
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_no_overlap"
  EXCLUDE USING gist (
    "room_id" WITH =,
    daterange("check_in", "check_out", '[)') WITH &&
  ) WHERE ("status" <> 'CANCELLED');

ALTER TABLE "import_batches" ADD CONSTRAINT "import_batches_status_check"
  CHECK ("status" IN ('PREVIEWED', 'COMMITTED'));
ALTER TABLE "import_batch_rows" ADD CONSTRAINT "import_batch_rows_result_check"
  CHECK ("result" IN ('VALID', 'INVALID', 'IMPORTED', 'FAILED'));
