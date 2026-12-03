-- Concurrency check, session A: holds the first booking open for 3 seconds.
-- Run session A in the background, then session B; exactly one must succeed.
DO $do$
DECLARE
  v_room  int;
  v_guest int;
BEGIN
  SELECT id INTO v_room FROM rooms WHERE room_number = '205';
  INSERT INTO guests (full_name) VALUES ('CONC SESSION A') RETURNING id INTO v_guest;
  INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                            check_in, check_out, guest_count, nightly_rate, total_amount)
  VALUES ('CONC-A', v_room, v_guest, 'CONC SESSION A',
          '2027-06-01', '2027-06-03', 1, 1800.00, 3600.00);
  PERFORM pg_sleep(3);
END $do$;
