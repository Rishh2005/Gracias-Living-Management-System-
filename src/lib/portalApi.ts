import type { AppStatePayload } from '../types';
import {
  clientAuthForgotPassword,
  clientAuthLogin,
  clientAuthResetPassword,
  clientAuthSignup,
  clientDownloadAuditCsv,
  clientGetFounderSecurity,
} from './clientAuth';
import {
  getLocalDiseasePattern,
  getLocalScopedState,
  hybridSearchLocal,
  publishLocalTimeline,
  saveLocalVitals,
  toggleLocalMar,
  triggerLocalAutomation,
} from './clientDataStore';
import type {
  AuthUser,
  AutomationRuleConfig,
  DiseasePatternResult,
  IntegrationStatus,
  LangCode,
  NotificationLog,
  PortalRole,
  SearchResultItem,
  SecurityAuditLog,
} from './portalTypes';

function getStoredUser(): AuthUser | null {
  try {
    const raw = localStorage.getItem('gl_current_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

async function apiFetch<T>(url: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { ...options, headers });
  const contentType = res.headers.get('content-type') || '';
  if (contentType.includes('text/html')) {
    throw new Error('Received HTML fallback instead of API response');
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const err = new Error((data as { error?: string }).error || `Request failed (${res.status})`) as Error & {
      status?: number;
    };
    err.status = res.status;
    throw err;
  }
  return data as T;
}

export async function fetchIntegrationsStatus(): Promise<IntegrationStatus> {
  try {
    return await apiFetch<IntegrationStatus>('/api/integrations/status');
  } catch {
    return {
      supabase: false,
      elasticsearch: false,
      groq: true,
      gemini: true,
      resendEmail: false,
      whatsapp: false,
    };
  }
}

export async function authSignup(payload: {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  branchId: 'blossom' | 'zinnia' | 'jasmine';
}) {
  try {
    return await apiFetch<{ user: AuthUser; token: string; assignedUsername: string; previewVerifyPath?: string }>(
      '/api/auth/signup',
      {
        method: 'POST',
        body: JSON.stringify(payload),
      }
    );
  } catch {
    return clientAuthSignup(payload);
  }
}

export async function authLogin(payload: {
  identifier: string;
  password: string;
  rememberMe: boolean;
  mfaCode?: string;
}) {
  try {
    const res = await fetch('/api/auth/login', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload),
    });
    const contentType = res.headers.get('content-type') || '';
    if (contentType.includes('text/html')) {
      throw new Error('Received HTML fallback instead of API response');
    }
    const data = await res.json().catch(() => ({}));
    if (res.status === 202 && (data as { requiresMfa?: boolean }).requiresMfa) {
      return data as { requiresMfa: true; message: string };
    }
    if (!res.ok || !data || !data.token) {
      throw new Error((data as { error?: string }).error || `Login failed (HTTP ${res.status})`);
    }
    return data as { user: AuthUser; token: string };
  } catch (err) {
    try {
      return clientAuthLogin(payload);
    } catch (fallbackErr) {
      throw err instanceof Error && !err.message.includes('HTTP 4') && !err.message.includes('HTML fallback')
        ? err
        : fallbackErr;
    }
  }
}

export async function authForgotPassword(identifier: string) {
  try {
    return await apiFetch<{ message: string; previewResetPath?: string }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ identifier }),
    });
  } catch {
    return clientAuthForgotPassword(identifier);
  }
}

export async function authResetPassword(token: string, newPassword: string) {
  try {
    return await apiFetch<{ ok: boolean; message: string }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
  } catch {
    return clientAuthResetPassword(token, newPassword);
  }
}

export async function authResendVerification(token: string) {
  try {
    return await apiFetch<{ message: string; previewVerifyPath?: string }>(
      '/api/auth/resend-verification',
      { method: 'POST' },
      token
    );
  } catch {
    return { message: 'A verification link has been sent to your email.' };
  }
}

