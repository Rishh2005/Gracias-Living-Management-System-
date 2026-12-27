# Gracias Living OS

Unified senior living, dementia care, rehabilitation, and hospice operating system for **Gracias Living** residences in Gurugram, India:

- **Blossom** (901P, Sector 43) — active
- **Zinnia** (S-27/6, DLF Phase 3) — active
- **Jasmine** (DLF Phase 2) — pre-launch + dedicated Hospice service launching January 2027

---

## Core Capabilities

- **Unified Username-Driven Auth**: Single login, create-account, forgot-password, reset-password, and email-verification interface with **no role-selector tabs or multi-portal cards**. Account roles are derived and strictly verified server-side from the username pattern:
  - Contains `founder` → Founder Command Console (`/founder/console`, MFA required)
  - Contains `nurse` → Nurse Floor Station (`/nurse`, branch-scoped tablet layout)
  - Contains `family` → Family & NRI Portal (`/family`, linked-resident scoping)
  - Contains `resident` → Resident Portal (`/resident`, Hindi-first oversized UI)
  - Missing, invalid, or multi-keyword spoofed usernames (e.g. `nurse_founder_spoof`) are rejected server-side (`400`).
- **Role-Scoped Operational Data & Realtime Updates**: Live SSE stream (`/api/events`) pushes vitals, occupancy, safety-gate holds, and automation logs across connected workspaces. Server-side scoping mirrors PostgreSQL RLS policies in `supabase/schema.sql`.
- **Offline-Resilient Nurse Floor Station**: Local vitals queue (`localStorage` key `gl_nurse_offline_vitals`) preserves readings during floor Wi-Fi drops and auto-syncs sequentially when connectivity returns.
- **Hybrid Memory Search**: Elasticsearch BM25 + dense vector Reciprocal Rank Fusion (`RRF`) with automatic local hybrid RRF fallback (`engine: "elasticsearch_live" | "local_hybrid_rrf"`). Accessible via `⌘K` / `Ctrl+K`.
- **Groq AI Suite** (server-side proxy, zero client keys):
  - `whisper-large-v3-turbo` — bilingual Hindi/English voice transcription
  - `openai/gpt-oss-safeguard-20b` — safety guardrail pre-check on voice logs & assistant prompts
  - `openai/gpt-oss-20b` — voice log structured extraction, Family Assistant, and warm evening digest drafting
  - `openai/gpt-oss-120b` — 14-day longitudinal disease-pattern decision support (never diagnoses or prescribes)
- **Safety-Gated Automations & Idempotency**:
  - Evening Family Digest holds any abnormal vital reading for clinician review before family release
  - Petty cash alerts trigger below ₹5,000 against the ₹25,000 resident ledger
  - 4-hour medical equipment SLA tracking
  - `idempotency-key` header deduplication on `POST /api/automations/daily-digest`
- **WCAG 2.1 AA+ Accessibility**: Persistent Accessibility Bar (`A / A+ / A++`, High Contrast, `En ↔ हिंदी`, Read Aloud TTS) and replayable bilingual Spotlight Onboarding Tour (`? Tour`).
- **Exact Pricing & Financial Rules**:
  - Long-stay security deposit: **₹3,75,000** (11-month agreement, 30–45 day refund SLA); **₹0** security deposit for short-stay/respite (up to 3 weeks)
  - Opening petty cash ledger: **₹25,000** (low-balance alert below **₹5,000**)
  - GST-inclusive rates with **₹0 admission fee**

---

## Demo Accounts (Seeded Local Auth Store)

| Username | Email | Password | Extra | Routed Workspace |
| :--- | :--- | :--- | :--- | :--- |
| `founder.vishal` | `founder@graciasliving.in` | `Gracias@2027` | MFA `246810` | `/founder/console` |
| `nurse.priya` | `nurse@graciasliving.in` | `Nurse@2027` | Emp ID `GL-NUR-204` | `/nurse` |
| `family.ananya` | `family@graciasliving.in` | `Family@2027` | — | `/family` |
| `resident.mehta` | `mehta@graciasliving.in` | `Mehta@2027` | Room `204` | `/resident` |

