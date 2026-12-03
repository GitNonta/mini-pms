-- Concurrency check, session B: overlapping range on the same room.
-- Expected result: exclusion_violation (SQLSTATE 23P01) once session A commits.
DO $do$
DECLARE
  v_room  int;
  v_guest int;
BEGIN
  SELECT id INTO v_room FROM rooms WHERE room_number = '205';
  INSERT INTO guests (full_name) VALUES ('CONC SESSION B') RETURNING id INTO v_guest;
  INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                            check_in, check_out, guest_count, nightly_rate, total_amount)
  VALUES ('CONC-B', v_room, v_guest, 'CONC SESSION B',
          '2027-06-02', '2027-06-04', 1, 1800.00, 3600.00);
END $do$;
