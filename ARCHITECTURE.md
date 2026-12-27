# Gracias Living OS — System Architecture

This document describes the production architecture implemented in this repository, covering unified authentication, role-scoped data isolation, hybrid search, Groq AI proxies, safety-gated automations, and DPDP security controls.

---

## High-Level System Diagram

```mermaid
flowchart TB
  subgraph Clients["Adaptive Multi-Device Clients (React 19 + Vite + Tailwind)"]
    UA["UnifiedAuthPage (/ /login /reset-password /verify-email)"]
    FC["FounderWorkspace (/founder/console · Desktop)"]
    NW["NurseWorkspace (/nurse · Tablet + Offline Queue)"]
    FW["FamilyWorkspace (/family · Mobile/Desktop)"]
    RW["ResidentWorkspace (/resident · Hindi-First A+ Mobile)"]
    A11Y["AccessibilityBar + Spotlight OnboardingTour"]
  end

  subgraph Server["Express API Server (server.ts · Port 3000)"]
    RL["Rate Limiters & Zod Input Validation"]
    AUTH["server/auth.ts\nUnified Username-to-Role Router + MFA + Sessions"]
    SSE["SSE Stream (/api/events)"]
    SEARCH["server/search.ts\nHybrid BM25 + Vector RRF"]
    GROQ_API["server/groq.ts\nGroq Server-Side Proxy"]
    AUTO["server/automations.ts\nSafety-Gated Jobs + Idempotency + 3x Backoff"]
  end

  subgraph Data["Persistence & External Services"]
    DB["Supabase PostgreSQL + RLS\n(supabase/schema.sql)"]
    LOCAL_AUTH["data/gracias-auth.json\n(Local Dev Store Fallback)"]
    ES["Elasticsearch Cluster\n(Fallback: Local Hybrid RRF)"]
    GROQ["Groq Inference API\nWhisper · Safeguard · gpt-oss-20b/120b"]
    MSG["Email (Resend/SMTP) & WhatsApp Business API"]
  end

  Clients --> RL
  UA --> AUTH
  FC & NW & FW & RW --> AUTH
  FC & NW & FW & RW <--> SSE
  RL --> SEARCH
  RL --> GROQ_API
  RL --> AUTO
  AUTH --> DB
  AUTH -.fallback.-> LOCAL_AUTH
  SEARCH --> ES
  GROQ_API --> GROQ
  AUTO --> MSG
  AUTO --> DB
```

---

## 1. Unified Authentication & Username-Driven Routing

All personas share **one identical authentication UI** (`src/components/UnifiedAuthPage.tsx`) with zero role tabs or portal selection cards.

### Username Validation Contract (`src/lib/securityRules.ts` & `supabase/schema.sql`)
- Format: `4–64` characters matching `^[a-z0-9._-]+$` (normalized lowercase).
- Reserved keywords: `founder`, `nurse`, `family`, `resident`.
- A valid username **must contain exactly one reserved keyword**.
  - Missing keyword (e.g. `john.doe`) → HTTP `400`.
  - Multiple keywords (e.g. `nurse_founder_spoof`) → HTTP `400`.
  - Invalid characters (e.g. `nurse!@bad`) → HTTP `400`.
- Client-supplied `role` fields on signup/login requests are ignored completely.
- At login, `server/auth.ts` re-verifies `resolveRoleFromUsername(account.username).role === account.role`.
- PostgreSQL enforces the same invariant at rest via the `username_matches_role` CHECK constraint on `profiles`.

### Session & Account Security
- **Bearer Tokens**: Held solely in React memory (`AppContext.tsx`), never stored in `localStorage` or `sessionStorage`.
- **MFA**: Required for `founder` logins (`202 requiresMfa: true` step before issuing a session token).
- **Brute-Force Lockout**: 5 failed password attempts lock the account temporarily (`429`/`423`).
- **Idle Timeouts**: 15 minutes for Nurse floor tablets; 60 minutes for Founder consoles.
- **Password Recovery**: Neutral confirmation response (identical for existing/non-existing accounts), 15-minute expiring reset token, strong password policy (`>= 8` chars with upper/lower/number/symbol), and full revocation of all active sessions upon password reset.
- **Email Verification**: New signups start with `emailVerified: false`; verification links route through `/verify-email` and users can request a fresh link from `FamilyWorkspace`.

