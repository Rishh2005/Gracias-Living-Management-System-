# Gracias Living OS — QA & Bug-Fix Report

**Date**: 2026-12-27  
**Scope**: Unified username-driven authentication, RBAC/data scoping, Groq AI endpoints, automations & idempotency, offline nurse queue, repository cleanup, unit tests, TypeScript lint, production Vite build, and headless Chromium visual QA across desktop (`1440×900`), tablet (`1280×800`), and mobile (`390×844`).

---

## 1. Bugs Found, Root Causes & Verified Fixes

| # | Area | Issue Found | Root Cause | Fix Verified |
| :--- | :--- | :--- | :--- | :--- |
| 1 | TypeScript / Build | `src/App.tsx(2,38)` error `TS2307: Cannot find module '../types'` | Relative path pointed outside `src/` after router refactor | Updated import to `./types`; `tsc --noEmit` exits `0` |
| 2 | API Input Validation | `POST /api/groq/voice-log` with `{ transcript: "   " }` returned HTTP `502` instead of `400` | Zod schema checked `.min(3)` without `.trim()` first, letting whitespace hit Groq | Added `.trim().min(...)` on `/api/groq/voice-log`, `/api/groq/assistant`, and `/api/groq/digest-draft`; now returns `400` |
| 3 | Live Groq Stability | Back-to-back Groq calls tripped `413 Request too large` and initial `150` token cap caused `400 Failed to validate JSON` on `openai/gpt-oss-safeguard-20b` | Omitting `max_completion_tokens` over-reserved TPM quota; `150` tokens truncated reasoning-model JSON output | Added balanced `maxCompletionTokens` (`512` safeguard, `600` assistant, `700` voice-log, `1200` disease pattern) and resilient JSON regex extraction; live Groq returned `200` consistently |
| 4 | Auth UX & Security Hygiene | Public login card displayed internal service status chips (`Supabase: Live`, `Elasticsearch: Live`, etc.) and hinted placeholders (`246810`, `nurse.kavita`) | Legacy debug/demo cues remained on the unified entry screen | Removed public telemetry chips, neutralized MFA (`000000`) & signup username (`assigned username`) placeholders, and strengthened hero gradient scrim contrast |
| 5 | Hardcoded Copy | Voice logger placeholder in `NurseWorkspace.tsx` referenced room `101` statically | Copy wasn't bound to selected resident | Replaced with dynamic `selected?.roomNumber \|\| '204'` |
| 6 | Email Verification UX | Unverified-email banner in `FamilyWorkspace.tsx` had no action button | Resend API helper existed without UI trigger | Wired `Send verification link` button calling `authResendVerification` with inline dev preview path |
| 7 | Offline Nurse Sync | Offline badge existed without persisted queue/auto-flush | `NurseWorkspace.tsx` called API directly without offline buffering | Added `localStorage` queue (`gl_nurse_offline_vitals`), queued count badge, and auto-flush on `online` reconnect |
| 8 | Repo Hygiene | 4 unused legacy components remained (`PortalGateway.tsx`, `AuthPortalPage.tsx`, `NurseHubView.tsx`, `VoiceAutomationView.tsx`) | Left over from pre-unified 4-portal layout | Deleted all 4 files; confirmed zero lingering references via `grep` |
| 9 | Auth Store Cleanliness | QA test accounts persisted in `data/gracias-auth.json` | Automated signup tests created temporary accounts | Cleaned store back to the 5 clean seeded accounts and cleared stale sessions/tokens |

*(Earlier-turn fixes also retained and verified: `domainRules.ts` TS2367 unreachable check, `NurseWorkspace` `toggleMarItem` import, `FounderWorkspace` `'long_stay'` comparison, `server.ts` Groq `503` error redaction preservation, `automations.ts` removing `slice(0, 4)` cap and checking `.some(v => v.heldForClinician)`, `OnboardingTour.tsx` double-backdrop spotlight cutout, and `ResidentWorkspace.tsx` dynamic room `204`.)*

---

## 2. Automated Verification Matrix

### Unit Tests (`npx --yes tsx --test src/lib/domainRules.test.ts src/lib/securityRules.test.ts`)
- **Result**: **20 / 20 passed** (`0` failed)
- Covers: ₹3,75,000 long-stay deposit, ₹0 short-stay deposit, ₹25,000 petty cash (<₹5,000 alert), MRR midpoint calculation, vitals anomaly escalation, fall/sundowning risk scoring, unbilled revenue leakage, 4-hr equipment SLA, password strength, 5-attempt lockout, 15m/60m idle expiration, retry backoff (`1s, 3s, 9s`), hybrid RRF ranking, error redaction, safety-gated digest HTML, and username-to-role routing / spoofing prevention.

