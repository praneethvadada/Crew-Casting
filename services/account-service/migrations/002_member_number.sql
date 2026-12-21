-- Member number: a sequential number given in the order people join (shown on
-- the member's own profile page as "Joined: member no. N"), plus the
-- self-described roles a member shows on that page (Actor, Crew, or their own).
CREATE SEQUENCE IF NOT EXISTS member_no_seq;

ALTER TABLE profiles ADD COLUMN IF NOT EXISTS member_no INT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS member_roles JSONB NOT NULL DEFAULT '[]'::jsonb;

-- Existing members are numbered by when they joined.
WITH ordered AS (
  SELECT user_id, row_number() OVER (ORDER BY created_at, user_id) AS n
  FROM profiles WHERE member_no IS NULL
)
UPDATE profiles p SET member_no = o.n + COALESCE((SELECT max(member_no) FROM profiles), 0)
FROM ordered o WHERE p.user_id = o.user_id;

SELECT setval('member_no_seq', GREATEST(COALESCE((SELECT max(member_no) FROM profiles), 0), 1), (SELECT count(*) > 0 FROM profiles));
ALTER TABLE profiles ALTER COLUMN member_no SET DEFAULT nextval('member_no_seq');
CREATE UNIQUE INDEX IF NOT EXISTS profiles_member_no_key ON profiles(member_no);
