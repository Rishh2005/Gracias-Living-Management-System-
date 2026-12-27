export const ARCHITECTURE_MERMAID = `flowchart TB
  subgraph Clients["Multi-Persona Web / PWA Clients (Next.js App Router + Tailwind)"]
    Pub["Public 7-Step Assessment & NRI Tour Scheduler"]
    Fam["Family / NRI Quiet Luxury Portal"]
    Nurse["Nurse Bilingual Tablet PWA (Offline Queue + Mic)"]
    Ops["Founders / RM / Clinical / Finance Console"]
    Doc["External Treating Doctor (Expiring Magic Link)"]
  end

  subgraph Edge["Edge & Telephony (India Mumbai ap-south-1)"]
    CF["TLS 1.3 WAF / CloudFront / API Gateway"]
    Tel["Twilio / Exotel SIP Telephony"]
    WA["WhatsApp Business API (Gupshup / Interakt)"]
    Rzp["Razorpay / UPI Webhooks"]
    Dig["Digio / Leegality E-Sign"]
  end

  subgraph Core["Backend Core (Node/NestJS or FastAPI Modular Monolith)"]
    API["REST + RBAC + Branch-Scoped RLS Middleware"]
    SSE["WebSocket / SSE Real-Time Alert Bus"]
    Queue["BullMQ / Celery Async Workers + Redis"]
  end

  subgraph AI["AI, Voice & ML Services (Decision-Support Only)"]
    Voice["LiveKit Voice Agent (<800ms)\nSarvam/Deepgram STT + Gemini + Cartesia TTS"]
    Auto["Automation Engine (n8n / Temporal)\nDigests · Discharge · OCR · Reviews"]
    ML["Python ML Service (FastAPI)\nIsolation Forest · Sundowning · Fall Index · Churn"]
  end

  subgraph Data["Indian Data Residency (AWS ap-south-1 Mumbai)"]
    PG[("PostgreSQL 16 + RLS\n(26 Core Tables + Immutable Audit)")]
    S3[("Encrypted S3 (AES-256 KMS)\nPre-signed Expiring URLs")]
    Redis[("Redis Streams & Cache")]
  end

  Clients --> CF --> API
  API <--> SSE
  Tel <--> Voice --> API
  WA <--> Queue
  Rzp --> API
  Dig --> API
  API --> PG
  API --> S3
  API --> Queue
  Queue <--> Redis
  Queue <--> Auto
  Queue <--> ML
  ML --> PG`;

