-- Add version column for optimistic locking to prevent concurrency issues
ALTER TABLE users ADD COLUMN version BIGINT NOT NULL DEFAULT 0;
ALTER TABLE orders ADD COLUMN version BIGINT NOT NULL DEFAULT 0;
ALTER TABLE marketplace_items ADD COLUMN version BIGINT NOT NULL DEFAULT 0;
