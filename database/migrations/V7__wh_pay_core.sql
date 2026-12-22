CREATE TABLE orders (
    id UUID PRIMARY KEY,
    item_id UUID NOT NULL REFERENCES marketplace_items(id),
    buyer_id UUID NOT NULL REFERENCES users(id),
    seller_id UUID NOT NULL REFERENCES users(id),
    total_amount NUMERIC NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('pending', 'paid', 'cancelled', 'failed')),
    created_at TIMESTAMPTZ NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT chk_orders_distinct_participants CHECK (buyer_id <> seller_id)
);

CREATE TABLE payment_transactions (
    id UUID PRIMARY KEY,
    order_id UUID NOT NULL REFERENCES orders(id),
    imp_uid TEXT NOT NULL,
    merchant_uid TEXT NOT NULL,
    pg_provider TEXT NOT NULL,
    amount NUMERIC NOT NULL,
    status TEXT NOT NULL CHECK (status IN ('success', 'failed', 'refunded')),
    created_at TIMESTAMPTZ NOT NULL,
    CONSTRAINT uq_payment_transactions_imp_uid UNIQUE (imp_uid),
    CONSTRAINT uq_payment_transactions_merchant_uid UNIQUE (merchant_uid)
);

CREATE INDEX idx_orders_item_id ON orders (item_id);
CREATE INDEX idx_orders_buyer_id ON orders (buyer_id);
CREATE INDEX idx_orders_seller_id ON orders (seller_id);
CREATE INDEX idx_orders_status ON orders (status);
CREATE INDEX idx_payment_transactions_order_id ON payment_transactions (order_id);
