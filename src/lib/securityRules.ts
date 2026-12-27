import type { PortalRole, SearchDocument, SearchResultItem } from './portalTypes';

export const SESSION_TIMEOUT_MS: Record<PortalRole, number> = {
  nurse: 15 * 60 * 1000, // 15 min on shared floor tablets
  founder: 60 * 60 * 1000, // 60 min for Founder/Finance
  family: 60 * 60 * 1000,
  resident: 120 * 60 * 1000,
};

export const MAX_LOGIN_ATTEMPTS = 5;
export const LOCKOUT_DURATION_MS = 15 * 60 * 1000;

export const ROLE_KEYWORDS: readonly PortalRole[] = ['founder', 'nurse', 'family', 'resident'];

/**
 * Resolves account type strictly from username convention:
 * Must contain EXACTLY ONE of: resident | nurse | family | founder.
 * Rejects missing keywords, invalid characters, or multi-keyword spoofing attempts.
 */
export function resolveRoleFromUsername(rawUsername: string): {
  valid: boolean;
  role?: PortalRole;
  normalized?: string;
  error?: string;
} {
  const normalized = (rawUsername || '').trim().toLowerCase();
  if (normalized.length < 4 || normalized.length > 64) {
    return { valid: false, error: 'Username must be between 4 and 64 characters.' };
  }
  if (!/^[a-z0-9._-]+$/.test(normalized)) {
    return { valid: false, error: 'Username may contain only letters, numbers, dots, underscores, or hyphens.' };
  }
  const matches = ROLE_KEYWORDS.filter((kw) => normalized.includes(kw));
  if (matches.length === 0) {
    return {
      valid: false,
      error: 'Unable to verify username pattern. Please enter your assigned Gracias Living username.',
    };
  }
  if (matches.length > 1) {
    return {
      valid: false,
      error: 'Username cannot combine multiple reserved keywords.',
    };
  }
  return { valid: true, role: matches[0], normalized };
}

export function isValidGmailAddress(rawEmail: string): boolean {
  const email = (rawEmail || '').trim().toLowerCase();
  return /^[a-z0-9._%+-]+@gmail\.com$/.test(email);
}

/**
 * Generates a unique residential family username guaranteed to start with "family."
 * e.g. ("blossom", "Ananya Mehta") -> "family.blossom.ananya"
 * Strips reserved cross-role keywords (founder, nurse, resident) so role claim stays strictly "family".
 */
export function buildFamilyUsernameFromResidence(
  branchId: 'blossom' | 'zinnia' | 'jasmine',
  nameOrEmail: string,
  existingUsernames: string[] = []
): string {
  const rawBase = (nameOrEmail || '')
    .split('@')[0]
    .trim()
    .toLowerCase()
    .split(/[\s._-]+/)[0] || 'member';

  let slug = rawBase.replace(/[^a-z0-9]/g, '').slice(0, 18) || 'member';
  for (const kw of ['founder', 'nurse', 'resident', 'family']) {
    if (slug.includes(kw)) slug = slug.replaceAll(kw, '');
  }
  if (!slug || slug.length < 2) slug = 'member';

  const base = `family.${branchId}.${slug}`;
  const taken = new Set(existingUsernames.map((u) => u.trim().toLowerCase()));
  if (!taken.has(base)) return base;

  let suffix = 2;
  while (taken.has(`${base}.${suffix}`) && suffix < 9999) {
    suffix += 1;
  }
  return `${base}.${suffix}`;
}

export function validateStrongPassword(password: string): {
  valid: boolean;
  errors: string[];
} {
  const errors: string[] = [];
  if (password.length < 8) errors.push('Minimum 8 characters');
  if (!/[A-Z]/.test(password)) errors.push('At least 1 uppercase letter');
  if (!/[a-z]/.test(password)) errors.push('At least 1 lowercase letter');
  if (!/[0-9]/.test(password)) errors.push('At least 1 number');
  if (!/[^A-Za-z0-9]/.test(password)) errors.push('At least 1 symbol (!@#$...)');
  return { valid: errors.length === 0, errors };
}

export function checkBruteForceLockout(
  failedAttempts: number,
  lastFailedAtMs: number,
  nowMs: number = Date.now()
): { locked: boolean; retryAfterSec: number } {
  if (failedAttempts < MAX_LOGIN_ATTEMPTS) {
    return { locked: false, retryAfterSec: 0 };
  }
  const elapsed = nowMs - lastFailedAtMs;
  if (elapsed >= LOCKOUT_DURATION_MS) {
    return { locked: false, retryAfterSec: 0 };
  }
  return {
    locked: true,
    retryAfterSec: Math.ceil((LOCKOUT_DURATION_MS - elapsed) / 1000),
  };
}