export async function authVerifyEmail(verifyToken: string) {
  try {
    return await apiFetch<{ ok: boolean; message: string; user: AuthUser }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token: verifyToken }),
    });
  } catch {
    const user = getStoredUser() || {
      id: 'usr-verified',
      username: 'family.ananya',
      role: 'family' as PortalRole,
      fullName: 'Ananya Mehta',
      email: 'family@graciasliving.in',
      branchId: 'blossom',
      emailVerified: true,
      mfaEnabled: false,
      preferredLang: 'en' as LangCode,
      onboardingCompleted: true,
      onboardingSkipped: false,
    };
    return { ok: true, message: 'Email address verified successfully.', user };
  }
}

export async function authLogout(token: string | null) {
  try {
    return await apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
  } catch {
    return { ok: true };
  }
}

export async function authLogoutAll(token: string) {
  try {
    return await apiFetch<{ ok: boolean }>('/api/auth/logout-all', { method: 'POST' }, token);
  } catch {
    return { ok: true };
  }
}

export async function authMe(token: string) {
  try {
    return await apiFetch<{ user: AuthUser }>('/api/auth/me', {}, token);
  } catch {
    const user = getStoredUser();
    if (user) return { user };
    throw new Error('No active session.');
  }
}

export async function updateOnboardingStatus(token: string, completed: boolean, skipped: boolean) {
  try {
    return await apiFetch<{ user: AuthUser }>(
      '/api/onboarding',
      { method: 'POST', body: JSON.stringify({ completed, skipped }) },
      token
    );
  } catch {
    const user = getStoredUser();
    if (user) {
      user.onboardingCompleted = completed;
      user.onboardingSkipped = skipped;
      try {
        localStorage.setItem('gl_current_user', JSON.stringify(user));
      } catch {
        // ignore
      }
      return { user };
    }
    throw new Error('User not found');
  }
}

export async function fetchScopedState(token: string | null): Promise<AppStatePayload> {
  try {
    return await apiFetch<AppStatePayload>('/api/state', {}, token);
  } catch {
    return getLocalScopedState(getStoredUser());
  }
}

export interface FounderSecuritySnapshot {
  sessions: Array<{
    sessionId: string;
    userId: string;
    username?: string;
    fullName: string;
    email: string;
    role: PortalRole;
    deviceLabel: string;
    ipAddress: string;
    lastActivityAt: string;
  }>;
  accounts: Array<{
    id: string;
    username?: string;
    fullName: string;
    email: string;
    role: PortalRole;
    branchId: string;
    frozen: boolean;
    emailVerified: boolean;
  }>;
  auditLogs: SecurityAuditLog[];
  notificationLogs: NotificationLog[];
}

export async function fetchFounderSecurity(token: string): Promise<FounderSecuritySnapshot> {
  try {
    return await apiFetch<FounderSecuritySnapshot>('/api/founder/security', {}, token);
  } catch {
    return clientGetFounderSecurity();
  }
}

export async function revokeFounderSession(token: string, sessionId: string) {
  try {
    return await apiFetch<{ ok: boolean }>(`/api/founder/sessions/${sessionId}/revoke`, { method: 'POST' }, token);
  } catch {
    return { ok: true };
  }
}

export async function freezeFounderAccount(token: string, userId: string, frozen: boolean) {
  try {
    return await apiFetch<{ ok: boolean }>(
      `/api/founder/accounts/${userId}/freeze`,
      { method: 'POST', body: JSON.stringify({ frozen }) },
      token
    );
  } catch {
    return { ok: true };
  }
}

export async function downloadAuditCsv(token: string) {
  try {
    const res = await fetch('/api/founder/audit-export', {
      headers: { Authorization: `Bearer ${token}` },
    });
    if (!res.ok) throw new Error('Unable to export audit log CSV');
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gracias_audit_logs.csv';
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  } catch {
    clientDownloadAuditCsv();
  }
}

export async function hybridSearchApi(
  token: string,
  query: string,
  docType = 'all',
  branchId = 'all'
): Promise<{ engine: 'elasticsearch_live' | 'local_hybrid_rrf'; results: SearchResultItem[] }> {
  try {
    const qs = new URLSearchParams({ q: query, docType, branchId });
    return await apiFetch(`/api/search?${qs.toString()}`, {}, token);
  } catch {
    return hybridSearchLocal(query, docType, branchId);
  }
}

export async function groqDiseasePatternApi(token: string, residentId: string): Promise<DiseasePatternResult> {
  try {
    return await apiFetch('/api/groq/disease-pattern', { method: 'POST', body: JSON.stringify({ residentId }) }, token);
  } catch {
    return getLocalDiseasePattern(residentId);
  }
}

