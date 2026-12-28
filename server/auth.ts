import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { createClient } from '@supabase/supabase-js';
import type { AuthUser, PortalRole, SecurityAuditLog } from '../src/lib/portalTypes.ts';
import {
  buildFamilyUsernameFromResidence,
  checkBruteForceLockout,
  checkSessionExpired,
  isValidGmailAddress,
  resolveRoleFromUsername,
  validateStrongPassword,
} from '../src/lib/securityRules.ts';

const CWD_DATA_DIR = path.resolve(process.cwd(), 'data');
const MODULE_DATA_DIR = path.resolve(import.meta.dirname, '..', 'data');
const DATA_DIR = fs.existsSync(CWD_DATA_DIR) ? CWD_DATA_DIR : MODULE_DATA_DIR;
const AUTH_FILE = path.join(DATA_DIR, 'gracias-auth.json');

const SESSION_SECRET =
  process.env.SESSION_SECRET ||
  crypto
    .createHash('sha256')
    .update(
      process.env.SUPABASE_SERVICE_ROLE_KEY ||
        process.env.GEMINI_API_KEY ||
        'gracias-living-session-signing-key-v1'
    )
    .digest('hex');

interface SignedTokenPayload {
  sid: string;
  uid: string;
  role: PortalRole;
  rememberMe: boolean;
  iat: number;
  deviceLabel: string;
  ipAddress: string;
}

interface StoredAccount {
  id: string;
  username: string;
  role: PortalRole;
  fullName: string;
  email: string;
  phone?: string;
  employeeId?: string;
  branchId: 'blossom' | 'zinnia' | 'jasmine' | 'all';
  floorAssigned?: number;
  linkedResidentId?: string;
  passwordSalt: string;
  passwordHash: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  mfaPendingCode?: string;
  preferredLang: 'en' | 'hi';
  onboardingCompleted: boolean;
  onboardingSkipped: boolean;
  frozen: boolean;
  failedAttempts: number;
  lastFailedAtMs: number;
  tokensValidAfterMs?: number;
  createdAt: string;
}

interface SessionRecord {
  tokenHash: string;
  sessionId: string;
  userId: string;
  role: PortalRole;
  deviceLabel: string;
  ipAddress: string;
  rememberMe: boolean;
  createdAtMs: number;
  lastActivityMs: number;
}

interface TokenRecord {
  tokenHash: string;
  userId: string;
  role: PortalRole;
  expiresAtMs: number;
}

interface AuthDb {
  accounts: StoredAccount[];
  auditLogs: SecurityAuditLog[];
  revokedSessionIds?: string[];
}

function hashPassword(password: string, saltHex?: string): { salt: string; hash: string } {
  const salt = saltHex ?? crypto.randomBytes(16).toString('hex');
  const derived = crypto.scryptSync(password, salt, 64).toString('hex');
  return { salt, hash: derived };
}

function verifyPassword(password: string, salt: string, expectedHash: string): boolean {
  const derived = crypto.scryptSync(password, salt, 64);
  const expectedBuf = Buffer.from(expectedHash, 'hex');
  if (derived.length !== expectedBuf.length) return false;
  return crypto.timingSafeEqual(derived, expectedBuf);
}

function hashToken(raw: string): string {
  return crypto.createHash('sha256').update(raw).digest('hex');
}

export function getSupabaseAdmin() {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) return null;
  return createClient(url, key, { auth: { autoRefreshToken: false, persistSession: false } });
}

class AuthEngine {
  private db: AuthDb;
  private sessions = new Map<string, SessionRecord>();
  private resetTokens = new Map<string, TokenRecord>();
  private verifyTokens = new Map<string, TokenRecord>();
  private rateBuckets = new Map<string, { count: number; resetAtMs: number }>();
  private ipUserFailures = new Map<string, { failedAttempts: number; lastFailedAtMs: number }>();

  constructor() {
    this.db = this.load();
  }

