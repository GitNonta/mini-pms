-- OTA channels integration (Agoda & Booking.com; ADR-027).
-- Extends reservations.source with AGODA / BOOKING_COM, adds external_booking_id
-- with a partial unique index for idempotent OTA booking ingestion, and creates
-- ota_channels, ota_room_mappings, and ota_sync_logs.

ALTER TABLE "reservations" DROP CONSTRAINT "reservations_source_check";
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_source_check"
  CHECK ("source" IN ('MANUAL', 'EXCEL_IMPORT', 'DIRECT', 'AGODA', 'BOOKING_COM'));

ALTER TABLE "reservations" ADD COLUMN "external_booking_id" VARCHAR(100);

CREATE UNIQUE INDEX "reservations_source_external_booking_id_key"
  ON "reservations" ("source", "external_booking_id")
  WHERE "external_booking_id" IS NOT NULL;

CREATE TABLE "ota_channels" (
  "id" SERIAL NOT NULL,
  "code" VARCHAR(20) NOT NULL,
  "name" VARCHAR(50) NOT NULL,
  "enabled" BOOLEAN NOT NULL DEFAULT false,
  "property_id" VARCHAR(100),
  "last_sync_at" TIMESTAMPTZ(6),
  "last_sync_status" VARCHAR(20) NOT NULL DEFAULT 'NEVER',
  "updated_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ota_channels_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ota_channels_code_check" CHECK ("code" IN ('AGODA', 'BOOKING_COM')),
  CONSTRAINT "ota_channels_last_sync_status_check" CHECK ("last_sync_status" IN ('NEVER', 'SUCCESS', 'PARTIAL', 'FAILED'))
);

CREATE UNIQUE INDEX "ota_channels_code_key" ON "ota_channels"("code");

CREATE TABLE "ota_room_mappings" (
  "id" SERIAL NOT NULL,
  "channel_id" INTEGER NOT NULL,
  "room_type_id" INTEGER NOT NULL,
  "external_room_type_id" VARCHAR(100) NOT NULL,
  "external_rate_plan_id" VARCHAR(100),

  CONSTRAINT "ota_room_mappings_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ota_room_mappings_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "ota_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ota_room_mappings_room_type_id_fkey" FOREIGN KEY ("room_type_id") REFERENCES "room_types"("id") ON DELETE CASCADE ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "ota_room_mappings_channel_id_room_type_id_key" ON "ota_room_mappings"("channel_id", "room_type_id");

CREATE TABLE "ota_sync_logs" (
  "id" SERIAL NOT NULL,
  "channel_id" INTEGER NOT NULL,
  "direction" VARCHAR(30) NOT NULL,
  "status" VARCHAR(20) NOT NULL,
  "external_booking_id" VARCHAR(100),
  "reservation_id" INTEGER,
  "summary" TEXT NOT NULL,
  "error_code" VARCHAR(50),
  "payload" JSONB,
  "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "ota_sync_logs_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "ota_sync_logs_direction_check" CHECK ("direction" IN ('INBOUND_BOOKING', 'INBOUND_CANCEL', 'OUTBOUND_AVAILABILITY')),
  CONSTRAINT "ota_sync_logs_status_check" CHECK ("status" IN ('SUCCESS', 'CONFLICT', 'FAILED', 'SKIPPED')),
  CONSTRAINT "ota_sync_logs_channel_id_fkey" FOREIGN KEY ("channel_id") REFERENCES "ota_channels"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "ota_sync_logs_reservation_id_fkey" FOREIGN KEY ("reservation_id") REFERENCES "reservations"("id") ON DELETE SET NULL ON UPDATE CASCADE
);

CREATE INDEX "ota_sync_logs_channel_id_created_at_idx" ON "ota_sync_logs"("channel_id", "created_at" DESC);

INSERT INTO "ota_channels" ("code", "name") VALUES
  ('AGODA', 'Agoda'),
  ('BOOKING_COM', 'Booking.com')
ON CONFLICT ("code") DO NOTHING;
