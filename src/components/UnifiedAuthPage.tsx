import { useEffect, useState } from 'react';
import { CheckCircle2, Eye, EyeOff, KeyRound, MailCheck } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import {
  authForgotPassword,
  authLogin,
  authResetPassword,
  authSignup,
  authVerifyEmail,
} from '../lib/portalApi';
import type { PortalRole } from '../lib/portalTypes';
import { buildFamilyUsernameFromResidence, isValidGmailAddress } from '../lib/securityRules';
import heroBlossom from '../assets/images/hero_blossom_residence_1798366747022.jpg';
import gardenMorningTea from '../assets/images/garden_morning_tea_1798366748891.jpg';

type AuthMode = 'login' | 'signup' | 'forgot';

function workspacePathFor(role: PortalRole): string {
  if (role === 'founder') return '/founder/console';
  return `/${role}`;
}

export function UnifiedAuthPage() {
  const { navigate, setSession, lang, sessionNotice, clearSessionNotice } = useApp();

  const [mode, setMode] = useState<AuthMode>('login');
  const [identifier, setIdentifier] = useState('');
  const [branchId, setBranchId] = useState<'blossom' | 'zinnia' | 'jasmine'>('blossom');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [rememberMe, setRememberMe] = useState(true);

  const [mfaRequired, setMfaRequired] = useState(false);
  const [mfaCode, setMfaCode] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(null);
  const [previewResetPath, setPreviewResetPath] = useState<string | null>(null);
  const [previewVerifyPath, setPreviewVerifyPath] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const clearAlerts = () => {
    setError(null);
    setInfo(null);
    setPreviewResetPath(null);
    setPreviewVerifyPath(null);
    clearSessionNotice();
  };

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setSubmitting(true);
    try {
      const res = await authLogin({
        identifier,
        password,
        rememberMe,
        mfaCode: mfaRequired ? mfaCode : undefined,
      });
      if ('requiresMfa' in res) {
        setMfaRequired(true);
        setInfo(res.message);
      } else {
        setSession(res.token, res.user);
        navigate(workspacePathFor(res.user.role));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const handleQuickDemo = async (demo: {
    identifier: string;
    password: string;
    mfaCode?: string;
  }) => {
    clearAlerts();
    setIdentifier(demo.identifier);
    setPassword(demo.password);
    if (demo.mfaCode) {
      setMfaCode(demo.mfaCode);
      setMfaRequired(true);
    } else {
      setMfaCode('');
      setMfaRequired(false);
    }
    setSubmitting(true);
    try {
      const res = await authLogin({
        identifier: demo.identifier,
        password: demo.password,
        rememberMe: true,
        mfaCode: demo.mfaCode,
      });
      if ('requiresMfa' in res) {
        setMfaRequired(true);
        setInfo(res.message);
      } else {
        setSession(res.token, res.user);
        navigate(workspacePathFor(res.user.role));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to sign in');
    } finally {
      setSubmitting(false);
    }
  };

  const previewAssignedUsername = buildFamilyUsernameFromResidence(branchId, fullName || email || 'member');

  const handleSignup = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    if (!isValidGmailAddress(email)) {
      setError(
        lang === 'hi'
          ? 'कृपया एक मान्य Gmail पता (@gmail.com) दर्ज करें।'
          : 'Please enter a valid Gmail address ending in @gmail.com.'
      );
      return;
    }
    setSubmitting(true);
    try {
      const res = await authSignup({
        fullName,
        email,
        password,
        phone: phone || undefined,
        branchId,
      });
      if ('previewVerifyPath' in res && typeof res.previewVerifyPath === 'string') {
        setPreviewVerifyPath(res.previewVerifyPath);
      }
      setSession(res.token, res.user);
      navigate(workspacePathFor(res.user.role));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to create account');
    } finally {
      setSubmitting(false);
    }
  };

  const handleForgot = async (e: React.FormEvent) => {
    e.preventDefault();
    clearAlerts();
    setSubmitting(true);
    try {
      const res = await authForgotPassword(identifier);
      setInfo(res.message);
      if (res.previewResetPath) setPreviewResetPath(res.previewResetPath);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to process recovery request');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="relative overflow-hidden min-h-[calc(100vh-44px)] bg-[#f8f7f4] text-stone-900 flex flex-col justify-start sm:justify-center">
      {/* Blurred slow-motion garden morning tea backdrop matching quiet-luxury sage/ivory theme */}
      <div
        aria-hidden="true"
        className="auth-ambient-backdrop pointer-events-none absolute inset-0 overflow-hidden"
      >
        <img
          src={gardenMorningTea}
          alt=""
          className="auth-ambient-motion w-full h-full object-cover blur-[10px] opacity-60 scale-110"
        />
        <div className="auth-sunbeam absolute inset-0" />
        <div className="absolute inset-0 bg-gradient-to-br from-[#f8f7f4]/78 via-[#f4f7f5]/68 to-[#e6ede8]/80" />
      </div>

      <div className="relative z-10 max-w-5xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 sm:py-10">
        <div className="grid grid-cols-1 lg:grid-cols-12 rounded-2xl sm:rounded-3xl overflow-hidden border border-white/80 bg-white/95 backdrop-blur-md shadow-xl shadow-stone-900/10">
          {/* Left Visual Column — Quiet Luxury Brand Frame */}
          <div className="hidden lg:flex lg:col-span-6 relative bg-stone-900 min-h-[560px]">
            <img
              src={heroBlossom}
              alt="Sunlit courtyard at Gracias Living Blossom residence in Sector 43 Gurugram"
              className="w-full h-full object-cover opacity-85"
            />
            <div className="absolute inset-0 bg-gradient-to-t from-stone-950/90 via-stone-950/35 to-transparent p-10 flex flex-col justify-end text-white space-y-3">
              <div className="text-xs tracking-widest uppercase text-emerald-200/95 font-medium">
                {lang === 'hi'
                  ? 'गुरुग्राम · ब्लॉसम · ज़िनिया · जैस्मीन'
                  : 'Gurugram · Blossom · Zinnia · Jasmine'}
              </div>
              <h2 className="font-display text-3xl font-medium leading-tight">
                {lang === 'hi'
                  ? 'शांत गरिमा और 24/7 भरोसेमंद देखभाल'
                  : 'Quiet luxury backed by clinical dependability'}
              </h2>
              <p className="text-sm text-stone-200 leading-relaxed max-w-sm">
                {lang === 'hi'
                  ? 'आपके यूज़रनेम से आपका सुरक्षित कार्यक्षेत्र स्वतः खुल जाता है।'
                  : '304+ residents served · 70% dementia care · 4-hr equipment SLA · Dedicated Hospice launching Jan 2027.'}
              </p>
            </div>
          </div>

          {/* Right Form Column — Single Unified Auth Interface */}
          <div className="lg:col-span-6 p-5 sm:p-9 lg:p-10 flex flex-col justify-between gap-5 sm:gap-6">
            <div className="space-y-5 sm:space-y-6">
              <div className="space-y-1">
                <div className="font-display text-2xl sm:text-3xl font-medium tracking-tight text-stone-900">
                  Gracias Living
                </div>
                <p className="text-xs sm:text-sm text-stone-600 leading-relaxed">
                  {mode === 'login'
                    ? lang === 'hi'
                      ? 'अपने यूज़रनेम या Gmail और पासवर्ड से साइन इन करें।'
                      : 'Sign in with your assigned username or Gmail and password.'
                    : mode === 'signup'
                      ? lang === 'hi'
                        ? 'अपने Gmail पते से खाता बनाएं — निवास के अनुसार यूज़रनेम अपने-आप मिलेगा।'
                        : 'Create your account with Gmail. Your family username is assigned automatically by residence.'
                      : lang === 'hi'
                        ? 'पासवर्ड रीसेट लिंक के लिए यूज़रनेम या ईमेल दर्ज करें।'
                        : 'Enter your username or email to receive a 15-minute reset link.'}
                </p>
              </div>

              {/* Single Auth Action Switcher (Log In / Sign Up / Forgot) */}
              <div
                role="tablist"
                aria-label={lang === 'hi' ? 'साइन इन विकल्प' : 'Account access'}
                className="flex items-center gap-1 p-1 bg-stone-100 rounded-xl border border-stone-200"
              >
                {([
                  ['login', lang === 'hi' ? 'साइन इन' : 'Sign In'],
                  ['signup', lang === 'hi' ? 'नया खाता' : 'Create Account'],
                  ['forgot', lang === 'hi' ? 'पासवर्ड रीसेट' : 'Forgot Password'],
                ] as const).map(([id, label]) => (
                  <button
                    key={id}
                    type="button"
                    role="tab"
                    aria-selected={mode === id}
                    onClick={() => {
                      setMode(id);
                      setMfaRequired(false);
                      clearAlerts();
                    }}
                    className={`flex-1 min-h-[40px] px-2 rounded-lg text-[11px] sm:text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap ${
                      mode === id
                        ? 'bg-white text-stone-900 shadow-xs'
                        : 'text-stone-600 hover:text-stone-900'
                    }`}
                  >
                    {label}
                  </button>
                ))}
              </div>

              {sessionNotice && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 px-3.5 py-2.5 text-xs">
                  {sessionNotice}
                </div>
              )}

              {error && (
                <div
                  role="alert"
                  className="rounded-xl border border-red-300 bg-red-50 text-red-900 px-3.5 py-2.5 text-xs font-medium"
                >
                  {error}
                </div>
              )}

              {info && (
                <div
                  role="status"
                  className="rounded-xl border border-emerald-400 bg-emerald-50 text-emerald-950 px-3.5 py-2.5 text-xs space-y-1.5"
                >
                  <p>{info}</p>
                  {previewResetPath && (
                    <button
                      type="button"
                      onClick={() => navigate(previewResetPath)}
                      className="underline font-semibold text-emerald-900 cursor-pointer block"
                    >
                      Open reset link preview →
                    </button>
                  )}
                  {previewVerifyPath && (
                    <button
                      type="button"
                      onClick={() => navigate(previewVerifyPath)}
                      className="underline font-semibold text-emerald-900 cursor-pointer block"
                    >
                      Open email verification preview →
                    </button>
                  )}
                </div>
              )}

              {/* UNIFIED SIGN IN */}
              {mode === 'login' && (
                <form onSubmit={handleLogin} className="space-y-4">
                  <label className="block space-y-1.5 text-sm font-medium text-stone-800">
                    <span>{lang === 'hi' ? 'यूज़रनेम या ईमेल' : 'Username or Email'}</span>
                    <input
                      type="text"
                      required
                      autoComplete="username"
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="e.g. name.lastname"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-stone-300 bg-white text-stone-900 outline-none focus:border-sage-700"
                    />
                  </label>

                  <label className="block space-y-1.5 text-sm font-medium text-stone-800">
                    <span>{lang === 'hi' ? 'पासवर्ड' : 'Password'}</span>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="current-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="••••••••"
                        className="w-full min-h-[48px] pl-3.5 pr-12 rounded-xl border border-stone-300 bg-white text-stone-900 outline-none focus:border-sage-700"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-stone-500 hover:text-stone-900 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                  </label>

                  {mfaRequired && (
                    <label className="block space-y-1.5 text-sm font-medium text-stone-800">
                      <span>{lang === 'hi' ? '6-अंकों का सत्यापन कोड' : '6-Digit Verification Code'}</span>
                      <input
                        type="text"
                        required
                        inputMode="numeric"
                        maxLength={6}
                        value={mfaCode}
                        onChange={(e) => setMfaCode(e.target.value)}
                        placeholder="000000"
                        className="w-full min-h-[48px] px-3.5 rounded-xl border border-stone-300 font-mono tracking-widest outline-none focus:border-sage-700"
                      />
                    </label>
                  )}

                  <div className="flex items-center justify-between text-xs">
                    <label className="inline-flex items-center gap-2 text-stone-700 cursor-pointer">
                      <input
                        type="checkbox"
                        checked={rememberMe}
                        onChange={(e) => setRememberMe(e.target.checked)}
                        className="w-4 h-4 accent-sage-700"
                      />
                      <span>{lang === 'hi' ? 'मुझे याद रखें' : 'Remember me'}</span>
                    </label>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        clearAlerts();
                      }}
                      className="text-sage-700 hover:underline font-medium cursor-pointer"
                    >
                      {lang === 'hi' ? 'पासवर्ड भूल गए?' : 'Forgot password?'}
                    </button>
                  </div>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[50px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-sm font-semibold transition-colors cursor-pointer disabled:opacity-60"
                  >
                    {submitting
                      ? lang === 'hi'
                        ? 'सत्यापन हो रहा है…'
                        : 'Signing in…'
                      : mfaRequired
                        ? lang === 'hi'
                          ? 'कोड सत्यापित करें'
                          : 'Verify & Continue'
                        : lang === 'hi'
                          ? 'साइन इन करें'
                          : 'Continue'}
                  </button>

                  <div className="pt-3 border-t border-stone-200/80 space-y-2">
                    <div className="flex items-center justify-between text-xs text-stone-500 font-medium">
                      <span>{lang === 'hi' ? 'त्वरित डेमो खाते (1-क्लिक)' : 'One-Click Demo Portals'}</span>
                      <span className="text-[11px] text-emerald-700 font-normal">Offline & Cloud Ready</span>
                    </div>
                    <div className="grid grid-cols-2 gap-2">
                      <button
                        type="button"
                        onClick={() => handleQuickDemo({ identifier: 'founder.vishal', password: 'Gracias@2027', mfaCode: '246810' })}
                        className="p-2.5 rounded-xl border border-stone-200 bg-stone-50/70 hover:bg-stone-100 hover:border-stone-300 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold text-stone-900">
                          <span>Founder</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 font-mono">MFA</span>
                        </div>
                        <div className="text-[11px] text-stone-600 font-mono truncate">founder.vishal</div>
                        <div className="text-[10px] text-stone-500 truncate">Dr. Vishal Siwach</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickDemo({ identifier: 'nurse.priya', password: 'Nurse@2027' })}
                        className="p-2.5 rounded-xl border border-stone-200 bg-stone-50/70 hover:bg-stone-100 hover:border-stone-300 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold text-stone-900">
                          <span>Nurse</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-blue-100 text-blue-800">Blossom</span>
                        </div>
                        <div className="text-[11px] text-stone-600 font-mono truncate">nurse.priya</div>
                        <div className="text-[10px] text-stone-500 truncate">Nurse Priya Nair</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickDemo({ identifier: 'family.ananya', password: 'Family@2027' })}
                        className="p-2.5 rounded-xl border border-stone-200 bg-stone-50/70 hover:bg-stone-100 hover:border-stone-300 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold text-stone-900">
                          <span>Family</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-100 text-amber-800">Mehta Ji</span>
                        </div>
                        <div className="text-[11px] text-stone-600 font-mono truncate">family.ananya</div>
                        <div className="text-[10px] text-stone-500 truncate">Ananya Mehta</div>
                      </button>

                      <button
                        type="button"
                        onClick={() => handleQuickDemo({ identifier: 'resident.mehta', password: 'Mehta@2027' })}
                        className="p-2.5 rounded-xl border border-stone-200 bg-stone-50/70 hover:bg-stone-100 hover:border-stone-300 text-left transition-colors cursor-pointer"
                      >
                        <div className="flex items-center justify-between text-[11px] font-semibold text-stone-900">
                          <span>Resident</span>
                          <span className="text-[10px] px-1.5 py-0.5 rounded bg-purple-100 text-purple-800">Room 204</span>
                        </div>
                        <div className="text-[11px] text-stone-600 font-mono truncate">resident.mehta</div>
                        <div className="text-[10px] text-stone-500 truncate">Ramesh Mehta</div>
                      </button>
                    </div>
                  </div>
                </form>
              )}

              {/* UNIFIED SIGN UP (Gmail + Residential Auto-Assigned family.* Username) */}
              {mode === 'signup' && (
                <form onSubmit={handleSignup} className="space-y-3.5">
                  <label className="block space-y-1 text-sm font-medium text-stone-800">
                    <span>{lang === 'hi' ? 'पूरा नाम' : 'Full Name'}</span>
                    <input
                      type="text"
                      required
                      value={fullName}
                      onChange={(e) => setFullName(e.target.value)}
                      placeholder={lang === 'hi' ? 'उदाहरण: अनन्या मेहता' : 'e.g. Ananya Mehta'}
                      className="w-full min-h-[46px] px-3.5 rounded-xl border border-stone-300 bg-white outline-none focus:border-sage-700"
                    />
                  </label>

                  <label className="block space-y-1 text-sm font-medium text-stone-800">
                    <span>{lang === 'hi' ? 'Gmail पता' : 'Gmail Address'}</span>
                    <input
                      type="email"
                      required
                      autoComplete="email"
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="yourname@gmail.com"
                      className="w-full min-h-[46px] px-3.5 rounded-xl border border-stone-300 bg-white outline-none focus:border-sage-700"
                    />
                  </label>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <label className="block space-y-1 text-sm font-medium text-stone-800">
                      <span>{lang === 'hi' ? 'निवास (होम)' : 'Residence Home'}</span>
                      <select
                        value={branchId}
                        onChange={(e) => setBranchId(e.target.value as 'blossom' | 'zinnia' | 'jasmine')}
                        className="w-full min-h-[46px] px-3 rounded-xl border border-stone-300 bg-white text-sm outline-none focus:border-sage-700"
                      >
                        <option value="blossom">Blossom · Sector 43</option>
                        <option value="zinnia">Zinnia · DLF Phase 3</option>
                        <option value="jasmine">Jasmine · DLF Phase 2</option>
                      </select>
                    </label>
                    <label className="block space-y-1 text-sm font-medium text-stone-800">
                      <span>{lang === 'hi' ? 'फ़ोन (वैकल्पिक)' : 'Phone (optional)'}</span>
                      <input
                        type="tel"
                        value={phone}
                        onChange={(e) => setPhone(e.target.value)}
                        placeholder="+91 98110 XXXXX"
                        className="w-full min-h-[46px] px-3.5 rounded-xl border border-stone-300 bg-white outline-none focus:border-sage-700"
                      />
                    </label>
                  </div>

                  <div className="rounded-xl border border-sage-200 bg-sage-50/80 px-3.5 py-2.5 text-xs text-sage-950 flex flex-wrap items-center justify-between gap-2">
                    <span className="font-medium">
                      {lang === 'hi' ? 'आपका ऑटो यूज़रनेम:' : 'Assigned username:'}
                    </span>
                    <span className="font-mono font-semibold text-sage-900 break-all">
                      {previewAssignedUsername}
                    </span>
                  </div>

                  <label className="block space-y-1 text-sm font-medium text-stone-800">
                    <span>{lang === 'hi' ? 'पासवर्ड' : 'Password'}</span>
                    <div className="relative">
                      <input
                        type={showPassword ? 'text' : 'password'}
                        required
                        autoComplete="new-password"
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        placeholder="8+ chars, Aa1@"
                        className="w-full min-h-[46px] pl-3.5 pr-12 rounded-xl border border-stone-300 bg-white outline-none focus:border-sage-700"
                      />
                      <button
                        type="button"
                        aria-label={showPassword ? 'Hide password' : 'Show password'}
                        onClick={() => setShowPassword((v) => !v)}
                        className="absolute right-2 top-1/2 -translate-y-1/2 p-2 text-stone-500 hover:text-stone-900 cursor-pointer"
                      >
                        {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                      </button>
                    </div>
                    <span className="text-[11px] text-stone-500 block">
                      Minimum 8 characters with uppercase, lowercase, number, and symbol.
                    </span>
                  </label>

                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[50px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {submitting
                      ? lang === 'hi'
                        ? 'खाता बन रहा है…'
                        : 'Creating account…'
                      : lang === 'hi'
                        ? 'खाता बनाएं'
                        : 'Create Account'}
                  </button>
                </form>
              )}

              {/* UNIFIED FORGOT PASSWORD */}
              {mode === 'forgot' && (
                <form onSubmit={handleForgot} className="space-y-4">
                  <label className="block space-y-1.5 text-sm font-medium text-stone-800">
                    <span>{lang === 'hi' ? 'यूज़रनेम या ईमेल पता' : 'Username or Email Address'}</span>
                    <input
                      type="text"
                      required
                      value={identifier}
                      onChange={(e) => setIdentifier(e.target.value)}
                      placeholder="username or you@example.com"
                      className="w-full min-h-[48px] px-3.5 rounded-xl border border-stone-300 bg-white outline-none focus:border-sage-700"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full min-h-[50px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
                  >
                    {submitting
                      ? lang === 'hi'
                        ? 'भेज रहे हैं…'
                        : 'Sending…'
                      : lang === 'hi'
                        ? 'रीसेट लिंक भेजें'
                        : 'Send Reset Link'}
                  </button>
                </form>
              )}
            </div>

            <footer className="pt-4 border-t border-stone-100 text-[11px] text-stone-500">
              Protected by encrypted sessions, rate limits, and DPDP audit logging.
            </footer>
          </div>
        </div>
      </div>
    </main>
  );
}

export function ResetPasswordPage() {
  const { search, navigate } = useApp();
  const params = new URLSearchParams(search);
  const resetToken = params.get('token') || '';

  const [pw, setPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    if (pw !== confirmPw) {
      setError('Passwords do not match.');
      return;
    }
    setSubmitting(true);
    try {
      const res = await authResetPassword(resetToken, pw);
      setDone(res.message);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reset password');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <main className="min-h-[calc(100vh-44px)] bg-[#f8f7f4] px-4 py-12 flex flex-col items-center justify-center">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-2xl p-8 space-y-5 shadow-sm">
        <div className="flex items-center gap-2 text-sage-700">
          <KeyRound className="w-5 h-5" />
          <span className="text-xs font-medium">Password Recovery</span>
        </div>
        <h1 className="font-display text-2xl font-medium text-stone-900">Set New Password</h1>
        <p className="text-sm text-stone-600">
          Updating your password immediately revokes all active sessions across devices.
        </p>

        {error && (
          <div role="alert" className="rounded-xl border border-red-300 bg-red-50 text-red-900 px-3.5 py-2.5 text-xs">
            {error}
          </div>
        )}
        {done ? (
          <div className="space-y-4">
            <div className="rounded-xl border border-emerald-400 bg-emerald-50 text-emerald-950 px-3.5 py-3 text-sm flex items-start gap-2">
              <CheckCircle2 className="w-4 h-4 mt-0.5 shrink-0 text-emerald-700" />
              <span>{done}</span>
            </div>
            <button
              type="button"
              onClick={() => navigate('/', true)}
              className="w-full min-h-[48px] rounded-xl bg-sage-700 text-white text-sm font-semibold cursor-pointer"
            >
              Return to Sign In
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="space-y-4">
            <label className="block space-y-1 text-sm font-medium text-stone-800">
              <span>New Password</span>
              <input
                type="password"
                required
                value={pw}
                onChange={(e) => setPw(e.target.value)}
                placeholder="Min 8 chars, Aa1@"
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-stone-300 outline-none focus:border-sage-700"
              />
            </label>
            <label className="block space-y-1 text-sm font-medium text-stone-800">
              <span>Confirm Password</span>
              <input
                type="password"
                required
                value={confirmPw}
                onChange={(e) => setConfirmPw(e.target.value)}
                className="w-full min-h-[48px] px-3.5 rounded-xl border border-stone-300 outline-none focus:border-sage-700"
              />
            </label>
            <button
              type="submit"
              disabled={submitting || !resetToken}
              className="w-full min-h-[48px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-sm font-semibold cursor-pointer disabled:opacity-60"
            >
              {submitting ? 'Updating…' : 'Update Password & Revoke Sessions'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}

export function VerifyEmailPage() {
  const { search, navigate } = useApp();
  const params = new URLSearchParams(search);
  const verifyToken = params.get('token') || '';
  const [status, setStatus] = useState<'loading' | 'ok' | 'error'>('loading');
  const [msg, setMsg] = useState('Verifying your email address…');

  useEffect(() => {
    if (!verifyToken) {
      setStatus('error');
      setMsg('Verification token is missing or invalid.');
      return;
    }
    authVerifyEmail(verifyToken)
      .then((res) => {
        setStatus('ok');
        setMsg(res.message);
      })
      .catch((err) => {
        setStatus('error');
        setMsg(err instanceof Error ? err.message : 'Unable to verify email.');
      });
  }, [verifyToken]);

  return (
    <main className="min-h-[calc(100vh-44px)] bg-[#f8f7f4] px-4 py-12 flex items-center justify-center">
      <div className="w-full max-w-md bg-white border border-stone-200 rounded-2xl p-8 text-center space-y-4 shadow-sm">
        <MailCheck className={`w-8 h-8 mx-auto ${status === 'error' ? 'text-red-700' : 'text-sage-700'}`} />
        <h1 className="font-display text-2xl font-medium text-stone-900">Email Verification</h1>
        <p className="text-sm text-stone-600">{msg}</p>
        <button
          type="button"
          onClick={() => navigate('/', true)}
          className="px-6 min-h-[46px] rounded-xl bg-sage-700 text-white text-sm font-semibold cursor-pointer"
        >
          Continue to Sign In
        </button>
      </div>
    </main>
  );
}
