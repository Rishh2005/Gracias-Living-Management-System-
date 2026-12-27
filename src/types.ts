export type RoleId =
  | 'super_admin'
  | 'branch_manager'
  | 'clinical_lead'
  | 'nurse'
  | 'finance'
  | 'family'
  | 'external_doctor';

export type BranchId = 'blossom' | 'zinnia' | 'jasmine';

export type CareLevel = 'Fundamental' | 'Intermediate' | 'Extensive';

export type BedStatus =
  | 'Occupied'
  | 'Reserved'
  | 'Turnover'
  | 'Maintenance'
  | 'Short-Stay'
  | 'Available';

export type LeadStage =
  | 'New Enquiry'
  | 'Tour Scheduled'
  | 'Assessment'
  | 'Deposit Confirmed'
  | 'Same-Day Admitted';

export interface Branch {
  id: BranchId;
  name: string;
  address: string;
  area: string;
  launchStatus: 'Active' | 'Launching Jan 2027';
  totalBeds: number;
  floors: number;
  nearbyHospitals: string[];
  hasHospiceWing: boolean;
  managerName: string;
  phone: string;
}

export interface RateCard {
  id: string;
  code: string;
  label: string;
  careTier: CareLevel;
  monthlyRateInr: number | null; // null for custom short-stay quote
  monthlyRateMaxInr?: number;
  gstIncluded: boolean;
  admissionFeeInr: number;
  includesPhysio: boolean;
  stayType: 'long_stay' | 'short_stay';
  securityDepositInr: number;
  pettyCashDepositInr: number;
  agreementMonths: number | null;
  moveOutNoticeMonths: number | null;
  refundDaysMin: number;
  refundDaysMax: number;
  description: string;
  updatedAt: string;
}

export interface AddOnRateItem {
  id: string;
  category: string;
  label: string;
  unitLabel: string;
  defaultUnitPriceInr: number;
}

export interface Bed {
  id: string;
  branchId: BranchId;
  floor: number;
  roomNumber: string;
  bedLabel: string;
  roomType: 'Twin Sharing' | 'Single Occupancy' | 'Double Occupancy' | 'Hospice Suite';
  status: BedStatus;
  residentId?: string;
  rateCardId: string;
}

export interface LifeStoryProfile {
  favoriteTea: string;
  teaTime: string;
  dietPreference: 'Vegetarian' | 'Veg + Non-Veg (2x/week)';
  calmingMusic: string;
  calmingRoutines: string[];
  knownTriggers: string[];
  allergies: string[];
  mobilityAid: string;
  languagePreference: 'English' | 'Hindi' | 'Hinglish' | 'Punjabi';
  hobbies: string[];
}

export interface VitalsReading {
  id: string;
  residentId: string;
  recordedAt: string; // ISO
  systolic: number;
  diastolic: number;
  spo2: number;
  pulse: number;
  tempF: number;
  bloodSugarMgDl: number;
  weightKg: number;
  loggedBy: string;
  source: 'manual' | 'voice_copilot' | 'device';
  heldForClinician: boolean;
  anomalyReason?: string;
  reviewedBy?: string;
}

export interface MarItem {
  id: string;
  residentId: string;
  medicationName: string;
  dosage: string;
  scheduleTime: string;
  route: string;
  prescribedBy: string;
  givenToday: boolean;
  givenAt?: string;
  givenBy?: string;
}

export interface DailyTimelineEntry {
  id: string;
  residentId: string;
  time: string;
  category: 'tea' | 'meal' | 'vitals' | 'medication' | 'activity' | 'physio' | 'doctor' | 'hospice';
  title: string;
  titleHi?: string;
  detail: string;
  completed: boolean;
  photoUrl?: string;
  approvedForFamily: boolean;
}

export interface HospiceLog {
  id: string;
  residentId: string;
  recordedAt: string;
  painScore: number; // 0-10
  comfortScore: number; // 0-10
  breathingCalm: boolean;
  prayerPreference: string;
  homeFoodNote: string;
  overnightPassHolder?: string;
  overnightPassValidUntil?: string;
  notes: string;
}

export interface Resident {
  id: string;
  fullName: string;
  preferredName: string;
  age: number;
  gender: 'M' | 'F';
  portraitUrl?: string;
  branchId: BranchId;
  roomNumber: string;
  bedId: string;
  rateCardId: string;
  careLevel: CareLevel;
  conditions: string[];
  hasDementia: boolean;
  isHospice: boolean;
  stayType: 'long_stay' | 'short_stay';
  admissionDate: string;
  treatingDoctor: {
    name: string;
    specialty: string;
    hospital: string;
    phone: string;
  };
  guardian: {
    name: string;
    relation: string;
    location: string;
    isNri: boolean;
    phone: string;
    email: string;
    verified: boolean;
  };
  lifeStory: LifeStoryProfile;
  mobilityScore: number; // 0-100 lower = higher fall risk
  missedMedsLast7d: number;
  recentInfection: boolean;
  sleepQualityScore: number; // 1-10
  agitationEventsLast7d: number;
  mealIntakePct: number; // 0-100
  familySentimentScore: number; // 0-100
  unbilledOxygenHours: number;
  unbilledPhysioSessions: number;
  unbilledNursingProcedures: number;
  securityDepositPaidInr: number;
  agreementStatus: 'Signed (e-Sign)' | 'Pending e-Sign' | 'Short-Stay Waiver';
  agreementRenewalDate?: string;
  pettyCashOpeningInr: number;
  baselineVitals: {
    systolic: number;
    diastolic: number;
    spo2: number;
    pulse: number;
    tempF: number;
    bloodSugarMgDl: number;
    weightKg: number;
  };
}

