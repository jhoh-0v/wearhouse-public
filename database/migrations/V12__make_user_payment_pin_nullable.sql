ALTER TABLE users
    ALTER COLUMN payment_pin DROP NOT NULL;

ALTER TABLE users
    ALTER COLUMN payment_pin DROP DEFAULT;

ALTER TABLE users
    DROP CONSTRAINT IF EXISTS users_payment_pin_format;

ALTER TABLE users
    ADD CONSTRAINT users_payment_pin_format CHECK (
        payment_pin IS NULL
        OR payment_pin ~ '^[0-9]{6}$'
    );
