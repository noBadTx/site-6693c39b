CREATE TABLE contact_messages(id TEXT PRIMARY KEY,email TEXT NOT NULL,message TEXT NOT NULL,source_hash TEXT NOT NULL,created_at INTEGER NOT NULL);
CREATE INDEX contact_rate ON contact_messages(source_hash,created_at);
