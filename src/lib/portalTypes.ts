export type PortalRole = 'founder' | 'nurse' | 'family' | 'resident';

export type FontScale = 'base' | 'lg' | 'xl';
export type LangCode = 'en' | 'hi';

export interface AuthUser {
  id: string;
  username: string;
  role: PortalRole;
  fullName: string;
  email: string;
  phone?: string;
  employeeId?: string;
  branchId?: 'blossom' | 'zinnia' | 'jasmine' | 'all';
  floorAssigned?: number;
  linkedResidentId?: string;
  emailVerified: boolean;
  mfaEnabled: boolean;
  preferredLang: LangCode;
  onboardingCompleted: boolean;
  onboardingSkipped: boolean;
  isNewSignup?: boolean;
}

export interface SearchDocument {
  id: string;
  docType: 'life_story' | 'shift_note' | 'clinical_sop' | 'medication' | 'incident_log';
  title: string;
  residentName?: string;
  branchId: 'blossom' | 'zinnia' | 'jasmine' | 'all';
  roomNumber?: string;
  text: string;
  tags: string[];
  timestamp: string;
}

export interface SearchResultItem extends SearchDocument {
  rrfScore: number;
  bm25Score: number;
  vectorScore: number;
  matchedTerms: string[];
}

export interface NotificationLog {
  id: string;
  recipient: string;
  channel: 'email' | 'whatsapp' | 'in_app' | 'sms';
  templateName: string;
  status: 'queued' | 'sent' | 'failed' | 'held_safety_gate' | 'retrying';
  retryCount: number;
  errorMessage?: string;
  subject?: string;
  htmlPreview?: string;
  timestamp: string;
}

export interface AutomationRuleConfig {
  id: string;
  name: string;
  triggerType: 'cron' | 'event';
  scheduleOrEvent: string;
  enabled: boolean;
  runCount: number;
  lastRunAt: string;
}

export interface SecurityAuditLog {
  id: string;
  userId: string;
  role: string;
  action: string;
  entity: string;
  ipAddress: string;
  detail: string;
  timestamp: string;
}

export interface IntegrationStatus {
  supabase: boolean;
  elasticsearch: boolean;
  groq: boolean;
  gemini: boolean;
  resendEmail: boolean;
  whatsapp: boolean;
}

export interface DiseasePatternResult {
  model: string;
  safeguardPassed: boolean;
  riskLevel: 'Low' | 'Watch' | 'Escalate';
  summary: string;
  patternsDetected: string[];
  recommendedClinicalReview: string[];
  disclaimer: string;
}

export interface TourStep {
  selector: string; // matches data-tour="..."
  titleEn: string;
  titleHi: string;
  whatEn: string;
  whatHi: string;
  whenEn: string;
  whenHi: string;
  exampleEn: string;
  exampleHi: string;
}
