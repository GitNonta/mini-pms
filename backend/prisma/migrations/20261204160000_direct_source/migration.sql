-- P3.2: bookings started on the guest booking page are tagged DIRECT so direct-booking
-- performance can be measured (DIRECT_BOOKING_SPEC.md §6, ADR-024).
-- Only the API sets this value; CSV import keeps EXCEL_IMPORT.

ALTER TABLE "reservations" DROP CONSTRAINT "reservations_source_check";
ALTER TABLE "reservations" ADD CONSTRAINT "reservations_source_check"
  CHECK ("source" IN ('MANUAL', 'EXCEL_IMPORT', 'DIRECT'));