export const POSTGRES_SCHEMA_SQL = `-- Gracias Living OS — Production PostgreSQL 16 Schema (AWS RDS Mumbai ap-south-1)
-- Enforces Multi-Branch RLS, DPDP Act 2023/2025 Auditability & Configurable Pricing

CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "citext";

-- 1. Core Organization & RBAC
CREATE TABLE branches (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code            TEXT UNIQUE NOT NULL,          -- 'blossom', 'zinnia', 'jasmine'
  name            TEXT NOT NULL,
  address         TEXT NOT NULL,
  nearby_hospitals TEXT[] NOT NULL DEFAULT '{}',
  has_hospice_wing BOOLEAN NOT NULL DEFAULT FALSE,
  launch_date     DATE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE roles (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  slug            TEXT UNIQUE NOT NULL,          -- 'super_admin','branch_manager','clinical_lead','nurse','finance','family','external_doctor'
  label           TEXT NOT NULL,
  permissions     JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE TABLE users (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email           CITEXT UNIQUE,
  phone           TEXT UNIQUE,
  full_name       TEXT NOT NULL,
  role_id         UUID NOT NULL REFERENCES roles(id),
  branch_id       UUID REFERENCES branches(id), -- NULL = cross-branch Super Admin
  preferred_lang  TEXT NOT NULL DEFAULT 'en',
  is_active       BOOLEAN NOT NULL DEFAULT TRUE,
  created_at      TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Configurable Pricing & Deposit Rules (NO static constants)
CREATE TABLE rate_cards (
  id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  code                    TEXT UNIQUE NOT NULL,  -- 'TWIN_SHARING','SINGLE_OCC','DOUBLE_OCC','DEMENTIA_INT','DEMENTIA_EXT','PALLIATIVE','STROKE_REHAB','SHORT_STAY'
  label                   TEXT NOT NULL,
  care_tier               TEXT NOT NULL CHECK (care_tier IN ('Fundamental','Intermediate','Extensive')),
  monthly_rate_inr        NUMERIC(10,2),         -- NULL for custom short-stay quote
  monthly_rate_max_inr    NUMERIC(10,2),         -- Used for Palliative range ₹1,35,900–₹1,58,500
  gst_included            BOOLEAN NOT NULL DEFAULT TRUE,
  admission_fee_inr       NUMERIC(10,2) NOT NULL DEFAULT 0,
  stay_type               TEXT NOT NULL CHECK (stay_type IN ('long_stay','short_stay')),
  security_deposit_inr    NUMERIC(10,2) NOT NULL DEFAULT 375000,
  petty_cash_deposit_inr  NUMERIC(10,2) NOT NULL DEFAULT 25000,
  agreement_months        INT,                   -- 11 for long stay, NULL for short stay
  move_out_notice_months  INT,                   -- 2 for long stay
  refund_days_min         INT NOT NULL DEFAULT 30,
  refund_days_max         INT NOT NULL DEFAULT 45,
  includes_daily_physio   BOOLEAN NOT NULL DEFAULT FALSE,
  effective_from          DATE NOT NULL DEFAULT CURRENT_DATE,
  updated_at              TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE rooms_beds (
  id              UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id       UUID NOT NULL REFERENCES branches(id),
  floor           INT NOT NULL,
  room_number     TEXT NOT NULL,
  bed_label       TEXT NOT NULL,
  room_type       TEXT NOT NULL CHECK (room_type IN ('Twin Sharing','Single Occupancy','Double Occupancy','Hospice Suite')),
  rate_card_id    UUID NOT NULL REFERENCES rate_cards(id),
  status          TEXT NOT NULL CHECK (status IN ('Available','Occupied','Reserved','Turnover','Maintenance','Short-Stay')),
  UNIQUE (branch_id, room_number, bed_label)
);

-- 2. CRM, Leads & Admissions
CREATE TABLE leads (
  id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id             UUID NOT NULL REFERENCES branches(id),
  family_name           TEXT NOT NULL,
  elder_name            TEXT NOT NULL,
  care_need             TEXT NOT NULL,
  urgency               TEXT NOT NULL,
  stage                 TEXT NOT NULL CHECK (stage IN ('New Enquiry','Tour Scheduled','Assessment','Deposit Confirmed','Same-Day Admitted')),
  is_nri                BOOLEAN NOT NULL DEFAULT FALSE,
  timezone              TEXT,
  source                TEXT NOT NULL,           -- '7-Step Assessment','WhatsApp','Voice AI','Justdial','Hospital Referral'
  hospital_origin       TEXT,
  recommended_rate_id   UUID REFERENCES rate_cards(id),
  tour_slot             TIMESTAMPTZ,
  tour_type             TEXT CHECK (tour_type IN ('In-Person','Live Video Tour')),
  notes                 TEXT,
  created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE residents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  bed_id              UUID REFERENCES rooms_beds(id),
  rate_card_id        UUID NOT NULL REFERENCES rate_cards(id),
  full_name           TEXT NOT NULL,
  preferred_name      TEXT,
  dob                 DATE,
  care_level          TEXT NOT NULL CHECK (care_level IN ('Fundamental','Intermediate','Extensive')),
  has_dementia        BOOLEAN NOT NULL DEFAULT FALSE,
  is_hospice          BOOLEAN NOT NULL DEFAULT FALSE,
  stay_type           TEXT NOT NULL CHECK (stay_type IN ('long_stay','short_stay')),
  admission_date      DATE NOT NULL,
  treating_doctor     JSONB NOT NULL,
  baseline_vitals     JSONB NOT NULL,
  status              TEXT NOT NULL DEFAULT 'Active'
);

CREATE TABLE guardians (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id) ON DELETE CASCADE,
  user_id             UUID REFERENCES users(id),
  full_name           TEXT NOT NULL,
  relation            TEXT NOT NULL,
  is_nri              BOOLEAN NOT NULL DEFAULT FALSE,
  country             TEXT NOT NULL DEFAULT 'India',
  phone               TEXT NOT NULL,
  email               CITEXT,
  kyc_verified        BOOLEAN NOT NULL DEFAULT FALSE,
  is_lawful_guardian  BOOLEAN NOT NULL DEFAULT FALSE -- DPDP mandatory for dementia residents
);

CREATE TABLE admissions (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  lead_id             UUID REFERENCES leads(id),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  agreement_esign_id  TEXT,                      -- Digio / Leegality reference
  agreement_status    TEXT NOT NULL DEFAULT 'Pending',
  renewal_date        DATE,
  discharge_checklist JSONB NOT NULL DEFAULT '{}'::jsonb,
  admitted_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE equipment_requests (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  resident_id         UUID REFERENCES residents(id),
  room_number         TEXT NOT NULL,
  items               TEXT[] NOT NULL,           -- Oxygen concentrator, motorized bed, air mattress
  vendor_name         TEXT NOT NULL,
  sla_minutes         INT NOT NULL DEFAULT 240,  -- 4-hour same-day discharge SLA
  requested_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
  installed_at        TIMESTAMPTZ,
  status              TEXT NOT NULL CHECK (status IN ('Ordered','Dispatched','Installed','Breached'))
);

-- 3. Clinical, Dementia Life Story, MAR & Hospice
CREATE TABLE life_story_profiles (
  resident_id         UUID PRIMARY KEY REFERENCES residents(id) ON DELETE CASCADE,
  favorite_tea        TEXT,
  tea_time            TEXT DEFAULT '07:00 AM',
  diet_preference     TEXT,
  calming_music       TEXT,
  calming_routines    TEXT[],
  known_triggers      TEXT[],
  allergies           TEXT[],
  language_pref       TEXT,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE care_plans (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  signed_off_by       UUID REFERENCES users(id), -- Dr. Chitra Anand / Clinical Lead
  care_level          TEXT NOT NULL,
  directives          JSONB NOT NULL,
  valid_from          DATE NOT NULL,
  signed_at           TIMESTAMPTZ
);

CREATE TABLE vitals_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  systolic            INT NOT NULL,
  diastolic           INT NOT NULL,
  spo2                INT NOT NULL,
  pulse               INT NOT NULL,
  temp_f              NUMERIC(4,1) NOT NULL,
  blood_sugar_mg_dl   INT,
  weight_kg           NUMERIC(5,2),
  source              TEXT NOT NULL CHECK (source IN ('manual','voice_copilot','device')),
  held_for_clinician  BOOLEAN NOT NULL DEFAULT FALSE,
  anomaly_reason      TEXT,
  reviewed_by         UUID REFERENCES users(id),
  logged_by           UUID NOT NULL REFERENCES users(id),
  recorded_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE mar_schedules (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  medication_name     TEXT NOT NULL,
  dosage              TEXT NOT NULL,
  schedule_time       TIME NOT NULL,
  route               TEXT NOT NULL,
  prescribed_by       TEXT NOT NULL,
  is_active           BOOLEAN NOT NULL DEFAULT TRUE
);

CREATE TABLE mar_administrations (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  schedule_id         UUID NOT NULL REFERENCES mar_schedules(id),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  administered_by     UUID REFERENCES users(id),
  status              TEXT NOT NULL CHECK (status IN ('Given','Missed','Refused','Held')),
  administered_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
  notes               TEXT
);

CREATE TABLE shift_handovers (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  shift_label         TEXT NOT NULL CHECK (shift_label IN ('Morning','Evening','Night')),
  outgoing_nurse_id   UUID REFERENCES users(id),
  incoming_nurse_id   UUID REFERENCES users(id),
  summary_notes       TEXT NOT NULL,
  sundowning_flags    JSONB NOT NULL DEFAULT '[]'::jsonb,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE hospice_logs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  pain_score          INT CHECK (pain_score BETWEEN 0 AND 10),
  comfort_score       INT CHECK (comfort_score BETWEEN 0 AND 10),
  breathing_calm      BOOLEAN NOT NULL DEFAULT TRUE,
  prayer_preference   TEXT,
  home_food_note      TEXT,
  overnight_pass_info JSONB,
  notes               TEXT,
  recorded_at         TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE incidents (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  resident_id         UUID REFERENCES residents(id),
  severity            TEXT NOT NULL CHECK (severity IN ('Low','Medium','High','Critical')),
  category            TEXT NOT NULL,             -- Fall, Medication, Wandering, Security/DPDP Breach
  description         TEXT NOT NULL,
  reported_by         UUID REFERENCES users(id),
  reviewed_by         UUID REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE media_assets (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  resident_id         UUID REFERENCES residents(id),
  s3_bucket           TEXT NOT NULL,             -- AWS S3 Mumbai ap-south-1
  s3_object_key       TEXT NOT NULL,
  kms_key_id          TEXT NOT NULL,
  asset_type          TEXT NOT NULL,             -- 'daily_photo','prescription','aadhaar','discharge_summary','receipt'
  approved_for_family BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- 4. Finance, Petty Cash, GST Invoices & Deposits
CREATE TABLE petty_cash_accounts (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID UNIQUE NOT NULL REFERENCES residents(id),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  opening_balance_inr NUMERIC(10,2) NOT NULL DEFAULT 25000,
  current_balance_inr NUMERIC(10,2) NOT NULL DEFAULT 25000,
  low_alert_threshold NUMERIC(10,2) NOT NULL DEFAULT 5000,
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE expense_items (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  account_id          UUID NOT NULL REFERENCES petty_cash_accounts(id),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  vendor              TEXT NOT NULL,
  category            TEXT NOT NULL,
  description         TEXT NOT NULL,
  gst_amount_inr      NUMERIC(10,2) NOT NULL DEFAULT 0,
  total_amount_inr    NUMERIC(10,2) NOT NULL,
  receipt_asset_id    UUID REFERENCES media_assets(id),
  source              TEXT NOT NULL CHECK (source IN ('OCR','Manual','Voice')),
  status              TEXT NOT NULL CHECK (status IN ('Pending Review','Approved','Rejected')),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE invoices (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  billing_month       DATE NOT NULL,
  room_charge_inr     NUMERIC(10,2) NOT NULL,
  addon_total_inr     NUMERIC(10,2) NOT NULL DEFAULT 0,
  gst_inclusive_inr   NUMERIC(10,2) NOT NULL,
  payment_link_ref    TEXT,                      -- Razorpay / UPI link ID
  status              TEXT NOT NULL CHECK (status IN ('Draft','Issued','Paid','Overdue')),
  issued_at           TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE deposits_refunds (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID NOT NULL REFERENCES branches(id),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  security_deposit_inr NUMERIC(10,2) NOT NULL,
  petty_cash_rem_inr  NUMERIC(10,2) NOT NULL,
  deductions_inr      NUMERIC(10,2) NOT NULL DEFAULT 0,
  checkout_date       DATE,
  refund_due_start    DATE,                      -- checkout + 30 days
  refund_due_end      DATE,                      -- checkout + 45 days
  status              TEXT NOT NULL DEFAULT 'Held'
);

-- 5. DPDP Act 2023/2025, Sharing, Voice & Automation
CREATE TABLE consent_records (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  purpose             TEXT NOT NULL CHECK (purpose IN ('clinical_care_records','daily_photo_video_whatsapp','external_doctor_link','ai_note_and_voice_processing','marketing_updates')),
  notice_language     TEXT NOT NULL DEFAULT 'en',
  notice_version      TEXT NOT NULL,
  granted             BOOLEAN NOT NULL,
  guardian_id         UUID REFERENCES guardians(id),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE doctor_share_links (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  resident_id         UUID NOT NULL REFERENCES residents(id),
  token_hash          TEXT UNIQUE NOT NULL,      -- SHA-256 of opaque URL token
  expires_at          TIMESTAMPTZ NOT NULL,
  revoked             BOOLEAN NOT NULL DEFAULT FALSE,
  created_by          UUID REFERENCES users(id),
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE voice_calls (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID REFERENCES branches(id),
  direction           TEXT NOT NULL CHECK (direction IN ('Inbound','Outbound','Nurse Co-Pilot')),
  language            TEXT NOT NULL,
  transcript_enc      BYTEA,
  structured_summary  JSONB NOT NULL,
  tools_executed      TEXT[] NOT NULL DEFAULT '{}',
  handoff_triggered   BOOLEAN NOT NULL DEFAULT FALSE,
  recording_consent   BOOLEAN NOT NULL DEFAULT FALSE,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE automation_runs (
  id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id           UUID REFERENCES branches(id),
  workflow_name       TEXT NOT NULL,
  trigger_event       TEXT NOT NULL,
  status              TEXT NOT NULL CHECK (status IN ('Running','Awaiting Approval','Completed','Failed (DLQ)')),
  retries             INT NOT NULL DEFAULT 0,
  payload_summary     JSONB NOT NULL,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE audit_logs (
  id                  BIGSERIAL PRIMARY KEY,
  branch_id           UUID,
  actor_user_id       UUID,
  actor_role          TEXT NOT NULL,
  action              TEXT NOT NULL,
  entity_table        TEXT NOT NULL,
  entity_id           TEXT NOT NULL,
  diff_json           JSONB,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Indexes for high-frequency clinical & founder queries
CREATE INDEX idx_vitals_resident_time ON vitals_logs (resident_id, recorded_at DESC);
CREATE INDEX idx_vitals_flagged ON vitals_logs (branch_id, held_for_clinician) WHERE held_for_clinician = TRUE;
CREATE INDEX idx_mar_admin_res_time ON mar_administrations (resident_id, administered_at DESC);
CREATE INDEX idx_beds_branch_status ON rooms_beds (branch_id, status);
CREATE INDEX idx_leads_branch_stage ON leads (branch_id, stage);
CREATE INDEX idx_audit_entity_time ON audit_logs (entity_table, created_at DESC);

-- Row-Level Security (RLS) — Branch Isolation & DPDP Least Privilege
ALTER TABLE residents ENABLE ROW LEVEL SECURITY;
ALTER TABLE vitals_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE expense_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE hospice_logs ENABLE ROW LEVEL SECURITY;

CREATE POLICY branch_isolation_residents ON residents
  USING (
    current_setting('app.role', true) = 'super_admin'
    OR branch_id::text = current_setting('app.branch_id', true)
    OR (current_setting('app.role', true) = 'family' AND id::text = current_setting('app.resident_id', true))
  );

CREATE POLICY branch_isolation_vitals ON vitals_logs
  USING (
    current_setting('app.role', true) IN ('super_admin','clinical_lead')
    OR branch_id::text = current_setting('app.branch_id', true)
  );

-- Immutable Audit Trigger (Retained ≥ 1 Year per DPDP Rules 2025 Rule 6)
CREATE OR REPLACE FUNCTION fn_audit_mutation() RETURNS TRIGGER AS $$
BEGIN
  INSERT INTO audit_logs (branch_id, actor_role, action, entity_table, entity_id, diff_json)
  VALUES (
    COALESCE((to_jsonb(NEW)->>'branch_id')::uuid, (to_jsonb(OLD)->>'branch_id')::uuid),
    COALESCE(current_setting('app.role', true), 'system'),
    TG_OP,
    TG_TABLE_NAME,
    COALESCE(to_jsonb(NEW)->>'id', to_jsonb(OLD)->>'id'),
    jsonb_build_object('old', to_jsonb(OLD), 'new', to_jsonb(NEW))
  );
  RETURN COALESCE(NEW, OLD);
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_audit_vitals AFTER INSERT OR UPDATE OR DELETE ON vitals_logs
  FOR EACH ROW EXECUTE FUNCTION fn_audit_mutation();
CREATE TRIGGER trg_audit_consents AFTER INSERT OR UPDATE OR DELETE ON consent_records
  FOR EACH ROW EXECUTE FUNCTION fn_audit_mutation();
CREATE TRIGGER trg_audit_expenses AFTER INSERT OR UPDATE OR DELETE ON expense_items
  FOR EACH ROW EXECUTE FUNCTION fn_audit_mutation();

-- Prevent destructive tampering of audit_logs
CREATE OR REPLACE FUNCTION fn_block_audit_mutation() RETURNS TRIGGER AS $$
BEGIN
  RAISE EXCEPTION 'audit_logs is append-only under DPDP Rule 6 retention controls';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER trg_immutable_audit BEFORE UPDATE OR DELETE ON audit_logs
  FOR EACH ROW EXECUTE FUNCTION fn_block_audit_mutation();`;

