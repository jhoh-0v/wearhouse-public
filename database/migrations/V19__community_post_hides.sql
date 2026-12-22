CREATE TABLE post_hides (
    id UUID PRIMARY KEY,
    post_id UUID NOT NULL REFERENCES posts(id),
    user_id UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_post_hides_post_user UNIQUE (post_id, user_id)
);

CREATE INDEX idx_post_hides_post_id ON post_hides (post_id);
CREATE INDEX idx_post_hides_user_id ON post_hides (user_id);
CREATE INDEX idx_post_hides_user_created_at ON post_hides (user_id, created_at DESC);
