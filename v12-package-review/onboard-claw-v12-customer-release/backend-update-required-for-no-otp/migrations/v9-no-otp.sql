-- Run ONCE on the existing V6 PostgreSQL database before deploying the V9 backend.
-- Direct email entry is not proof of email-address ownership.
ALTER TABLE challenges ADD COLUMN IF NOT EXISTS direct_entered_at TIMESTAMPTZ;
