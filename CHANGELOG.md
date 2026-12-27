# Changelog

All notable changes in this unified production-ready release of **Gracias Living OS** are documented below.

---

## [2.0.0] — 2026-12-27

### Added
- **Unified Username-Driven Auth System (`src/components/UnifiedAuthPage.tsx`, `server/auth.ts`, `src/lib/securityRules.ts`)**:
  - Single login, create-account, forgot-password, reset-password, and email-verification interface with no role tabs or multi-portal cards.
  - Strict server-side username pattern validation (`resolveRoleFromUsername`): enforces exactly one reserved keyword (`founder`, `nurse`, `family`, or `resident`), rejects missing/invalid/multi-keyword spoofing, and ignores client-supplied `role` fields.
  - Legacy `data/gracias-auth.json` automatic migration adding `username` to pre-existing accounts.
  - PostgreSQL `username CITEXT UNIQUE NOT NULL` and `CONSTRAINT username_matches_role` CHECK constraint in `supabase/schema.sql`.
  - Email verification resend action wired into `FamilyWorkspace.tsx` unverified-email banner.
- **Offline Vitals Queue & Auto-Sync (`src/components/NurseWorkspace.tsx`)**:
  - Persists bedside vitals to `localStorage` (`gl_nurse_offline_vitals`) when offline or on network error, displays queued count in the station header, and auto-flushes sequentially when connectivity returns.
- **Automation Idempotency (`server/automations.ts`, `server.ts`)**:
  - Added `idempotencyCache` and `idempotency-key` header handling on `POST /api/automations/daily-digest` so duplicate webhook/retry requests do not send duplicate alerts.
- **Documentation**:
  - Added `README.md`, `ARCHITECTURE.md` (with Mermaid diagram), `QA_REPORT.md`, and `CHANGELOG.md`.

### Fixed
- Fixed broken relative import `../types` → `./types` in `src/App.tsx` (resolved `tsc --noEmit` error).
- Added `.trim()` before Zod `.min(...)` validation on `/api/groq/voice-log`, `/api/groq/assistant`, and `/api/groq/digest-draft` so whitespace-only inputs return `400` instead of `502`.
- Tuned `maxCompletionTokens` bounds and resilient JSON parsing in `server/groq.ts` to eliminate reasoning-model JSON truncation (`400`) and burst TPM errors (`413`).
- Replaced hardcoded room `101` placeholder in `NurseWorkspace.tsx` with dynamic `selected?.roomNumber || '204'`.
- Removed public tech-stack telemetry chips and demo MFA/username placeholder hints from `UnifiedAuthPage.tsx` and increased hero overlay gradient contrast for readability.
- Earlier-turn fixes retained: `automations.ts` full-roster safety-gate hold check (removed `slice(0, 4)` cap), `server.ts` honest Groq `503` setup message preservation, `OnboardingTour.tsx` spotlight cutout double-backdrop fix, and `ResidentWorkspace.tsx` dynamic room `204`.

### Removed (Repository Cleanup)
- Deleted `/src/components/PortalGateway.tsx` (replaced by `UnifiedAuthPage.tsx`)
- Deleted `/src/components/AuthPortalPage.tsx` (replaced by `UnifiedAuthPage.tsx`)
- Deleted `/src/components/NurseHubView.tsx` (unused legacy view superseded by `NurseWorkspace.tsx`)
- Deleted `/src/components/VoiceAutomationView.tsx` (unused legacy view superseded by `NurseWorkspace.tsx` and `FounderWorkspace.tsx`)
- Cleaned temporary QA test accounts and stale tokens from `data/gracias-auth.json`
