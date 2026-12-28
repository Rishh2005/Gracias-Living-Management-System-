import { useEffect, useState } from 'react';
import type { AppStatePayload } from './types';
import { AppProvider, useApp } from './contexts/AppContext';
import { fetchScopedState } from './lib/portalApi';
import { AccessibilityBar } from './components/AccessibilityBar';
import { OnboardingTour } from './components/OnboardingTour';
import { UnifiedAuthPage, ResetPasswordPage, VerifyEmailPage } from './components/UnifiedAuthPage';
import { FounderWorkspace } from './components/FounderWorkspace';
import { NurseWorkspace } from './components/NurseWorkspace';
import { FamilyWorkspace } from './components/FamilyWorkspace';
import { ResidentWorkspace } from './components/ResidentWorkspace';
import { DoctorShareView } from './components/DoctorShareView';

function AppRouter() {
  const { pathname, search, navigate, token, user } = useApp();
  const [doctorToken, setDoctorToken] = useState<string | null>(() => {
    const params = new URLSearchParams(window.location.search);
    return params.get('doctorToken');
  });

  const [state, setState] = useState<AppStatePayload | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(search);
    const dt = params.get('doctorToken');
    if (dt) setDoctorToken(dt);
  }, [search]);

  // Redirect legacy /auth/* routes cleanly to the single unified login screen
  useEffect(() => {
    if (pathname.startsWith('/auth/')) {
      navigate('/', true);
    }
  }, [navigate, pathname]);

  // Fetch role-scoped operational state whenever authenticated
  useEffect(() => {
    if (!token || !user) {
      setState(null);
      return;
    }
    let mounted = true;
    setLoading(true);
    setError(null);
    fetchScopedState(token)
      .then((data) => {
        if (mounted) {
          setState(data);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (mounted) {
          setError(err instanceof Error ? err.message : 'Unable to load Gracias Living OS');
          setLoading(false);
        }
      });

    // Live SSE event stream for vitals alerts, bed status changes & automations
    let evtSource: EventSource | null = null;
    try {
      evtSource = new EventSource('/api/events');
      evtSource.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as { type?: string };
          if (parsed.type && parsed.type !== 'connected') {
            fetchScopedState(token)
              .then((fresh) => {
                if (mounted) setState(fresh);
              })
              .catch(() => {});
          }
        } catch {
          // ignore heartbeat parse
        }
      };
      evtSource.onerror = () => {
        evtSource?.close();
      };
    } catch {
      // ignore
    }

    return () => {
      mounted = false;
      evtSource?.close();
    };
  }, [token, user]);

  // Strictly enforce role guards on protected workspace routes
  useEffect(() => {
    if (doctorToken) return;
    const guardMap: Record<string, 'founder' | 'nurse' | 'family' | 'resident'> = {
      '/founder': 'founder',
      '/founder/console': 'founder',
      '/nurse': 'nurse',
      '/family': 'family',
      '/resident': 'resident',
    };
    const requiredRole = guardMap[pathname];
    if (!requiredRole) return;
    if (!user || !token) {
      navigate('/', true);
    } else if (user.role !== requiredRole) {
      navigate(user.role === 'founder' ? '/founder/console' : `/${user.role}`, true);
    }
  }, [doctorToken, navigate, pathname, token, user]);

  if (doctorToken) {
    return (
      <DoctorShareView
        token={doctorToken}
        onExit={() => {
          window.history.replaceState({}, '', '/');
          setDoctorToken(null);
          navigate('/', true);
        }}
      />
    );
  }

  // Public unified auth, password recovery & email verification routes
  if (pathname === '/reset-password') return <ResetPasswordPage />;
  if (pathname === '/verify-email') return <VerifyEmailPage />;
  if (pathname === '/' || pathname === '' || pathname === '/login' || pathname.startsWith('/auth/')) {
    return <UnifiedAuthPage />;
  }

  // Protected workspaces
  if (!user || !token) {
    return <UnifiedAuthPage />;
  }

  if (loading || !state) {
    return (
      <div className="min-h-[calc(100vh-44px)] flex items-center justify-center p-8">
        <div className="text-sm text-stone-600">
          {error || 'Loading your Gracias Living workspace…'}
        </div>
      </div>
    );
  }

  if ((pathname === '/founder' || pathname === '/founder/console') && user.role === 'founder') {
    return <FounderWorkspace state={state} onStateChange={setState} />;
  }
  if (pathname === '/nurse' && user.role === 'nurse') {
    return <NurseWorkspace state={state} onStateChange={setState} />;
  }
  if (pathname === '/family' && user.role === 'family') {
    return <FamilyWorkspace state={state} onStateChange={setState} />;
  }
  if (pathname === '/resident' && user.role === 'resident') {
    return <ResidentWorkspace state={state} />;
  }

  return <UnifiedAuthPage />;
}

export default function App() {
  return (
    <AppProvider>
      <div className="min-h-screen flex flex-col">
        <AccessibilityBar />
        <div className="flex-1">
          <AppRouter />
        </div>
        <OnboardingTour />
      </div>
    </AppProvider>
  );
}
