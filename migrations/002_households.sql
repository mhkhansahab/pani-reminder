-- Every row written before this migration belongs to A 224, the only home supported then.
ALTER TABLE schedule_occurrences ADD COLUMN household_id TEXT NOT NULL DEFAULT 'a-224';
ALTER TABLE outgoing_deliveries ADD COLUMN household_id TEXT NOT NULL DEFAULT 'a-224';

CREATE INDEX IF NOT EXISTS idx_schedule_household
  ON schedule_occurrences(household_id, state);
