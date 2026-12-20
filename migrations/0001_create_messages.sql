CREATE TABLE IF NOT EXISTS messages (
  id TEXT PRIMARY KEY NOT NULL,
  sender TEXT NOT NULL,
  text TEXT NOT NULL,
  sent_at INTEGER NOT NULL,
  file_id TEXT,
  file_name TEXT,
  file_size INTEGER,
  file_type TEXT
);

CREATE INDEX IF NOT EXISTS idx_messages_sent_at
  ON messages (sent_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_file_id
  ON messages (file_id);
