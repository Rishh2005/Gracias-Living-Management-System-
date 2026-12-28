import 'dotenv/config';
import express, { type Request, type Response, type NextFunction } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { z } from 'zod';
import { store } from './server/store.ts';
import { authEngine } from './server/auth.ts';
import {
  analyzeDiseasePatternGroq,
  answerVoiceAssistantGroq,
  draftFamilyDigestGroq,
  extractVoiceLogGroq,
  isGroqConfigured,
  transcribeAudioGroqWhisper,
} from './server/groq.ts';
import { runHybridSearch } from './server/search.ts';
import { automationDispatcher } from './server/automations.ts';
import {
  analyzeDiseasePatternWithGemini,
  answerVoiceAssistantWithGemini,
  generateEmpatheticFamilyDigest,
  isGeminiConfigured,
  parseReceiptWithGemini,
  parseVoiceNoteToStructuredJson,
  runInboundVoiceAgentTurn,
  transcribeAudioWithGemini,
} from './server/ai.ts';
import {
  computePettyCashLedger,
  evaluateVitalsAnomaly,
  recommendCarePackageFromAssessment,
} from './src/lib/domainRules.ts';
import { redactErrorForClient } from './src/lib/securityRules.ts';
import type { AuthUser, PortalRole } from './src/lib/portalTypes.ts';

const PORT = Number(process.env.PORT) || 3000;

interface AuthedRequest extends Request {
  authUser?: AuthUser;
}

function clientIp(req: Request): string {
  const fwd = req.headers['x-forwarded-for'];
  if (typeof fwd === 'string') return fwd.split(',')[0].trim();
  return req.socket.remoteAddress || 'unknown';
}

function requireAuth(roles?: PortalRole[]) {
  return (req: AuthedRequest, res: Response, next: NextFunction) => {
    const result = authEngine.verifySession(req.headers.authorization);
    if (!result) {
      return res.status(401).json({ error: 'Authentication required or session expired.' });
    }
    if (roles && !roles.includes(result.user.role)) {
      authEngine.recordAudit({
        userId: result.user.id,
        role: result.user.role,
        action: 'RBAC_FORBIDDEN',
        entity: req.path,
        ipAddress: clientIp(req),
        detail: `Blocked ${result.user.role} from accessing restricted endpoint ${req.path}`,
      });
      return res.status(403).json({ error: `Access denied for ${result.user.role} role.` });
    }
    req.authUser = result.user;
    next();
  };
}

function rateLimit(max: number, windowMs: number, bucketPrefix: string) {
  return (req: Request, res: Response, next: NextFunction) => {
    const key = `${bucketPrefix}:${clientIp(req)}`;
    if (!authEngine.checkRateLimit(key, max, windowMs)) {
      return res.status(429).json({ error: 'Too many requests. Please wait a moment and retry.' });
    }
    next();
  };
}

