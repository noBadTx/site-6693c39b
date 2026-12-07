CREATE TABLE IF NOT EXISTS shipsite_events (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  path TEXT NOT NULL,
  props TEXT NOT NULL,
  occurred_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS shipsite_events_occurred_at ON shipsite_events (occurred_at);

CREATE TABLE IF NOT EXISTS shipsite_event_limits (
  bucket TEXT PRIMARY KEY,
  minute INTEGER NOT NULL,
  hits INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS shipsite_event_limits_minute ON shipsite_event_limits (minute);
