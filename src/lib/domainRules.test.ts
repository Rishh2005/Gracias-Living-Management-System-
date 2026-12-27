import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateDepositSchedule,
  computeTotalMrrInr,
  computePettyCashLedger,
  evaluateVitalsAnomaly,
  computeFallHospitalRiskScore,
  computeSundowningRisk,
  computeUnbilledLeakageInr,
  computeEquipmentSlaRemainingMinutes,
  recommendCarePackageFromAssessment,
} from './domainRules';
import type { ExpenseItem, RateCard, Resident, VitalsReading } from '../types';

const sampleRates: RateCard[] = [
  {
    id: 'rc-twin',
    code: 'TWIN_SHARING',
    label: 'Twin Sharing',
    careTier: 'Fundamental',
    monthlyRateInr: 69000,
    gstIncluded: true,
    admissionFeeInr: 0,
    includesPhysio: false,
    stayType: 'long_stay',
    securityDepositInr: 375000,
    pettyCashDepositInr: 25000,
    agreementMonths: 11,
    moveOutNoticeMonths: 2,
    refundDaysMin: 30,
    refundDaysMax: 45,
    description: '',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'rc-palliative',
    code: 'PALLIATIVE',
    label: 'Palliative Care',
    careTier: 'Extensive',
    monthlyRateInr: 135900,
    monthlyRateMaxInr: 158500,
    gstIncluded: true,
    admissionFeeInr: 0,
    includesPhysio: false,
    stayType: 'long_stay',
    securityDepositInr: 375000,
    pettyCashDepositInr: 25000,
    agreementMonths: 11,
    moveOutNoticeMonths: 2,
    refundDaysMin: 30,
    refundDaysMax: 45,
    description: '',
    updatedAt: '2026-12-01T00:00:00Z',
  },
  {
    id: 'rc-short',
    code: 'SHORT_STAY',
    label: 'Short Stay (up to 3 weeks)',
    careTier: 'Intermediate',
    monthlyRateInr: null,
    gstIncluded: true,
    admissionFeeInr: 0,
    includesPhysio: false,
    stayType: 'short_stay',
    securityDepositInr: 0,
    pettyCashDepositInr: 25000,
    agreementMonths: null,
    moveOutNoticeMonths: null,
    refundDaysMin: 7,
    refundDaysMax: 14,
    description: '',
    updatedAt: '2026-12-01T00:00:00Z',
  },
];

const sampleResident: Resident = {
  id: 'res-1',
  fullName: 'Ramesh Mehta',
  preferredName: 'Mehta ji',
  age: 79,
  gender: 'M',
  branchId: 'blossom',
  roomNumber: '204',
  bedId: 'b-1',
  rateCardId: 'rc-twin',
  careLevel: 'Intermediate',
  conditions: ['Dementia'],
  hasDementia: true,
  isHospice: false,
  stayType: 'long_stay',
  admissionDate: '2026-06-10',
  treatingDoctor: { name: 'Dr. R. Kapoor', specialty: 'Neurology', hospital: 'Medanta', phone: '+91 98111 00000' },
  guardian: { name: 'Ananya Mehta', relation: 'Daughter', location: 'London, UK', isNri: true, phone: '+44 7700 900000', email: 'ananya@example.com', verified: true },
  lifeStory: {
    favoriteTea: 'Cardamom ginger chai',
    teaTime: '7:00 AM',
    dietPreference: 'Vegetarian',
    calmingMusic: 'Raga Yaman',
    calmingRoutines: [],
    knownTriggers: [],
    allergies: [],
    mobilityAid: 'Walker',
    languagePreference: 'Hinglish',
    hobbies: [],
  },
  mobilityScore: 42,
  missedMedsLast7d: 2,
  recentInfection: true,
  sleepQualityScore: 4,
  agitationEventsLast7d: 3,
  mealIntakePct: 58,
  familySentimentScore: 72,
  unbilledOxygenHours: 4,
  unbilledPhysioSessions: 2,
  unbilledNursingProcedures: 1,
  securityDepositPaidInr: 375000,
  agreementStatus: 'Signed (e-Sign)',
  pettyCashOpeningInr: 25000,
  baselineVitals: {
    systolic: 126,
    diastolic: 78,
    spo2: 97,
    pulse: 74,
    tempF: 98.4,
    bloodSugarMgDl: 118,
    weightKg: 66,
  },
};

test('long stay deposit enforces ₹3.75L + ₹25k and 11-month agreement', () => {
  const sched = calculateDepositSchedule(sampleRates[0]);
  assert.equal(sched.securityDepositInr, 375000);
  assert.equal(sched.pettyCashInr, 25000);
  assert.equal(sched.totalUpfrontInr, 400000);
  assert.equal(sched.agreementMonths, 11);
  assert.equal(sched.moveOutNoticeMonths, 2);
});

