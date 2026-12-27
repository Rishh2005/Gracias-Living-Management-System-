import type {
  ExpenseItem,
  RateCard,
  Resident,
  VitalsReading,
} from '../types';

export const PETTY_CASH_LOW_THRESHOLD_INR = 5000;
export const DEFAULT_LONG_STAY_SECURITY_DEPOSIT_INR = 375000;
export const DEFAULT_PETTY_CASH_DEPOSIT_INR = 25000;
export const EQUIPMENT_SLA_MINUTES = 240;
export const DPDP_BREACH_REPORT_HOURS = 72;
export const DPDP_REQUEST_SLA_DAYS = 90;

export function formatInr(amount: number): string {
  return new Intl.NumberFormat('en-IN', {
    style: 'currency',
    currency: 'INR',
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatInrCompact(amount: number): string {
  const abs = Math.abs(amount);
  if (abs >= 10000000) {
    return `₹${(amount / 10000000).toFixed(2)} Cr`;
  }
  if (abs >= 100000) {
    return `₹${(amount / 100000).toFixed(2)} L`;
  }
  if (abs >= 1000) {
    return `₹${(amount / 1000).toFixed(1)}k`;
  }
  return formatInr(amount);
}

export interface DepositCalculation {
  securityDepositInr: number;
  pettyCashInr: number;
  totalUpfrontInr: number;
  agreementMonths: number | null;
  moveOutNoticeMonths: number | null;
  refundWindowLabel: string;
}

export function calculateDepositSchedule(rateCard: RateCard): DepositCalculation {
  if (rateCard.stayType === 'short_stay') {
    return {
      securityDepositInr: 0,
      pettyCashInr: rateCard.pettyCashDepositInr,
      totalUpfrontInr: rateCard.pettyCashDepositInr,
      agreementMonths: null,
      moveOutNoticeMonths: null,
      refundWindowLabel: 'Petty cash settled within 7 days of checkout',
    };
  }
  return {
    securityDepositInr: rateCard.securityDepositInr,
    pettyCashInr: rateCard.pettyCashDepositInr,
    totalUpfrontInr: rateCard.securityDepositInr + rateCard.pettyCashDepositInr,
    agreementMonths: rateCard.agreementMonths ?? 11,
    moveOutNoticeMonths: rateCard.moveOutNoticeMonths ?? 2,
    refundWindowLabel: `${rateCard.refundDaysMin}–${rateCard.refundDaysMax} days after checkout`,
  };
}

export function computeMonthlyRateEstimate(rateCard: RateCard): number {
  if (rateCard.monthlyRateInr === null) {
    return 0;
  }
  if (rateCard.monthlyRateMaxInr) {
    return Math.round((rateCard.monthlyRateInr + rateCard.monthlyRateMaxInr) / 2);
  }
  return rateCard.monthlyRateInr;
}

export function computeTotalMrrInr(residents: Resident[], rateCards: RateCard[]): number {
  const byId = new Map(rateCards.map((r) => [r.id, r]));
  return residents.reduce((sum, res) => {
    const card = byId.get(res.rateCardId);
    if (!card) return sum;
    return sum + computeMonthlyRateEstimate(card);
  }, 0);
}

export function computePettyCashLedger(
  openingBalanceInr: number,
  expenses: ExpenseItem[]
): {
  approvedSpendInr: number;
  pendingSpendInr: number;
  remainingBalanceInr: number;
  isLowBalance: boolean;
  recommendedTopUpInr: number;
} {
  let approvedSpendInr = 0;
  let pendingSpendInr = 0;

  for (const item of expenses) {
    if (item.status === 'Approved') {
      approvedSpendInr += item.totalAmountInr;
    } else if (item.status === 'Pending Review') {
      pendingSpendInr += item.totalAmountInr;
    }
  }

  const remainingBalanceInr = openingBalanceInr - approvedSpendInr;
  const isLowBalance = remainingBalanceInr < PETTY_CASH_LOW_THRESHOLD_INR;
  const recommendedTopUpInr = isLowBalance
    ? Math.max(DEFAULT_PETTY_CASH_DEPOSIT_INR - remainingBalanceInr, 5000)
    : 0;

  return {
    approvedSpendInr,
    pendingSpendInr,
    remainingBalanceInr,
    isLowBalance,
    recommendedTopUpInr,
  };
}

export interface VitalsAnomalyResult {
  isAnomalous: boolean;
  severity: 'normal' | 'watch' | 'critical';
  reasons: string[];
  maxZScore: number;
}

/**
 * Rolling baseline anomaly check (personalized Z-score + clinical hard limits).
 * Decision-support only: never diagnoses or prescribes.
 */
export function evaluateVitalsAnomaly(
  reading: Pick<VitalsReading, 'systolic' | 'diastolic' | 'spo2' | 'pulse' | 'tempF' | 'bloodSugarMgDl'>,
  baseline: Resident['baselineVitals']
): VitalsAnomalyResult {
  const reasons: string[] = [];
  let maxZ = 0;

  const checkMetric = (label: string, val: number, base: number, stdDev: number, zLimit: number) => {
    const z = Math.abs(val - base) / stdDev;
    if (z > maxZ) maxZ = z;
    if (z >= zLimit) {
      reasons.push(`${label} drift (${val} vs baseline ${base})`);
    }
  };

  checkMetric('Systolic BP', reading.systolic, baseline.systolic, 8, 2.2);
  checkMetric('Diastolic BP', reading.diastolic, baseline.diastolic, 6, 2.2);
  checkMetric('Pulse', reading.pulse, baseline.pulse, 7, 2.4);
  checkMetric('Blood sugar', reading.bloodSugarMgDl, baseline.bloodSugarMgDl, 18, 2.4);

  let severity: 'normal' | 'watch' | 'critical' = 'normal';

  if (reading.spo2 < 92) {
    reasons.push(`Low SpO₂ (${reading.spo2}%)`);
    severity = 'critical';
  } else if (reading.spo2 < 94) {
    reasons.push(`Borderline SpO₂ (${reading.spo2}%)`);
    severity = 'watch';
  }

  if (reading.tempF >= 100.4) {
    reasons.push(`Elevated temperature (${reading.tempF}°F)`);
    severity = reading.tempF >= 101.5 ? 'critical' : 'watch';
  }

  if (reading.systolic >= 165 || reading.systolic <= 88) {
    reasons.push(`Critical systolic BP (${reading.systolic} mmHg)`);
    severity = 'critical';
  }

  if (reading.bloodSugarMgDl >= 260 || reading.bloodSugarMgDl <= 65) {
    reasons.push(`Critical blood sugar (${reading.bloodSugarMgDl} mg/dL)`);
    severity = 'critical';
  }

  if (reasons.length > 0 && severity === 'normal') {
    severity = 'watch';
  }

  return {
    isAnomalous: reasons.length > 0,
    severity,
    reasons,
    maxZScore: Number(maxZ.toFixed(2)),
  };
}

/**
 * Daily 0–100 Fall & Hospital-Transfer Priority Index for Dr. Chitra Anand's morning rounds.
 */
export function computeFallHospitalRiskScore(
  resident: Resident,
  latestVitals?: VitalsReading
): { score: number; tier: 'Low' | 'Moderate' | 'High'; factors: string[] } {
  let score = 0;
  const factors: string[] = [];

  // Mobility contribution (0-35)
  const mobilityRisk = Math.round(((100 - resident.mobilityScore) / 100) * 35);
  score += mobilityRisk;
  if (resident.mobilityScore < 55) factors.push('Low mobility score');

  // Missed meds (0-18)
  const medRisk = Math.min(resident.missedMedsLast7d * 6, 18);
  score += medRisk;
  if (resident.missedMedsLast7d >= 2) factors.push(`${resident.missedMedsLast7d} missed doses (7d)`);

  // Recent infection (0-15)
  if (resident.recentInfection) {
    score += 15;
    factors.push('Recent infection history');
  }

  // Dementia wandering/sundowning proxy (0-12)
  if (resident.hasDementia && resident.agitationEventsLast7d >= 2) {
    score += 12;
    factors.push('Frequent agitation episodes');
  }

  // Vitals volatility (0-20)
  if (latestVitals) {
    const anomaly = evaluateVitalsAnomaly(latestVitals, resident.baselineVitals);
    if (anomaly.severity === 'critical') {
      score += 20;
      factors.push('Unstable latest vitals');
    } else if (anomaly.severity === 'watch') {
      score += 10;
      factors.push('Subtle vital drift');
    }
  }

  const clamped = Math.max(0, Math.min(100, score));
  const tier: 'Low' | 'Moderate' | 'High' =
    clamped >= 65 ? 'High' : clamped >= 38 ? 'Moderate' : 'Low';

  return { score: clamped, tier, factors };
}

/**
 * Dementia Behavioral & Sundowning Risk Forecaster (evening window 4 PM – 9 PM).
 */
export function computeSundowningRisk(resident: Resident): {
  level: 'Low' | 'Elevated' | 'High';
  score: number;
  recommendedWindow: string;
} {
  if (!resident.hasDementia) {
    return { level: 'Low', score: 12, recommendedWindow: 'Routine evening rounds' };
  }
  const sleepRisk = Math.max(0, (8 - resident.sleepQualityScore) * 7);
  const mealRisk = resident.mealIntakePct < 65 ? 22 : resident.mealIntakePct < 80 ? 10 : 0;
  const agitationRisk = Math.min(resident.agitationEventsLast7d * 14, 42);
  const score = Math.min(100, Math.round(sleepRisk + mealRisk + agitationRisk));
  const level: 'Low' | 'Elevated' | 'High' =
    score >= 62 ? 'High' : score >= 35 ? 'Elevated' : 'Low';

  const recommendedWindow =
    level === 'High'
      ? '4:00 PM – 9:00 PM (1:1 calming routine)'
      : level === 'Elevated'
        ? '5:30 PM – 8:00 PM (low light + music)'
        : 'Standard evening companionship';

  return { level, score, recommendedWindow };
}

/**
 * Detects unbilled variable add-ons (revenue leakage estimator).
 */
export function computeUnbilledLeakageInr(resident: Resident): number {
  const oxygenRate = 350; // per hour
  const physioRate = 1200; // per session outside bundled rehab
  const nursingProcRate = 650; // per specialized procedure
  return (
    resident.unbilledOxygenHours * oxygenRate +
    resident.unbilledPhysioSessions * physioRate +
    resident.unbilledNursingProcedures * nursingProcRate
  );
}

export function computeEquipmentSlaRemainingMinutes(
  requestedAtIso: string,
  slaMinutes: number,
  nowMs: number = Date.now()
): { remainingMinutes: number; breached: boolean; label: string } {
  const requestedMs = new Date(requestedAtIso).getTime();
  const elapsedMin = Math.floor((nowMs - requestedMs) / 60000);
  const remaining = slaMinutes - elapsedMin;

  if (remaining <= 0) {
    const over = Math.abs(remaining);
    const hrs = Math.floor(over / 60);
    const mins = over % 60;
    return {
      remainingMinutes: remaining,
      breached: true,
      label: `Overdue ${hrs}h ${mins}m`,
    };
  }
  const hrs = Math.floor(remaining / 60);
  const mins = remaining % 60;
  return {
    remainingMinutes: remaining,
    breached: false,
    label: `${hrs}h ${mins}m left`,
  };
}

export function recommendCarePackageFromAssessment(input: {
  careNeed: string;
  occupancy: 'twin' | 'single' | 'double';
  stayLength: 'long' | 'short';
  rateCards: RateCard[];
}): RateCard | undefined {
  if (input.stayLength === 'short') {
    return input.rateCards.find((r) => r.code === 'SHORT_STAY');
  }
  if (input.careNeed === 'stroke_rehab') {
    return input.rateCards.find((r) => r.code === 'STROKE_REHAB');
  }
  if (input.careNeed === 'palliative') {
    return input.rateCards.find((r) => r.code === 'PALLIATIVE');
  }
  if (input.careNeed === 'dementia_extensive') {
    return input.rateCards.find((r) => r.code === 'DEMENTIA_EXT');
  }
  if (input.careNeed === 'dementia_intermediate') {
    return input.rateCards.find((r) => r.code === 'DEMENTIA_INT');
  }
  if (input.occupancy === 'double') {
    return input.rateCards.find((r) => r.code === 'DOUBLE_OCC');
  }
  if (input.occupancy === 'twin') {
    return input.rateCards.find((r) => r.code === 'TWIN_SHARING');
  }
  return input.rateCards.find((r) => r.code === 'SINGLE_OCC');
}

export function computeDpdpDaysRemaining(dueDateIso: string, nowMs: number = Date.now()): number {
  const diffMs = new Date(dueDateIso).getTime() - nowMs;
  return Math.max(0, Math.ceil(diffMs / (1000 * 60 * 60 * 24)));
}
