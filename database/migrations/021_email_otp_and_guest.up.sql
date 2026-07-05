-- Email-based OTP login + guest ordering.

-- OTP can now be issued to an email as well as a phone.
ALTER TABLE otp_codes ADD COLUMN IF NOT EXISTS email text;
ALTER TABLE otp_codes ALTER COLUMN phone DROP NOT NULL;
CREATE INDEX IF NOT EXISTS otp_codes_email_idx ON otp_codes (email) WHERE email IS NOT NULL;

-- Guest customers can place orders without a verified account.
ALTER TABLE users ADD COLUMN IF NOT EXISTS is_guest boolean NOT NULL DEFAULT false;
