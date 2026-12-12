-- The whole database: named numbers. Installs per day (day:<n>), one-day
-- connection codes for the abuse limit (net:<n>:<code>, deleted daily), and
-- the Discord timer. No IP address or anything else about a person.
CREATE TABLE IF NOT EXISTS counters (
  name  TEXT PRIMARY KEY,
  value INTEGER NOT NULL
);

INSERT OR IGNORE INTO counters (name, value) VALUES
  ('notified_total', 0),
  ('last_notify', 0);
