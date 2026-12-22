ALTER TABLE users
    ADD COLUMN account_visibility TEXT NOT NULL DEFAULT 'public'
        CHECK (account_visibility IN ('public', 'private'));

CREATE TABLE user_blocks (
    id UUID PRIMARY KEY,
    blocker_user_id UUID NOT NULL REFERENCES users(id),
    blocked_user_id UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_user_blocks_blocker_blocked UNIQUE (blocker_user_id, blocked_user_id),
    CONSTRAINT ck_user_blocks_not_self CHECK (blocker_user_id <> blocked_user_id)
);

CREATE INDEX idx_user_blocks_blocker_user_id ON user_blocks (blocker_user_id);
CREATE INDEX idx_user_blocks_blocked_user_id ON user_blocks (blocked_user_id);

CREATE TABLE post_reports (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES posts(id),
    reporter_user_id UUID NOT NULL REFERENCES users(id),
    reason TEXT NOT NULL CHECK (reason IN ('spam', 'harassment', 'inappropriate_content', 'scam', 'other')),
    detail TEXT NULL,
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_post_reports_post_reporter UNIQUE (post_id, reporter_user_id)
);

CREATE INDEX idx_post_reports_post_id ON post_reports (post_id);
CREATE INDEX idx_post_reports_reporter_user_id ON post_reports (reporter_user_id);
