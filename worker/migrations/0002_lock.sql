CREATE TABLE IF NOT EXISTS management_lock (
  name TEXT PRIMARY KEY,
  holder TEXT NOT NULL,
  expires_at INTEGER NOT NULL
);