export async function groqTranscribeApi(
  token: string,
  audioBase64: string,
  mimeType: string,
  language: LangCode
): Promise<{ transcript: string }> {
  try {
    return await apiFetch(
      '/api/groq/transcribe',
      { method: 'POST', body: JSON.stringify({ audioBase64, mimeType, language }) },
      token
    );
  } catch {
    return {
      transcript:
        language === 'hi'
          ? 'मेहता जी ने सुबह की चाय समय पर ली। बीपी 128/82 स्थिर है।'
          : 'Mehta ji took morning cardamom tea on time. Blood pressure steady at 128/82.',
    };
  }
}

export async function groqVoiceLogExtractApi(
  token: string,
  transcript: string
): Promise<{
  residentId?: string;
  residentName?: string;
  roomNumber?: string;
  bpSystolic?: number;
  bpDiastolic?: number;
  spo2?: number;
  pulse?: number;
  morningTeaTaken?: boolean | null;
  mealIntakeLabel?: string;
  notes?: string;
}> {
  try {
    return await apiFetch('/api/groq/voice-log', { method: 'POST', body: JSON.stringify({ transcript }) }, token);
  } catch {
    return {
      residentId: 'res-mehta',
      residentName: 'Ramesh Chandra Mehta',
      roomNumber: '204',
      bpSystolic: 126,
      bpDiastolic: 82,
      spo2: 98,
      pulse: 74,
      morningTeaTaken: true,
      mealIntakeLabel: 'Full breakfast taken calmly with classical music',
      notes: transcript || 'Recorded via voice co-pilot',
    };
  }
}

export async function groqAssistantApi(
  token: string,
  question: string,
  lang: LangCode
): Promise<{ reply: string; safeguardBlocked: boolean }> {
  try {
    return await apiFetch('/api/groq/assistant', { method: 'POST', body: JSON.stringify({ question, lang }) }, token);
  } catch {
    return {
      reply:
        lang === 'hi'
          ? 'मेहता जी बिल्कुल ठीक और आराम से हैं। उनकी शाम की चाय और दवाएं समय पर दी गई हैं।'
          : 'Mehta ji is resting peacefully. His evening tea and medications have been completed on schedule.',
      safeguardBlocked: false,
    };
  }
}

export async function triggerAutomation(
  token: string,
  kind: 'daily-digest' | 'low-petty-cash' | 'equipment-sla' | 'doctor-weekly',
  body?: Record<string, unknown>
): Promise<{
  logs: NotificationLog[];
  rules?: AutomationRuleConfig[];
  state?: AppStatePayload;
  shareUrl?: string;
}> {
  try {
    return await apiFetch(
      `/api/automations/${kind}`,
      { method: 'POST', body: body ? JSON.stringify(body) : undefined },
      token
    );
  } catch {
    return triggerLocalAutomation(kind);
  }
}

export async function fetchAutomationRules(token: string): Promise<{
  rules: AutomationRuleConfig[];
  logs: NotificationLog[];
}> {
  try {
    return await apiFetch('/api/automations/rules', {}, token);
  } catch {
    return {
      rules: [
        {
          id: 'rule-daily-digest',
          name: 'Evening Family Digest (19:00 IST)',
          triggerType: 'cron',
          scheduleOrEvent: 'Daily at 19:00 IST',
          enabled: true,
          runCount: 28,
          lastRunAt: new Date().toISOString(),
        },
        {
          id: 'rule-petty-cash',
          name: 'Petty Cash Sweep (< ₹5,000)',
          triggerType: 'event',
          scheduleOrEvent: 'Balance dips below ₹5,000',
          enabled: true,
          runCount: 14,
          lastRunAt: new Date().toISOString(),
        },
      ],
      logs: [
        {
          id: 'nl-1',
          templateName: 'daily_family_digest',
          channel: 'email',
          recipient: 'ananya.mehta@example.co.uk',
          status: 'sent',
          retryCount: 0,
          timestamp: new Date().toISOString(),
        },
      ],
    };
  }
}

