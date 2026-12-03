-- Mini PMS — database constraint smoke check.
-- Runs the PRODUCT.md §6.8 overlap cases against a real PostgreSQL database.
-- Usage (against the dedicated test database only):
--   psql -h 127.0.0.1 -U pms -d pms_test -f scripts/verify-constraints.sql
-- The whole run is rolled back, so the database is left untouched.

BEGIN;

DO $$
DECLARE
  v_guest   int;
  v_room205 int;
  v_room206 int;
  v_base    int;
  v_other   int;
BEGIN
  SELECT id INTO v_room205 FROM rooms WHERE room_number = '205';
  SELECT id INTO v_room206 FROM rooms WHERE room_number = '206';
  IF v_room205 IS NULL OR v_room206 IS NULL THEN
    RAISE EXCEPTION 'rooms 205/206 missing — run the seed first';
  END IF;

  INSERT INTO guests (full_name) VALUES ('VERIFY GUEST') RETURNING id INTO v_guest;
  INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                            check_in, check_out, guest_count, nightly_rate, total_amount, status)
  VALUES ('VRF-BASE', v_room205, v_guest, 'VERIFY GUEST',
          '2026-12-24', '2026-12-27', 2, 1800.00, 5400.00, 'CONFIRMED')
  RETURNING id INTO v_base;

  -- 1. Same-day turnover: [24,27) then [27,30) must be accepted.
  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-TURNOVER', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-27', '2026-12-30', 1, 1800.00, 5400.00);
    RAISE NOTICE 'PASS  1 same-day turnover [27,30) accepted';
  EXCEPTION WHEN others THEN
    RAISE NOTICE 'FAIL  1 same-day turnover [27,30): %', SQLERRM;
  END;

  -- 2..6. Overlapping ranges must be rejected by the exclusion constraint.
  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-OVL-TAIL', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-26', '2026-12-28', 1, 1800.00, 3600.00);
    RAISE NOTICE 'FAIL  2 tail overlap [26,28) was accepted';
  EXCEPTION WHEN exclusion_violation THEN
    RAISE NOTICE 'PASS  2 tail overlap [26,28) rejected';
  END;

  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-OVL-HEAD', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-22', '2026-12-25', 1, 1800.00, 5400.00);
    RAISE NOTICE 'FAIL  3 head overlap [22,25) was accepted';
  EXCEPTION WHEN exclusion_violation THEN
    RAISE NOTICE 'PASS  3 head overlap [22,25) rejected';
  END;

  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-OVL-INNER', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-25', '2026-12-26', 1, 1800.00, 1800.00);
    RAISE NOTICE 'FAIL  4 inner overlap [25,26) was accepted';
  EXCEPTION WHEN exclusion_violation THEN
    RAISE NOTICE 'PASS  4 inner overlap [25,26) rejected';
  END;

  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-OVL-OUTER', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-23', '2026-12-29', 1, 1800.00, 10800.00);
    RAISE NOTICE 'FAIL  5 outer overlap [23,29) was accepted';
  EXCEPTION WHEN exclusion_violation THEN
    RAISE NOTICE 'PASS  5 outer overlap [23,29) rejected';
  END;

  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-OVL-SAME', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-24', '2026-12-27', 1, 1800.00, 5400.00);
    RAISE NOTICE 'FAIL  6 identical range [24,27) was accepted';
  EXCEPTION WHEN exclusion_violation THEN
    RAISE NOTICE 'PASS  6 identical range [24,27) rejected';
  END;

  -- 7. Same dates on another room is fine.
  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-OTHER-ROOM', v_room206, v_guest, 'VERIFY GUEST',
            '2026-12-24', '2026-12-27', 1, 1800.00, 5400.00)
    RETURNING id INTO v_other;
    RAISE NOTICE 'PASS  7 other room 206 same dates accepted';
  EXCEPTION WHEN others THEN
    RAISE NOTICE 'FAIL  7 other room 206 same dates: %', SQLERRM;
  END;

  -- 8..9. Empty and reversed ranges are rejected by CHECK, never stored.
  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-EMPTY', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-24', '2026-12-24', 1, 1800.00, 0.00);
    RAISE NOTICE 'FAIL  8 zero-night stay [24,24) was accepted';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'PASS  8 zero-night stay [24,24) rejected';
  END;

  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-REVERSED', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-27', '2026-12-24', 1, 1800.00, -5400.00);
    RAISE NOTICE 'FAIL  9 reversed range 27->24 was accepted';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'PASS  9 reversed range 27->24 rejected';
  END;

  -- 10. Editing a reservation must not conflict with itself.
  BEGIN
    UPDATE reservations SET notes = 'self edit', updated_at = now() WHERE id = v_base;
    RAISE NOTICE 'PASS 10 editing itself without date change accepted';
  EXCEPTION WHEN others THEN
    RAISE NOTICE 'FAIL 10 editing itself: %', SQLERRM;
  END;

  -- 11. Moving another reservation onto the occupied range must fail.
  BEGIN
    UPDATE reservations
       SET room_id = v_room205, check_in = '2026-12-25', check_out = '2026-12-26',
           total_amount = 1800.00, updated_at = now()
     WHERE id = v_other;
    RAISE NOTICE 'FAIL 11 edit overlapping another reservation was accepted';
  EXCEPTION WHEN exclusion_violation THEN
    RAISE NOTICE 'PASS 11 edit overlapping another reservation rejected';
  END;

  -- 12. Client-visible total must equal nights x nightly_rate.
  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-BAD-TOTAL', v_room206, v_guest, 'VERIFY GUEST',
            '2027-02-01', '2027-02-04', 1, 1800.00, 1799.00);
    RAISE NOTICE 'FAIL 12 inconsistent total_amount was accepted';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'PASS 12 inconsistent total_amount rejected';
  END;

  -- 13. Blank guest name must be rejected.
  BEGIN
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-BLANK-NAME', v_room206, v_guest, '   ',
            '2027-03-01', '2027-03-02', 1, 1800.00, 1800.00);
    RAISE NOTICE 'FAIL 13 blank guest name was accepted';
  EXCEPTION WHEN check_violation THEN
    RAISE NOTICE 'PASS 13 blank guest name rejected';
  END;

  -- 14. Cancelling releases inventory for the same dates.
  BEGIN
    UPDATE reservations SET status = 'CANCELLED', updated_at = now() WHERE id = v_base;
    INSERT INTO reservations (reservation_code, room_id, guest_id, guest_name_snapshot,
                              check_in, check_out, guest_count, nightly_rate, total_amount)
    VALUES ('VRF-AFTER-CANCEL', v_room205, v_guest, 'VERIFY GUEST',
            '2026-12-24', '2026-12-27', 1, 1800.00, 5400.00);
    RAISE NOTICE 'PASS 14 cancelled reservation releases [24,27)';
  EXCEPTION WHEN others THEN
    RAISE NOTICE 'FAIL 14 cancelled reservation still blocks: %', SQLERRM;
  END;
END $$;

-- Report the constraints that must exist in every environment.
SELECT conname, contype, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'reservations'::regclass AND contype IN ('c', 'x')
ORDER BY conname;

ROLLBACK;