export interface ExpenseItem {
  id: string;
  residentId: string;
  branchId: BranchId;
  date: string;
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
  status: 'Approved' | 'Pending Review' | 'Rejected';
  source: 'OCR' | 'Manual' | 'Voice';
  receiptSummary?: string;
}

export interface Lead {
  id: string;
  familyName: string;
  elderName: string;
  careNeed: string;
  preferredBranch: BranchId;
  recommendedRateCardId: string;
  urgency: 'Immediate Hospital Discharge' | 'Long-Term Dementia' | 'NRI Planning' | 'Short-Term Respite';
  stage: LeadStage;
  isNri: boolean;
  timezone?: string;
  source: '7-Step Assessment' | 'WhatsApp' | 'Voice AI' | 'Justdial' | 'Hospital Referral';
  tourSlot?: string;
  tourType?: 'In-Person' | 'Live Video Tour';
  hospitalOrigin?: string;
  createdAt: string;
  notes: string;
}

export interface EquipmentRequest {
  id: string;
  residentOrLeadName: string;
  branchId: BranchId;
  roomNumber: string;
  items: string[];
  vendor: string;
  requestedAt: string; // ISO
  slaMinutes: number; // 240 mins = 4 hours
  status: 'Ordered' | 'Dispatched' | 'Installed' | 'Breached';
  checklistCompleted: {
    dischargeSummary: boolean;
    idVerification: boolean;
    eSignAgreement: boolean;
    depositConfirmed: boolean;
    lifeStoryCollected: boolean;
  };
}

export interface ConsentRecord {
  id: string;
  residentId: string;
  purpose:
    | 'clinical_care_records'
    | 'daily_photo_video_whatsapp'
    | 'external_doctor_link'
    | 'ai_note_and_voice_processing'
    | 'marketing_updates';
  title: string;
  plainLanguageNotice: string;
  noticeLanguage: 'English' | 'Hindi';
  granted: boolean;
  grantedBy: string;
  isGuardianConsent: boolean;
  updatedAt: string;
  version: string;
}

export interface DataPrincipalRequest {
  id: string;
  residentId: string;
  type: 'Access' | 'Correction' | 'Erasure' | 'Nomination';
  requestedBy: string;
  summary: string;
  status: 'Received' | 'In Review' | 'Completed';
  createdAt: string;
  dueDate: string; // 90-day SLA
}

export interface DepositRefundRecord {
  id: string;
  residentName: string;
  branchId: BranchId;
  securityDepositInr: number;
  pettyCashBalanceInr: number;
  deductionsInr: number;
  checkoutDate: string;
  refundDueStart: string; // +30d
  refundDueEnd: string; // +45d
  status: 'Pending Final Audit' | 'Approved for Payout' | 'Refunded';
}

export interface AutomationRun {
  id: string;
  workflowName: string;
  trigger: string;
  status: 'Completed' | 'Awaiting Approval' | 'Failed (DLQ)' | 'Running';
  timestamp: string;
  branchId?: BranchId;
  summary: string;
  retries: number;
}

export interface AuditLogEntry {
  id: string;
  timestamp: string;
  actorRole: RoleId;
  actorName: string;
  branchId: BranchId | 'all';
  action: string;
  entity: string;
  detail: string;
}

export interface VoiceCallRecord {
  id: string;
  direction: 'Inbound' | 'Outbound' | 'Nurse Co-Pilot';
  language: 'English' | 'Hindi' | 'Hinglish';
  callerName: string;
  branchId: BranchId;
  durationSec: number;
  summary: string;
  toolsExecuted: string[];
  handoffTriggered: boolean;
  handoffReason?: string;
  createdAt: string;
}

export interface AppStatePayload {
  branches: Branch[];
  rateCards: RateCard[];
  addOnRates: AddOnRateItem[];
  beds: Bed[];
  residents: Resident[];
  vitals: VitalsReading[];
  marItems: MarItem[];
  timeline: DailyTimelineEntry[];
  hospiceLogs: HospiceLog[];
  expenses: ExpenseItem[];
  leads: Lead[];
  equipmentRequests: EquipmentRequest[];
  consents: ConsentRecord[];
  dpdpRequests: DataPrincipalRequest[];
  refunds: DepositRefundRecord[];
  automationRuns: AutomationRun[];
  auditLogs: AuditLogEntry[];
  voiceCalls: VoiceCallRecord[];
  serverTime: string;
}

export interface DoctorShareLinkResponse {
  token: string;
  expiresAt: string;
  residentId: string;
  residentName: string;
  branchName: string;
  urlPath: string;
}
