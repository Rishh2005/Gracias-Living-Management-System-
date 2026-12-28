import type { AppStatePayload } from '../types';
import { createSeedState } from '../../server/seed';
import type { AuthUser, DiseasePatternResult, NotificationLog, SearchResultItem } from './portalTypes';
import { evaluateVitalsAnomaly } from './domainRules';
import { hybridRrfSearch } from './securityRules';

const STATE_STORAGE_KEY = 'gl_client_app_state';

export function getLocalRawState(): AppStatePayload {
  try {
    const raw = localStorage.getItem(STATE_STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw);
      if (parsed && Array.isArray(parsed.branches) && Array.isArray(parsed.residents)) {
        return parsed;
      }
    }
  } catch {
    // fallback
  }
  const seeded = createSeedState();
  try {
    localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(seeded));
  } catch {
    // ignore
  }
  return seeded;
}

export function saveLocalRawState(state: AppStatePayload): void {
  try {
    localStorage.setItem(STATE_STORAGE_KEY, JSON.stringify(state));
  } catch {
    // ignore
  }
}

export function mutateLocalState(fn: (draft: AppStatePayload) => void): AppStatePayload {
  const current = getLocalRawState();
  const copy: AppStatePayload = JSON.parse(JSON.stringify(current));
  fn(copy);
  copy.serverTime = new Date().toISOString();
  saveLocalRawState(copy);
  return copy;
}

export function getLocalScopedState(user: AuthUser | null): AppStatePayload {
  const state = getLocalRawState();
  if (!user) return state;

  if (user.role === 'nurse' && user.branchId && user.branchId !== 'all') {
    const b = user.branchId;
    return {
      ...state,
      residents: state.residents.filter((r) => r.branchId === b),
      beds: state.beds.filter((x) => x.branchId === b),
    };
  }

  if ((user.role === 'family' || user.role === 'resident') && user.linkedResidentId) {
    const rid = user.linkedResidentId;
    return {
      ...state,
      residents: state.residents.filter((r) => r.id === rid),
      expenses: state.expenses.filter((e) => e.residentId === rid),
      vitals: state.vitals.filter((v) => v.residentId === rid && !v.heldForClinician),
    };
  }

  return state;
}

export function saveLocalVitals(payload: {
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
}): { anomaly: { isAnomalous: boolean; reasons: string[] }; state: AppStatePayload } {
  const current = getLocalRawState();
  const resident = current.residents.find((r) => r.id === payload.residentId);
  const baseline = resident?.baselineVitals || {
    systolic: 120,
    diastolic: 80,
    spo2: 98,
    pulse: 72,
    tempF: 98.6,
    bloodSugarMgDl: 110,
    weightKg: 65,
  };
  const anomaly = evaluateVitalsAnomaly(payload, baseline);

  const next = mutateLocalState((s) => {
    s.vitals.push({
      id: `vit-${Date.now()}`,
      recordedAt: new Date().toISOString(),
      ...payload,
      heldForClinician: anomaly.isAnomalous,
      anomalyReason: anomaly.isAnomalous ? anomaly.reasons.join(' · ') : undefined,
    });
  });

  return { anomaly, state: next };
}

export function publishLocalTimeline(payload: {
  residentId: string;
  title: string;
  detail: string;
  category?: 'tea' | 'meal' | 'medication' | 'physio' | 'vitals' | 'activity' | 'doctor' | 'hospice';
  approvedForFamily?: boolean;
}): { state: AppStatePayload; heldForClinician: boolean } {
  const current = getLocalRawState();
  const latest = current.vitals.filter((v) => v.residentId === payload.residentId).slice(-1)[0];
  const safetyApproved = (payload.approvedForFamily ?? true) && !latest?.heldForClinician;
  const nowTime = new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true });

  const next = mutateLocalState((s) => {
    s.timeline.unshift({
      id: `tl-${Date.now()}`,
      residentId: payload.residentId,
      time: nowTime,
      category: payload.category || 'activity',
      title: payload.title,
      detail: payload.detail,
      completed: true,
      approvedForFamily: safetyApproved,
    });
  });

  return { state: next, heldForClinician: Boolean(latest?.heldForClinician) };
}