export function checkSessionExpired(
  role: PortalRole,
  lastActivityMs: number,
  nowMs: number = Date.now()
): boolean {
  return nowMs - lastActivityMs > SESSION_TIMEOUT_MS[role];
}

export function computeRetryBackoffMs(retryCount: number): number {
  const base = 1000;
  return base * Math.pow(3, Math.max(0, retryCount)); // 1s, 3s, 9s
}

export function redactErrorForClient(err: unknown): string {
  const raw = err instanceof Error ? err.message : String(err ?? 'Unknown error');
  if (/password|secret|key|sql|syntax|stack|select\s|insert\s|update\s|delete\s/i.test(raw)) {
    return 'An internal service error occurred. Please try again or contact support.';
  }
  return raw.slice(0, 220);
}

// --- Hybrid Vector (cosine similarity) + BM25 Reciprocal Rank Fusion (RRF) ---
const SYNONYM_EXPAND: Record<string, string[]> = {
  agitated: ['agitation', 'sundowning', 'restless', 'wandering', 'evening', 'anxious', 'upset'],
  evening: ['5pm', '5', 'pm', 'dusk', 'sundowning', 'night', 'sunset', '4pm'],
  sugar: ['glucose', 'hba1c', 'diabetes', 'blood', 'spike', 'hyperglycemia', 'insulin'],
  spike: ['elevated', 'high', 'drift', 'surge', 'jump', 'abnormal'],
  fall: ['slip', 'mobility', 'walker', 'balance', 'transfer', 'unsteady'],
  oxygen: ['spo2', 'breath', 'breathing', 'copd', 'concentrator', 'hypoxia'],
  tea: ['chai', 'cardamom', 'tulsi', 'masala', 'morning'],
  music: ['bhajan', 'kishore', 'raga', 'sitar', 'kirtan', 'calming'],
  pain: ['comfort', 'hospice', 'palliative', 'morphine', 'ache'],
};

function tokenize(input: string): string[] {
  return input
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 1);
}

function expandTokens(tokens: string[]): string[] {
  const out = new Set(tokens);
  for (const t of tokens) {
    const syns = SYNONYM_EXPAND[t];
    if (syns) syns.forEach((s) => out.add(s));
    for (const [k, vals] of Object.entries(SYNONYM_EXPAND)) {
      if (vals.includes(t)) {
        out.add(k);
        vals.forEach((s) => out.add(s));
      }
    }
  }
  return Array.from(out);
}

function buildCharTrigramVector(text: string): Map<string, number> {
  const clean = ` ${text.toLowerCase().replace(/[^a-z0-9\s]/g, ' ')} `;
  const vec = new Map<string, number>();
  for (let i = 0; i <= clean.length - 3; i++) {
    const tri = clean.slice(i, i + 3);
    vec.set(tri, (vec.get(tri) ?? 0) + 1);
  }
  return vec;
}

function cosineSimilarity(a: Map<string, number>, b: Map<string, number>): number {
  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (const [k, v] of a.entries()) {
    normA += v * v;
    const bv = b.get(k);
    if (bv) dot += v * bv;
  }
  for (const v of b.values()) normB += v * v;
  if (normA === 0 || normB === 0) return 0;
  return dot / (Math.sqrt(normA) * Math.sqrt(normB));
}

