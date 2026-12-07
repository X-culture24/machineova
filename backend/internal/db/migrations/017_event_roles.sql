-- Checkin roles for event teams:
--   event_manager  creates, edits and closes events, gives people access to
--                  them, checks in and sees who checked in; no team or settings.
--   checker        checks people in at the events given to them; sees no
--                  check-in history, reports or people lists.
ALTER TYPE org_role ADD VALUE IF NOT EXISTS 'event_manager';
ALTER TYPE org_role ADD VALUE IF NOT EXISTS 'checker';
