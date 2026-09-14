-- Account deletion (privacy policy / Play Store requirement). Deletion is
-- anonymize-in-place: PII columns are nulled/redacted and deleted_at stamped,
-- while the users row survives so order/financial records (GST retention)
-- keep their FK integrity. A deleted user can never log in again — their
-- phone/email/google_id are gone, and the OTP/refresh paths check deleted_at.
alter table users add column deleted_at timestamptz;
