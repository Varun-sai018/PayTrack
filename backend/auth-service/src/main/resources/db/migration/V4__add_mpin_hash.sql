-- Add Wallet MPIN BCrypt hash column to users
ALTER TABLE users ADD COLUMN mpin_hash VARCHAR(255) NULL;