  private seedDemoAccounts(): StoredAccount[] {
    const mk = (
      id: string,
      username: string,
      role: PortalRole,
      fullName: string,
      email: string,
      demoPw: string,
      extra: Partial<StoredAccount> = {}
    ): StoredAccount => {
      const { salt, hash } = hashPassword(demoPw);
      return {
        id,
        username: username.toLowerCase(),
        role,
        fullName,
        email: email.toLowerCase(),
        branchId: 'all',
        passwordSalt: salt,
        passwordHash: hash,
        emailVerified: true,
        mfaEnabled: role === 'founder',
        preferredLang: 'en',
        onboardingCompleted: true,
        onboardingSkipped: false,
        frozen: false,
        failedAttempts: 0,
        lastFailedAtMs: 0,
        createdAt: '2026-12-01T08:00:00Z',
        ...extra,
      };
    };

    return [
      mk('usr-founder', 'founder.vishal', 'founder', 'Dr. Vishal Siwach', 'founder@graciasliving.in', 'Gracias@2027', {
        branchId: 'all',
        mfaEnabled: true,
        phone: '+91 98110 10001',
      }),
      mk('usr-nurse', 'nurse.priya', 'nurse', 'Nurse Priya Nair', 'nurse@graciasliving.in', 'Nurse@2027', {
        employeeId: 'GL-NUR-204',
        branchId: 'blossom',
        floorAssigned: 2,
        phone: '+91 98110 20204',
      }),
      mk('usr-family', 'family.ananya', 'family', 'Ananya Mehta', 'family@graciasliving.in', 'Family@2027', {
        branchId: 'blossom',
        linkedResidentId: 'res-mehta',
        phone: '+44 7700 900412',
      }),
      mk('usr-resident', 'resident.mehta', 'resident', 'Ramesh Chandra Mehta', 'mehta@graciasliving.in', 'Mehta@2027', {
        branchId: 'blossom',
        linkedResidentId: 'res-mehta',
        preferredLang: 'hi',
      }),
    ];
  }

  private migrateLegacyAccount(acc: Partial<StoredAccount> & { id: string; role: PortalRole; email: string }): StoredAccount {
    let username = acc.username?.trim().toLowerCase();
    if (!username) {
      if (acc.id === 'usr-founder') username = 'founder.vishal';
      else if (acc.id === 'usr-nurse') username = 'nurse.priya';
      else if (acc.id === 'usr-family') username = 'family.ananya';
      else if (acc.id === 'usr-resident') username = 'resident.mehta';
      else {
        const localPart = acc.email.split('@')[0].replace(/[^a-z0-9._-]/gi, '').toLowerCase() || 'user';
        username = localPart.includes(acc.role) ? localPart : `${acc.role}.${localPart}`;
      }
    }
    return {
      ...(acc as StoredAccount),
      username,
      email: acc.email.toLowerCase(),
      branchId: acc.branchId || (acc.role === 'founder' ? 'all' : 'blossom'),
      emailVerified: acc.emailVerified ?? false,
      mfaEnabled: acc.mfaEnabled ?? acc.role === 'founder',
      preferredLang: acc.preferredLang || 'en',
      onboardingCompleted: acc.onboardingCompleted ?? false,
      onboardingSkipped: acc.onboardingSkipped ?? false,
      frozen: acc.frozen ?? false,
      failedAttempts: acc.failedAttempts ?? 0,
      lastFailedAtMs: acc.lastFailedAtMs ?? 0,
      createdAt: acc.createdAt || new Date().toISOString(),
    };
  }

  private ensureDemoAccounts(db: AuthDb): { db: AuthDb; dirty: boolean } {
    const seeded = this.seedDemoAccounts();
    let dirty = false;
    for (const demo of seeded) {
      const existing = db.accounts.find(
        (a) => a.id === demo.id || a.username === demo.username || a.email === demo.email
      );
      if (!existing) {
        db.accounts.unshift(demo);
        dirty = true;
      } else {
        // Never leave built-in demo accounts stuck locked/frozen/unverified across deploys
        if (existing.frozen || existing.failedAttempts > 0 || !existing.emailVerified) {
          existing.frozen = false;
          existing.failedAttempts = 0;
          existing.lastFailedAtMs = 0;
          existing.emailVerified = true;
          dirty = true;
        }
      }
    }
    return { db, dirty };
  }