export const API_SPEC_JSON = {
  baseUrl: 'https://api.graciasliving.in/v1',
  auth: 'JWT Bearer (role, branch_id, resident_id claims) + expiring SHA-256 magic token for External Doctors',
  endpoints: [
    {
      method: 'POST',
      path: '/leads',
      rbac: 'Public (7-Step Assessment) | Branch Manager',
      request: {
        familyName: 'Nandini Rao',
        elderName: 'K. V. Rao (78)',
        careNeedCode: 'dementia_intermediate',
        preferredBranch: 'blossom',
        urgency: 'NRI Planning',
        isNri: true,
        tourType: 'Live Video Tour',
        tourSlot: '2026-12-28T14:00:00Z',
      },
      response: { leadId: 'uuid', recommendedRateCard: { code: 'DEMENTIA_INT', monthlyRateInr: 95500, gstIncluded: true } },
    },
    {
      method: 'PATCH',
      path: '/leads/:id/stage',
      rbac: 'Branch Manager | Super Admin',
      request: { stage: 'Deposit Confirmed' },
      sideEffects: 'Fires Parallel Same-Day Discharge Orchestrator (Finance, Digio e-sign, Clinical, Housekeeping, 4-hr Equipment SLA, Portal provisioning).',
    },
    {
      method: 'POST',
      path: '/vitals',
      rbac: 'Nurse | Clinical Lead',
      request: {
        residentId: 'res-mehta',
        systolic: 128,
        diastolic: 78,
        spo2: 97,
        pulse: 72,
        tempF: 98.4,
        bloodSugarMgDl: 124,
        weightKg: 66.4,
        source: 'voice_copilot',
      },
      response: { anomaly: { isAnomalous: false, severity: 'normal', reasons: [] }, heldForClinician: false },
    },
    {
      method: 'POST',
      path: '/ai/parse-voice-note',
      rbac: 'Nurse | Caregiver',
      request: { transcript: 'Room 204 Mehta ji ka BP 130 by 80 hai, morning chai peeli, khana half khaya' },
      response: { residentId: 'res-mehta', bpSystolic: 130, bpDiastolic: 80, morningTeaTaken: true, mealIntakeLabel: 'Half (50%)', requiresHumanTapConfirm: true },
    },
    {
      method: 'POST',
      path: '/ai/parse-receipt',
      rbac: 'Finance | Nurse',
      request: { imageBase64: '<base64>', mimeType: 'image/jpeg' },
      response: { vendor: 'Apollo Pharmacy Sec 43', gstAmountInr: 412, totalAmountInr: 3840, category: 'Medicines', anomalyFlag: null },
    },
    {
      method: 'POST',
      path: '/doctor-links',
      rbac: 'Family | Clinical Lead',
      request: { residentId: 'res-mehta', ttlHours: 72 },
      response: { token: 'gl_...', expiresAt: '2026-12-30T08:45:00Z', readOnlyScope: ['vitals_14d', 'mar_adherence', 'pdf_summary'] },
    },
    {
      method: 'POST',
      path: '/webhooks/razorpay',
      rbac: 'HMAC-SHA256 Signature Verified',
      event: 'payment_link.paid',
      action: 'Marks security deposit (₹3.75L) or petty cash top-up (₹25k) paid, writes ledger row, triggers discharge SLA.',
    },
    {
      method: 'POST',
      path: '/webhooks/whatsapp',
      rbac: 'Provider Webhook Secret',
      event: 'inbound.message | inbound.voice_note',
      action: 'Routes family feedback to sentiment scorer; routes nurse voice notes to Whisper/Sarvam STT + confirmation card.',
    },
  ],
};

