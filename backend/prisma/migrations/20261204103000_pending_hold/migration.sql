-- ADR-020: a reservation may hold a room for a short while (15 minutes) before the front desk confirms it.
-- PENDING rows still block inventory because the no-overlap constraint only releases CANCELLED rows.
-- The API sweeps holds whose deadline has passed to CANCELLED, which frees the room again.

ALTER TABLE "reservations" ADD COLUMN "hold_expires_at" TIMESTAMPTZ(6);

ALTER TABLE "reservations" DROP CONSTRAINT "reservations_status_check";
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_status_check"
  CHECK ("status" IN ('PENDING', 'CONFIRMED', 'CHECKED_IN', 'CHECKED_OUT', 'CANCELLED'));

-- A hold always knows when it ends, and any other status carries no deadline.
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_hold_expiry_check"
  CHECK (("status" = 'PENDING') = ("hold_expires_at" IS NOT NULL));
