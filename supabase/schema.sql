-- Gracias Living — Supabase PostgreSQL Schema with Strict RLS & DPDP Auditability
-- Region: Mumbai (ap-south-1) | Encryption: AES-256 at rest, TLS 1.3 in transit

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "citext";

CREATE TABLE branches (
  id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code              TEXT UNIQUE NOT NULL, -- 'blossom', 'zinnia', 'jasmine'
  name              TEXT NOT NULL,
  address           TEXT NOT NULL,
  has_hospice_wing  BOOLEAN NOT NULL DEFAULT FALSE,
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE profiles (
  id                UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
  username          CITEXT UNIQUE NOT NULL,
  role              TEXT NOT NULL CHECK (role IN ('founder', 'nurse', 'family', 'resident')),
  full_name         TEXT NOT NULL,
  email             CITEXT UNIQUE,
  phone             TEXT,
  employee_id       TEXT UNIQUE,
  branch_id         UUID REFERENCES branches(id),
  floor_assigned    INT,
  email_verified    BOOLEAN NOT NULL DEFAULT FALSE,
  mfa_enabled       BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_lang    TEXT NOT NULL DEFAULT 'en' CHECK (preferred_lang IN ('en', 'hi')),
  created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  CONSTRAINT username_matches_role CHECK (
    (role = 'founder'  AND username ~* 'founder') OR
    (role = 'nurse'    AND username ~* 'nurse') OR
    (role = 'family'   AND username ~* 'family') OR
    (role = 'resident' AND username ~* 'resident')
  )
);

CREATE TABLE residents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  floor               INT NOT NULL,
  room_number         TEXT NOT NULL,
  full_name           TEXT NOT NULL,
  preferred_name      TEXT,
  age                 INT,
  care_level          TEXT NOT NULL CHECK (care_level IN ('Fundamental', 'Intermediate', 'Extensive')),
  has_dementia        BOOLEAN NOT NULL DEFAULT FALSE,
  is_hospice          BOOLEAN NOT NULL DEFAULT FALSE,
  treating_doctor     JSONB NOT NULL DEFAULT '{}'::jsonb,
  baseline_vitals     JSONB NOT NULL DEFAULT '{}'::jsonb,
  pii_aadhaar_enc     BYTEA, -- Encrypted via pgp_sym_encrypt / KMS key
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE family_links (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  family_user_id      UUID NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  resident_id         UUID NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  relation            TEXT NOT NULL,
  is_lawful_guardian  BOOLEAN NOT NULL DEFAULT FALSE, -- DPDP requirement for dementia residents
  is_nri              BOOLEAN NOT NULL DEFAULT FALSE,
  UNIQUE (family_user_id, resident_id)
);

CREATE TABLE vitals_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  branch_id           UUID NOT NULL REFERENCES branches(id),
  logged_by           UUID REFERENCES profiles(id),
  systolic            INT NOT NULL,
  diastolic           INT NOT NULL,
  spo2                INT NOT NULL,
  pulse               INT NOT NULL,
  temp_f              NUMERIC(4,1) NOT NULL,
  blood_sugar_mg_dl   INT,
  weight_kg           NUMERIC(5,2),
  source              TEXT NOT NULL CHECK (source IN ('manual', 'voice_groq_whisper', 'device')),
  held_for_clinician  BOOLEAN NOT NULL DEFAULT FALSE,
  risk_level          TEXT CHECK (risk_level IN ('Low', 'Watch', 'Escalate')),
  notes               TEXT,
  recorded_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE medication_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  branch_id           UUID NOT NULL REFERENCES branches(id),
  medication_name     TEXT NOT NULL,
  dosage              TEXT NOT NULL,
  schedule_time       TEXT NOT NULL,
  administered_by     UUID REFERENCES profiles(id),
  status              TEXT NOT NULL CHECK (status IN ('Scheduled', 'Given', 'Missed', 'Held')),
  administered_at     TIMESTAMPTZ
);

