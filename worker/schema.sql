-- Registro de uso (sin contenido de mensajes ni datos personales).
-- Se aplica con: npx wrangler d1 execute cluedo-chat-db --remote --file=./schema.sql

CREATE TABLE IF NOT EXISTS events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  ts TEXT NOT NULL,
  kind TEXT NOT NULL,        -- open | chat | detective | solve
  mode TEXT,                 -- group | detective
  story TEXT,
  client_id TEXT,
  session_id TEXT,
  meta TEXT                  -- JSON pequeño (p. ej. {"clues":2,"solved":true})
);

CREATE INDEX IF NOT EXISTS idx_events_ts ON events(ts);
CREATE INDEX IF NOT EXISTS idx_events_kind ON events(kind);
CREATE INDEX IF NOT EXISTS idx_events_client ON events(client_id);
CREATE INDEX IF NOT EXISTS idx_events_session ON events(session_id);
