CREATE TABLE post_bookmarks (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES posts(id),
    user_id UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_post_bookmarks_post_user UNIQUE (post_id, user_id)
);

CREATE INDEX idx_post_bookmarks_post_id ON post_bookmarks (post_id);
CREATE INDEX idx_post_bookmarks_user_id ON post_bookmarks (user_id);
CREATE INDEX idx_post_bookmarks_user_created_at ON post_bookmarks (user_id, created_at DESC);