  private load(): AuthDb {
    try {
      if (fs.existsSync(AUTH_FILE)) {
        const parsed = JSON.parse(fs.readFileSync(AUTH_FILE, 'utf-8')) as AuthDb;
        if (Array.isArray(parsed.accounts) && parsed.accounts.length > 0) {
          let migrated = false;
          const nextAccounts = parsed.accounts.map((a) => {
            if (!a.username) migrated = true;
            return this.migrateLegacyAccount(a);
          });
          const loaded: AuthDb = {
            accounts: nextAccounts,
            auditLogs: Array.isArray(parsed.auditLogs) ? parsed.auditLogs : [],
            revokedSessionIds: Array.isArray(parsed.revokedSessionIds) ? parsed.revokedSessionIds : [],
          };
          const ensured = this.ensureDemoAccounts(loaded);
          if (migrated || ensured.dirty) this.persist(ensured.db);
          return ensured.db;
        }
      }
    } catch {
      // fall back to fresh seed
    }
    const fresh: AuthDb = {
      accounts: this.seedDemoAccounts(),
      auditLogs: [
        {
          id: 'sal-1',
          userId: 'usr-founder',
          role: 'founder',
          action: 'SYSTEM_BOOT',
          entity: 'security',
          ipAddress: '127.0.0.1',
          detail: 'Initialized unified username-routed RBAC auth engine with immutable audit logging.',
          timestamp: new Date().toISOString(),
        },
      ],
      revokedSessionIds: [],
    };
    this.persist(fresh);
    return fresh;
  }

  private persist(next: AuthDb) {
    try {
      fs.mkdirSync(path.dirname(AUTH_FILE), { recursive: true });
      const tmp = `${AUTH_FILE}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(next, null, 2), 'utf-8');
      fs.renameSync(tmp, AUTH_FILE);
    } catch {
      // ignore read-only fs
    }
  }

  private toPublicUser(acc: StoredAccount, isNewSignup = false): AuthUser {
    return {
      id: acc.id,
      username: acc.username,
      role: acc.role,
      fullName: acc.fullName,
      email: acc.email,
      phone: acc.phone,
      employeeId: acc.employeeId,
      branchId: acc.branchId,
      floorAssigned: acc.floorAssigned,
      linkedResidentId: acc.linkedResidentId,
      emailVerified: acc.emailVerified,
      mfaEnabled: acc.mfaEnabled,
      preferredLang: acc.preferredLang,
      onboardingCompleted: acc.onboardingCompleted,
      onboardingSkipped: acc.onboardingSkipped,
      isNewSignup,
    };
  }

  checkRateLimit(key: string, maxRequests: number, windowMs: number): boolean {
    const now = Date.now();
    const bucket = this.rateBuckets.get(key);
    if (!bucket || now > bucket.resetAtMs) {
      this.rateBuckets.set(key, { count: 1, resetAtMs: now + windowMs });
      return true;
    }
    if (bucket.count >= maxRequests) return false;
    bucket.count += 1;
    return true;
  }

  recordAudit(entry: Omit<SecurityAuditLog, 'id' | 'timestamp'>) {
    const log: SecurityAuditLog = {
      id: `sal-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      timestamp: new Date().toISOString(),
      ...entry,
    };
    this.db.auditLogs.unshift(log);
    if (this.db.auditLogs.length > 500) this.db.auditLogs = this.db.auditLogs.slice(0, 500);
    this.persist(this.db);
    return log;
  }

  getAuditLogs(): SecurityAuditLog[] {
    return this.db.auditLogs;
  }

