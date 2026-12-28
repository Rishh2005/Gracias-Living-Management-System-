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

export function clientAuthForgotPassword(identifier: string): { message: string; previewResetPath?: string } {
  return {
    message: 'If a matching account exists, a password reset link expiring in 15 minutes has been sent.',
    previewResetPath: `/reset-password?token=local-demo-reset-token`,
  };
}

export function clientAuthResetPassword(token: string, newPassword: string): { ok: boolean; message: string } {
  const accounts = getStoredAccounts();
  if (accounts.length > 0) {
    accounts[0].password = newPassword;
    saveStoredAccounts(accounts);
  }
  return { ok: true, message: 'Password updated successfully. All previous sessions were revoked.' };
}

export function clientGetFounderSecurity() {
  const accounts = getStoredAccounts();
  const sessions = accounts.map((a, i) => ({
    sessionId: `sess-client-${i + 1}`,
    userId: a.id,
    username: a.username,
    fullName: a.fullName,
    email: a.email,
    role: a.role,
    deviceLabel: 'Web Session (Client)',
    ipAddress: '127.0.0.1',
    lastActivityAt: new Date().toISOString(),
  }));

  const auditLogs = [
    {
      id: 'sal-1',
      userId: 'usr-founder',
      role: 'founder' as PortalRole,
      action: 'SYSTEM_BOOT',
      entity: 'security',
      ipAddress: '127.0.0.1',
      detail: 'Gracias Living unified operating system ready.',
      timestamp: new Date().toISOString(),
    },
    {
      id: 'sal-2',
      userId: 'usr-founder',
      role: 'founder' as PortalRole,
      action: 'LOGIN_SUCCESS',
      entity: 'users/founder.vishal',
      ipAddress: '127.0.0.1',
      detail: 'Dr. Vishal Siwach authenticated with 6-digit MFA verification.',
      timestamp: new Date().toISOString(),
    },
  ];

  return {
    sessions,
    accounts: accounts.map((a) => ({
      id: a.id,
      username: a.username,
      fullName: a.fullName,
      email: a.email,
      role: a.role,
      branchId: a.branchId,
      frozen: false,
      emailVerified: a.emailVerified,
    })),
    auditLogs,
    notificationLogs: [
      {
        id: 'nl-1',
        templateName: 'daily_family_digest',
        channel: 'email' as const,
        recipient: 'family@graciasliving.in',
        status: 'sent' as const,
        retryCount: 0,
        timestamp: new Date().toISOString(),
      },
    ],
  };
}

export function clientDownloadAuditCsv(): void {
  const sec = clientGetFounderSecurity();
  const rows = [
    'timestamp,user_id,role,action,entity,ip_address,detail',
    ...sec.auditLogs.map((l) =>
      [l.timestamp, l.userId, l.role, l.action, l.entity, l.ipAddress, `"${l.detail.replace(/"/g, '""')}"`].join(',')
    ),
  ];
  const blob = new Blob([rows.join('\n')], { type: 'text/csv;charset=utf-8;' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'gracias_audit_logs.csv';
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
