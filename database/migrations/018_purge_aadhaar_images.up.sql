-- Data minimisation (DPDP Act / Aadhaar Act): the platform must not retain
-- full Aadhaar card images. We keep only the last 4 digits + the driver selfie.
-- Purge any Aadhaar document images already captured, and default the columns
-- to NULL going forward (the app no longer writes them).

UPDATE driver_onboarding
   SET aadhaar_front_url = NULL,
       aadhaar_back_url  = NULL
 WHERE aadhaar_front_url IS NOT NULL
    OR aadhaar_back_url  IS NOT NULL;