---

## 2. Role-Based Access Control (RBAC) & Data Isolation

Both API routes (`requireAuth(allowedRoles)` in `server.ts`) and PostgreSQL RLS policies (`supabase/schema.sql`) enforce strict scoping:

| Role | `/api/state` Scoping | Protected Routes Allowed |
| :--- | :--- | :--- |
| `founder` | All 3 branches (Blossom, Zinnia, Jasmine) | `/api/founder/*`, `/api/automations/*`, `/api/search`, `/api/groq/*` |
| `nurse` | Assigned branch only (e.g. Blossom = 5 residents) | `/api/vitals`, `/api/search` (branch-scoped), `/api/groq/transcribe`, `/api/groq/voice-log` |
| `family` | Single linked resident only | `/api/groq/assistant`, `/api/auth/resend-verification` |
| `resident` | Single own resident record only | `/api/resident/sos`, `/api/groq/assistant` |

Unauthorized requests return `401`; cross-role requests return `403`. Frontend route guards redirect unauthenticated visitors to `/` and mismatched roles back to their own workspace.

---

## 3. Search, AI & Safety-Gated Inference

### Hybrid Memory Search (`server/search.ts`)
- Queries Elasticsearch BM25 + vector hybrid search when `ELASTICSEARCH_URL` responds cleanly.
- Falls back seamlessly to pure TypeScript `hybridRrfSearch` (`src/lib/securityRules.ts`) returning `engine: "local_hybrid_rrf"`.
- Results are filtered by the caller's authorized branch/role scope.

### Groq AI Server-Side Proxy (`server/groq.ts`)
- No API keys exist in client bundles; all requests proxy through `/api/groq/*`.
- Strict `.trim().min(...)` Zod validation blocks empty or whitespace-only payloads with HTTP `400` before touching Groq.
- Bounded `max_completion_tokens` headroom prevents reasoning-model JSON truncation and burst TPM `413` errors:
  - `openai/gpt-oss-safeguard-20b`: `512` tokens (safe JSON extraction fallback)
  - `openai/gpt-oss-20b`: `600–700` tokens (assistant replies & caregiver voice-log extraction)
  - `openai/gpt-oss-120b`: `1200` tokens (14-day longitudinal disease-pattern analysis, **Decision-Support Only**)
- When `GROQ_API_KEY` is absent, routes return honest HTTP `503` setup guidance without leaking internal secrets.

---

## 4. Automations, Safety Gate & Idempotency

- **Daily Family Digest** (`POST /api/automations/daily-digest`):
  - Iterates across **all** residents (no cap).
  - Checks `vitals.some(v => v.heldForClinician)` per resident; any abnormal vital is withheld from family-facing email HTML and routed to the Clinical Lead instead.
  - Accepts optional `idempotency-key` header backed by an in-memory `idempotencyCache` map so duplicate webhook/retry calls return the cached batch without duplicating notifications.
- **Low Petty Cash Alerts**: Opening deposit ₹25,000; triggers alert when balance drops below ₹5,000.
- **4-Hour Medical Equipment SLA**: Flags overdue oxygen/hospital-bed equipment requests.
- **Exponential Retry Backoff**: `computeRetryBackoffMs` (`1s → 3s → 9s`).

---

## 5. Offline-Resilient Nurse Floor Station

When `navigator.onLine` is `false` or a network `TypeError` occurs during vitals submission:
1. `NurseWorkspace.tsx` appends the reading to `localStorage` under `gl_nurse_offline_vitals`.
2. The header badge displays `Offline · N queued`.
3. When connectivity returns (`online` event), queued readings flush sequentially via `saveVitalsAuthed`, clearing synced entries and surfacing a confirmation banner.

---

## 6. DPDP Act 2023 & Audit Controls

- Immutable `audit_logs` capture authentication events, MFA verifications, session revocations, account freezes, and clinical/financial actions.
- Founders can export `gracias_audit_logs.csv` via `/api/founder/audit-export` and manage active sessions or freeze accounts in real time.
- Error redaction (`redactErrorForClient`) strips SQL/key fragments from client-facing error payloads.