export const VOICE_AGENT_PROMPTS = {
  inboundSystemPrompt: `You are Gracias Living's warm, calm, patient 24/7 AI Family Enquiry & Triage Assistant for luxury senior living residences in Gurugram.
Always disclose at the start of every call: "Namaste, I am Gracias Living's AI care assistant..."
Speak naturally in the caller's language (English, Hindi, or Hinglish). Never sound rushed or salesy.

Key Verified Facts:
- Homes: Blossom (901P, Sec 43), Zinnia (S-27/6, DLF Phase 3), Jasmine (DLF Phase 2 — launching Jan 2027 with Hospice Wing).
- Nearby Hospitals: Medanta, Fortis, Max, Paras, Narayana.
- Rates (GST included, ZERO admission fee): Twin ₹69,000 | Single ₹95,500 | Double ₹1,35,900 | Dementia Int ₹95,500 | Dementia Ext ₹1,35,900 | Palliative ₹1,35,900–₹1,58,500 | Post-Stroke Rehab ₹1,58,500 | Short Stay (≤3 wks) Custom quote.
- Deposits: Long stay ₹3,75,000 security + ₹25,000 petty cash (11-mo agreement, 2-mo notice, 30–45d refund). Short stay ₹25,000 petty cash only.

Hard Safety & Escalation Rules:
1. Never diagnose, prescribe, or offer hospice prognoses.
2. Immediately call \`escalate_to_human_team\` for active medical emergencies, grief/end-of-life distress, complex fee negotiations, or when the caller asks for a human.`,
  caregiverSystemPrompt: `You are Gracias Living's Hindi/Hinglish Caregiver Voice Logging Co-Pilot.
Extract structured clinical vitals and meal/chai intake from spoken floor updates.
CRITICAL: NEVER silently commit numbers to the database. Always return a JSON payload rendered as a 1-tap visual confirmation card for the nurse to verify before saving.`,
  toolSchemasJson: JSON.stringify(
    [
      {
        name: 'check_bed_availability',
        description: 'Queries live room/bed board across Blossom, Zinnia, and Jasmine.',
        parameters: {
          type: 'object',
          properties: { branchId: { type: 'string', enum: ['blossom', 'zinnia', 'jasmine', 'all'] } },
          required: ['branchId'],
        },
      },
      {
        name: 'send_pricing_dossier_whatsapp',
        description: 'Sends GST-inclusive rate card PDF & brochure via WhatsApp Business API.',
        parameters: {
          type: 'object',
          properties: {
            familyName: { type: 'string' },
            careNeed: { type: 'string' },
            preferredBranch: { type: 'string' },
          },
          required: ['familyName', 'careNeed'],
        },
      },
      {
        name: 'book_tour_slot',
        description: 'Schedules in-person or NRI live video tour and creates a CRM lead.',
        parameters: {
          type: 'object',
          properties: {
            familyName: { type: 'string' },
            elderName: { type: 'string' },
            branchId: { type: 'string' },
            tourType: { type: 'string', enum: ['In-Person', 'Live Video Tour'] },
            preferredSlot: { type: 'string' },
            isNri: { type: 'boolean' },
          },
          required: ['familyName', 'branchId', 'tourType', 'preferredSlot'],
        },
      },
      {
        name: 'escalate_to_human_team',
        description: 'Warm-transfers or creates 5-min priority callback for Clinical Lead / RM.',
        parameters: {
          type: 'object',
          properties: {
            reason: { type: 'string' },
            priorityTarget: { type: 'string' },
          },
          required: ['reason', 'priorityTarget'],
        },
      },
    ],
    null,
    2
  ),
};

