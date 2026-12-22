ALTER TABLE users
    ADD COLUMN payment_pin TEXT NOT NULL DEFAULT '123456';

ALTER TABLE users
    ADD CONSTRAINT users_payment_pin_format CHECK (payment_pin ~ '^[0-9]{6}$');
