CREATE TABLE IF NOT EXISTS bookings (
  id         TEXT PRIMARY KEY,
  title      TEXT NOT NULL,
  booked_by  TEXT NOT NULL,
  start_at   TEXT NOT NULL,
  end_at     TEXT NOT NULL,
  notes      TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_bookings_range ON bookings(start_at, end_at);