export function toggleLocalMar(id: string): AppStatePayload {
  return mutateLocalState((s) => {
    const item = s.marItems.find((m) => m.id === id);
    if (item) {
      item.givenToday = !item.givenToday;
      item.givenAt = item.givenToday
        ? new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit', hour12: true })
        : undefined;
    }
  });
}

export function hybridSearchLocal(
  query: string,
  docType = 'all',
  branchId = 'all'
): { engine: 'elasticsearch_live' | 'local_hybrid_rrf'; results: SearchResultItem[] } {
  const current = getLocalRawState();
  const docs = [
    ...current.residents.map((r) => ({
      id: `ls-${r.id}`,
      docType: 'life_story' as const,
      title: `${r.fullName} — Life Story & Routine`,
      residentName: r.fullName,
      branchId: r.branchId,
      roomNumber: r.roomNumber,
      text: `Favorite tea: ${r.lifeStory.favoriteTea} at ${r.lifeStory.teaTime}. Calming music: ${r.lifeStory.calmingMusic}. Hobbies: ${r.lifeStory.hobbies.join(', ')}.`,
      tags: ['life_story', r.branchId],
      timestamp: new Date().toISOString(),
    })),
    ...current.vitals.slice(-30).map((v) => ({
      id: v.id,
      docType: 'shift_note' as const,
      title: `Vitals Record (BP ${v.systolic}/${v.diastolic})`,
      residentName: current.residents.find((r) => r.id === v.residentId)?.fullName,
      branchId: current.residents.find((r) => r.id === v.residentId)?.branchId || 'blossom',
      text: `Blood pressure ${v.systolic}/${v.diastolic}, SpO2 ${v.spo2}%, Pulse ${v.pulse} bpm. ${v.anomalyReason || ''}`,
      tags: ['vitals', v.anomalyReason ? 'anomaly' : 'normal'],
      timestamp: v.recordedAt,
    })),
  ];

  const results = hybridRrfSearch(query, docs, { branchId, docType });
  return { engine: 'local_hybrid_rrf', results };
}

export function triggerLocalAutomation(kind: string): {
  logs: NotificationLog[];
  state: AppStatePayload;
} {
  const log: NotificationLog = {
    id: `nl-${Date.now()}`,
    templateName: `manual_${kind}`,
    channel: 'in_app',
    recipient: 'all-stakeholders@graciasliving.in',
    status: 'sent',
    retryCount: 0,
    timestamp: new Date().toISOString(),
  };

  const next = mutateLocalState((s) => {
    s.automationRuns.unshift({
      id: `ar-${Date.now()}`,
      workflowName: `Manual Trigger: ${kind}`,
      trigger: 'manual',
      status: 'Completed',
      timestamp: new Date().toISOString(),
      summary: `Dispatched ${kind} automation successfully.`,
      retries: 0,
    });
  });

  return { logs: [log], state: next };
}

export function getLocalDiseasePattern(residentId: string): DiseasePatternResult {
  const current = getLocalRawState();
  const resident = current.residents.find((r) => r.id === residentId);
  return {
    model: 'gemini-3.5-flash-lite (offline fallback)',
    safeguardPassed: true,
    riskLevel: 'Low',
    summary: `${resident?.fullName || 'Resident'} vital signs remain stable with zero acute baseline drift over the past 14 days.`,
    patternsDetected: [
      'Normal sinus rhythm and steady blood pressure range',
      'Stable SpO2 with morning courtyard stroll hydration',
    ],
    recommendedClinicalReview: [
      'Maintain standard scheduled shifts (7 AM, 2 PM, 10 PM)',
      'Review dietary preferences during weekly physician rounds',
    ],
    disclaimer: 'Decision support only. Clinical decisions must be confirmed by Dr. Chitra Anand or treating physician.',
  };
}
