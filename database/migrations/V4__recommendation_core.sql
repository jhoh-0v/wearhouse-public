CREATE TABLE recommendations (
    id UUID PRIMARY KEY,
    user_id UUID NOT NULL REFERENCES users(id),
    recommendation_type TEXT NOT NULL CHECK (
        recommendation_type IN (
            'outfit_suggestion',
            'item_suggestion',
            'styling_advice',
            'seasonal_rotation',
            'occasion_based'
        )
    ),
    generated_at TIMESTAMPTZ NOT NULL,
    context JSONB NOT NULL,
    recommended_item_ids UUID[] NOT NULL,
    rationale TEXT NULL,
    confidence_score DOUBLE PRECISION NULL,
    status TEXT NOT NULL CHECK (status IN ('generated', 'delivered', 'dismissed', 'saved'))
);

CREATE TABLE recommendation_feedback (
    id UUID PRIMARY KEY,
    recommendation_id UUID NOT NULL REFERENCES recommendations(id),
    user_id UUID NOT NULL REFERENCES users(id),
    feedback_type TEXT NOT NULL CHECK (feedback_type IN ('like', 'dislike', 'neutral')),
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_recommendation_feedback_user UNIQUE (recommendation_id, user_id)
);

CREATE INDEX idx_recommendations_user_id ON recommendations (user_id);
CREATE INDEX idx_recommendations_generated_at ON recommendations (generated_at DESC);
CREATE INDEX idx_recommendation_feedback_recommendation_id ON recommendation_feedback (recommendation_id);
