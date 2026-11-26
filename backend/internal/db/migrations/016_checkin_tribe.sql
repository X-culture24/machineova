-- Tribe of a checked-in member, copied from the SDICS ID records (core_citizen)
-- only while CHECKIN_TRIBE=on; '' means looked up and not on record. It is
-- used for filters and counts, never shown per person or exported, and is
-- cleared again when the switch is turned off.
ALTER TABLE checkins ADD COLUMN tribe text;
CREATE INDEX checkins_tribe_pending ON checkins (national_id) WHERE tribe IS NULL;