test('short stay deposit waives security deposit and keeps ₹25k petty cash only', () => {
  const sched = calculateDepositSchedule(sampleRates[2]);
  assert.equal(sched.securityDepositInr, 0);
  assert.equal(sched.pettyCashInr, 25000);
  assert.equal(sched.totalUpfrontInr, 25000);
  assert.equal(sched.agreementMonths, null);
});

test('computeTotalMrrInr uses midpoint for ranged palliative tier', () => {
  const total = computeTotalMrrInr(
    [sampleResident, { ...sampleResident, id: 'res-2', rateCardId: 'rc-palliative' }],
    sampleRates
  );
  assert.equal(total, 69000 + Math.round((135900 + 158500) / 2));
});

test('petty cash ledger detects low balance below ₹5,000 threshold', () => {
  const expenses: ExpenseItem[] = [
    {
      id: 'e1',
      residentId: 'res-1',
      branchId: 'blossom',
      date: '2026-12-20',
      vendor: 'Apollo Pharmacy',
      category: 'Medicines',
      description: 'Monthly meds',
      gstAmountInr: 1200,
      totalAmountInr: 21500,
      status: 'Approved',
      source: 'OCR',
    },
    {
      id: 'e2',
      residentId: 'res-1',
      branchId: 'blossom',
      date: '2026-12-22',
      vendor: 'Dr. Lal PathLabs',
      category: 'Diagnostics',
      description: 'CBC panel',
      gstAmountInr: 0,
      totalAmountInr: 1800,
      status: 'Pending Review',
      source: 'OCR',
    },
  ];
  const ledger = computePettyCashLedger(25000, expenses);
  assert.equal(ledger.remainingBalanceInr, 3500);
  assert.equal(ledger.pendingSpendInr, 1800);
  assert.equal(ledger.isLowBalance, true);
  assert.equal(ledger.recommendedTopUpInr, 21500);
});

test('evaluateVitalsAnomaly flags low SpO2 and severe BP drift as critical', () => {
  const result = evaluateVitalsAnomaly(
    { systolic: 170, diastolic: 98, spo2: 90, pulse: 102, tempF: 100.8, bloodSugarMgDl: 150 },
    sampleResident.baselineVitals
  );
  assert.equal(result.isAnomalous, true);
  assert.equal(result.severity, 'critical');
  assert.ok(result.reasons.some((r) => r.includes('SpO₂')));
});

test('fall & hospital transfer score rises with low mobility, missed meds, and infection', () => {
  const abnormal: VitalsReading = {
    id: 'v1',
    residentId: 'res-1',
    recordedAt: '2026-12-27T08:00:00Z',
    systolic: 168,
    diastolic: 95,
    spo2: 91,
    pulse: 98,
    tempF: 99.1,
    bloodSugarMgDl: 145,
    weightKg: 65,
    loggedBy: 'Nurse Priya',
    source: 'manual',
    heldForClinician: true,
  };
  const risk = computeFallHospitalRiskScore(sampleResident, abnormal);
  assert.equal(risk.tier, 'High');
  assert.ok(risk.score >= 70);
});

test('sundowning risk identifies high-risk evening window for dementia resident', () => {
  const risk = computeSundowningRisk(sampleResident);
  assert.equal(risk.level, 'High');
  assert.ok(risk.recommendedWindow.includes('4:00 PM'));
});

test('unbilled revenue leakage computes oxygen + physio + nursing accurately', () => {
  assert.equal(computeUnbilledLeakageInr(sampleResident), 4 * 350 + 2 * 1200 + 1 * 650);
});

test('equipment 4-hour SLA detects overdue and active countdown', () => {
  const now = new Date('2026-12-27T10:00:00Z').getTime();
  const active = computeEquipmentSlaRemainingMinutes('2026-12-27T08:30:00Z', 240, now);
  assert.equal(active.breached, false);
  assert.equal(active.remainingMinutes, 150);

  const overdue = computeEquipmentSlaRemainingMinutes('2026-12-27T05:00:00Z', 240, now);
  assert.equal(overdue.breached, true);
  assert.ok(overdue.label.startsWith('Overdue'));
});

test('assessment recommender routes short stay properly', () => {
  const rec = recommendCarePackageFromAssessment({
    careNeed: 'dementia_extensive',
    occupancy: 'single',
    stayLength: 'short',
    rateCards: sampleRates,
  });
  assert.equal(rec?.code, 'SHORT_STAY');
});
