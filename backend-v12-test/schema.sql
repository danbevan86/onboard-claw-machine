-- One campaign can have multiple prize tiers; all draw operations serialize per campaign.
CREATE TABLE IF NOT EXISTS prize_tiers (
  campaign_id TEXT NOT NULL,
  id TEXT NOT NULL,
  label TEXT NOT NULL,
  percent INTEGER NOT NULL CHECK(percent > 0 AND percent <= 100),
  weight INTEGER NOT NULL CHECK(weight > 0),
  max_wins INTEGER CHECK(max_wins IS NULL OR max_wins >= 0),
  win_count INTEGER NOT NULL DEFAULT 0 CHECK(win_count >= 0),
  shopify_discount_node_id TEXT,
  PRIMARY KEY (campaign_id, id)
);
CREATE TABLE IF NOT EXISTS prize_codes (
  code TEXT PRIMARY KEY,
  campaign_id TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  assigned_email_hash TEXT,
  assigned_at TIMESTAMPTZ,
  FOREIGN KEY (campaign_id,tier_id) REFERENCES prize_tiers(campaign_id,id),
  CHECK ((assigned_email_hash IS NULL AND assigned_at IS NULL) OR (assigned_email_hash IS NOT NULL AND assigned_at IS NOT NULL))
);
CREATE INDEX IF NOT EXISTS prize_codes_available ON prize_codes(campaign_id,tier_id) WHERE assigned_email_hash IS NULL;
CREATE TABLE IF NOT EXISTS plays (
  campaign_id TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  tier_id TEXT NOT NULL,
  code TEXT NOT NULL UNIQUE REFERENCES prize_codes(code),
  awarded_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  PRIMARY KEY (campaign_id, email_hash),
  FOREIGN KEY (campaign_id,tier_id) REFERENCES prize_tiers(campaign_id,id)
);
CREATE TABLE IF NOT EXISTS challenges (
  id UUID PRIMARY KEY,
  email TEXT NOT NULL,
  email_hash TEXT NOT NULL,
  ip_hash TEXT NOT NULL,
  otp_hash TEXT NOT NULL,
  requested_consent BOOLEAN NOT NULL,
  subscription_requested BOOLEAN NOT NULL DEFAULT FALSE,
  verified_at TIMESTAMPTZ,
  direct_entered_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  attempts INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX IF NOT EXISTS challenges_email_recent ON challenges(email_hash,created_at DESC);
CREATE INDEX IF NOT EXISTS challenges_ip_recent ON challenges(ip_hash,created_at DESC);
