CREATE TABLE marketplace_items (
    id UUID PRIMARY KEY,
    seller_user_id UUID NOT NULL REFERENCES users(id),
    clothing_item_id UUID NOT NULL REFERENCES clothing_items(id),
    title TEXT NOT NULL,
    description TEXT NULL,
    price NUMERIC NOT NULL,
    currency TEXT NOT NULL,
    condition TEXT NOT NULL CHECK (condition IN ('new', 'like_new', 'good', 'fair', 'worn')),
    status TEXT NOT NULL CHECK (status IN ('draft', 'active', 'reserved', 'sold', 'removed')),
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL
);

CREATE TABLE chat_rooms (
    id UUID PRIMARY KEY,
    marketplace_item_id UUID NOT NULL REFERENCES marketplace_items(id),
    buyer_id UUID NOT NULL REFERENCES users(id),
    seller_id UUID NOT NULL REFERENCES users(id),
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_chat_rooms_distinct_participants CHECK (buyer_id <> seller_id)
);

CREATE TABLE messages (
    id UUID PRIMARY KEY,
    chat_room_id UUID NOT NULL REFERENCES chat_rooms(id),
    sender_id UUID NOT NULL REFERENCES users(id),
    content TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL
);

CREATE INDEX idx_marketplace_items_seller_user_id ON marketplace_items (seller_user_id);
CREATE INDEX idx_chat_rooms_buyer_id ON chat_rooms (buyer_id);
CREATE INDEX idx_chat_rooms_seller_id ON chat_rooms (seller_id);
CREATE INDEX idx_chat_rooms_created_at ON chat_rooms (created_at DESC);
CREATE INDEX idx_messages_chat_room_id ON messages (chat_room_id);
CREATE INDEX idx_messages_created_at ON messages (created_at ASC);
