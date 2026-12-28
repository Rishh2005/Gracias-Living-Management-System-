import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { AuthUser, FontScale, IntegrationStatus, LangCode, PortalRole } from '../lib/portalTypes';
import {
  authLogout,
  authLogoutAll,
  fetchIntegrationsStatus,
  updateOnboardingStatus,
} from '../lib/portalApi';

interface AppContextValue {
  // Routing
  pathname: string;
  search: string;
  navigate: (to: string, replace?: boolean) => void;

  // Accessibility & Language
  fontScale: FontScale;
  setFontScale: (scale: FontScale) => void;
  highContrast: boolean;
  setHighContrast: (v: boolean) => void;
  lang: LangCode;
  setLang: (l: LangCode) => void;
  isSpeaking: boolean;
  speakText: (text: string, overrideLang?: LangCode) => void;
  stopSpeaking: () => void;

  // Connectivity (for Nurse offline indicator)
  isOnline: boolean;

  // Auth (strictly in-memory token, never stored in localStorage/sessionStorage)
  token: string | null;
  user: AuthUser | null;
  setSession: (token: string, user: AuthUser) => void;
  logout: (redirectRole?: PortalRole) => Promise<void>;
  logoutAll: () => Promise<void>;

  // Spotlight Onboarding Tour
  tourOpen: boolean;
  openTour: () => void;
  completeTour: (skipped?: boolean) => Promise<void>;

  // Integrations status
  integrations: IntegrationStatus;

  // Inactivity timeout notice
  sessionNotice: string | null;
  clearSessionNotice: () => void;
}

const DEFAULT_INTEGRATIONS: IntegrationStatus = {
  supabase: false,
  elasticsearch: false,
  groq: false,
  gemini: false,
  resendEmail: false,
  whatsapp: false,
};

const AppContext = createContext<AppContextValue | null>(null);