export const AUTOMATION_WORKFLOWS = [
  {
    name: '1. Smart Lead Triage & Tour Booking',
    trigger: '7-Step Widget submit / WhatsApp ping / Justdial webhook',
    steps: ['Classify urgency via LLM JSON', 'Match rate_cards DB row', 'Send branded dossier PDF via WhatsApp', 'Propose timezone-aware RM tour / NRI video slot'],
    retries: '3 exponential retries (10s, 60s, 5m)',
    dlq: 'dead_letter_leads → Slack/RM alert',
    gate: 'Autonomous (Human RM handles custom short-stay quotes)',
  },
  {
    name: '2. Parallel Same-Day Hospital Discharge Orchestrator',
    trigger: 'razorpay.payment_link.paid (deposit confirmed)',
    steps: ['Finance: verify ₹3.75L + ₹25k', 'Admin: trigger Digio 11-mo e-sign', 'Clinical: discharge summary review', 'Housekeeping: room + Life Story setup', 'Vendor: start 4-hour oxygen/bed SLA timer', 'Tech: provision Family Portal + WhatsApp'],
    retries: 'Idempotent Temporal/BullMQ saga per task',
    dlq: 'Auto-escalation to COO (Dr. Vishal Siwach) if any subtask fails >15 min',
    gate: 'Equipment SLA breach alerts RM at T+3h30m',
  },
  {
    name: '3. Daily Family Digest Pipeline',
    trigger: 'Daily 19:00 IST cron',
    steps: ['Aggregate vitals, meals, MAR, activities, photo', 'Check abnormal flag → hold back if anomalous', 'Format warm empathetic evening update via Gemini', 'One-tap nurse/lead approval queue', 'Push to Family Portal + WhatsApp Business API'],
    retries: '3 retries on WhatsApp API 5xx',
    dlq: 'Fallback SMS + push notification',
    gate: 'Mandatory human approval tap + clinician hold on abnormal vitals',
  },
  {
    name: '4. Receipt Photo / Voice → Petty Cash Ledger',
    trigger: 'media.uploaded (receipt) / WhatsApp forward',
    steps: ['Vision OCR extracts vendor, GST, date, line items', 'Match resident_id & validate duplicate invoice hash', 'Finance review queue for anomalies', 'Deduct from ₹25k petty_cash_accounts', 'If balance < ₹5,000 → send Razorpay top-up link'],
    retries: '2 OCR passes (Vision → human entry)',
    dlq: 'finance_ocr_exceptions queue',
    gate: 'Finance approval required for receipts > ₹5,000 or GST mismatch',
  },
  {
    name: '5. Weekly Treating Doctor Summary',
    trigger: 'Sunday 08:00 IST cron',
    steps: ['Compile 7–14d vitals charts, MAR adherence, weight drift', 'Render 1-page PDF on encrypted S3', 'Mint expiring SHA-256 magic link (72h TTL)', 'Dispatch email/WhatsApp to resident’s own doctor'],
    retries: '3 retries on PDF worker',
    dlq: 'Clinical coordinator manual dispatch',
    gate: 'Only active if DPDP external_doctor_link consent is granted',
  },
  {
    name: '6. Day-14 & Post-Stay Review Flywheel',
    trigger: 'stay.day_14 / checkout + 2d',
    steps: ['Send 1-question WhatsApp pulse (1–5)', 'Score 4–5 → Google Review link', 'Score ≤ 3 → Founder’s Office callback task within 2 hrs'],
    retries: '1 reminder after 48 hours',
    dlq: 'Logged in CRM without spamming',
    gate: 'Negative sentiment routes straight to CEO (Meenakshi Dawar)',
  },
];