CREATE TABLE life_story_cards (
  resident_id         UUID PRIMARY KEY REFERENCES residents(id) ON DELETE CASCADE,
  branch_id           UUID NOT NULL REFERENCES branches(id),
  favorite_tea        TEXT,
  tea_time            TEXT DEFAULT '7:00 AM',
  calming_music       TEXT,
  calming_routines    TEXT[] DEFAULT '{}',
  known_triggers      TEXT[] DEFAULT '{}',
  allergies           TEXT[] DEFAULT '{}',
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE daily_updates (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  branch_id           UUID NOT NULL REFERENCES branches(id),
  author_id           UUID REFERENCES profiles(id),
  raw_note            TEXT NOT NULL,
  empathetic_summary  TEXT,
  photo_object_key    TEXT, -- Short-lived pre-signed URL generated at read time
  approved_for_family BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE petty_cash_ledger (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  branch_id           UUID NOT NULL REFERENCES branches(id),
  entry_type          TEXT NOT NULL CHECK (entry_type IN ('deposit', 'expense', 'topup')),
  vendor              TEXT,
  category            TEXT,
  amount_inr          NUMERIC(10,2) NOT NULL,
  balance_after_inr   NUMERIC(10,2) NOT NULL,
  receipt_object_key  TEXT,
  status              TEXT NOT NULL DEFAULT 'Approved',
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE notification_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  recipient           TEXT NOT NULL,
  channel             TEXT NOT NULL CHECK (channel IN ('email', 'whatsapp', 'in_app', 'sms')),
  template_name       TEXT NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('queued', 'sent', 'failed', 'held_safety_gate', 'retrying')),
  retry_count         INT NOT NULL DEFAULT 0,
  error_message       TEXT,
  payload_preview     JSONB,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE onboarding_progress (
  user_id             UUID PRIMARY KEY REFERENCES profiles(id) ON DELETE CASCADE,
  role                TEXT NOT NULL,
  current_step        INT NOT NULL DEFAULT 0,
  completed           BOOLEAN NOT NULL DEFAULT FALSE,
  skipped             BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id                  BIGSERIAL PRIMARY KEY,
  user_id             UUID,
  role                TEXT NOT NULL,
  action              TEXT NOT NULL,
  entity              TEXT,
  ip_address          TEXT,
  metadata            JSONB DEFAULT '{}'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Enable Realtime on live clinical tables
ALTER PUBLICATION supabase_realtime ADD TABLE vitals_logs, medication_logs, daily_updates, notification_logs;

-- Strict Row-Level Security (RLS)
ALTER TABLE profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE residents ENABLE ROW LEVEL SECURITY;
ALTER TABLE family_links ENABLE ROW LEVEL SECURITY;
ALTER TABLE vitals_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE medication_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE life_story_cards ENABLE ROW LEVEL SECURITY;
ALTER TABLE daily_updates ENABLE ROW LEVEL SECURITY;
ALTER TABLE petty_cash_ledger ENABLE ROW LEVEL SECURITY;
ALTER TABLE notification_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE onboarding_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE audit_logs ENABLE ROW LEVEL SECURITY;

-- Helper functions
CREATE OR REPLACE FUNCTION public.my_role() RETURNS TEXT AS $$
  SELECT role FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

CREATE OR REPLACE FUNCTION public.my_branch() RETURNS UUID AS $$
  SELECT branch_id FROM public.profiles WHERE id = auth.uid();
$$ LANGUAGE sql SECURITY DEFINER STABLE;

-- Policies
CREATE POLICY profiles_self_or_founder ON profiles
  FOR SELECT USING (id = auth.uid() OR public.my_role() = 'founder');

CREATE POLICY residents_founder_all ON residents
  FOR ALL USING (public.my_role() = 'founder');

CREATE POLICY residents_nurse_branch ON residents
  FOR SELECT USING (public.my_role() = 'nurse' AND branch_id = public.my_branch());

CREATE POLICY residents_family_linked ON residents
  FOR SELECT USING (
    public.my_role() = 'family'
    AND id IN (SELECT resident_id FROM family_links WHERE family_user_id = auth.uid())
  );

CREATE POLICY vitals_founder_all ON vitals_logs
  FOR ALL USING (public.my_role() = 'founder');

CREATE POLICY vitals_nurse_branch ON vitals_logs
  FOR ALL USING (public.my_role() = 'nurse' AND branch_id = public.my_branch());

CREATE POLICY vitals_family_approved ON vitals_logs
  FOR SELECT USING (
    public.my_role() = 'family'
    AND held_for_clinician = FALSE
    AND resident_id IN (SELECT resident_id FROM family_links WHERE family_user_id = auth.uid())
  );

CREATE POLICY onboarding_self ON onboarding_progress
  FOR ALL USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

-- Append-only immutable audit_logs (DPDP Rule 6 >= 1 year retention)
CREATE OR REPLACE FUNCTION fn_block_audit_tamper() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only and immutable under DPDP Act retention policy.';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_immutable_audit_logs
  BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION fn_block_audit_tamper();
