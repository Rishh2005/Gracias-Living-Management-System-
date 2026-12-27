import { useState } from 'react';
import { PhoneCall, Send, ShieldAlert, Sparkles, Volume2, Wrench } from 'lucide-react';
import type { AppStatePayload } from '../types';
import { useApp } from '../contexts/AppContext';
import { sendVoiceConciergeTurn } from '../lib/portalApi';

interface Turn {
  role: 'user' | 'assistant';
  text: string;
  tools?: Array<{ name: string; args: Record<string, unknown>; result: Record<string, unknown> }>;
  handoff?: boolean;
  handoffReason?: string;
}

const PRESET_CALLS: Array<{ label: string; lang: 'English' | 'Hindi' | 'Hinglish'; message: string }> = [
  {
    label: 'Bed Availability + NRI Video Tour',
    lang: 'English',
    message:
      'Hi, I am calling from London for my father who has moderate dementia. Are there any Single Occupancy beds available at Blossom Sector 43, and can we book a Live Video Tour tomorrow at 11:00 AM IST for the Malhotra family?',
  },
  {
    label: 'Hinglish Rates + WhatsApp Brochure',
    lang: 'Hinglish',
    message:
      'Namaste, mummy ke post-stroke rehab ke liye monthly charges kya hain aur please Kapoor family ko WhatsApp par rate dossier bhej dijiye.',
  },
  {
    label: 'Clinical Escalation Handoff',
    lang: 'English',
    message:
      'My father just had an urgent breathing issue after discharge and we need immediate admission from Medanta today. Can Dr. Chitra Anand call us back?',
  },
];

