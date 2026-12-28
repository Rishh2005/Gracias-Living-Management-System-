import test from 'node:test';
import assert from 'node:assert/strict';
import { clientAuthLogin, clientAuthSignup } from './clientAuth';
import { getLocalScopedState, saveLocalVitals, publishLocalTimeline } from './clientDataStore';

// Mock localStorage for node:test runner
if (typeof globalThis.localStorage === 'undefined') {
  const store = new Map<string, string>();
  globalThis.localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, v); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
    key: (i: number) => Array.from(store.keys())[i] ?? null,
    length: 0,
  };
}

test('clientAuthLogin handles founder.vishal with 2-step MFA challenge', () => {
  const step1 = clientAuthLogin({ identifier: 'founder.vishal', password: 'Gracias@2027' });
  assert.equal('requiresMfa' in step1 && step1.requiresMfa, true);

  const step2 = clientAuthLogin({ identifier: 'founder.vishal', password: 'Gracias@2027', mfaCode: '246810' });
  assert.equal('user' in step2 && step2.user.role, 'founder');
  assert.ok('token' in step2 && step2.token.length > 0);
});

test('clientAuthLogin authenticates nurse.priya, family.ananya, and resident.mehta directly', () => {
  const nurse = clientAuthLogin({ identifier: 'nurse.priya', password: 'Nurse@2027' });
  assert.equal('user' in nurse && nurse.user.role, 'nurse');

  const family = clientAuthLogin({ identifier: 'family.ananya', password: 'Family@2027' });
  assert.equal('user' in family && family.user.role, 'family');

  const resident = clientAuthLogin({ identifier: 'resident.mehta', password: 'Mehta@2027' });
  assert.equal('user' in resident && resident.user.role, 'resident');
});

test('clientAuthSignup creates valid family resident account without 404', () => {
  const signup = clientAuthSignup({
    fullName: 'Sunil Rao',
    email: `sunil.${Date.now()}@gmail.com`,
    password: 'Password@123',
    branchId: 'blossom',
  });
  assert.equal(signup.user.role, 'family');
  assert.ok(signup.assignedUsername.startsWith('family.blossom.'));
  assert.ok(signup.token.startsWith('gl_local_tok_'));
});

test('getLocalScopedState returns full state for founder and scoped state for family', () => {
  const founder = clientAuthLogin({ identifier: 'founder.vishal', password: 'Gracias@2027', mfaCode: '246810' });
  if ('user' in founder) {
    const fState = getLocalScopedState(founder.user);
    assert.ok(fState.residents.length >= 3);
  }

  const family = clientAuthLogin({ identifier: 'family.ananya', password: 'Family@2027' });
  if ('user' in family) {
    const famState = getLocalScopedState(family.user);
    assert.equal(famState.residents.length, 1);
    assert.equal(famState.residents[0].id, 'res-mehta');
  }
});

test('saveLocalVitals and publishLocalTimeline persist mutations locally', () => {
  const { anomaly, state } = saveLocalVitals({
    residentId: 'res-mehta',
    systolic: 124,
    diastolic: 80,
    spo2: 98,
    pulse: 72,
    tempF: 98.4,
    bloodSugarMgDl: 110,
    weightKg: 68,
    loggedBy: 'Nurse Priya',
    source: 'manual',
  });
  assert.equal(anomaly.isAnomalous, false);
  assert.ok(state.vitals.length > 0);

  const tl = publishLocalTimeline({
    residentId: 'res-mehta',
    title: 'Morning Courtyard Walk',
    detail: 'Ramesh ji enjoyed a calm morning walk and tea.',
    category: 'activity',
    approvedForFamily: true,
  });
  assert.equal(tl.heldForClinician, false);
  assert.equal(tl.state.timeline[0].title, 'Morning Courtyard Walk');
});