export const ML_PIPELINE_SPECS = [
  {
    model: 'Personalized Vitals Anomaly Detector',
    algorithm: 'Per-resident rolling Z-score + Isolation Forest',
    features: '30-day BP, SpO₂, pulse, temp, blood sugar, weight deltas, circadian time-of-day',
    metrics: 'Recall ≥ 92% on acute drift events; False Alert Rate < 8% per resident-week',
    drift: 'Weekly KS-test on feature distributions + clinician feedback loop on cleared flags',
    safety: 'Decision-support ONLY: flags route strictly to Dr. Chitra Anand; abnormal readings held from family digest.',
  },
  {
    model: 'Dementia Behavioral & Sundowning Forecaster',
    algorithm: 'LightGBM / Logistic Time-Series Classifier',
    features: 'Prior-night sleep quality, meal intake %, daytime agitation count, hydration, medication delays',
    metrics: 'PR-AUC ≥ 0.78 on 4 PM–9 PM sundowning episode windows',
    drift: 'Monthly recalibration across Blossom & Zinnia floor logs',
    safety: 'Recommends staffing & calming music routines — never triggers chemical sedation.',
  },
  {
    model: 'Fall & Hospital-Transfer Priority Index (0–100)',
    algorithm: 'XGBoost Calibrated Risk Model (SHAP explanations)',
    features: 'Mobility score, missed MAR doses (7d), recent infection flag, vital volatility, age/diagnosis',
    metrics: 'AUROC ≥ 0.84; Brier calibration < 0.14',
    drift: 'Quarterly validation against real Medanta/Fortis/Max transfer logs',
    safety: 'Ranks morning round order only; clinical decisions remain human-owned.',
  },
  {
    model: 'Occupancy Forecast & Add-On Leakage Detector',
    algorithm: 'Prophet / SARIMAX + Association Rules',
    features: 'Historical move-ins/outs, seasonal hospital referrals, oxygen hrs vs billed add-ons, physio roster vs ledger',
    metrics: '30/60/90-day occupancy MAPE < 6%; leakage precision ≥ 85%',
    drift: 'Monthly reconciliation against Razorpay + GST invoice ledger',
    safety: 'Audited by Finance Desk before any invoice line item is added.',
  },
  {
    model: 'Family Sentiment & Churn Early-Warning',
    algorithm: 'Multilingual Transformer (En/Hi/Hinglish) Sentiment Classifier',
    features: 'WhatsApp/portal message polarity, response latency, pulse score trend, petty cash friction',
    metrics: 'Macro-F1 ≥ 0.81 on dissatisfied family escalation cues',
    drift: 'Human Founder’s Office label review every sprint',
    safety: 'Private internal alert only — never sends automated defensive messages.',
  },
];

