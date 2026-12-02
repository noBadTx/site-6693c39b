-- Provider-confirmed subscriptions only. Retain expired rows for first-purchase checks.
CREATE TABLE subscriptions(subject TEXT PRIMARY KEY, plan TEXT NOT NULL CHECK(plan IN ('interview','studio')), period TEXT NOT NULL CHECK(period IN ('monthly','annual')), anchor INTEGER NOT NULL, valid_until INTEGER NOT NULL, cancel_at_end INTEGER NOT NULL DEFAULT 0, revoked INTEGER NOT NULL DEFAULT 0, management_url TEXT);
CREATE TABLE usage_jobs(subject TEXT NOT NULL,job_id TEXT NOT NULL,cycle INTEGER NOT NULL,digest TEXT NOT NULL,reserved INTEGER NOT NULL,expires INTEGER NOT NULL,token TEXT NOT NULL,charged INTEGER,PRIMARY KEY(subject,job_id));
CREATE INDEX usage_cycle ON usage_jobs(subject,cycle);