export function AppProvider({ children }: { children: ReactNode }) {
  const [pathname, setPathname] = useState<string>(() => window.location.pathname || '/');
  const [search, setSearch] = useState<string>(() => window.location.search || '');

  const [fontScale, setFontScaleState] = useState<FontScale>(() => {
    const saved = localStorage.getItem('gl_font_scale');
    return saved === 'lg' || saved === 'xl' ? saved : 'base';
  });
  const [highContrast, setHighContrastState] = useState<boolean>(
    () => localStorage.getItem('gl_high_contrast') === '1'
  );
  const [lang, setLangState] = useState<LangCode>(() =>
    localStorage.getItem('gl_lang') === 'hi' ? 'hi' : 'en'
  );
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [isOnline, setIsOnline] = useState<boolean>(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );

  // Session token & user (persisted in localStorage for seamless static & Vercel deployment)
  const [token, setToken] = useState<string | null>(() => {
    try {
      return localStorage.getItem('gl_current_token') || null;
    } catch {
      return null;
    }
  });
  const [user, setUser] = useState<AuthUser | null>(() => {
    try {
      const raw = localStorage.getItem('gl_current_user');
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  });
  const [tourOpen, setTourOpen] = useState(false);
  const [integrations, setIntegrations] = useState<IntegrationStatus>(DEFAULT_INTEGRATIONS);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const lastActivityRef = useRef<number>(Date.now());

  const navigate = useCallback((to: string, replace = false) => {
    const [nextPath, nextSearch = ''] = to.split('?');
    const full = nextSearch ? `${nextPath}?${nextSearch}` : nextPath;
    if (replace) {
      window.history.replaceState({}, '', full);
    } else {
      window.history.pushState({}, '', full);
    }
    setPathname(nextPath || '/');
    setSearch(nextSearch ? `?${nextSearch}` : '');
    window.scrollTo({ top: 0, behavior: 'auto' });
  }, []);

  useEffect(() => {
    const onPop = () => {
      setPathname(window.location.pathname || '/');
      setSearch(window.location.search || '');
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  // Online / offline listeners
  useEffect(() => {
    const onOnline = () => setIsOnline(true);
    const onOffline = () => setIsOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  // Fetch honest integration readiness on mount
  useEffect(() => {
    fetchIntegrationsStatus()
      .then(setIntegrations)
      .catch(() => {});
  }, []);

  // Apply accessibility preferences to <html>
  const setFontScale = useCallback((scale: FontScale) => {
    setFontScaleState(scale);
    localStorage.setItem('gl_font_scale', scale);
  }, []);

  useEffect(() => {
    if (fontScale === 'base') {
      document.documentElement.removeAttribute('data-font-scale');
    } else {
      document.documentElement.setAttribute('data-font-scale', fontScale);
    }
  }, [fontScale]);

  const setHighContrast = useCallback((v: boolean) => {
    setHighContrastState(v);
    localStorage.setItem('gl_high_contrast', v ? '1' : '0');
  }, []);

  useEffect(() => {
    document.documentElement.classList.toggle('high-contrast', highContrast);
  }, [highContrast]);

  const setLang = useCallback((l: LangCode) => {
    setLangState(l);
    localStorage.setItem('gl_lang', l);
    document.documentElement.setAttribute('lang', l);
  }, []);

  const stopSpeaking = useCallback(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setIsSpeaking(false);
  }, []);

  const speakText = useCallback(
    (text: string, overrideLang?: LangCode) => {
      if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const targetLang = overrideLang || lang;
      utterance.lang = targetLang === 'hi' ? 'hi-IN' : 'en-IN';
      utterance.rate = targetLang === 'hi' ? 0.92 : 0.96;
      utterance.onstart = () => setIsSpeaking(true);
      utterance.onend = () => setIsSpeaking(false);
      utterance.onerror = () => setIsSpeaking(false);
      window.speechSynthesis.speak(utterance);
    },
    [lang]
  );

  const setSession = useCallback(
    (nextToken: string, nextUser: AuthUser) => {
      setToken(nextToken);
      setUser(nextUser);
      setSessionNotice(null);
      lastActivityRef.current = Date.now();
      try {
        localStorage.setItem('gl_current_token', nextToken);
        localStorage.setItem('gl_current_user', JSON.stringify(nextUser));
      } catch {
        // ignore
      }
      if (nextUser.role === 'resident') {
        setLang(nextUser.preferredLang || 'hi');
        if (fontScale === 'base') setFontScale('lg');
      }
      // Auto-trigger Spotlight Onboarding Tour for new signups or incomplete onboarding
      if (nextUser.isNewSignup || (!nextUser.onboardingCompleted && !nextUser.onboardingSkipped)) {
        setTimeout(() => setTourOpen(true), 450);
      } else {
        setTourOpen(false);
      }
    },
    [fontScale, setFontScale, setLang]
  );

  const logout = useCallback(
    async (_redirectRole?: PortalRole) => {
      stopSpeaking();
      const oldToken = token;
      setToken(null);
      setUser(null);
      setTourOpen(false);
      try {
        localStorage.removeItem('gl_current_token');
        localStorage.removeItem('gl_current_user');
      } catch {
        // ignore
      }
      if (oldToken) {
        authLogout(oldToken).catch(() => {});
      }
      navigate('/', true);
    },
    [navigate, stopSpeaking, token]
  );

  const logoutAll = useCallback(async () => {
    stopSpeaking();
    if (token) {
      await authLogoutAll(token).catch(() => {});
    }
    setToken(null);
    setUser(null);
    setTourOpen(false);
    try {
      localStorage.removeItem('gl_current_token');
      localStorage.removeItem('gl_current_user');
    } catch {
      // ignore
    }
    setSessionNotice('Signed out from all active devices and sessions.');
    navigate('/', true);
  }, [navigate, stopSpeaking, token]);

  // Role-based inactivity timeout: 15 min Nurse tablets, 60 min Founder console
  useEffect(() => {
    if (!user || !token) return;
    if (user.role !== 'nurse' && user.role !== 'founder') return;
    const timeoutMs = user.role === 'nurse' ? 15 * 60 * 1000 : 60 * 60 * 1000;

    const bump = () => {
      lastActivityRef.current = Date.now();
    };
    const events: Array<keyof WindowEventMap> = ['pointerdown', 'keydown', 'scroll'];
    events.forEach((ev) => window.addEventListener(ev, bump, { passive: true }));

    const timer = setInterval(() => {
      if (Date.now() - lastActivityRef.current > timeoutMs) {
        setSessionNotice(
          user.role === 'nurse'
            ? 'Tablet auto-locked after 15 minutes of inactivity for resident privacy.'
            : 'Founder session expired after 60 minutes of inactivity.'
        );
        logout(user.role);
      }
    }, 30_000);

    return () => {
      events.forEach((ev) => window.removeEventListener(ev, bump));
      clearInterval(timer);
    };
  }, [logout, token, user]);

  const openTour = useCallback(() => setTourOpen(true), []);

  const completeTour = useCallback(
    async (skipped = false) => {
      setTourOpen(false);
      if (token && user) {
        try {
          const { user: updated } = await updateOnboardingStatus(token, !skipped, skipped);
          setUser(updated);
        } catch {
          // ignore network error closing tour
        }
      }
    },
    [token, user]
  );

  const value = useMemo<AppContextValue>(
    () => ({
      pathname,
      search,
      navigate,
      fontScale,
      setFontScale,
      highContrast,
      setHighContrast,
      lang,
      setLang,
      isSpeaking,
      speakText,
      stopSpeaking,
      isOnline,
      token,
      user,
      setSession,
      logout,
      logoutAll,
      tourOpen,
      openTour,
      completeTour,
      integrations,
      sessionNotice,
      clearSessionNotice: () => setSessionNotice(null),
    }),
    [
      pathname,
      search,
      navigate,
      fontScale,
      setFontScale,
      highContrast,
      setHighContrast,
      lang,
      setLang,
      isSpeaking,
      speakText,
      stopSpeaking,
      isOnline,
      token,
      user,
      setSession,
      logout,
      logoutAll,
      tourOpen,
      openTour,
      completeTour,
      integrations,
      sessionNotice,
    ]
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp() {
  const ctx = useContext(AppContext);
  if (!ctx) throw new Error('useApp must be used inside AppProvider');
  return ctx;
}