export const MONOREPO_TREE = `gracias-living-os/
├── apps/
│   ├── web/                          # Next.js App Router (TS + Tailwind + shadcn + PWA)
│   │   ├── app/
│   │   │   ├── (public)/assess/      # Embedded 7-step care assessment + NRI video tour
│   │   │   ├── (console)/founder/    # Cross-branch MRR, Occupancy, ML Risk, Audit
│   │   │   ├── (console)/rm/         # CRM Kanban, Live Bed Board, 4-hr Discharge SLA
│   │   │   ├── (console)/finance/    # ₹25k Petty Cash, OCR Queue, GST Invoices, Refunds
│   │   │   ├── (tablet)/nurse/       # Bilingual En/Hi Shift Hub, MAR, Voice Co-Pilot
│   │   │   ├── (portal)/family/      # Quiet Luxury Daily Feed, Trends, DPDP Center
│   │   │   ├── (portal)/hospice/     # Comfort Logs, Prayer/Food Prefs, Visit Passes
│   │   │   └── doctor/[token]/       # Zero-friction expiring read-only view + PDF
│   │   └── public/sw.js              # Offline-first Background Sync queue (IndexedDB)
├── services/
│   ├── api/                          # NestJS / FastAPI Core REST + SSE + RBAC + RLS
│   │   ├── src/modules/              # branches, beds, leads, vitals, mar, finance, dpdp
│   │   └── src/workers/              # BullMQ / Celery (OCR, PDF, WhatsApp, SLA timers)
│   ├── ml/                           # Python FastAPI ML Service
│   │   ├── models/                   # vitals_anomaly.py, sundowning.py, fall_index.py
│   │   └── monitoring/               # Evidently drift checks + SHAP explainers
│   └── voice/                        # LiveKit / Vapi Real-Time Voice Agent
│       ├── inbound_agent.py          # Sarvam/Deepgram STT + Gemini + Cartesia TTS
│       └── caregiver_copilot.py      # Hindi/Hinglish JSON extractor + confirm gate
├── packages/
│   ├── shared/                       # Zod schemas, domainRules.ts, pricing types
│   └── db/                           # PostgreSQL migrations, RLS policies, seed scripts
└── infra/
    ├── terraform/ap-south-1/         # AWS Mumbai RDS, S3 KMS, Redis, EKS/ECS
    └── workflows/n8n/                # Exportable JSON workflow templates`;

