import { useState } from 'react';
import { Heart, LogOut, MessageCircle, ShieldCheck, Volume2 } from 'lucide-react';
import type { AppStatePayload } from '../types';
import { useApp } from '../contexts/AppContext';
import { authResendVerification, groqAssistantApi } from '../lib/portalApi';
import { FamilyPortalView } from './FamilyPortalView';

export function FamilyWorkspace({
  state,
  onStateChange,
}: {
  state: AppStatePayload;
  onStateChange: (next: AppStatePayload) => void;
}) {
  const { token, user, lang, speakText, logout, logoutAll, navigate, integrations } = useApp();
  const [question, setQuestion] = useState('');
  const [reply, setReply] = useState<string | null>(null);
  const [askError, setAskError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);
  const [verifyBusy, setVerifyBusy] = useState(false);
  const [verifyMsg, setVerifyMsg] = useState<string | null>(null);
  const [verifyPreviewPath, setVerifyPreviewPath] = useState<string | null>(null);

  const resident = state.residents[0];

  const handleReadAloud = () => {
    if (!resident) return;
    const summaryEn = `${resident.fullName} is resting calmly at Gracias Living ${resident.branchId}, Room ${resident.roomNumber}. Favorite morning ritual: ${resident.lifeStory.favoriteTea} at ${resident.lifeStory.teaTime}. Latest verified updates and petty cash receipts are ready below.`;
    const summaryHi = `${resident.fullName} ग्रासियास लिविंग में आराम से हैं। कमरा ${resident.roomNumber}। सुबह की चाय: ${resident.lifeStory.teaTime} बजे ${resident.lifeStory.favoriteTea}। आज की पूरी जानकारी नीचे उपलब्ध है।`;
    speakText(lang === 'hi' ? summaryHi : summaryEn, lang);
  };

  const askPrompt = async (text: string) => {
    if (!token || !text.trim()) return;
    setQuestion(text);
    setAsking(true);
    setAskError(null);
    setReply(null);
    try {
      const res = await groqAssistantApi(token, text, lang);
      setReply(res.reply);
    } catch (err) {
      setAskError(err instanceof Error ? err.message : 'Assistant unavailable right now');
    } finally {
      setAsking(false);
    }
  };

  const handleAskAssistant = async (e: React.FormEvent) => {
    e.preventDefault();
    await askPrompt(question);
  };

  const handleResendVerification = async () => {
    if (!token) return;
    setVerifyBusy(true);
    setVerifyMsg(null);
    setVerifyPreviewPath(null);
    try {
      const res = await authResendVerification(token);
      setVerifyMsg(res.message);
      if (res.previewVerifyPath) setVerifyPreviewPath(res.previewVerifyPath);
    } catch (err) {
      setVerifyMsg(err instanceof Error ? err.message : 'Unable to send verification link right now.');
    } finally {
      setVerifyBusy(false);
    }
  };

  return (
    <div className="min-h-[calc(100vh-44px)] bg-[#faf8f4] text-stone-900 pb-20 md:pb-8">
      {/* Quiet Luxury Family Header */}
      <header className="sticky top-[44px] z-30 bg-[#faf8f4]/95 backdrop-blur-xs border-b border-[#e5dfd4] px-4 md:px-8 h-[64px] flex items-center justify-between gap-2">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-medium text-stone-900 truncate">
            {lang === 'hi' ? 'परिवार और NRI पोर्टल' : 'Family & NRI Portal'}
          </h1>
          <div className="text-[11px] sm:text-xs text-stone-600 truncate">
            {user?.fullName}
            {user?.username ? ` · ${user.username}` : ''}
          </div>
        </div>

        <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
          <button
            type="button"
            data-tour="family-readaloud"
            onClick={handleReadAloud}
            className="inline-flex items-center gap-1.5 px-3 sm:px-3.5 min-h-[40px] sm:min-h-[44px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <Volume2 className="w-4 h-4 shrink-0" />
            <span className="hidden sm:inline">{lang === 'hi' ? 'बोलकर सुनें' : 'Read Aloud'}</span>
            <span className="sm:hidden">{lang === 'hi' ? 'सुनें' : 'Listen'}</span>
          </button>
          <button
            type="button"
            onClick={logoutAll}
            className="hidden md:inline-flex items-center gap-1 px-3 min-h-[44px] rounded-xl border border-stone-300 bg-white text-xs font-medium text-stone-700 hover:bg-stone-50 cursor-pointer whitespace-nowrap"
          >
            <ShieldCheck className="w-3.5 h-3.5" />
            <span>Log Out All Devices</span>
          </button>
          <button
            type="button"
            onClick={() => logout('family')}
            aria-label={lang === 'hi' ? 'लॉग आउट' : 'Log Out'}
            className="hidden sm:inline-flex items-center gap-1.5 px-3 min-h-[44px] rounded-xl border border-stone-300 bg-white text-xs font-medium text-stone-800 hover:bg-stone-50 cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4" />
            <span>{lang === 'hi' ? 'लॉग आउट' : 'Log Out'}</span>
          </button>
        </div>
      </header>

      <main className="max-w-[1280px] mx-auto px-4 md:px-8 py-4 sm:py-6 space-y-5 sm:space-y-6">
        {/* Welcome banner showing newly assigned residential family username */}
        {user?.isNewSignup && (
          <div className="rounded-xl border border-emerald-300 bg-emerald-50 px-4 py-3 text-xs text-emerald-950 flex flex-wrap items-center justify-between gap-2">
            <div>
              <strong className="font-semibold">
                {lang === 'hi' ? 'खाता तैयार है!' : 'Welcome to Gracias Living!'}
              </strong>{' '}
              {lang === 'hi' ? 'आपका ऑटो यूज़रनेम: ' : 'Your assigned username is '}
              <span className="font-mono font-bold">{user.username}</span>.{' '}
              {lang === 'hi'
                ? 'आप इससे या अपने Gmail से कभी भी साइन इन कर सकते हैं।'
                : 'Sign in anytime using this username or your Gmail address.'}
            </div>
          </div>
        )}

        {/* Email Verification Status Notice */}
        {user && !user.emailVerified && (
          <div className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex flex-wrap items-center justify-between gap-2">
            <div className="space-y-1">
              <p>
                Please verify your email address ({user.email}) to ensure uninterrupted evening digest delivery.
              </p>
              {verifyMsg && <p className="font-medium text-amber-900">{verifyMsg}</p>}
              {verifyPreviewPath && (
                <button
                  type="button"
                  onClick={() => navigate(verifyPreviewPath)}
                  className="underline font-semibold text-sage-800 hover:text-sage-950 cursor-pointer"
                >
                  Open verification link
                </button>
              )}
            </div>
            <button
              type="button"
              disabled={verifyBusy}
              onClick={handleResendVerification}
              className="px-3 min-h-[36px] rounded-lg bg-amber-900 hover:bg-amber-950 text-white font-semibold shrink-0 cursor-pointer disabled:opacity-50"
            >
              {verifyBusy ? 'Sending…' : 'Send verification link'}
            </button>
          </div>
        )}

        {/* Voice Care Assistant Card */}
        <section
          data-tour="family-assistant"
          className="bg-white border border-[#e5dfd4] rounded-2xl p-5 space-y-3"
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <MessageCircle className="w-4 h-4 text-sage-700" />
              <h2 className="font-display text-lg font-medium text-stone-900">
                {lang === 'hi' ? 'ग्रासियास केयर सहायक से पूछें' : 'Ask Gracias Care Assistant'}
              </h2>
            </div>
            <span className="text-xs text-stone-500">
              {integrations.gemini ? 'Gemini Flash-Lite' : integrations.groq ? 'Groq Llama' : 'AI Care'} · Verified Home Context
            </span>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {(lang === 'hi'
              ? [
                  'सुबह की चाय और दिनचर्या कैसी रही?',
                  'नवीनतम सत्यापित वाइटल्स क्या हैं?',
                  'मासिक शुल्क और जमा राशि क्या है?',
                ]
              : [
                  'What tea & routine does he enjoy?',
                  'What are the latest verified vitals?',
                  'Share room rates & deposit terms',
                ]
            ).map((chip) => (
              <button
                key={chip}
                type="button"
                disabled={asking}
                onClick={() => askPrompt(chip)}
                className="px-2.5 py-1 rounded-lg bg-[#faf8f4] border border-stone-300 hover:border-sage-600 text-xs text-stone-700 cursor-pointer disabled:opacity-50"
              >
                {chip}
              </button>
            ))}
          </div>

          <form onSubmit={handleAskAssistant} className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={question}
              onChange={(e) => setQuestion(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'पूछें: मेहता जी को सुबह 7 बजे कौन सी चाय पसंद है?'
                  : 'Ask: "What tea does Mehta ji enjoy at 7 AM?" or care rates…'
              }
              className="flex-1 min-h-[48px] px-3.5 rounded-xl border border-stone-300 bg-[#faf8f4] text-sm outline-none focus:border-sage-700"
            />
            <button
              type="submit"
              disabled={asking || !question.trim()}
              className="px-5 min-h-[48px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
            >
              {asking ? 'Thinking…' : lang === 'hi' ? 'पूछें' : 'Ask'}
            </button>
          </form>

          {askError && (
            <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 p-3 text-xs">
              {askError}
            </div>
          )}
          {reply && (
            <div className="rounded-xl border border-sage-200 bg-sage-50 p-3.5 text-sm text-sage-950 flex items-start justify-between gap-3">
              <p className="leading-relaxed">{reply}</p>
              <button
                type="button"
                aria-label="Read reply aloud"
                onClick={() => speakText(reply, lang)}
                className="p-2 rounded-lg text-sage-800 hover:bg-sage-100 shrink-0 cursor-pointer"
              >
                <Volume2 className="w-4 h-4" />
              </button>
            </div>
          )}
        </section>

        {/* Full Family Portal View (Timeline, Vitals, Petty Cash, Doctor Share, DPDP Consents) */}
        <div data-tour="family-portal-main">
          <FamilyPortalView state={state} onStateChange={onStateChange} />
        </div>
      </main>

      {/* Mobile Bottom Nav */}
      <nav
        aria-label="Family mobile navigation"
        className="md:hidden fixed bottom-0 left-0 right-0 z-40 bg-white border-t border-stone-200 flex items-center justify-around py-1.5"
      >
        <button
          type="button"
          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
          className="flex flex-col items-center justify-center min-h-[48px] px-3 text-xs font-medium text-sage-800 cursor-pointer"
        >
          <Heart className="w-4 h-4" />
          <span>Home</span>
        </button>
        <button
          type="button"
          onClick={handleReadAloud}
          className="flex flex-col items-center justify-center min-h-[48px] px-3 text-xs font-medium text-stone-700 cursor-pointer"
        >
          <Volume2 className="w-4 h-4" />
          <span>Listen</span>
        </button>
        <button
          type="button"
          onClick={() => logout('family')}
          className="flex flex-col items-center justify-center min-h-[48px] px-3 text-xs font-medium text-stone-700 cursor-pointer"
        >
          <LogOut className="w-4 h-4" />
          <span>Log Out</span>
        </button>
      </nav>
    </div>
  );
}