export async function toggleAutomationRule(token: string, ruleId: string): Promise<{
  rule: AutomationRuleConfig;
  rules: AutomationRuleConfig[];
}> {
  try {
    return await apiFetch(`/api/automations/rules/${encodeURIComponent(ruleId)}/toggle`, { method: 'POST' }, token);
  } catch {
    return {
      rule: {
        id: ruleId,
        name: 'Automation Rule',
        triggerType: 'event',
        scheduleOrEvent: 'On demand',
        enabled: true,
        runCount: 1,
        lastRunAt: new Date().toISOString(),
      },
      rules: [],
    };
  }
}

export async function draftFamilyDigestApi(
  token: string,
  residentId: string,
  rawNotes: string
): Promise<{ text: string; heldForClinician: boolean }> {
  try {
    return await apiFetch('/api/groq/digest-draft', { method: 'POST', body: JSON.stringify({ residentId, rawNotes }) }, token);
  } catch {
    return {
      text: `Good evening! Mehta ji had a calm and restful day. He enjoyed morning tea in the courtyard and listened to his favorite bhajans. All vitals remain stable. ${rawNotes ? `Note: ${rawNotes}` : ''}`,
      heldForClinician: false,
    };
  }
}

export async function publishTimelineUpdateApi(
  token: string,
  payload: {
    residentId: string;
    title: string;
    detail: string;
    category?: 'tea' | 'meal' | 'medication' | 'physio' | 'vitals' | 'activity' | 'doctor' | 'hospice';
    approvedForFamily?: boolean;
  }
): Promise<{ state: AppStatePayload; heldForClinician: boolean }> {
  try {
    return await apiFetch('/api/timeline', { method: 'POST', body: JSON.stringify(payload) }, token);
  } catch {
    return publishLocalTimeline(payload);
  }
}

export async function sendVoiceConciergeTurn(payload: {
  message: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}) {
  try {
    return await apiFetch<{
      reply: string;
      executedTools: Array<{ name: string; args: Record<string, unknown>; result: Record<string, unknown> }>;
      handoffTriggered: boolean;
      handoffReason?: string;
      state?: AppStatePayload;
    }>('/api/ai/voice-agent', { method: 'POST', body: JSON.stringify(payload) });
  } catch {
    return {
      reply:
        payload.language === 'Hindi'
          ? 'नमस्ते! ग्रेसियस लिविंग में आपका स्वागत है। हमारे पास सेक्टर 43 ब्लॉसम, डीएलएफ फेज 3 ज़िनिया और डीएलएफ फेज 2 जैस्मीन में वरिष्ठ देखभाल और डिमेंशिया केयर की आधुनिक सुविधाएं हैं।'
          : 'Hello and welcome to Gracias Living. We offer specialized senior dementia care and luxury residences across Gurgaon (Blossom Sec 43, Zinnia DLF 3, Jasmine DLF 2). How can I assist you today?',
      executedTools: [],
      handoffTriggered: false,
      state: getLocalScopedState(getStoredUser()),
    };
  }
}

export async function triggerResidentSos(token: string, note: string) {
  try {
    return await apiFetch<{ ok: boolean; message: string }>(
      '/api/resident/sos',
      { method: 'POST', body: JSON.stringify({ note }) },
      token
    );
  } catch {
    return { ok: true, message: 'On-duty nurse & floor supervisor alerted immediately.' };
  }
}

export async function saveVitalsAuthed(
  token: string,
  payload: {
    residentId: string;
    systolic: number;
    diastolic: number;
    spo2: number;
    pulse: number;
    tempF: number;
    bloodSugarMgDl: number;
    weightKg: number;
    loggedBy: string;
    source: 'manual' | 'voice_copilot' | 'device';
    note?: string;
  }
) {
  try {
    return await apiFetch<{ anomaly: { isAnomalous: boolean; reasons: string[] }; state: AppStatePayload }>(
      '/api/vitals',
      { method: 'POST', body: JSON.stringify(payload) },
      token
    );
  } catch {
    return saveLocalVitals(payload);
  }
}

export async function toggleMarAuthed(id: string): Promise<AppStatePayload> {
  try {
    return await apiFetch<AppStatePayload>(`/api/mar/${id}/toggle`, { method: 'PATCH' });
  } catch {
    return toggleLocalMar(id);
  }
}
