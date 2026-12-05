-- ADR-028: separate WALK_IN guests from counter/phone MANUAL bookings for channel attribution.
ALTER TABLE "reservations" DROP CONSTRAINT "reservations_source_check";
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_source_check"
  CHECK ("source" IN ('MANUAL', 'WALK_IN', 'DIRECT', 'AGODA', 'BOOKING_COM', 'EXCEL_IMPORT'));
