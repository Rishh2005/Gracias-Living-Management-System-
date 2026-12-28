import type { AppStatePayload } from '../types';
import { clientAuthLogin, clientAuthSignup } from './clientAuth';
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

async function apiFetch<T>(url: string, options: RequestInit = {}, token?: string | null): Promise<T> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...((options.headers as Record<string, string>) || {}),
  };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(url, { ...options, headers });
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
  return apiFetch<IntegrationStatus>('/api/integrations/status');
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
    const data = await res.json().catch(() => ({}));
    if (res.status === 202 && (data as { requiresMfa?: boolean }).requiresMfa) {
      return data as { requiresMfa: true; message: string };
    }
    if (!res.ok) {
      throw new Error((data as { error?: string }).error || `Login failed (HTTP ${res.status})`);
    }
    return data as { user: AuthUser; token: string };
  } catch (err) {
    try {
      return clientAuthLogin(payload);
    } catch (fallbackErr) {
      throw err instanceof Error && !err.message.includes('HTTP 4') ? err : fallbackErr;
    }
  }
}

export async function authForgotPassword(identifier: string) {
  return apiFetch<{ message: string; previewResetPath?: string }>('/api/auth/forgot-password', {
    method: 'POST',
    body: JSON.stringify({ identifier }),
  });
}

export async function authResetPassword(token: string, newPassword: string) {
  return apiFetch<{ ok: boolean; message: string }>('/api/auth/reset-password', {
    method: 'POST',
    body: JSON.stringify({ token, newPassword }),
  });
}

export async function authResendVerification(token: string) {
  return apiFetch<{ message: string; previewVerifyPath?: string }>(
    '/api/auth/resend-verification',
    { method: 'POST' },
    token
  );
}

export async function authVerifyEmail(verifyToken: string) {
  return apiFetch<{ ok: boolean; message: string; user: AuthUser }>('/api/auth/verify-email', {
    method: 'POST',
    body: JSON.stringify({ token: verifyToken }),
  });
}

export async function authLogout(token: string | null) {
  return apiFetch<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }, token);
}

export async function authLogoutAll(token: string) {
  return apiFetch<{ ok: boolean }>('/api/auth/logout-all', { method: 'POST' }, token);
}

export async function authMe(token: string) {
  return apiFetch<{ user: AuthUser }>('/api/auth/me', {}, token);
}

export async function updateOnboardingStatus(token: string, completed: boolean, skipped: boolean) {
  return apiFetch<{ user: AuthUser }>(
    '/api/onboarding',
    { method: 'POST', body: JSON.stringify({ completed, skipped }) },
    token
  );
}

export async function fetchScopedState(token: string | null): Promise<AppStatePayload> {
  return apiFetch<AppStatePayload>('/api/state', {}, token);
}

export interface FounderSecuritySnapshot {
  sessions: Array<{
    sessionId: string;
    userId: string;
    fullName: string;
    email: string;
    role: PortalRole;
    deviceLabel: string;
    ipAddress: string;
    lastActivityAt: string;
  }>;
  accounts: Array<{
    id: string;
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
  return apiFetch<FounderSecuritySnapshot>('/api/founder/security', {}, token);
}

export async function revokeFounderSession(token: string, sessionId: string) {
  return apiFetch<{ ok: boolean }>(`/api/founder/sessions/${sessionId}/revoke`, { method: 'POST' }, token);
}

export async function freezeFounderAccount(token: string, userId: string, frozen: boolean) {
  return apiFetch<{ ok: boolean }>(
    `/api/founder/accounts/${userId}/freeze`,
    { method: 'POST', body: JSON.stringify({ frozen }) },
    token
  );
}

export async function downloadAuditCsv(token: string) {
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
}

export async function hybridSearchApi(
  token: string,
  query: string,
  docType = 'all',
  branchId = 'all'
): Promise<{ engine: 'elasticsearch_live' | 'local_hybrid_rrf'; results: SearchResultItem[] }> {
  const qs = new URLSearchParams({ q: query, docType, branchId });
  return apiFetch(`/api/search?${qs.toString()}`, {}, token);
}

export async function groqDiseasePatternApi(token: string, residentId: string): Promise<DiseasePatternResult> {
  return apiFetch('/api/groq/disease-pattern', { method: 'POST', body: JSON.stringify({ residentId }) }, token);
}

export async function groqTranscribeApi(
  token: string,
  audioBase64: string,
  mimeType: string,
  language: LangCode
): Promise<{ transcript: string }> {
  return apiFetch(
    '/api/groq/transcribe',
    { method: 'POST', body: JSON.stringify({ audioBase64, mimeType, language }) },
    token
  );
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
  return apiFetch('/api/groq/voice-log', { method: 'POST', body: JSON.stringify({ transcript }) }, token);
}

export async function groqAssistantApi(
  token: string,
  question: string,
  lang: LangCode
): Promise<{ reply: string; safeguardBlocked: boolean }> {
  return apiFetch('/api/groq/assistant', { method: 'POST', body: JSON.stringify({ question, lang }) }, token);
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
  return apiFetch(
    `/api/automations/${kind}`,
    { method: 'POST', body: body ? JSON.stringify(body) : undefined },
    token
  );
}

export async function fetchAutomationRules(token: string): Promise<{
  rules: AutomationRuleConfig[];
  logs: NotificationLog[];
}> {
  return apiFetch('/api/automations/rules', {}, token);
}

export async function toggleAutomationRule(token: string, ruleId: string): Promise<{
  rule: AutomationRuleConfig;
  rules: AutomationRuleConfig[];
}> {
  return apiFetch(`/api/automations/rules/${encodeURIComponent(ruleId)}/toggle`, { method: 'POST' }, token);
}

export async function draftFamilyDigestApi(
  token: string,
  residentId: string,
  rawNotes: string
): Promise<{ text: string; heldForClinician: boolean }> {
  return apiFetch('/api/groq/digest-draft', { method: 'POST', body: JSON.stringify({ residentId, rawNotes }) }, token);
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
  return apiFetch('/api/timeline', { method: 'POST', body: JSON.stringify(payload) }, token);
}

export async function sendVoiceConciergeTurn(payload: {
  message: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}) {
  return apiFetch<{
    reply: string;
    executedTools: Array<{ name: string; args: Record<string, unknown>; result: Record<string, unknown> }>;
    handoffTriggered: boolean;
    handoffReason?: string;
    state?: AppStatePayload;
  }>('/api/ai/voice-agent', { method: 'POST', body: JSON.stringify(payload) });
}

export async function triggerResidentSos(token: string, note: string) {
  return apiFetch<{ ok: boolean; message: string }>(
    '/api/resident/sos',
    { method: 'POST', body: JSON.stringify({ note }) },
    token
  );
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
  return apiFetch<{ anomaly: { isAnomalous: boolean; reasons: string[] }; state: AppStatePayload }>(
    '/api/vitals',
    { method: 'POST', body: JSON.stringify(payload) },
    token
  );
}
