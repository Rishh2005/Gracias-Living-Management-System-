import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveRoleFromUsername,
  isValidGmailAddress,
  buildFamilyUsernameFromResidence,
  validateStrongPassword,
  checkBruteForceLockout,
  checkSessionExpired,
  computeRetryBackoffMs,
  hybridRrfSearch,
  redactErrorForClient,
  buildDailyDigestEmailHtml,
} from './securityRules';
import type { SearchDocument } from './portalTypes';

const docs: SearchDocument[] = [
  {
    id: 'd1',
    docType: 'life_story',
    title: 'Mehta ji Evening Sundowning & Music Routine',
    residentName: 'Ramesh Mehta',
    branchId: 'blossom',
    roomNumber: '204',
    text: 'Gets agitated and restless after 5 PM when rushed. Responds calmly to Kishore Kumar classics and Raga Yaman.',
    tags: ['dementia', 'sundowning', '5pm'],
    timestamp: '2026-12-27T08:00:00Z',
  },
  {
    id: 'd2',
    docType: 'shift_note',
    title: 'Blood Glucose Drift Review',
    residentName: 'Harbhajan Bhatia',
    branchId: 'blossom',
    roomNumber: '203',
    text: 'Elevated blood sugar spikes recorded last week after evening sweets. Clinical lead monitoring.',
    tags: ['diabetes', 'glucose', 'spike'],
    timestamp: '2026-12-26T19:00:00Z',
  },
  {
    id: 'd3',
    docType: 'clinical_sop',
    title: 'Oxygen Concentrator 4-Hour SLA SOP',
    branchId: 'all',
    text: 'Verify vendor dispatch within 90 minutes and bedside setup within 240 minutes for same-day hospital discharge.',
    tags: ['sop', 'oxygen', 'discharge'],
    timestamp: '2026-12-10T10:00:00Z',
  },
];

test('validateStrongPassword enforces uppercase, lowercase, number, symbol, and length >= 8', () => {
  assert.equal(validateStrongPassword('weak').valid, false);
  assert.equal(validateStrongPassword('Password1').valid, false);
  assert.equal(validateStrongPassword('Gracias@2027').valid, true);
});

test('checkBruteForceLockout locks account after 5 failed attempts', () => {
  const now = Date.now();
  assert.equal(checkBruteForceLockout(4, now, now + 1000).locked, false);
  const locked = checkBruteForceLockout(5, now, now + 5000);
  assert.equal(locked.locked, true);
  assert.ok(locked.retryAfterSec > 0);
  assert.equal(checkBruteForceLockout(5, now, now + 20 * 60 * 1000).locked, false);
});

test('checkSessionExpired enforces 15 min nurse tablet vs 60 min founder', () => {
  const now = Date.now();
  assert.equal(checkSessionExpired('nurse', now - 16 * 60 * 1000, now), true);
  assert.equal(checkSessionExpired('founder', now - 16 * 60 * 1000, now), false);
  assert.equal(checkSessionExpired('founder', now - 61 * 60 * 1000, now), true);
});

test('computeRetryBackoffMs scales exponentially (1s, 3s, 9s)', () => {
  assert.equal(computeRetryBackoffMs(0), 1000);
  assert.equal(computeRetryBackoffMs(1), 3000);
  assert.equal(computeRetryBackoffMs(2), 9000);
});

test('hybridRrfSearch ranks sundowning note top for agitated after 5 PM', () => {
  const results = hybridRrfSearch('residents who get agitated after 5 PM', docs);
  assert.equal(results[0]?.id, 'd1');
  assert.ok(results[0].rrfScore > 0);
});

test('hybridRrfSearch ranks glucose note top for sugar spikes last week', () => {
  const results = hybridRrfSearch('sugar spikes last week', docs);
  assert.equal(results[0]?.id, 'd2');
});

test('redactErrorForClient strips SQL/API key details from client errors', () => {
  const clean = redactErrorForClient(new Error('SELECT * FROM users WHERE api_key=sk_1234'));
  assert.ok(!clean.includes('sk_1234'));
  assert.ok(!clean.includes('SELECT'));
});

test('buildDailyDigestEmailHtml hides abnormal vitals when safety gate holds reading', () => {
  const html = buildDailyDigestEmailHtml({
    residentName: 'Bhatia Saab',
    branchName: 'Blossom',
    warmSummary: 'Bhatia Saab rested calmly today.',
    bpLabel: '168/95',
    spo2Label: '90%',
    pulseLabel: '98 bpm',
    heldForClinician: true,
    timelineUrl: 'https://graciasliving.in/family',
  });
  assert.ok(!html.includes('168/95'));
  assert.ok(html.includes('Clinical Review Note'));
});

test('resolveRoleFromUsername routes valid keywords strictly', () => {
  assert.equal(resolveRoleFromUsername('resident.mehta').role, 'resident');
  assert.equal(resolveRoleFromUsername('nurse_priya01').role, 'nurse');
  assert.equal(resolveRoleFromUsername('FAMILY-ANANYA').role, 'family');
  assert.equal(resolveRoleFromUsername('founder.vishal').role, 'founder');
});

test('resolveRoleFromUsername blocks ambiguous, missing, and invalid usernames', () => {
  assert.equal(resolveRoleFromUsername('nurse_founder_spoof').valid, false);
  assert.equal(resolveRoleFromUsername('john.doe').valid, false);
  assert.equal(resolveRoleFromUsername('ab').valid, false);
  assert.equal(resolveRoleFromUsername('nurse@bad space!').valid, false);
});

test('isValidGmailAddress accepts only valid @gmail.com addresses', () => {
  assert.equal(isValidGmailAddress('ananya.mehta@gmail.com'), true);
  assert.equal(isValidGmailAddress('User.123+home@GMAIL.COM'), true);
  assert.equal(isValidGmailAddress('user@yahoo.com'), false);
  assert.equal(isValidGmailAddress('user@graciasliving.in'), false);
  assert.equal(isValidGmailAddress('bad email@gmail.com'), false);
});

test('buildFamilyUsernameFromResidence starts with family., embeds residence, strips spoof keywords, and deduplicates', () => {
  const u1 = buildFamilyUsernameFromResidence('blossom', 'Rohan Kapoor');
  assert.equal(u1, 'family.blossom.rohan');
  assert.equal(resolveRoleFromUsername(u1).role, 'family');

  const u2 = buildFamilyUsernameFromResidence('zinnia', 'Rohan Kapoor', ['family.zinnia.rohan']);
  assert.equal(u2, 'family.zinnia.rohan.2');

  const u3 = buildFamilyUsernameFromResidence('jasmine', 'founder_nurse@gmail.com');
  assert.ok(u3.startsWith('family.jasmine.'));
  assert.equal(resolveRoleFromUsername(u3).role, 'family');
});