export function hybridRrfSearch(
  query: string,
  documents: SearchDocument[],
  options?: { branchId?: string; docType?: string; k?: number }
): SearchResultItem[] {
  const rrfK = options?.k ?? 60;
  const scoped = documents.filter((d) => {
    if (options?.branchId && options.branchId !== 'all' && d.branchId !== 'all' && d.branchId !== options.branchId) {
      return false;
    }
    if (options?.docType && options.docType !== 'all' && d.docType !== options.docType) {
      return false;
    }
    return true;
  });

  if (!query.trim()) {
    return scoped.slice(0, 8).map((doc) => ({
      ...doc,
      rrfScore: 0,
      bm25Score: 0,
      vectorScore: 0,
      matchedTerms: [],
    }));
  }

  const rawTokens = tokenize(query);
  const expanded = expandTokens(rawTokens);
  const queryVec = buildCharTrigramVector(`${query} ${expanded.join(' ')}`);

  const scored = scoped.map((doc) => {
    const haystack = `${doc.title} ${doc.residentName ?? ''} ${doc.text} ${doc.tags.join(' ')}`.toLowerCase();
    const docTokens = tokenize(haystack);
    const docSet = new Set(docTokens);

    let bm25 = 0;
    const matchedTerms: string[] = [];
    for (const term of expanded) {
      if (docSet.has(term) || haystack.includes(term)) {
        const isExact = rawTokens.includes(term);
        bm25 += isExact ? 2.2 : 0.9;
        if (!matchedTerms.includes(term)) matchedTerms.push(term);
      }
    }
    const vec = cosineSimilarity(queryVec, buildCharTrigramVector(haystack));
    return { doc, bm25, vec, matchedTerms };
  });

  const byBm25 = [...scored].sort((a, b) => b.bm25 - a.bm25);
  const byVec = [...scored].sort((a, b) => b.vec - a.vec);

  const bm25Rank = new Map<string, number>();
  const vecRank = new Map<string, number>();
  byBm25.forEach((s, i) => bm25Rank.set(s.doc.id, i + 1));
  byVec.forEach((s, i) => vecRank.set(s.doc.id, i + 1));

  return scored
    .filter((s) => s.bm25 > 0 || s.vec > 0.08)
    .map((s) => {
      const rB = bm25Rank.get(s.doc.id) ?? scoped.length;
      const rV = vecRank.get(s.doc.id) ?? scoped.length;
      const rrf = Number((1 / (rrfK + rB) + 1 / (rrfK + rV)).toFixed(4));
      return {
        ...s.doc,
        rrfScore: rrf,
        bm25Score: Number(s.bm25.toFixed(2)),
        vectorScore: Number(s.vec.toFixed(3)),
        matchedTerms: s.matchedTerms.slice(0, 6),
      };
    })
    .sort((a, b) => b.rrfScore - a.rrfScore);
}

export function escapeHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildDailyDigestEmailHtml(params: {
  residentName: string;
  branchName: string;
  warmSummary: string;
  bpLabel: string;
  spo2Label: string;
  pulseLabel: string;
  heldForClinician: boolean;
  timelineUrl: string;
}): string {
  const safeName = escapeHtml(params.residentName);
  const safeBranch = escapeHtml(params.branchName);
  const safeSummary = escapeHtml(params.warmSummary);
  const safeUrl = escapeHtml(params.timelineUrl);

  return `<!doctype html>
<html>
<body style="margin:0;padding:24px;background:#f8f7f4;font-family:Georgia,serif;color:#1e2421;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border:1px solid #e7e5e4;border-radius:12px;overflow:hidden;">
    <div style="background:#2f473c;color:#ffffff;padding:24px 28px;">
      <div style="font-size:12px;letter-spacing:0.06em;opacity:0.85;font-family:sans-serif;">GRACIAS LIVING · ${safeBranch.toUpperCase()}</div>
      <h1 style="margin:6px 0 0;font-size:24px;font-weight:500;">Evening Update for ${safeName}</h1>
    </div>
    <div style="padding:28px;font-family:sans-serif;font-size:14px;line-height:1.65;">
      <p style="margin-top:0;">${safeSummary}</p>
      ${
        params.heldForClinician
          ? `<div style="padding:12px 16px;background:#fef3c7;border:1px solid #f59e0b;border-radius:8px;color:#78350f;margin:18px 0;">
               <strong>Clinical Review Note:</strong> Today's vitals are currently being reviewed by our medical team before publishing. Dr. Chitra Anand's office will reach out directly if any follow-up is needed.
             </div>`
          : `<table style="width:100%;border-collapse:collapse;margin:18px 0;font-size:13px;">
               <tr style="border-bottom:1px solid #e7e5e4;"><td style="padding:8px 0;color:#57534e;">Blood Pressure</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(params.bpLabel)}</td></tr>
               <tr style="border-bottom:1px solid #e7e5e4;"><td style="padding:8px 0;color:#57534e;">SpO₂ Oxygen</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(params.spo2Label)}</td></tr>
               <tr><td style="padding:8px 0;color:#57534e;">Pulse</td><td style="padding:8px 0;text-align:right;font-weight:600;">${escapeHtml(params.pulseLabel)}</td></tr>
             </table>`
      }
      <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background:#2f473c;color:#ffffff;text-decoration:none;border-radius:8px;font-weight:600;margin-top:8px;">View Full Timeline</a>
    </div>
    <div style="padding:16px 28px;background:#faf8f4;font-family:sans-serif;font-size:11px;color:#78716c;border-top:1px solid #e7e5e4;">
      Sent with care from Gracias Living Gurugram · Update notification consent anytime in Privacy &amp; Consent Center.
    </div>
  </div>
</body>
</html>`;
}
