CREATE TABLE IF NOT EXISTS shipsite_contact_messages (
  id TEXT PRIMARY KEY, path TEXT, payload TEXT, created_at TEXT
);
-- Retry and rate-limit metadata are not part of the visitor's inbox payload.
CREATE TABLE contact_requests (
  request_key TEXT PRIMARY KEY, message_id TEXT NOT NULL UNIQUE,
  source_hash TEXT NOT NULL, received_at INTEGER NOT NULL
);
CREATE INDEX contact_request_rate ON contact_requests(source_hash, received_at);

-- Make messages accepted by the previous form visible in the owner's inbox.
INSERT INTO contact_requests
  SELECT id, 'msg_' || lower(hex(randomblob(8))), source_hash, created_at FROM contact_messages;
INSERT INTO shipsite_contact_messages (id,path,payload,created_at)
  SELECT r.message_id, '/contact/', json_object('name','','email',c.email,'message',c.message),
         strftime('%Y-%m-%dT%H:%M:%fZ',c.created_at,'unixepoch')
  FROM contact_messages c JOIN contact_requests r ON r.request_key=c.id;