*(Reset preview links and email verification preview links appear inline when Resend/SMTP is running in local mode.)*

---

## Local Setup & Exact Commands

### 1. Environment Variables
Copy `.env.example` to `.env` and fill in any live keys you wish to activate (all services fall back cleanly when unconfigured, except Groq inference which returns an honest HTTP `503` setup message):

```bash
cp .env.example .env
```

Optional environment variables:
- `GROQ_API_KEY` — enables live Groq Whisper, Safeguard, Assistant, Voice Extract, and Disease Pattern analysis
- `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `VITE_SUPABASE_ANON_KEY` — connects live Supabase PostgreSQL (`supabase/schema.sql`)
- `ELASTICSEARCH_URL`, `ELASTICSEARCH_API_KEY` — connects live Elasticsearch hybrid vector/BM25 search
- `RESEND_API_KEY`, `EMAIL_FROM` — enables live outbound email delivery
- `WHATSAPP_TOKEN`, `WHATSAPP_PHONE_NUMBER_ID` — enables live WhatsApp Business delivery

### 2. Install, Verify & Run

```bash
# Install dependencies
npm install

# Run pure-logic & security unit tests (20/20)
npx --yes tsx --test src/lib/domainRules.test.ts src/lib/securityRules.test.ts

# Type-check TypeScript
npm run lint

# Build production frontend bundle
npm run build

# Start development server (Express API + Vite middleware on port 3000)
npm run dev
```

---

## Project Structure

- `server.ts` — Express API entry point, RBAC guards, rate limiters, SSE event stream, Vite middleware
- `server/auth.ts` — Unified username-driven authentication, MFA, lockout, session revocation, email verification, audit logging
- `server/automations.ts` — Safety-gated Family Digest, low petty cash alerts, 4-hr equipment SLA, retry queue, idempotency cache
- `server/groq.ts` — Groq SDK proxy (`whisper-large-v3-turbo`, `gpt-oss-safeguard-20b`, `gpt-oss-20b`, `gpt-oss-120b`)
- `server/search.ts` — Elasticsearch hybrid RRF search with local RRF fallback
- `server/seed.ts` — Seeded residents, beds, MAR schedules, vitals, rate cards, and audit examples
- `supabase/schema.sql` — Production PostgreSQL schema with `username_matches_role` CHECK constraint and RLS policies
- `src/components/UnifiedAuthPage.tsx` — Single unified login, signup, forgot-password, reset-password, and email-verification views
- `src/components/FounderWorkspace.tsx` — Executive Command Console (Live SSE, Search, Automations, Security & Audit CSV)
- `src/components/NurseWorkspace.tsx` — Split-screen tablet station (Voice Logger, offline vitals queue, MAR register)
- `src/components/FamilyWorkspace.tsx` — Quiet-luxury family/NRI view (timeline, email verification resend, petty cash, doctor share, AI assistant)
- `src/components/ResidentWorkspace.tsx` — Accessible Hindi-first resident screen (oversized SOS, Read Aloud, family call/photos)
- `src/components/OnboardingTour.tsx` — Auto-triggered bilingual Spotlight tour replayable via `? Tour`
- `src/lib/domainRules.ts` / `src/lib/securityRules.ts` — Pure tested domain math, anomaly detection, password/username/RBAC/RRF logic

---

## Security & Compliance Notes

- Session bearer tokens are kept strictly in React memory (never persisted to `localStorage` or `sessionStorage`).
- Auth endpoints apply rate limiting, 5-attempt brute-force lockout, neutral password-reset confirmation, 15-minute expiring reset links, and full session revocation on password reset or "Log Out All Devices."
- Every clinical/admin mutation and authentication event writes to immutable `audit_logs` (exportable as CSV by Founders).
- Designed for India **DPDP Act 2023** consent tracking, least-privilege access, and zero client-side secret exposure.