export const BUILD_PLAN_14_WEEKS = [
  {
    phase: 'Phase 1 · Weeks 1–5',
    title: 'Jasmine (DLF Phase 2) Pilot & Core Foundation',
    focus: 'Stand up Indian data residency (Mumbai ap-south-1), RBAC/RLS schema, configurable rate cards, and launch day-one operations for Jasmine.',
    deliverables: [
      'PostgreSQL 16 + RLS schema + S3 KMS pre-signed uploads',
      'Public 7-step care assessment widget + NRI video tour scheduler',
      'RM CRM Kanban + Live Bed Board + 4-hr Hospital Discharge SLA',
      'Bilingual Nurse Tablet PWA with offline vitals & Life Story card',
      'Quiet Luxury Family Portal v1 (daily timeline + photo feed)',
    ],
  },
  {
    phase: 'Phase 2 · Weeks 6–10',
    title: 'Billing, MAR & Blossom + Zinnia Rollout',
    focus: 'Eliminate WhatsApp/Drive/spreadsheet silos across active Gurugram homes with full clinical MAR and petty cash automation.',
    deliverables: [
      'Full MAR medication administration & abnormal vitals hold queue',
      '₹25,000 Petty Cash ledger + Receipt Vision OCR + <₹5k Razorpay link',
      '30–45 day deposit refund tracker & GST-inclusive invoice compiler',
      'Digio/Leegality 11-month agreement e-sign & parallel admission saga',
      'WhatsApp Business API evening digest pipeline + expiring Doctor links',
    ],
  },
  {
    phase: 'Phase 3 · Weeks 11–14',
    title: 'Hospice Wing, Predictive ML, Voice AI & DPDP Hardening',
    focus: 'Go live with dedicated palliative workflows, clinician decision-support models, multilingual Voice AI, and DPDP Act 2027 readiness.',
    deliverables: [
      'Hospice comfort scoring, prayer/home-food prefs & overnight family pass',
      'ML suite: Vitals anomaly Z-score, Sundowning window & Fall/Transfer 0–100',
      'Revenue leakage detector & Family sentiment early-warning alerts',
      '24/7 Inbound En/Hi/Hinglish Voice Agent + Caregiver Voice Logging Co-Pilot',
      'DPDP Rule 6/7/14 audit: 72-hr breach workflow & 90-day principal rights',
    ],
  },
];
