import type { AppStatePayload, BranchId, DoctorShareLinkResponse, LeadStage, BedStatus } from '../types';

async function parseResponse<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let msg = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string };
      if (errBody?.error) msg = errBody.error;
    } catch {
      // ignore json error
    }
    throw new Error(msg);
  }
  return res.json() as Promise<T>;
}

export async function fetchAppState(): Promise<AppStatePayload> {
  const res = await fetch('/api/state');
  return parseResponse<AppStatePayload>(res);
}

export async function updateRateCard(
  id: string,
  payload: {
    monthlyRateInr?: number | null;
    monthlyRateMaxInr?: number;
    securityDepositInr?: number;
    pettyCashDepositInr?: number;
  }
): Promise<AppStatePayload> {
  const res = await fetch(`/api/rate-cards/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function createLead(payload: {
  familyName: string;
  elderName: string;
  careNeed: string;
  careNeedCode?: string;
  occupancy?: 'twin' | 'single' | 'double';
  stayLength?: 'long' | 'short';
  preferredBranch: BranchId;
  urgency: 'Immediate Hospital Discharge' | 'Long-Term Dementia' | 'NRI Planning' | 'Short-Term Respite';
  isNri: boolean;
  timezone?: string;
  tourSlot?: string;
  tourType?: 'In-Person' | 'Live Video Tour';
  hospitalOrigin?: string;
  notes?: string;
  source?: '7-Step Assessment' | 'WhatsApp' | 'Voice AI' | 'Justdial' | 'Hospital Referral';
}) {
  const res = await fetch('/api/leads', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<{ leadId: string; state: AppStatePayload }>(res);
}

export async function moveLeadStage(id: string, stage: LeadStage): Promise<AppStatePayload> {
  const res = await fetch(`/api/leads/${encodeURIComponent(id)}/stage`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ stage }),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function updateBedStatus(id: string, status: BedStatus): Promise<AppStatePayload> {
  const res = await fetch(`/api/beds/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function updateEquipment(
  id: string,
  payload: {
    status?: 'Ordered' | 'Dispatched' | 'Installed' | 'Breached';
    checklistKey?: 'dischargeSummary' | 'idVerification' | 'eSignAgreement' | 'depositConfirmed' | 'lifeStoryCollected';
    checklistValue?: boolean;
  }
): Promise<AppStatePayload> {
  const res = await fetch(`/api/equipment/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function logVitals(payload: {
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
}) {
  const res = await fetch('/api/vitals', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<{
    anomaly: { isAnomalous: boolean; severity: string; reasons: string[] };
    state: AppStatePayload;
  }>(res);
}

export async function reviewVitalsFlag(id: string): Promise<AppStatePayload> {
  const res = await fetch(`/api/vitals/${encodeURIComponent(id)}/review`, { method: 'PATCH' });
  return parseResponse<AppStatePayload>(res);
}

export async function toggleMarItem(id: string): Promise<AppStatePayload> {
  const res = await fetch(`/api/mar/${encodeURIComponent(id)}/toggle`, { method: 'PATCH' });
  return parseResponse<AppStatePayload>(res);
}

export async function createExpense(payload: {
  residentId: string;
  vendor: string;
  category:
    | 'Medicines'
    | 'Diagnostics'
    | 'Physiotherapy'
    | 'Personal Caregiver'
    | 'Electricity'
    | 'Specialized Nursing'
    | 'Oxygen Support'
    | 'Hospital Visit Fee';
  description: string;
  gstAmountInr: number;
  totalAmountInr: number;
  status?: 'Approved' | 'Pending Review' | 'Rejected';
  source?: 'OCR' | 'Manual' | 'Voice';
  date?: string;
  receiptSummary?: string;
}): Promise<AppStatePayload> {
  const res = await fetch('/api/expenses', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function updateExpenseStatus(
  id: string,
  status: 'Approved' | 'Pending Review' | 'Rejected'
): Promise<AppStatePayload> {
  const res = await fetch(`/api/expenses/${encodeURIComponent(id)}/status`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ status }),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function addHospiceLog(payload: {
  residentId: string;
  painScore: number;
  comfortScore: number;
  breathingCalm: boolean;
  prayerPreference: string;
  homeFoodNote: string;
  overnightPassHolder?: string;
  notes: string;
}): Promise<AppStatePayload> {
  const res = await fetch('/api/hospice-logs', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function toggleConsent(
  id: string,
  granted: boolean,
  noticeLanguage?: 'English' | 'Hindi'
): Promise<AppStatePayload> {
  const res = await fetch(`/api/consents/${encodeURIComponent(id)}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ granted, noticeLanguage }),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function createDpdpRequest(payload: {
  residentId: string;
  type: 'Access' | 'Correction' | 'Erasure' | 'Nomination';
  requestedBy: string;
  summary: string;
}): Promise<AppStatePayload> {
  const res = await fetch('/api/dpdp-requests', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<AppStatePayload>(res);
}

export async function createDoctorShareLink(residentId: string): Promise<DoctorShareLinkResponse> {
  const res = await fetch('/api/doctor-links', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ residentId, ttlHours: 72 }),
  });
  return parseResponse<DoctorShareLinkResponse>(res);
}

export async function parseVoiceNoteAi(transcript: string) {
  const res = await fetch('/api/ai/parse-voice-note', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ transcript }),
  });
  return parseResponse<{
    residentId: string;
    residentName: string;
    roomNumber?: string;
    bpSystolic?: number | null;
    bpDiastolic?: number | null;
    spo2?: number | null;
    pulse?: number | null;
    tempF?: number | null;
    bloodSugarMgDl?: number | null;
    morningTeaTaken?: boolean | null;
    mealIntakeLabel?: string | null;
    agitationNoted: boolean;
    notes: string;
    confidenceNote: string;
  }>(res);
}

export async function generateDigestAi(residentId: string, rawNotes: string) {
  const res = await fetch('/api/ai/generate-digest', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ residentId, rawNotes }),
  });
  return parseResponse<{ digestText: string; heldForClinician: boolean }>(res);
}

export async function parseReceiptAi(payload: { rawText?: string; imageBase64?: string; mimeType?: string }) {
  const res = await fetch('/api/ai/parse-receipt', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<{
    vendor: string;
    date: string;
    category: string;
    description: string;
    gstAmountInr: number;
    totalAmountInr: number;
    gstin?: string | null;
    lineItems: string[];
    anomalyFlag?: string | null;
  }>(res);
}

export async function sendVoiceAgentMessage(payload: {
  message: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}) {
  const res = await fetch('/api/ai/voice-agent', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  return parseResponse<{
    reply: string;
    executedTools: Array<{ name: string; args: Record<string, unknown>; result: Record<string, unknown> }>;
    handoffTriggered: boolean;
    handoffReason?: string;
  }>(res);
}

export async function resetDemoState(): Promise<AppStatePayload> {
  const res = await fetch('/api/reset-demo', { method: 'POST' });
  return parseResponse<AppStatePayload>(res);
}