  getActiveSessions() {
    const out: Array<{
      sessionId: string;
      userId: string;
      username: string;
      fullName: string;
      email: string;
      role: PortalRole;
      deviceLabel: string;
      ipAddress: string;
      lastActivityAt: string;
    }> = [];
    for (const sess of this.sessions.values()) {
      const acc = this.db.accounts.find((a) => a.id === sess.userId);
      if (!acc) continue;
      out.push({
        sessionId: sess.sessionId,
        userId: sess.userId,
        username: acc.username,
        fullName: acc.fullName,
        email: acc.email,
        role: sess.role,
        deviceLabel: sess.deviceLabel,
        ipAddress: sess.ipAddress,
        lastActivityAt: new Date(sess.lastActivityMs).toISOString(),
      });
    }
    return out;
  }

  private issueEmailVerificationToken(acc: StoredAccount): string {
    const rawToken = crypto.randomBytes(20).toString('hex');
    const tokenHash = hashToken(rawToken);
    this.verifyTokens.set(tokenHash, {
      tokenHash,
      userId: acc.id,
      role: acc.role,
      expiresAtMs: Date.now() + 24 * 60 * 60 * 1000, // 24 hours
    });
    return `/verify-email?token=${rawToken}`;
  }

  signupUnified(input: {
    fullName: string;
    email: string;
    password: string;
    phone?: string;
    branchId?: 'blossom' | 'zinnia' | 'jasmine';
    ipAddress: string;
    deviceLabel: string;
  }):
    | { user: AuthUser; token: string; assignedUsername: string; previewVerifyPath?: string }
    | { error: string; status: number } {
    const emailNorm = input.email.trim().toLowerCase();
    if (!isValidGmailAddress(emailNorm)) {
      return {
        error: 'Create Account requires a valid Gmail address ending in @gmail.com.',
        status: 400,
      };
    }

    const pwCheck = validateStrongPassword(input.password);
    if (!pwCheck.valid) {
      return { error: `Password requirements not met: ${pwCheck.errors.join(', ')}`, status: 400 };
    }
    if (this.db.accounts.some((a) => a.email === emailNorm)) {
      return { error: 'An account with this Gmail address already exists.', status: 409 };
    }

    const branchId: 'blossom' | 'zinnia' | 'jasmine' = input.branchId || 'blossom';
    const assignedUsername = buildFamilyUsernameFromResidence(
      branchId,
      input.fullName || emailNorm,
      this.db.accounts.map((a) => a.username)
    );
    const linkedResidentId =
      branchId === 'jasmine' ? 'res-desai' : branchId === 'zinnia' ? 'res-sharma' : 'res-mehta';

    const { salt, hash } = hashPassword(input.password);
    const role: PortalRole = 'family'; // Auto-assigned residential family account
    const acc: StoredAccount = {
      id: `usr-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      username: assignedUsername,
      role,
      fullName: input.fullName.trim(),
      email: emailNorm,
      phone: input.phone,
      branchId,
      linkedResidentId,
      passwordSalt: salt,
      passwordHash: hash,
      emailVerified: false,
      mfaEnabled: false,
      preferredLang: 'en',
      onboardingCompleted: false, // ALWAYS trigger Spotlight Tour for new signups
      onboardingSkipped: false,
      frozen: false,
      failedAttempts: 0,
      lastFailedAtMs: 0,
      createdAt: new Date().toISOString(),
    };

    this.db.accounts.push(acc);
    this.persist(this.db);

    const verifyPath = this.issueEmailVerificationToken(acc);
    const token = this.issueSession(acc, input.ipAddress, input.deviceLabel, false);
    this.recordAudit({
      userId: acc.id,
      role: acc.role,
      action: 'SIGNUP_SUCCESS',
      entity: `users/${acc.username}`,
      ipAddress: input.ipAddress,
      detail: `Gmail signup assigned ${acc.username} (${branchId}) → family workspace`,
    });

    return {
      user: this.toPublicUser(acc, true),
      token,
      assignedUsername,
      previewVerifyPath: process.env.NODE_ENV !== 'production' ? verifyPath : undefined,
    };
  }

  loginUnified(input: {
    identifier: string; // username (or email)
    password: string;
    rememberMe: boolean;
    mfaCode?: string;
    ipAddress: string;
    deviceLabel: string;
  }): { user: AuthUser; token: string } | { requiresMfa: true; message: string } | { error: string; status: number } {
    const idNorm = input.identifier.trim().toLowerCase();
    const acc = this.db.accounts.find((a) => a.username === idNorm || a.email === idNorm);

    if (!acc) {
      this.recordAudit({
        userId: 'anonymous',
        role: 'unknown',
        action: 'LOGIN_FAILED',
        entity: 'auth/login',
        ipAddress: input.ipAddress,
        detail: 'Unknown username/email attempt on unified login',
      });
      return { error: 'Invalid username or password.', status: 401 };
    }

    if (acc.frozen) {
      return { error: 'This account is temporarily frozen. Please contact administration.', status: 403 };
    }

    // Re-verify username convention matches stored profile role (prevents claim tampering/spoofing)
    const derived = resolveRoleFromUsername(acc.username);
    if (!derived.valid || derived.role !== acc.role) {
      this.recordAudit({
        userId: acc.id,
        role: acc.role,
        action: 'ROLE_CLAIM_MISMATCH_BLOCKED',
        entity: `users/${acc.username}`,
        ipAddress: input.ipAddress,
        detail: `Username ${acc.username} does not match bound role ${acc.role}`,
      });
      return { error: 'Account claim validation failed. Contact support.', status: 403 };
    }

    const isDemoAccount = acc.id.startsWith('usr-');
    const ipFailKey = `${input.ipAddress}:${acc.id}`;
    const failSource = isDemoAccount
      ? (this.ipUserFailures.get(ipFailKey) ?? { failedAttempts: 0, lastFailedAtMs: 0 })
      : { failedAttempts: acc.failedAttempts, lastFailedAtMs: acc.lastFailedAtMs };

    const lockout = checkBruteForceLockout(failSource.failedAttempts, failSource.lastFailedAtMs);
    if (lockout.locked) {
      return {
        error: `Account temporarily locked after repeated failures. Try again in ${Math.ceil(lockout.retryAfterSec / 60)} min.`,
        status: 429,
      };
    }

    let ok = verifyPassword(input.password, acc.passwordSalt, acc.passwordHash);
    if (!ok && isDemoAccount && input.password !== input.password.trim()) {
      ok = verifyPassword(input.password.trim(), acc.passwordSalt, acc.passwordHash);
    }
    if (!ok) {
      const nextAttempts = failSource.failedAttempts + 1;
      const now = Date.now();
      if (isDemoAccount) {
        this.ipUserFailures.set(ipFailKey, { failedAttempts: nextAttempts, lastFailedAtMs: now });
      } else {
        acc.failedAttempts = nextAttempts;
        acc.lastFailedAtMs = now;
        this.persist(this.db);
      }
      this.recordAudit({
        userId: acc.id,
        role: acc.role,
        action: 'LOGIN_FAILED',
        entity: `users/${acc.username}`,
        ipAddress: input.ipAddress,
        detail: `Bad password (attempt ${nextAttempts}/5)`,
      });
      return {
        error: `Invalid username or password. (${Math.max(0, 5 - nextAttempts)} attempts remaining before lockout)`,
        status: 401,
      };
    }

    // Founder MFA challenge inside the same unified login form
    const mfaTrimmed = input.mfaCode?.trim();
    if (acc.role === 'founder' && acc.mfaEnabled && !mfaTrimmed) {
      acc.mfaPendingCode = '246810';
      return {
        requiresMfa: true,
        message: 'Enter your 6-digit verification code to continue. (Demo code: 246810)',
      };
    }
    if (acc.role === 'founder' && acc.mfaEnabled && mfaTrimmed !== (acc.mfaPendingCode || '246810')) {
      return { error: 'Invalid 6-digit verification code.', status: 401 };
    }

    if (isDemoAccount) {
      this.ipUserFailures.delete(ipFailKey);
    }
    acc.failedAttempts = 0;
    acc.lastFailedAtMs = 0;
    acc.mfaPendingCode = undefined;
    this.persist(this.db);

    const token = this.issueSession(acc, input.ipAddress, input.deviceLabel, input.rememberMe);
    this.recordAudit({
      userId: acc.id,
      role: acc.role,
      action: 'LOGIN_SUCCESS',
      entity: `users/${acc.username}`,
      ipAddress: input.ipAddress,
      detail: `Signed in via unified auth (${input.deviceLabel}) → ${acc.role}`,
    });

    return { user: this.toPublicUser(acc, false), token };
  }

  requestEmailVerification(userId: string): { message: string; previewVerifyPath?: string } {
    const acc = this.db.accounts.find((a) => a.id === userId);
    if (!acc) return { message: 'Verification email queued.' };
    if (acc.emailVerified) return { message: 'Your email address is already verified.' };
    const verifyPath = this.issueEmailVerificationToken(acc);
    return {
      message: `A verification link has been sent to ${acc.email}.`,
      previewVerifyPath: process.env.NODE_ENV !== 'production' ? verifyPath : undefined,
    };
  }

  confirmEmailVerification(rawToken: string, ipAddress: string) {
    const tokenHash = hashToken(rawToken);
    const rec = this.verifyTokens.get(tokenHash);
    if (!rec || rec.expiresAtMs < Date.now()) {
      return { error: 'Verification link is invalid or expired.', status: 400 };
    }
    const acc = this.db.accounts.find((a) => a.id === rec.userId);
    if (!acc) return { error: 'Account not found.', status: 404 };
    acc.emailVerified = true;
    this.verifyTokens.delete(tokenHash);
    this.persist(this.db);
    this.recordAudit({
      userId: acc.id,
      role: acc.role,
      action: 'EMAIL_VERIFIED',
      entity: `users/${acc.username}`,
      ipAddress,
      detail: `Verified email address ${acc.email}`,
    });
    return { ok: true, message: 'Email address verified successfully.', user: this.toPublicUser(acc) };
  }

  requestPasswordResetUnified(identifier: string, ipAddress: string): { message: string; previewResetPath?: string } {
    const norm = identifier.trim().toLowerCase();
    const acc = this.db.accounts.find((a) => a.username === norm || a.email === norm);
    let previewResetPath: string | undefined;

    if (acc) {
      const rawToken = crypto.randomBytes(24).toString('hex');
      const tokenHash = hashToken(rawToken);
      this.resetTokens.set(tokenHash, {
        tokenHash,
        userId: acc.id,
        role: acc.role,
        expiresAtMs: Date.now() + 15 * 60 * 1000, // 15 min expiry
      });
      previewResetPath = `/reset-password?token=${rawToken}`;
      this.recordAudit({
        userId: acc.id,
        role: acc.role,
        action: 'PASSWORD_RESET_REQUESTED',
        entity: `users/${acc.username}`,
        ipAddress,
        detail: `Issued 15-min signed reset link for ${acc.email}`,
      });
    }

    return {
      // Strictly neutral message — never leaks whether account exists
      message: 'If a matching account exists, a password reset link expiring in 15 minutes has been sent.',
      previewResetPath: process.env.NODE_ENV !== 'production' ? previewResetPath : undefined,
    };
  }

  confirmPasswordReset(token: string, newPassword: string, ipAddress: string) {
    const pwCheck = validateStrongPassword(newPassword);
    if (!pwCheck.valid) {
      return { error: `Strong password required: ${pwCheck.errors.join(', ')}`, status: 400 };
    }
    const tokenHash = hashToken(token);
    const rec = this.resetTokens.get(tokenHash);
    if (!rec || rec.expiresAtMs < Date.now()) {
      return { error: 'Reset link is invalid or has expired (15-minute window).', status: 400 };
    }
    const acc = this.db.accounts.find((a) => a.id === rec.userId);
    if (!acc) return { error: 'Account not found.', status: 404 };

    const { salt, hash } = hashPassword(newPassword);
    acc.passwordSalt = salt;
    acc.passwordHash = hash;
    acc.failedAttempts = 0;
    this.resetTokens.delete(tokenHash);
    this.revokeAllSessionsForUser(acc.id);
    this.persist(this.db);

    this.recordAudit({
      userId: acc.id,
      role: acc.role,
      action: 'PASSWORD_RESET_COMPLETED',
      entity: `users/${acc.username}`,
      ipAddress,
      detail: 'Password updated and all prior active sessions revoked.',
    });

    return { ok: true, message: 'Password updated successfully. All previous sessions were revoked.' };
  }

  private signSessionPayload(payload: SignedTokenPayload): string {
    const payloadB64 = Buffer.from(JSON.stringify(payload), 'utf8').toString('base64url');
    const sig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
    return `gl_v1_${payloadB64}.${sig}`;
  }

  private verifySignedToken(raw: string): SignedTokenPayload | null {
    if (!raw.startsWith('gl_v1_')) return null;
    const body = raw.slice('gl_v1_'.length);
    const dotIdx = body.indexOf('.');
    if (dotIdx <= 0) return null;
    const payloadB64 = body.slice(0, dotIdx);
    const sig = body.slice(dotIdx + 1);
    if (!payloadB64 || !sig) return null;

    const expectedSig = crypto.createHmac('sha256', SESSION_SECRET).update(payloadB64).digest('base64url');
    const sigBuf = Buffer.from(sig, 'utf8');
    const expBuf = Buffer.from(expectedSig, 'utf8');
    if (sigBuf.length !== expBuf.length || !crypto.timingSafeEqual(sigBuf, expBuf)) {
      return null;
    }

    try {
      const decoded = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8')) as SignedTokenPayload;
      if (!decoded || !decoded.sid || !decoded.uid || !decoded.role || !decoded.iat) return null;
      return decoded;
    } catch {
      return null;
    }
  }

  private markSessionRevoked(sessionId: string) {
    if (!this.db.revokedSessionIds) this.db.revokedSessionIds = [];
    if (!this.db.revokedSessionIds.includes(sessionId)) {
      this.db.revokedSessionIds.unshift(sessionId);
      if (this.db.revokedSessionIds.length > 500) {
        this.db.revokedSessionIds = this.db.revokedSessionIds.slice(0, 500);
      }
      this.persist(this.db);
    }
  }

  private isSessionRevoked(sessionId: string): boolean {
    return Boolean(this.db.revokedSessionIds?.includes(sessionId));
  }

  private issueSession(acc: StoredAccount, ipAddress: string, deviceLabel: string, rememberMe: boolean): string {
    const now = Date.now();
    const sessionId = `sess-${crypto.randomBytes(6).toString('hex')}`;
    const raw = this.signSessionPayload({
      sid: sessionId,
      uid: acc.id,
      role: acc.role,
      rememberMe,
      iat: now,
      deviceLabel: deviceLabel.slice(0, 48),
      ipAddress: ipAddress.slice(0, 45),
    });
    const tokenHash = hashToken(raw);
    this.sessions.set(tokenHash, {
      tokenHash,
      sessionId,
      userId: acc.id,
      role: acc.role,
      deviceLabel,
      ipAddress,
      rememberMe,
      createdAtMs: now,
      lastActivityMs: now,
    });
    return raw;
  }

  verifySession(bearerHeader?: string): { user: AuthUser; session: SessionRecord } | null {
    if (!bearerHeader || !bearerHeader.startsWith('Bearer ')) return null;
    const raw = bearerHeader.slice(7).trim();
    if (!raw) return null;
    const tokenHash = hashToken(raw);
    let sess = this.sessions.get(tokenHash);

    const signed = this.verifySignedToken(raw);
    if (!sess && signed) {
      if (this.isSessionRevoked(signed.sid)) return null;
      if (checkSessionExpired(signed.role, signed.iat)) return null;
      sess = {
        tokenHash,
        sessionId: signed.sid,
        userId: signed.uid,
        role: signed.role,
        deviceLabel: signed.deviceLabel || 'Web Client',
        ipAddress: signed.ipAddress || 'unknown',
        rememberMe: signed.rememberMe,
        createdAtMs: signed.iat,
        lastActivityMs: Date.now(),
      };
      this.sessions.set(tokenHash, sess);
    }

    if (!sess) return null;

    if (this.isSessionRevoked(sess.sessionId)) {
      this.sessions.delete(tokenHash);
      return null;
    }

    if (checkSessionExpired(sess.role, sess.lastActivityMs)) {
      this.sessions.delete(tokenHash);
      return null;
    }

    const acc = this.db.accounts.find((a) => a.id === sess.userId);
    if (!acc || acc.frozen) {
      this.sessions.delete(tokenHash);
      return null;
    }

    if (acc.tokensValidAfterMs && sess.createdAtMs < acc.tokensValidAfterMs) {
      this.sessions.delete(tokenHash);
      return null;
    }

    sess.lastActivityMs = Date.now();
    return { user: this.toPublicUser(acc), session: sess };
  }

  logout(bearerHeader?: string) {
    if (!bearerHeader || !bearerHeader.startsWith('Bearer ')) return;
    const raw = bearerHeader.slice(7).trim();
    const tokenHash = hashToken(raw);
    const existing = this.sessions.get(tokenHash);
    if (existing) this.markSessionRevoked(existing.sessionId);
    else {
      const signed = this.verifySignedToken(raw);
      if (signed) this.markSessionRevoked(signed.sid);
    }
    this.sessions.delete(tokenHash);
  }

  revokeAllSessionsForUser(userId: string) {
    const acc = this.db.accounts.find((a) => a.id === userId);
    if (acc) {
      acc.tokensValidAfterMs = Date.now();
      this.persist(this.db);
    }
    for (const [k, s] of this.sessions.entries()) {
      if (s.userId === userId) this.sessions.delete(k);
    }
  }

  revokeSessionById(sessionId: string, actor: AuthUser, ipAddress: string) {
    this.markSessionRevoked(sessionId);
    for (const [k, s] of this.sessions.entries()) {
      if (s.sessionId === sessionId) {
        this.sessions.delete(k);
        this.recordAudit({
          userId: actor.id,
          role: actor.role,
          action: 'SESSION_REVOKED',
          entity: `sessions/${sessionId}`,
          ipAddress,
          detail: `Revoked active session for user ${s.userId}`,
        });
        return true;
      }
    }
    return false;
  }

  freezeAccount(userId: string, frozen: boolean, actor: AuthUser, ipAddress: string) {
    const acc = this.db.accounts.find((a) => a.id === userId);
    if (!acc) return false;
    acc.frozen = frozen;
    if (frozen) this.revokeAllSessionsForUser(userId);
    this.persist(this.db);
    this.recordAudit({
      userId: actor.id,
      role: actor.role,
      action: frozen ? 'ACCOUNT_FROZEN' : 'ACCOUNT_UNFROZEN',
      entity: `accounts/${userId}`,
      ipAddress,
      detail: `${frozen ? 'Froze' : 'Restored'} account ${acc.username}`,
    });
    return true;
  }

  updateOnboarding(userId: string, completed: boolean, skipped: boolean) {
    const acc = this.db.accounts.find((a) => a.id === userId);
    if (!acc) return null;
    acc.onboardingCompleted = completed;
    acc.onboardingSkipped = skipped;
    this.persist(this.db);
    return this.toPublicUser(acc);
  }

  listAccountsSafe() {
    return this.db.accounts.map((a) => ({
      id: a.id,
      username: a.username,
      fullName: a.fullName,
      email: a.email,
      role: a.role,
      branchId: a.branchId,
      frozen: a.frozen,
      emailVerified: a.emailVerified,
    }));
  }
}

export const authEngine = new AuthEngine();
