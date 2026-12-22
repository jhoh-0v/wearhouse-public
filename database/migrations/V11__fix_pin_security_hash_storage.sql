-- Fix PIN security: remove old format check and allow hashed PINs
ALTER TABLE users DROP CONSTRAINT users_payment_pin_format;

-- Make payment_pin nullable to allow users to not have a PIN set until they explicitly set one
ALTER TABLE users ALTER COLUMN payment_pin DROP NOT NULL;

-- Update default to NULL instead of plaintext
ALTER TABLE users ALTER COLUMN payment_pin SET DEFAULT NULL;