async function startServer() {
  const app = express();
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '15mb' }));

  // CORS whitelisting (permits same-host Cloud Run/proxy origin + explicit CORS_ALLOWED_ORIGINS)
  const allowedOrigins = (process.env.CORS_ALLOWED_ORIGINS || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  app.use((req, res, next) => {
    const origin = req.headers.origin;
    const host = req.headers.host;
    const isSameHost = Boolean(
      origin && host && (origin === `https://${host}` || origin === `http://${host}`)
    );
    if (origin && (isSameHost || allowedOrigins.includes(origin))) {
      res.setHeader('Access-Control-Allow-Origin', origin);
      res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
      res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PATCH, DELETE, OPTIONS');
    }
    if (req.method === 'OPTIONS') return res.sendStatus(204);
    next();
  });

  // Integration readiness (never leaks secrets)
  app.get('/api/integrations/status', (_req, res) => {
    res.json({
      supabase: Boolean(process.env.SUPABASE_URL && process.env.SUPABASE_ANON_KEY),
      elasticsearch: Boolean(process.env.ELASTICSEARCH_URL && process.env.ELASTICSEARCH_API_KEY),
      groq: isGroqConfigured(),
      gemini: isGeminiConfigured(),
      resendEmail: Boolean(process.env.RESEND_API_KEY),
      whatsapp: Boolean(process.env.WHATSAPP_API_URL && process.env.WHATSAPP_API_TOKEN),
    });
  });

  // --- Unified Auth APIs (Create Account uses Gmail and auto-assigns family.<home>.* username) ---
  app.post('/api/auth/signup', rateLimit(20, 60_000, 'signup'), (req, res) => {
    const bodySchema = z.object({
      fullName: z.string().trim().min(2).max(120),
      email: z.string().trim().email(),
      password: z.string().min(8),
      phone: z.string().trim().optional(),
      branchId: z.enum(['blossom', 'zinnia', 'jasmine']).default('blossom'),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) {
      return res.status(400).json({ error: 'Please enter your full name, valid Gmail address, home, and strong password.' });
    }

    const result = authEngine.signupUnified({
      fullName: parsed.data.fullName,
      email: parsed.data.email,
      password: parsed.data.password,
      phone: parsed.data.phone,
      branchId: parsed.data.branchId,
      ipAddress: clientIp(req),
      deviceLabel: String(req.headers['user-agent'] || 'Web Client').slice(0, 60),
    });

    if ('error' in result) return res.status(result.status).json({ error: result.error });
    res.status(201).json(result);
  });

  app.post('/api/auth/login', rateLimit(30, 60_000, 'login'), (req, res) => {
    const bodySchema = z.object({
      identifier: z.string().min(3),
      password: z.string().min(1),
      rememberMe: z.boolean().default(false),
      mfaCode: z.string().optional(),
    });
    const parsed = bodySchema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter your username and password.' });

    const result = authEngine.loginUnified({
      identifier: parsed.data.identifier,
      password: parsed.data.password,
      rememberMe: parsed.data.rememberMe,
      mfaCode: parsed.data.mfaCode,
      ipAddress: clientIp(req),
      deviceLabel: String(req.headers['user-agent'] || 'Web Client').slice(0, 60),
    });

    if ('requiresMfa' in result) return res.status(202).json(result);
    if ('error' in result) return res.status(result.status).json({ error: result.error });
    res.json(result);
  });

  app.post('/api/auth/forgot-password', rateLimit(10, 60_000, 'forgot'), (req, res) => {
    const parsed = z.object({ identifier: z.string().min(3) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter your username or email address.' });
    res.json(authEngine.requestPasswordResetUnified(parsed.data.identifier, clientIp(req)));
  });

  app.post('/api/auth/reset-password', rateLimit(10, 60_000, 'reset'), (req, res) => {
    const parsed = z.object({ token: z.string().min(8), newPassword: z.string().min(8) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Valid reset token and strong password required.' });
    const result = authEngine.confirmPasswordReset(parsed.data.token, parsed.data.newPassword, clientIp(req));
    if ('error' in result) return res.status(result.status ?? 400).json({ error: result.error });
    res.json(result);
  });

  app.post('/api/auth/resend-verification', requireAuth(), (req: AuthedRequest, res) => {
    res.json(authEngine.requestEmailVerification(req.authUser!.id));
  });

  app.post('/api/auth/verify-email', rateLimit(20, 60_000, 'verify-email'), (req, res) => {
    const parsed = z.object({ token: z.string().min(8) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid verification token.' });
    const result = authEngine.confirmEmailVerification(parsed.data.token, clientIp(req));
    if ('error' in result) return res.status(result.status ?? 400).json({ error: result.error });
    res.json(result);
  });

  app.post('/api/auth/logout', (req, res) => {
    authEngine.logout(req.headers.authorization);
    res.json({ ok: true });
  });

  app.post('/api/auth/logout-all', requireAuth(), (req: AuthedRequest, res) => {
    if (req.authUser) {
      authEngine.revokeAllSessionsForUser(req.authUser.id);
      authEngine.recordAudit({
        userId: req.authUser.id,
        role: req.authUser.role,
        action: 'LOGOUT_ALL_DEVICES',
        entity: 'sessions',
        ipAddress: clientIp(req),
        detail: 'User revoked all active sessions across devices.',
      });
    }
    res.json({ ok: true });
  });

  app.get('/api/auth/me', requireAuth(), (req: AuthedRequest, res) => {
    res.json({ user: req.authUser });
  });

  app.post('/api/onboarding', requireAuth(), (req: AuthedRequest, res) => {
    const parsed = z.object({ completed: z.boolean(), skipped: z.boolean().default(false) }).safeParse(req.body);
    if (!parsed.success || !req.authUser) return res.status(400).json({ error: 'Invalid onboarding update.' });
    const user = authEngine.updateOnboarding(req.authUser.id, parsed.data.completed, parsed.data.skipped);
    res.json({ user });
  });

  // --- Founder-Only Security, Sessions & Audit Monitor ---
  app.get('/api/founder/security', requireAuth(['founder']), (_req, res) => {
    res.json({
      sessions: authEngine.getActiveSessions(),
      accounts: authEngine.listAccountsSafe(),
      auditLogs: authEngine.getAuditLogs(),
      notificationLogs: automationDispatcher.getLogs(),
    });
  });

  app.post('/api/founder/sessions/:sessionId/revoke', requireAuth(['founder']), (req: AuthedRequest, res) => {
    const ok = authEngine.revokeSessionById(req.params.sessionId, req.authUser!, clientIp(req));
    res.json({ ok });
  });

  app.post('/api/founder/accounts/:userId/freeze', requireAuth(['founder']), (req: AuthedRequest, res) => {
    const parsed = z.object({ frozen: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid freeze flag.' });
    const ok = authEngine.freezeAccount(req.params.userId, parsed.data.frozen, req.authUser!, clientIp(req));
    res.json({ ok });
  });

  app.get('/api/founder/audit-export', requireAuth(['founder']), (req: AuthedRequest, res) => {
    authEngine.recordAudit({
      userId: req.authUser!.id,
      role: req.authUser!.role,
      action: 'EXPORT_AUDIT_LOGS',
      entity: 'audit_logs',
      ipAddress: clientIp(req),
      detail: 'Exported 1-year immutable audit log CSV.',
    });
    const rows = [
      'timestamp,user_id,role,action,entity,ip_address,detail',
      ...authEngine.getAuditLogs().map((l) =>
        [l.timestamp, l.userId, l.role, l.action, l.entity, l.ipAddress, `"${l.detail.replace(/"/g, '""')}"`].join(',')
      ),
    ];
    res.setHeader('Content-Type', 'text/csv; charset=utf-8');
    res.setHeader('Content-Disposition', 'attachment; filename="gracias_audit_logs.csv"');
    res.send(rows.join('\n'));
  });

  // --- Hybrid Elasticsearch VectorDB + BM25 RRF Search ---
  app.get('/api/search', requireAuth(['founder', 'nurse']), async (req: AuthedRequest, res) => {
    try {
      const q = String(req.query.q || '');
      const docType = String(req.query.docType || 'all');
      const requestedBranch = String(req.query.branchId || 'all');
      const branchId = req.authUser?.role === 'nurse' ? req.authUser.branchId || 'blossom' : requestedBranch;
      const result = await runHybridSearch({
        query: q,
        state: store.getState(),
        branchId,
        docType,
      });
      res.json(result);
    } catch (err) {
      res.status(500).json({ error: redactErrorForClient(err) });
    }
  });

  // --- AI & Voice Routes (Fast low-token Gemini 3.5 Flash-Lite primary + Groq Llama 3.1/3.3 failover) ---
  const preferGroq = process.env.AI_PROVIDER === 'groq';

  async function withAiFailover<T>(groqTask: () => Promise<T>, geminiTask: () => Promise<T>): Promise<T> {
    const canGroq = isGroqConfigured();
    const canGemini = isGeminiConfigured();
    if (preferGroq && canGroq) {
      try {
        return await groqTask();
      } catch (err) {
        if (canGemini) return await geminiTask();
        throw err;
      }
    }
    if (canGemini) {
      try {
        return await geminiTask();
      } catch (err) {
        if (canGroq) return await groqTask();
        throw err;
      }
    }
    return await groqTask();
  }

  app.post('/api/groq/disease-pattern', requireAuth(['founder', 'nurse']), rateLimit(20, 60_000, 'groq'), async (req: AuthedRequest, res) => {
    const parsed = z.object({ residentId: z.string() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide residentId.' });
    const st = store.getState();
    const resident = st.residents.find((r) => r.id === parsed.data.residentId);
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    const history = st.vitals.filter((v) => v.residentId === resident.id);
    try {
      const analysis = await withAiFailover(
        () => analyzeDiseasePatternGroq(resident, history),
        () => analyzeDiseasePatternWithGemini(resident, history)
      );
      res.json(analysis);
    } catch (err) {
      const status = (err as Error & { status?: number }).status || 502;
      res.status(status).json({ error: status === 503 ? (err as Error).message : redactErrorForClient(err) });
    }
  });

  app.post('/api/groq/transcribe', requireAuth(['nurse', 'family', 'resident', 'founder']), rateLimit(20, 60_000, 'whisper'), async (req, res) => {
    const parsed = z.object({
      audioBase64: z.string().min(10),
      mimeType: z.string().default('audio/webm'),
      language: z.enum(['en', 'hi']).default('hi'),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Audio clip required.' });
    try {
      const transcript = await withAiFailover(
        () => transcribeAudioGroqWhisper(parsed.data.audioBase64, parsed.data.mimeType, parsed.data.language),
        () => transcribeAudioWithGemini(parsed.data.audioBase64, parsed.data.mimeType, parsed.data.language)
      );
      res.json({ transcript });
    } catch (err) {
      const status = (err as Error & { status?: number }).status || 502;
      res.status(status).json({ error: status === 503 ? (err as Error).message : redactErrorForClient(err) });
    }
  });

  app.post('/api/groq/voice-log', requireAuth(['nurse', 'founder']), rateLimit(30, 60_000, 'groq-log'), async (req, res) => {
    const parsed = z.object({ transcript: z.string().trim().min(3) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide voice transcript.' });
    try {
      const residents = store.getState().residents;
      const extracted = await withAiFailover(
        () => extractVoiceLogGroq(parsed.data.transcript, residents),
        () => parseVoiceNoteToStructuredJson(parsed.data.transcript, residents)
      );
      res.json(extracted);
    } catch (err) {
      const status = (err as Error & { status?: number }).status || 502;
      res.status(status).json({ error: status === 503 ? (err as Error).message : redactErrorForClient(err) });
    }
  });

  app.post('/api/groq/assistant', requireAuth(['family', 'resident', 'nurse', 'founder']), rateLimit(30, 60_000, 'groq-qa'), async (req: AuthedRequest, res) => {
    const parsed = z.object({
      question: z.string().trim().min(2),
      lang: z.enum(['en', 'hi']).default('en'),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Please ask a question.' });
    const st = store.getState();
    const resMehta = st.residents.find((r) => r.id === (req.authUser?.linkedResidentId || 'res-mehta')) || st.residents[0];
    const latestVital = st.vitals.filter((v) => v.residentId === resMehta.id && !v.heldForClinician).slice(-1)[0];
    const context = `${resMehta.preferredName}, ${resMehta.branchId} Rm ${resMehta.roomNumber}; tea: ${resMehta.lifeStory.favoriteTea} (${resMehta.lifeStory.teaTime}); music: ${resMehta.lifeStory.calmingMusic}; vitals: ${latestVital ? `BP ${latestVital.systolic}/${latestVital.diastolic}, SpO2 ${latestVital.spo2}%` : 'steady'}; rates: Twin ₹69k, Single ₹95.5k, Double ₹135.9k, Rehab/Palliative ₹135.9k-158.5k (GST incl, ₹0 admission fee).`;
    try {
      const out = await withAiFailover(
        () =>
          answerVoiceAssistantGroq({
            question: parsed.data.question,
            role: req.authUser?.role || 'family',
            lang: parsed.data.lang,
            context,
          }),
        () =>
          answerVoiceAssistantWithGemini({
            question: parsed.data.question,
            role: req.authUser?.role || 'family',
            lang: parsed.data.lang,
            context,
          })
      );
      res.json(out);
    } catch (err) {
      const status = (err as Error & { status?: number }).status || 502;
      res.status(status).json({ error: status === 503 ? (err as Error).message : redactErrorForClient(err) });
    }
  });

  app.post('/api/groq/digest-draft', requireAuth(['founder', 'nurse']), rateLimit(20, 60_000, 'groq-digest'), async (req, res) => {
    const parsed = z.object({ residentId: z.string().trim().min(1), rawNotes: z.string().trim().min(3) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Provide residentId and notes.' });
    const st = store.getState();
    const resident = st.residents.find((r) => r.id === parsed.data.residentId);
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    const latest = st.vitals.filter((v) => v.residentId === resident.id).slice(-1)[0];
    const held = Boolean(latest?.heldForClinician);
    try {
      const text = await withAiFailover(
        () => draftFamilyDigestGroq({ resident, rawNotes: parsed.data.rawNotes, heldForClinician: held }),
        async () => {
          const out = await generateEmpatheticFamilyDigest({
            resident,
            rawNotes: parsed.data.rawNotes,
            latestVitalsSummary: latest ? `BP ${latest.systolic}/${latest.diastolic}, SpO2 ${latest.spo2}%` : 'Steady',
            heldForClinician: held,
          });
          return out.digestText;
        }
      );
      res.json({ text, heldForClinician: held });
    } catch (err) {
      const status = (err as Error & { status?: number }).status || 502;
      res.status(status).json({ error: status === 503 ? (err as Error).message : redactErrorForClient(err) });
    }
  });

  // --- Automation Rules & Triggers (Email + WhatsApp + Retry Logs + Safety Gate) ---
  app.get('/api/automations/rules', requireAuth(['founder']), (_req, res) => {
    res.json({
      rules: automationDispatcher.getRules(),
      logs: automationDispatcher.getLogs(),
      automationRuns: store.getState().automationRuns,
    });
  });

  app.post('/api/automations/rules/:id/toggle', requireAuth(['founder']), (req, res) => {
    const updated = automationDispatcher.toggleRule(req.params.id);
    if (!updated) return res.status(404).json({ error: 'Automation rule not found.' });
    res.json({ rule: updated, rules: automationDispatcher.getRules() });
  });

  app.post('/api/automations/daily-digest', requireAuth(['founder']), async (req, res) => {
    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
    const idempotencyKey = typeof req.headers['idempotency-key'] === 'string' ? req.headers['idempotency-key'] : undefined;
    const logs = await automationDispatcher.runDailyDigestBatch(store.getState(), appUrl, idempotencyKey);
    const heldCount = logs.filter((l) => l.status === 'held_safety_gate').length;
    const nextState = store.mutate((s) => {
      s.automationRuns.unshift({
        id: `ar-${Date.now()}`,
        workflowName: 'Daily Family Digest Batch (AI + Safety Gate)',
        trigger: 'founder.manual_or_19_00_ist',
        status: heldCount > 0 ? 'Awaiting Approval' : 'Completed',
        timestamp: new Date().toISOString(),
        summary: `Dispatched ${logs.length - heldCount} empathetic digest(s); held ${heldCount} abnormal vital reading(s) for clinician review.`,
        retries: 0,
      });
    }, 'automation.updated');
    res.json({ logs, rules: automationDispatcher.getRules(), state: nextState });
  });

  app.post('/api/automations/low-petty-cash', requireAuth(['founder']), async (_req, res) => {
    const logs = await automationDispatcher.runLowPettyCashAlerts(store.getState());
    const nextState = store.mutate((s) => {
      s.automationRuns.unshift({
        id: `ar-${Date.now()}`,
        workflowName: 'Petty Cash Balance Sweep (< ₹5,000)',
        trigger: 'founder.petty_cash_threshold_check',
        status: 'Completed',
        timestamp: new Date().toISOString(),
        summary:
          logs.length > 0
            ? `Sent ${logs.length} low-balance top-up alert(s) with UPI link.`
            : 'All resident ₹25,000 petty cash ledgers remain above ₹5,000.',
        retries: 0,
      });
    }, 'automation.updated');
    res.json({ logs, rules: automationDispatcher.getRules(), state: nextState });
  });

  app.post('/api/automations/equipment-sla', requireAuth(['founder']), async (req, res) => {
    const residentName = String(req.body?.residentName || 'Sudha Agarwal');
    const branchName = String(req.body?.branchName || 'Jasmine (DLF Phase 2)');
    const logs = await automationDispatcher.runEquipmentSlaFanout(residentName, branchName);
    const nextState = store.mutate((s) => {
      s.automationRuns.unshift({
        id: `ar-${Date.now()}`,
        workflowName: '4-Hr Hospital Discharge Equipment Fan-Out',
        trigger: 'admission.same_day_discharge',
        status: 'Completed',
        timestamp: new Date().toISOString(),
        branchId: 'jasmine',
        summary: `Alerted Branch Manager, Housekeeping, Clinical Lead, and Equipment Vendor for ${residentName}.`,
        retries: 0,
      });
    }, 'automation.updated');
    res.json({ logs, rules: automationDispatcher.getRules(), state: nextState });
  });

  app.post('/api/automations/doctor-weekly', requireAuth(['founder']), async (req, res) => {
    const st = store.getState();
    const resId = String(req.body?.residentId || st.residents[0]?.id || 'res-mehta');
    const resident = st.residents.find((r) => r.id === resId) || st.residents[0];
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    const appUrl = process.env.APP_URL || `http://localhost:${PORT}`;
    const { token, expiresAt } = store.createDoctorLink(resident.id, 'Weekly Automation', 72);
    const shareUrl = `${appUrl}/?doctorToken=${token}`;
    const entry = await automationDispatcher.runWeeklyDoctorSummary(
      resident,
      st.vitals.filter((v) => v.residentId === resident.id),
      st.marItems.filter((m) => m.residentId === resident.id),
      shareUrl,
      expiresAt
    );
    const nextState = store.mutate((s) => {
      s.automationRuns.unshift({
        id: `ar-${Date.now()}`,
        workflowName: 'Weekly Treating Doctor Magic-Link Summary',
        trigger: 'cron.sunday_09_00_ist',
        status: 'Completed',
        timestamp: new Date().toISOString(),
        branchId: resident.branchId,
        summary: `Minted 72h link and emailed 14-day summary for ${resident.preferredName} to ${resident.treatingDoctor.name}.`,
        retries: 0,
      });
    }, 'automation.updated');
    res.json({ logs: [entry], shareUrl, rules: automationDispatcher.getRules(), state: nextState });
  });

  // --- Real-Time SSE stream ---
  app.get('/api/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();
    res.write(`data: ${JSON.stringify({ type: 'connected', timestamp: new Date().toISOString() })}\n\n`);
    const unsubscribe = store.subscribe((event) => {
      res.write(`data: ${JSON.stringify(event)}\n\n`);
    });
    const keepAlive = setInterval(() => res.write(': heartbeat\n\n'), 25000);
    req.on('close', () => {
      clearInterval(keepAlive);
      unsubscribe();
    });
  });

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, service: 'Gracias Living OS', time: new Date().toISOString() });
  });

  // Shared application state (role-scoped filtering applied server-side when auth header present)
  app.get('/api/state', (req, res) => {
    const state = store.getState();
    const session = authEngine.verifySession(req.headers.authorization);
    if (session?.user.role === 'nurse' && session.user.branchId && session.user.branchId !== 'all') {
      const b = session.user.branchId;
      return res.json({
        ...state,
        residents: state.residents.filter((r) => r.branchId === b),
        beds: state.beds.filter((x) => x.branchId === b),
      });
    }
    if ((session?.user.role === 'family' || session?.user.role === 'resident') && session.user.linkedResidentId) {
      const rid = session.user.linkedResidentId;
      return res.json({
        ...state,
        residents: state.residents.filter((r) => r.id === rid),
        expenses: state.expenses.filter((e) => e.residentId === rid),
        vitals: state.vitals.filter((v) => v.residentId === rid && !v.heldForClinician),
      });
    }
    res.json(state);
  });

  // --- Existing operational endpoints ---
  app.patch('/api/rate-cards/:id', (req, res) => {
    const schema = z.object({
      monthlyRateInr: z.number().nonnegative().nullable().optional(),
      securityDepositInr: z.number().nonnegative().optional(),
      pettyCashDepositInr: z.number().nonnegative().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid rate card update.' });
    const next = store.mutate((s) => {
      const card = s.rateCards.find((r) => r.id === req.params.id);
      if (!card) return;
      if (parsed.data.monthlyRateInr !== undefined) card.monthlyRateInr = parsed.data.monthlyRateInr;
      if (parsed.data.securityDepositInr !== undefined) card.securityDepositInr = parsed.data.securityDepositInr;
      if (parsed.data.pettyCashDepositInr !== undefined) card.pettyCashDepositInr = parsed.data.pettyCashDepositInr;
      card.updatedAt = new Date().toISOString();
    }, 'rate_card.updated');
    res.json(next);
  });

  app.post('/api/leads', async (req, res) => {
    const schema = z.object({
      familyName: z.string().min(2),
      elderName: z.string().min(2),
      careNeed: z.string().min(2),
      careNeedCode: z.string().optional(),
      occupancy: z.enum(['twin', 'single', 'double']).optional(),
      stayLength: z.enum(['long', 'short']).optional(),
      preferredBranch: z.enum(['blossom', 'zinnia', 'jasmine']),
      urgency: z.enum(['Immediate Hospital Discharge', 'Long-Term Dementia', 'NRI Planning', 'Short-Term Respite']),
      isNri: z.boolean().default(false),
      tourSlot: z.string().optional(),
      tourType: z.enum(['In-Person', 'Live Video Tour']).optional(),
      notes: z.string().default(''),
      source: z.enum(['7-Step Assessment', 'WhatsApp', 'Voice AI', 'Justdial', 'Hospital Referral']).default('7-Step Assessment'),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid lead payload.' });
    const d = parsed.data;
    const recCard = recommendCarePackageFromAssessment({
      careNeed: d.careNeedCode || 'dementia_intermediate',
      occupancy: d.occupancy || 'single',
      stayLength: d.stayLength || 'long',
      rateCards: store.getState().rateCards,
    });
    const leadId = `lead-${Date.now()}`;
    let next = store.mutate((s) => {
      s.leads.unshift({
        id: leadId,
        familyName: d.familyName,
        elderName: d.elderName,
        careNeed: d.careNeed,
        preferredBranch: d.preferredBranch,
        recommendedRateCardId: recCard?.id ?? 'rc-single',
        urgency: d.urgency,
        stage: d.tourSlot ? 'Tour Scheduled' : 'New Enquiry',
        isNri: d.isNri,
        source: d.source,
        tourSlot: d.tourSlot,
        tourType: d.tourType,
        createdAt: new Date().toISOString(),
        notes: d.notes,
      });

      // Event-driven automation: Immediate Hospital Discharge auto-creates a 4-hr Equipment SLA record
      if (d.urgency === 'Immediate Hospital Discharge') {
        s.equipmentRequests.unshift({
          id: `eq-${Date.now()}`,
          residentOrLeadName: d.elderName,
          branchId: d.preferredBranch,
          roomNumber: d.preferredBranch === 'blossom' ? '301' : d.preferredBranch === 'zinnia' ? '202' : '201',
          items: ['5L Oxygen Concentrator', 'Motorized Hospital Bed', 'Air Mattress'],
          vendor: 'LifeCare MedEquip Gurugram',
          requestedAt: new Date().toISOString(),
          slaMinutes: 240,
          status: 'Ordered',
          checklistCompleted: {
            dischargeSummary: false,
            idVerification: false,
            eSignAgreement: false,
            depositConfirmed: false,
            lifeStoryCollected: false,
          },
        });
      }
    }, 'leads.updated');

    if (d.urgency === 'Immediate Hospital Discharge' && automationDispatcher.isRuleEnabled('rule-equipment-sla')) {
      const branchLabel =
        d.preferredBranch === 'blossom'
          ? 'Blossom (Sec 43)'
          : d.preferredBranch === 'zinnia'
            ? 'Zinnia (DLF Phase 3)'
            : 'Jasmine (DLF Phase 2)';
      await automationDispatcher.runEquipmentSlaFanout(d.elderName, branchLabel);
      next = store.mutate((s) => {
        s.automationRuns.unshift({
          id: `ar-${Date.now()}`,
          workflowName: 'Auto 4-Hr Equipment SLA Fan-Out',
          trigger: `lead.hospital_discharge (${d.elderName})`,
          status: 'Completed',
          timestamp: new Date().toISOString(),
          branchId: d.preferredBranch,
          summary: `Auto-dispatched 4-party Equipment SLA alert for immediate hospital discharge (${d.elderName}).`,
          retries: 0,
        });
      }, 'automation.updated');
    }

    res.status(201).json({ leadId, state: next });
  });

  app.patch('/api/leads/:id/stage', (req, res) => {
    const parsed = z.object({
      stage: z.enum(['New Enquiry', 'Tour Scheduled', 'Assessment', 'Deposit Confirmed', 'Same-Day Admitted']),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid stage.' });
    const next = store.mutate((s) => {
      const lead = s.leads.find((l) => l.id === req.params.id);
      if (lead) lead.stage = parsed.data.stage;
    }, 'leads.updated');
    res.json(next);
  });

  app.patch('/api/beds/:id/status', (req, res) => {
    const parsed = z.object({
      status: z.enum(['Occupied', 'Reserved', 'Turnover', 'Maintenance', 'Short-Stay', 'Available']),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid bed status.' });
    const next = store.mutate((s) => {
      const bed = s.beds.find((b) => b.id === req.params.id);
      if (bed) bed.status = parsed.data.status;
    }, 'beds.updated');
    res.json(next);
  });

  app.patch('/api/equipment/:id', (req, res) => {
    const parsed = z.object({
      status: z.enum(['Ordered', 'Dispatched', 'Installed', 'Breached']).optional(),
      checklistKey: z.enum(['dischargeSummary', 'idVerification', 'eSignAgreement', 'depositConfirmed', 'lifeStoryCollected']).optional(),
      checklistValue: z.boolean().optional(),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid equipment update.' });
    const next = store.mutate((s) => {
      const eq = s.equipmentRequests.find((e) => e.id === req.params.id);
      if (!eq) return;
      if (parsed.data.status) eq.status = parsed.data.status;
      if (parsed.data.checklistKey && parsed.data.checklistValue !== undefined) {
        eq.checklistCompleted[parsed.data.checklistKey] = parsed.data.checklistValue;
      }
    }, 'equipment.updated');
    res.json(next);
  });

  app.post('/api/vitals', async (req: AuthedRequest, res) => {
    const schema = z.object({
      residentId: z.string(),
      systolic: z.number().min(50).max(260),
      diastolic: z.number().min(30).max(160),
      spo2: z.number().min(50).max(100),
      pulse: z.number().min(30).max(220),
      tempF: z.number().min(92).max(108),
      bloodSugarMgDl: z.number().min(20).max(600),
      weightKg: z.number().min(20).max(200),
      loggedBy: z.string().default('Shift Nurse'),
      source: z.enum(['manual', 'voice_copilot', 'device']).default('manual'),
      note: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid vitals payload.' });
    const d = parsed.data;
    const resident = store.getState().residents.find((r) => r.id === d.residentId);
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    const anomaly = evaluateVitalsAnomaly(d, resident.baselineVitals);
    let next = store.mutate((s) => {
      s.vitals.push({
        id: `vit-${Date.now()}`,
        residentId: d.residentId,
        recordedAt: new Date().toISOString(),
        systolic: d.systolic,
        diastolic: d.diastolic,
        spo2: d.spo2,
        pulse: d.pulse,
        tempF: d.tempF,
        bloodSugarMgDl: d.bloodSugarMgDl,
        weightKg: d.weightKg,
        loggedBy: d.loggedBy,
        source: d.source,
        heldForClinician: anomaly.isAnomalous,
        anomalyReason: anomaly.isAnomalous ? anomaly.reasons.join(' · ') : undefined,
      });
    }, 'vitals.updated');

    // Event-driven safety gate alert if vitals are anomalous
    if (anomaly.isAnomalous && automationDispatcher.isRuleEnabled('rule-safety-hold')) {
      await automationDispatcher.runSafetyHoldAlert(resident, anomaly.reasons);
      next = store.mutate((s) => {
        s.automationRuns.unshift({
          id: `ar-${Date.now()}`,
          workflowName: 'Auto Safety Gate Hold Alert',
          trigger: `vitals.anomaly (${resident.preferredName})`,
          status: 'Awaiting Approval',
          timestamp: new Date().toISOString(),
          branchId: resident.branchId,
          summary: `Held reading for Dr. Chitra Anand: ${anomaly.reasons.join(' · ')}`,
          retries: 0,
        });
      }, 'automation.updated');
    }

    authEngine.recordAudit({
      userId: req.authUser?.id || 'nurse',
      role: req.authUser?.role || 'nurse',
      action: anomaly.isAnomalous ? 'VITALS_LOGGED_HELD' : 'VITALS_LOGGED',
      entity: `residents/${resident.id}`,
      ipAddress: clientIp(req),
      detail: `${resident.preferredName}: BP ${d.systolic}/${d.diastolic}, SpO2 ${d.spo2}%`,
    });
    res.status(201).json({ anomaly, state: next });
  });

  app.patch('/api/vitals/:id/review', (req, res) => {
    const next = store.mutate((s) => {
      const v = s.vitals.find((x) => x.id === req.params.id);
      if (v) {
        v.heldForClinician = false;
        v.reviewedBy = 'Dr. Chitra Anand';
      }
    }, 'vitals.reviewed');
    res.json(next);
  });

  app.patch('/api/mar/:id/toggle', (req, res) => {
    const next = store.mutate((s) => {
      const item = s.marItems.find((m) => m.id === req.params.id);
      if (item) {
        item.givenToday = !item.givenToday;
        item.givenAt = item.givenToday
          ? new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
          : undefined;
      }
    }, 'mar.updated');
    res.json(next);
  });

  app.post('/api/timeline', requireAuth(['nurse', 'founder']), (req: AuthedRequest, res) => {
    const parsed = z.object({
      residentId: z.string().min(1),
      title: z.string().trim().min(2).max(120),
      detail: z.string().trim().min(4).max(1200),
      category: z.enum(['tea', 'meal', 'medication', 'physio', 'vitals', 'activity', 'doctor', 'hospice']).default('activity'),
      approvedForFamily: z.boolean().default(true),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid timeline entry.' });
    const resident = store.getState().residents.find((r) => r.id === parsed.data.residentId);
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    const latest = store.getState().vitals.filter((v) => v.residentId === resident.id).slice(-1)[0];
    const safetyApproved = parsed.data.approvedForFamily && !latest?.heldForClinician;
    const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });
    const next = store.mutate((s) => {
      s.timeline.unshift({
        id: `tl-${Date.now()}`,
        residentId: resident.id,
        time: nowTime,
        category: parsed.data.category,
        title: parsed.data.title,
        detail: parsed.data.detail,
        completed: true,
        approvedForFamily: safetyApproved,
      });
      s.automationRuns.unshift({
        id: `ar-${Date.now()}`,
        workflowName: 'Nurse → AI Family Timeline Digest',
        trigger: `nurse.digest_publish (${resident.preferredName})`,
        status: safetyApproved ? 'Completed' : 'Awaiting Approval',
        timestamp: new Date().toISOString(),
        branchId: resident.branchId,
        summary: safetyApproved
          ? `Published evening update to ${resident.preferredName}'s Family Portal.`
          : `Saved internally — held from Family Portal pending clinician vitals review.`,
        retries: 0,
      });
    }, 'timeline.updated');
    res.status(201).json({ state: next, heldForClinician: Boolean(latest?.heldForClinician) });
  });

  app.post('/api/expenses', async (req, res) => {
    const schema = z.object({
      residentId: z.string(),
      vendor: z.string().min(2),
      category: z.enum(['Medicines', 'Diagnostics', 'Physiotherapy', 'Personal Caregiver', 'Electricity', 'Specialized Nursing', 'Oxygen Support', 'Hospital Visit Fee']),
      description: z.string().min(2),
      gstAmountInr: z.number().nonnegative().default(0),
      totalAmountInr: z.number().positive(),
      status: z.enum(['Approved', 'Pending Review', 'Rejected']).default('Pending Review'),
      source: z.enum(['OCR', 'Manual', 'Voice']).default('OCR'),
      date: z.string().optional(),
      receiptSummary: z.string().optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid expense.' });
    const resident = store.getState().residents.find((r) => r.id === parsed.data.residentId);
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    let next = store.mutate((s) => {
      s.expenses.unshift({
        id: `exp-${Date.now()}`,
        branchId: resident.branchId,
        date: parsed.data.date || new Date().toISOString().slice(0, 10),
        ...parsed.data,
      });
    }, 'expenses.updated');

    // Event-driven low petty cash automation check
    if (parsed.data.status === 'Approved') {
      const ledger = computePettyCashLedger(
        resident.pettyCashOpeningInr,
        next.expenses.filter((e) => e.residentId === resident.id)
      );
      if (ledger.isLowBalance && automationDispatcher.isRuleEnabled('rule-petty-cash')) {
        const sent = await automationDispatcher.runLowPettyCashAlerts(next, resident.id);
        if (sent.length > 0) {
          next = store.mutate((s) => {
            s.automationRuns.unshift({
              id: `ar-${Date.now()}`,
              workflowName: 'Auto Low Petty Cash Alert (< ₹5,000)',
              trigger: `expense.approved (${resident.preferredName})`,
              status: 'Completed',
              timestamp: new Date().toISOString(),
              branchId: resident.branchId,
              summary: `Auto-dispatched low-balance WhatsApp top-up link for ${resident.preferredName}.`,
              retries: 0,
            });
          }, 'automation.updated');
        }
      }
    }
    res.status(201).json(next);
  });

  app.patch('/api/expenses/:id/status', async (req, res) => {
    const parsed = z.object({ status: z.enum(['Approved', 'Pending Review', 'Rejected']) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });
    let targetResidentId: string | null = null;
    let next = store.mutate((s) => {
      const e = s.expenses.find((x) => x.id === req.params.id);
      if (e) {
        e.status = parsed.data.status;
        targetResidentId = e.residentId;
      }
    }, 'expenses.updated');

    if (parsed.data.status === 'Approved' && targetResidentId) {
      const resident = next.residents.find((r) => r.id === targetResidentId);
      if (resident && automationDispatcher.isRuleEnabled('rule-petty-cash')) {
        const ledger = computePettyCashLedger(
          resident.pettyCashOpeningInr,
          next.expenses.filter((e) => e.residentId === resident.id)
        );
        if (ledger.isLowBalance) {
          await automationDispatcher.runLowPettyCashAlerts(next, resident.id);
        }
      }
    }
    res.json(next);
  });

  app.post('/api/hospice-logs', (req, res) => {
    const parsed = z.object({
      residentId: z.string().min(1),
      painScore: z.number().min(0).max(10),
      comfortScore: z.number().min(0).max(10),
      breathingCalm: z.boolean().default(true),
      prayerPreference: z.string().default(''),
      homeFoodNote: z.string().default(''),
      overnightPassHolder: z.string().optional(),
      notes: z.string().trim().min(2),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid comfort check-in.' });
    const next = store.mutate((s) => {
      s.hospiceLogs.unshift({
        id: `hl-${Date.now()}`,
        recordedAt: new Date().toISOString(),
        ...parsed.data,
      });
    }, 'hospice.updated');
    res.status(201).json(next);
  });

  app.patch('/api/consents/:id', (req: AuthedRequest, res) => {
    const parsed = z.object({ granted: z.boolean() }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid consent payload.' });
    const next = store.mutate((s) => {
      const c = s.consents.find((x) => x.id === req.params.id);
      if (c) {
        c.granted = parsed.data.granted;
        c.updatedAt = new Date().toISOString();
      }
    }, 'consents.updated');
    authEngine.recordAudit({
      userId: req.authUser?.id || 'family',
      role: req.authUser?.role || 'family',
      action: parsed.data.granted ? 'CONSENT_GRANTED' : 'CONSENT_WITHDRAWN',
      entity: `consents/${req.params.id}`,
      ipAddress: clientIp(req),
      detail: `Consent toggled to ${parsed.data.granted}`,
    });
    res.json(next);
  });

  app.post('/api/dpdp-requests', (req, res) => {
    const parsed = z.object({
      residentId: z.string(),
      type: z.enum(['Access', 'Correction', 'Erasure', 'Nomination']),
      requestedBy: z.string().min(2),
      summary: z.string().min(4),
    }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request.' });
    const dueDate = new Date(Date.now() + 90 * 24 * 60 * 60 * 1000).toISOString();
    const next = store.mutate((s) => {
      s.dpdpRequests.unshift({
        id: `dpdp-${Date.now()}`,
        ...parsed.data,
        status: 'Received',
        createdAt: new Date().toISOString(),
        dueDate,
      });
    }, 'dpdp.updated');
    res.status(201).json(next);
  });

  app.post('/api/doctor-links', (req, res) => {
    const parsed = z.object({ residentId: z.string(), ttlHours: z.number().default(72) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid request.' });
    const st = store.getState();
    const resident = st.residents.find((r) => r.id === parsed.data.residentId);
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    const branch = st.branches.find((b) => b.id === resident.branchId);
    const { token, expiresAt } = store.createDoctorLink(resident.id, 'Family Portal', parsed.data.ttlHours);
    res.status(201).json({
      token,
      expiresAt,
      residentId: resident.id,
      residentName: resident.fullName,
      branchName: branch?.name || resident.branchId,
      urlPath: `?doctorToken=${token}`,
    });
  });

  app.get('/api/doctor-links/:token', (req, res) => {
    const entry = store.resolveDoctorLink(req.params.token);
    if (!entry) return res.status(404).json({ error: 'Link expired or invalid.' });
    const st = store.getState();
    const resident = st.residents.find((r) => r.id === entry.residentId);
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    res.json({
      expiresAt: entry.expiresAt,
      resident,
      vitals: st.vitals.filter((v) => v.residentId === resident.id).slice(-14),
      marItems: st.marItems.filter((m) => m.residentId === resident.id),
    });
  });

  // Resident SOS alert endpoint
  app.post('/api/resident/sos', requireAuth(['resident', 'family']), (req: AuthedRequest, res) => {
    const note = String(req.body?.note || 'Resident tapped SOS button');
    authEngine.recordAudit({
      userId: req.authUser!.id,
      role: req.authUser!.role,
      action: 'SOS_TRIGGERED',
      entity: `residents/${req.authUser!.linkedResidentId || 'res-mehta'}`,
      ipAddress: clientIp(req),
      detail: note,
    });
    store.emit('sos.alert', { user: req.authUser!.fullName, note, timestamp: new Date().toISOString() });
    res.json({ ok: true, message: 'On-duty nurse & floor supervisor alerted immediately.' });
  });

  // Existing Gemini endpoints retained gracefully
  app.post('/api/ai/parse-voice-note', async (req, res) => {
    try {
      const result = await parseVoiceNoteToStructuredJson(String(req.body?.transcript || ''), store.getState().residents);
      res.json(result);
    } catch (err) {
      res.status(502).json({ error: redactErrorForClient(err) });
    }
  });
  app.post('/api/ai/generate-digest', async (req, res) => {
    const st = store.getState();
    const resident = st.residents.find((r) => r.id === req.body?.residentId);
    if (!resident) return res.status(404).json({ error: 'Resident not found.' });
    const latest = st.vitals.filter((v) => v.residentId === resident.id).slice(-1)[0];
    try {
      const digest = await generateEmpatheticFamilyDigest({
        resident,
        rawNotes: String(req.body?.rawNotes || ''),
        latestVitalsSummary: latest ? `BP ${latest.systolic}/${latest.diastolic}, SpO2 ${latest.spo2}%` : 'Steady',
        heldForClinician: Boolean(latest?.heldForClinician),
      });
      res.json(digest);
    } catch (err) {
      res.status(502).json({ error: redactErrorForClient(err) });
    }
  });
  app.post('/api/ai/parse-receipt', async (req, res) => {
    try {
      res.json(await parseReceiptWithGemini(req.body || {}));
    } catch (err) {
      res.status(502).json({ error: redactErrorForClient(err) });
    }
  });
  app.post('/api/ai/voice-agent', async (req, res) => {
    try {
      const out = await runInboundVoiceAgentTurn(req.body || { message: '', language: 'Hinglish', history: [] });
      res.json({ ...out, state: store.getState() });
    } catch (err) {
      res.status(502).json({ error: redactErrorForClient(err) });
    }
  });

  app.post('/api/reset-demo', (_req, res) => {
    res.json(store.resetDemo());
  });

  // Return JSON 404 for unknown API routes before SPA HTML fallback
  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'API route not found.' });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const cwdDist = path.resolve(process.cwd(), 'dist');
    const modDist = path.resolve(import.meta.dirname, 'dist');
    const distPath = fs.existsSync(cwdDist) ? cwdDist : modDist;
    if (fs.existsSync(distPath)) {
      app.use(express.static(distPath));
      app.get('*', (_req, res) => {
        res.sendFile(path.join(distPath, 'index.html'));
      });
    }
  }

  // Safe global error handler (never leaks stack traces)
  app.use((err: unknown, _req: Request, res: Response, _next: NextFunction) => {
    res.status(500).json({ error: redactErrorForClient(err) });
  });

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Gracias Living OS listening on http://0.0.0.0:${PORT}`);
  });
}

startServer();
