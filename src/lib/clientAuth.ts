import type { AuthUser, PortalRole } from './portalTypes';
import { buildFamilyUsernameFromResidence } from './securityRules';

interface LocalAccount {
  id: string;
  username: string;
  role: PortalRole;
  fullName: string;
  email: string;
  password: string;
  branchId: 'blossom' | 'zinnia' | 'jasmine' | 'all';
  linkedResidentId?: string;
  mfaEnabled: boolean;
  emailVerified: boolean;
}

const DEMO_ACCOUNTS: LocalAccount[] = [
  {
    id: 'usr-founder',
    username: 'founder.vishal',
    role: 'founder',
    fullName: 'Dr. Vishal Siwach',
    email: 'founder@graciasliving.in',
    password: 'Gracias@2027',
    branchId: 'all',
    mfaEnabled: true,
    emailVerified: true,
  },
  {
    id: 'usr-nurse',
    username: 'nurse.priya',
    role: 'nurse',
    fullName: 'Nurse Priya Nair',
    email: 'nurse@graciasliving.in',
    password: 'Nurse@2027',
    branchId: 'blossom',
    linkedResidentId: 'res-mehta',
    mfaEnabled: false,
    emailVerified: true,
  },
  {
    id: 'usr-family',
    username: 'family.ananya',
    role: 'family',
    fullName: 'Ananya Mehta',
    email: 'family@graciasliving.in',
    password: 'Family@2027',
    branchId: 'blossom',
    linkedResidentId: 'res-mehta',
    mfaEnabled: false,
    emailVerified: true,
  },
  {
    id: 'usr-resident',
    username: 'resident.mehta',
    role: 'resident',
    fullName: 'Ramesh Chandra Mehta',
    email: 'mehta@graciasliving.in',
    password: 'Mehta@2027',
    branchId: 'blossom',
    linkedResidentId: 'res-mehta',
    mfaEnabled: false,
    emailVerified: true,
  },
];

function getStoredAccounts(): LocalAccount[] {
  try {
    const raw = localStorage.getItem('gl_local_accounts');
    if (raw) {
      const parsed = JSON.parse(raw);
      if (Array.isArray(parsed) && parsed.length > 0) return parsed;
    }
  } catch {
    // ignore
  }
  localStorage.setItem('gl_local_accounts', JSON.stringify(DEMO_ACCOUNTS));
  return DEMO_ACCOUNTS;
}

function saveStoredAccounts(accounts: LocalAccount[]) {
  try {
    localStorage.setItem('gl_local_accounts', JSON.stringify(accounts));
  } catch {
    // ignore
  }
}

export function clientAuthLogin(payload: {
  identifier: string;
  password: string;
  mfaCode?: string;
}): { user: AuthUser; token: string } | { requiresMfa: true; message: string } {
  const accounts = getStoredAccounts();
  const idNorm = payload.identifier.trim().toLowerCase();
  const acc = accounts.find((a) => a.username === idNorm || a.email.toLowerCase() === idNorm);

  if (!acc || acc.password !== payload.password.trim()) {
    throw new Error('Invalid username or password.');
  }

  if (acc.role === 'founder' && acc.mfaEnabled && !payload.mfaCode) {
    return {
      requiresMfa: true,
      message: 'Enter your 6-digit verification code to continue. (Demo code: 246810)',
    };
  }

  if (acc.role === 'founder' && acc.mfaEnabled && payload.mfaCode?.trim() !== '246810') {
    throw new Error('Invalid 6-digit verification code. (Demo code: 246810)');
  }

  const token = `gl_local_tok_${acc.id}_${Date.now()}`;
  const user: AuthUser = {
    id: acc.id,
    username: acc.username,
    role: acc.role,
    fullName: acc.fullName,
    email: acc.email,
    branchId: acc.branchId,
    linkedResidentId: acc.linkedResidentId,
    emailVerified: acc.emailVerified,
    mfaEnabled: acc.mfaEnabled,
    preferredLang: acc.role === 'resident' ? 'hi' : 'en',
    onboardingCompleted: true,
    onboardingSkipped: false,
  };

  try {
    localStorage.setItem('gl_current_token', token);
    localStorage.setItem('gl_current_user', JSON.stringify(user));
  } catch {
    // ignore
  }

  return { user, token };
}

export function clientAuthSignup(payload: {
  fullName: string;
  email: string;
  password: string;
  phone?: string;
  branchId: 'blossom' | 'zinnia' | 'jasmine';
}): { user: AuthUser; token: string; assignedUsername: string } {
  const accounts = getStoredAccounts();
  const emailNorm = payload.email.trim().toLowerCase();
  if (accounts.some((a) => a.email.toLowerCase() === emailNorm)) {
    throw new Error('An account with this email address already exists.');
  }

  const assignedUsername = buildFamilyUsernameFromResidence(
    payload.branchId,
    payload.fullName,
    accounts.map((a) => a.username)
  );

  const newAcc: LocalAccount = {
    id: `usr-${Date.now()}`,
    username: assignedUsername,
    role: 'family',
    fullName: payload.fullName.trim(),
    email: emailNorm,
    password: payload.password,
    branchId: payload.branchId,
    linkedResidentId: payload.branchId === 'jasmine' ? 'res-desai' : payload.branchId === 'zinnia' ? 'res-sharma' : 'res-mehta',
    mfaEnabled: false,
    emailVerified: true,
  };

  accounts.push(newAcc);
  saveStoredAccounts(accounts);

  const token = `gl_local_tok_${newAcc.id}_${Date.now()}`;
  const user: AuthUser = {
    id: newAcc.id,
    username: newAcc.username,
    role: newAcc.role,
    fullName: newAcc.fullName,
    email: newAcc.email,
    branchId: newAcc.branchId,
    linkedResidentId: newAcc.linkedResidentId,
    emailVerified: newAcc.emailVerified,
    mfaEnabled: newAcc.mfaEnabled,
    preferredLang: 'en',
    onboardingCompleted: false, // Triggers onboarding tour
    onboardingSkipped: false,
  };

  try {
    localStorage.setItem('gl_current_token', token);
    localStorage.setItem('gl_current_user', JSON.stringify(user));
  } catch {
    // ignore
  }

  return { user, token, assignedUsername };
}