### TypeScript Lint & Production Build
- `npm run lint` (`tsc --noEmit`): **Passed (exit 0)**
- `npm run build` (`vite build`): **Passed**

### Adversarial API Checks (Live Server on Port 3000)
| Check | Expected | Actual | Status |
| :--- | :--- | :--- | :--- |
| Unauth `/api/founder/security`, `/api/search`, `/api/automations/daily-digest` | `401` | `401` | PASS |
| Signup missing role keyword (`john.doe`) | `400` | `400` | PASS |
| Signup multi-keyword spoof (`nurse_founder_spoof`) | `400` | `400` | PASS |
| Signup invalid characters (`nurse!@bad`) | `400` | `400` | PASS |
| Signup injecting `role: "founder"` on `nurse.qatest.*` | `201`, role=`nurse`, verified=`false` | `201`, `nurse`, `false` | PASS |
| Nurse token calling `/api/founder/security` | `403` | `403` | PASS |
| Email verification via token | `200`, `emailVerified=true` | `200`, `true` | PASS |
| Wrong password + 5+ attempt lockout | `401` → `429` | `401` → `429` | PASS |
| Forgot password neutral message (existing vs missing user) | Identical `200` message | Match=`true` | PASS |
| Reset password revokes prior session token | `401` on old token | `401` | PASS |
| Founder login MFA gate (`founder.vishal` + `246810`) | `202` → `200` | `202` → `200` | PASS |
| Whitespace `/api/groq/voice-log` & `/api/groq/assistant` | `400` | `400` | PASS |
| Live Groq assistant (with safeguard check) | `200` / no secret leak | `200` (accurate rates) | PASS |
| Idempotent `POST /api/automations/daily-digest` | No duplicate log rows | `count1=11`, `count2=11` | PASS |
| Hybrid search (`agitated after 5 PM`) | `200` ranked hits | `200` (`local_hybrid_rrf`, 16 hits) | PASS |
| Branch/resident scoping (`nurse`, `family`, `resident`) | Blossom=5, Family=1, Resident=1 (`Rm 204`) | Exact match | PASS |
| Long-stay/short-stay deposit & petty cash rules | `375000` / `0` / `25000` | Exact match | PASS |

### Browser Visual QA (Headless Chromium via `playwright-cli`)
- **Unified Login (`1440×900`)**: Zero role tabs/portal cards, crisp contrast scrim, clean DPDP footer, **0 console errors/warnings**.
- **Founder Command Console (`1440×900`)**: KPI cards (`12 / 28 beds`, `₹9,21,700`, `₹26,25,000`, `2 held · 1 low cash`), Hybrid Search bar, Groq Disease Pattern panel, Automations & Delivery Logs (`held safety gate`).
- **Nurse Floor Station (`1280×800`)**: Split-screen layout scoped to 5 Blossom residents, dynamic Room `204` placeholder, oversized touch targets, `En ↔ हिंदी` toggle, **0 console errors/warnings**.
- **Resident Workspace (`390×844`)**: Automatic Hindi + `A+`, Room `204`, oversized red SOS button, zero horizontal overflow or clipping, **0 console errors/warnings**.

---

## 3. Remaining Manual Production Checks

These items depend on live external cloud credentials outside the local sandbox:
1. Apply `supabase/schema.sql` to your production Supabase project and verify live Postgres RLS policies across all 4 roles.
2. Verify live Elasticsearch cluster indexing and vector embeddings (`ELASTICSEARCH_URL` + `ELASTICSEARCH_API_KEY`); note that the Founder header shows `Elasticsearch live cluster` when the env var is configured, while runtime queries automatically fall back to `local_hybrid_rrf` if the cluster is unreachable or unindexed.
3. Configure `RESEND_API_KEY` and `WHATSAPP_TOKEN` / `WHATSAPP_PHONE_NUMBER_ID` to test end-to-end outbound email & WhatsApp digest delivery and real webhook retry callbacks.
4. Test physical microphone capture permissions on an iPad/Android tablet in the nurse station for live Groq Whisper STT (`whisper-large-v3-turbo`).
5. Validate production HTTPS reverse-proxy cookies, CORS origins, and HSTS headers before launch.