export function VoiceConciergePanel({
  state,
  onStateChange,
}: {
  state: AppStatePayload;
  onStateChange: (next: AppStatePayload) => void;
}) {
  const { speakText } = useApp();
  const [language, setLanguage] = useState<'English' | 'Hindi' | 'Hinglish'>('Hinglish');
  const [message, setMessage] = useState('');
  const [turns, setTurns] = useState<Turn[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const sendTurn = async (textToSend: string, langOverride?: 'English' | 'Hindi' | 'Hinglish') => {
    const clean = textToSend.trim();
    if (!clean || busy) return;
    const activeLang = langOverride || language;
    if (langOverride) setLanguage(langOverride);
    setBusy(true);
    setError(null);
    const history = turns.map((t) => ({ role: t.role, text: t.text }));
    setTurns((prev) => [...prev, { role: 'user', text: clean }]);
    setMessage('');

    try {
      const res = await sendVoiceConciergeTurn({
        message: clean,
        language: activeLang,
        history,
      });
      if (res.state) onStateChange(res.state);
      setTurns((prev) => [
        ...prev,
        {
          role: 'assistant',
          text: res.reply,
          tools: res.executedTools,
          handoff: res.handoffTriggered,
          handoffReason: res.handoffReason,
        },
      ]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach AI Voice Concierge.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <PhoneCall className="w-4 h-4 text-sage-700" />
            <h2 className="font-display text-xl font-medium text-stone-900">
              24/7 AI Family Enquiry &amp; Voice Triage Concierge
            </h2>
          </div>
          <p className="text-xs text-stone-600 mt-0.5">
            Live Gemini function-calling: checks Blossom/Zinnia/Jasmine beds, dispatches WhatsApp dossiers, books CRM tours, or escalates to Dr. Chitra Anand.
          </p>
        </div>

        <div className="flex items-center gap-1 bg-stone-100 p-1 rounded-xl border border-stone-200">
          {(['English', 'Hinglish', 'Hindi'] as const).map((l) => (
            <button
              key={l}
              type="button"
              onClick={() => setLanguage(l)}
              className={`px-2.5 py-1 text-xs font-semibold rounded-lg cursor-pointer ${
                language === l ? 'bg-sage-700 text-white' : 'text-stone-700 hover:bg-white'
              }`}
            >
              {l}
            </button>
          ))}
        </div>
      </div>

      {/* Quick Test Scenarios */}
      <div className="flex flex-wrap gap-2">
        {PRESET_CALLS.map((preset) => (
          <button
            key={preset.label}
            type="button"
            disabled={busy}
            onClick={() => sendTurn(preset.message, preset.lang)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 bg-stone-50 hover:bg-sage-50 hover:border-sage-400 text-xs font-medium text-stone-800 cursor-pointer disabled:opacity-50"
          >
            <Sparkles className="w-3.5 h-3.5 text-sage-700" />
            {preset.label}
          </button>
        ))}
      </div>

      {/* Live Transcript */}
      <div className="rounded-xl border border-stone-200 bg-[#faf8f4] p-4 space-y-3 max-h-[320px] overflow-y-auto">
        {turns.length === 0 ? (
          <div className="text-xs text-stone-500 text-center py-6">
            Tap a caller scenario above or enter an inbound family question below to watch AI execute live CRM &amp; bed tools.
          </div>
        ) : (
          turns.map((t, idx) => (
            <div
              key={idx}
              className={`rounded-xl p-3 text-xs space-y-2 ${
                t.role === 'user'
                  ? 'bg-white border border-stone-200 ml-6 text-stone-900'
                  : 'bg-sage-50 border border-sage-200 mr-4 text-stone-900'
              }`}
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-semibold text-[11px] uppercase tracking-wider text-stone-500">
                  {t.role === 'user' ? 'Family Caller' : 'Gracias AI Concierge'}
                </span>
                {t.role === 'assistant' && (
                  <button
                    type="button"
                    aria-label="Speak response"
                    onClick={() => speakText(t.text, language === 'Hindi' ? 'hi' : 'en')}
                    className="p-1 rounded-md text-sage-700 hover:bg-sage-100 cursor-pointer"
                  >
                    <Volume2 className="w-3.5 h-3.5" />
                  </button>
                )}
              </div>
              <p className="text-sm leading-relaxed">{t.text}</p>

              {t.tools && t.tools.length > 0 && (
                <div className="pt-2 border-t border-sage-200/80 space-y-1">
                  {t.tools.map((tool, ti) => (
                    <div
                      key={ti}
                      className="inline-flex items-center gap-1.5 mr-2 px-2 py-1 rounded-md bg-white border border-sage-300 font-mono text-[11px] text-sage-900"
                    >
                      <Wrench className="w-3 h-3 text-sage-700" />
                      <span>{tool.name}</span>
                    </div>
                  ))}
                </div>
              )}

              {t.handoff && (
                <div className="rounded-lg bg-red-50 border border-red-300 text-red-900 px-3 py-2 flex items-center gap-2 font-medium">
                  <ShieldAlert className="w-4 h-4 shrink-0 text-red-700" />
                  <span>Warm Human Handoff Triggered: {t.handoffReason || 'Priority Team Alerted'}</span>
                </div>
              )}
            </div>
          ))
        )}
      </div>

      {error && (
        <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 p-3 text-xs">
          {error}
        </div>
      )}

      {/* Message Input */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          sendTurn(message);
        }}
        className="flex flex-col sm:flex-row gap-2"
      >
        <input
          type="text"
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder="Simulate caller: e.g. 'Book a Blossom video tour for Mehra family at 4 PM IST'…"
          className="flex-1 min-h-[44px] px-3.5 rounded-xl border border-stone-300 text-sm outline-none focus:border-sage-700"
        />
        <button
          type="submit"
          disabled={busy || !message.trim()}
          className="inline-flex items-center justify-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-50"
        >
          <Send className="w-3.5 h-3.5" />
          {busy ? 'Running Tools…' : 'Send to Concierge'}
        </button>
      </form>

      {/* Recent Voice Call Audit Trail */}
      {state.voiceCalls.length > 0 && (
        <div className="pt-3 border-t border-stone-100 space-y-2">
          <div className="text-xs font-semibold text-stone-700">
            Recent Voice Concierge Logs ({state.voiceCalls.length})
          </div>
          <div className="divide-y divide-stone-100 max-h-[160px] overflow-y-auto">
            {state.voiceCalls.slice(0, 5).map((vc) => (
              <div key={vc.id} className="py-2 text-xs flex flex-wrap items-center justify-between gap-2">
                <div className="min-w-0">
                  <span className="font-medium text-stone-900">{vc.callerName}</span>
                  <span className="text-stone-400 mx-1.5">·</span>
                  <span className="text-stone-600">{vc.summary}</span>
                </div>
                <span className="font-mono text-[11px] text-sage-800 shrink-0">
                  {vc.language} {vc.toolsExecuted.length > 0 ? `· ${vc.toolsExecuted.join(', ')}` : ''}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  );
}
