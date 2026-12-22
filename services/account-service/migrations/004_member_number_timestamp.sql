-- Member number, second version (2026-12-22): the moment the member joined, written
-- as yyyyMMdd + mm + ss + SSS in UTC (year, month, day, minute, second, millisecond),
-- for example 202612223507482. It replaces the 1, 2, 3 of migration 002.
-- It is kept as text, so no number type can round it, and it is unique.

-- The number of a given moment.
CREATE OR REPLACE FUNCTION member_number_for(ts timestamptz) RETURNS text AS $$
  SELECT to_char(ts AT TIME ZONE 'UTC', 'YYYYMMDDMISSMS');
$$ LANGUAGE sql IMMUTABLE;

-- The number for someone joining now. Writers go one at a time, and a number that is
-- already taken moves on by a millisecond, so two people joining in the same
-- millisecond never share one.
CREATE OR REPLACE FUNCTION next_member_number() RETURNS text AS $$
DECLARE
  ts timestamptz;
  n text;
BEGIN
  PERFORM pg_advisory_xact_lock(727301);
  ts := clock_timestamp();
  LOOP
    n := member_number_for(ts);
    EXIT WHEN NOT EXISTS (SELECT 1 FROM profiles WHERE member_no = n);
    ts := ts + interval '1 millisecond';
  END LOOP;
  RETURN n;
END;
$$ LANGUAGE plpgsql;

ALTER TABLE profiles ALTER COLUMN member_no DROP DEFAULT;
ALTER TABLE profiles ALTER COLUMN member_no TYPE TEXT USING member_no::text;

-- Members who already joined get the number of the moment their profile was created
-- (a taken number moves on by a millisecond, oldest first).
DO $$
DECLARE
  r record;
  ts timestamptz;
  n text;
BEGIN
  FOR r IN SELECT user_id, created_at FROM profiles ORDER BY created_at, user_id LOOP
    ts := r.created_at;
    LOOP
      n := member_number_for(ts);
      EXIT WHEN NOT EXISTS (SELECT 1 FROM profiles WHERE member_no = n AND user_id <> r.user_id);
      ts := ts + interval '1 millisecond';
    END LOOP;
    UPDATE profiles SET member_no = n WHERE user_id = r.user_id;
  END LOOP;
END $$;

ALTER TABLE profiles ALTER COLUMN member_no SET DEFAULT next_member_number();
DROP SEQUENCE IF EXISTS member_no_seq;
