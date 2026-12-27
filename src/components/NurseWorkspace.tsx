import { useEffect, useRef, useState } from 'react';
import { Check, LogOut, Mic, RefreshCw, Send, Sparkles, Square, WifiOff } from 'lucide-react';
import type { AppStatePayload } from '../types';
import { useApp } from '../contexts/AppContext';
import {
  draftFamilyDigestApi,
  groqTranscribeApi,
  groqVoiceLogExtractApi,
  publishTimelineUpdateApi,
  saveVitalsAuthed,
} from '../lib/portalApi';
import { toggleMarItem } from '../lib/api';
import { SmartSearchBar } from './SmartSearchBar';

const OFFLINE_VITALS_KEY = 'gl_nurse_offline_vitals';

interface QueuedVitalPayload {
  queuedAt: string;
  residentId: string;
  systolic: number;
  diastolic: number;
  spo2: number;
  pulse: number;
  sugar?: number;
  source: 'voice_copilot' | 'manual';
  note?: string;
}

function readOfflineQueue(): QueuedVitalPayload[] {
  try {
    const raw = localStorage.getItem(OFFLINE_VITALS_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeOfflineQueue(items: QueuedVitalPayload[]) {
  try {
    localStorage.setItem(OFFLINE_VITALS_KEY, JSON.stringify(items));
  } catch {
    // ignore storage quota errors
  }
}

export function NurseWorkspace({
  state,
  onStateChange,
}: {
  state: AppStatePayload;
  onStateChange: (next: AppStatePayload) => void;
}) {
  const { token, user, lang, setLang, isOnline, integrations, logout } = useApp();
  const [selectedId, setSelectedId] = useState<string>(state.residents[0]?.id || '');
  const selected = state.residents.find((r) => r.id === selectedId) || state.residents[0];

  // Voice Recorder state (Groq Whisper / Gemini AI)
  const [recording, setRecording] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [voiceBusy, setVoiceBusy] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [confirmDraft, setConfirmDraft] = useState<{
    residentId: string;
    residentName: string;
    systolic: number;
    diastolic: number;
    spo2: number;
    pulse: number;
    note: string;
  } | null>(null);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<QueuedVitalPayload[]>(() => readOfflineQueue());
  const [syncingQueue, setSyncingQueue] = useState(false);

  // AI Evening Family Digest state
  const [shiftDigestNotes, setShiftDigestNotes] = useState(
    'Morning masala chai taken happily at 7 AM, walked 15 mins in sunny garden, ate fresh dalia & khichdi well.'
  );
  const [draftedDigest, setDraftedDigest] = useState<{ text: string; heldForClinician: boolean } | null>(null);
  const [digestBusy, setDigestBusy] = useState(false);
  const [digestError, setDigestError] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);

  // Quick manual vitals form
  const [bpSys, setBpSys] = useState('126');
  const [bpDia, setBpDia] = useState('80');
  const [spo2, setSpo2] = useState('97');
  const [sugar, setSugar] = useState('112');

  const startRecording = async () => {
    setVoiceError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      chunksRef.current = [];
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) chunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunksRef.current, { type: rec.mimeType || 'audio/webm' });
        if (!token) return;
        setVoiceBusy(true);
        try {
          const reader = new FileReader();
          const b64 = await new Promise<string>((resolve) => {
            reader.onloadend = () => {
              const str = String(reader.result || '');
              resolve(str.split(',')[1] || '');
            };
            reader.readAsDataURL(blob);
          });
          const { transcript: text } = await groqTranscribeApi(token, b64, blob.type, lang);
          setTranscript(text);
        } catch (err) {
          setVoiceError(err instanceof Error ? err.message : 'Whisper transcription unavailable');
        } finally {
          setVoiceBusy(false);
        }
      };
      mediaRecorderRef.current = rec;
      rec.start();
      setRecording(true);
    } catch {
      setVoiceError(
        lang === 'hi'
          ? 'माइक्रोफ़ोन उपलब्ध नहीं है। आप नीचे नोट टाइप भी कर सकते हैं।'
          : 'Microphone permission unavailable. You can type a short note below instead.'
      );
    }
  };

  const stopRecording = () => {
    mediaRecorderRef.current?.stop();
    setRecording(false);
  };

  const handleExtractVoice = async () => {
    if (!token || !transcript.trim()) return;
    setVoiceBusy(true);
    setVoiceError(null);
    try {
      const ext = await groqVoiceLogExtractApi(token, transcript);
      const targetRes =
        state.residents.find((r) => r.id === ext.residentId) ||
        selected ||
        state.residents[0];
      setConfirmDraft({
        residentId: targetRes.id,
        residentName: targetRes.preferredName,
        systolic: ext.bpSystolic || 126,
        diastolic: ext.bpDiastolic || 80,
        spo2: ext.spo2 || 97,
        pulse: ext.pulse || 76,
        note: ext.notes || transcript,
      });
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice extraction failed');
    } finally {
      setVoiceBusy(false);
    }
  };

  const enqueueOffline = (item: Omit<QueuedVitalPayload, 'queuedAt'>) => {
    const next = [...readOfflineQueue(), { ...item, queuedAt: new Date().toISOString() }];
    writeOfflineQueue(next);
    setOfflineQueue(next);
    setConfirmDraft(null);
    setStatusMsg(
      lang === 'hi'
        ? `ऑफ़लाइन सेव हो गया (${next.length} लंबित)। Wi-Fi आने पर अपने-आप सिंक होगा।`
        : `Queued offline (${next.length} pending). Will sync automatically when Wi-Fi returns.`
    );
    setTimeout(() => setStatusMsg(null), 5000);
  };

  useEffect(() => {
    if (!isOnline || !token || offlineQueue.length === 0 || syncingQueue) return;
    let cancelled = false;
    const flush = async () => {
      setSyncingQueue(true);
      const pending = [...readOfflineQueue()];
      const remaining: QueuedVitalPayload[] = [];
      let synced = 0;
      let lastState: AppStatePayload | null = null;
      for (const item of pending) {
        try {
          const res = await saveVitalsAuthed(token, {
            residentId: item.residentId,
            systolic: item.systolic,
            diastolic: item.diastolic,
            spo2: item.spo2,
            pulse: item.pulse,
            tempF: 98.4,
            bloodSugarMgDl: item.sugar || 114,
            weightKg: 66,
            loggedBy: user?.fullName || 'Shift Nurse',
            source: item.source,
            note: item.note,
          });
          lastState = res.state;
          synced += 1;
        } catch {
          remaining.push(item);
        }
      }
      if (!cancelled) {
        writeOfflineQueue(remaining);
        setOfflineQueue(remaining);
        if (lastState) onStateChange(lastState);
        if (synced > 0) {
          setStatusMsg(
            lang === 'hi'
              ? `${synced} ऑफ़लाइन वाइटल रीडिंग सफलतापूर्वक सिंक हो गईं।`
              : `Synced ${synced} offline vital reading(s) successfully.`
          );
          setTimeout(() => setStatusMsg(null), 5000);
        }
        setSyncingQueue(false);
      }
    };
    flush();
    return () => {
      cancelled = true;
    };
  }, [isOnline, lang, offlineQueue.length, onStateChange, syncingQueue, token, user?.fullName]);

  const handleConfirmSaveVitals = async (payload: {
    residentId: string;
    systolic: number;
    diastolic: number;
    spo2: number;
    pulse: number;
    sugar?: number;
    source: 'voice_copilot' | 'manual';
    note?: string;
  }) => {
    if (!token) return;
    if (!isOnline) {
      enqueueOffline(payload);
      return;
    }
    try {
      const res = await saveVitalsAuthed(token, {
        residentId: payload.residentId,
        systolic: payload.systolic,
        diastolic: payload.diastolic,
        spo2: payload.spo2,
        pulse: payload.pulse,
        tempF: 98.4,
        bloodSugarMgDl: payload.sugar || 114,
        weightKg: 66,
        loggedBy: user?.fullName || 'Shift Nurse',
        source: payload.source,
        note: payload.note,
      });
      onStateChange(res.state);
      setConfirmDraft(null);
      setStatusMsg(
        res.anomaly.isAnomalous
          ? `Saved — Safety Gate HELD for Clinical Lead (${res.anomaly.reasons.join(', ')})`
          : lang === 'hi'
            ? 'वाइटल्स सुरक्षित रूप से दर्ज हो गए।'
            : 'Vitals saved and verified.'
      );
      setTimeout(() => setStatusMsg(null), 5000);
    } catch (err) {
      if (err instanceof TypeError) {
        enqueueOffline(payload);
        return;
      }
      setStatusMsg(err instanceof Error ? err.message : 'Unable to save vitals');
      setTimeout(() => setStatusMsg(null), 5000);
    }
  };

  const handleMarToggle = async (marId: string) => {
    const next = await toggleMarItem(marId);
    onStateChange(next);
  };

  const handleDraftDigest = async () => {
    if (!token || !selected || !shiftDigestNotes.trim()) return;
    setDigestBusy(true);
    setDigestError(null);
    try {
      const res = await draftFamilyDigestApi(token, selected.id, shiftDigestNotes);
      setDraftedDigest(res);
    } catch (err) {
      setDigestError(err instanceof Error ? err.message : 'Unable to draft evening digest');
    } finally {
      setDigestBusy(false);
    }
  };

  const handlePublishDigest = async () => {
    if (!token || !selected || !draftedDigest) return;
    setDigestBusy(true);
    setDigestError(null);
    try {
      const res = await publishTimelineUpdateApi(token, {
        residentId: selected.id,
        title: `Evening Care Update — ${selected.preferredName}`,
        detail: draftedDigest.text,
        category: 'activity',
        approvedForFamily: !draftedDigest.heldForClinician,
      });
      onStateChange(res.state);
      setDraftedDigest(null);
      setStatusMsg(
        res.heldForClinician
          ? 'Saved internally — abnormal vitals Safety Gate held update from Family Portal until clinician review.'
          : lang === 'hi'
            ? 'AI परिवार अपडेट सफलतापूर्वक प्रकाशित हो गया।'
            : 'Evening AI update published to Family & NRI Portal.'
      );
      setTimeout(() => setStatusMsg(null), 5000);
    } catch (err) {
      setDigestError(err instanceof Error ? err.message : 'Unable to publish update');
    } finally {
      setDigestBusy(false);
    }
  };

  const residentMar = selected ? state.marItems.filter((m) => m.residentId === selected.id) : [];
  const residentVitals = selected ? state.vitals.filter((v) => v.residentId === selected.id).slice(-3).reverse() : [];

  return (
    <div className="min-h-[calc(100vh-44px)] bg-sage-50 text-stone-900 flex flex-col">
      {/* Nurse Tablet Header */}
      <header className="sticky top-[44px] z-30 bg-white border-b-2 border-sage-700/20 px-4 md:px-6 min-h-[64px] flex flex-wrap items-center justify-between gap-2 py-2.5">
        <div className="min-w-0">
          <h1 className="font-display text-lg sm:text-xl font-semibold text-stone-900 truncate">
            {lang === 'hi' ? 'नर्स शिफ्ट स्टेशन' : 'Nurse Floor Station'} ·{' '}
            {user?.branchId && user.branchId !== 'all'
              ? user.branchId.charAt(0).toUpperCase() + user.branchId.slice(1)
              : 'Blossom'}
          </h1>
          <div className="text-[11px] sm:text-xs text-stone-600 truncate">
            {user?.fullName} {user?.employeeId ? `· ${user.employeeId}` : ''} ·{' '}
            {lang === 'hi' ? '15-मिनट ऑटो-लॉक सक्रिय' : '15-min idle lock'}
          </div>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {(!isOnline || offlineQueue.length > 0) && (
            <span className="inline-flex items-center gap-1.5 px-2.5 min-h-[40px] rounded-xl bg-amber-100 text-amber-950 border border-amber-400 text-xs font-semibold whitespace-nowrap">
              {syncingQueue ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <WifiOff className="w-3.5 h-3.5" />}
              {syncingQueue
                ? lang === 'hi'
                  ? 'सिंक…'
                  : 'Syncing…'
                : `${offlineQueue.length} queued`}
            </span>
          )}
          <button
            type="button"
            onClick={() => setLang(lang === 'en' ? 'hi' : 'en')}
            className="px-3 min-h-[40px] sm:min-h-[44px] rounded-xl border-2 border-sage-700 text-sage-900 bg-white text-xs font-bold cursor-pointer whitespace-nowrap"
          >
            {lang === 'en' ? 'En ↔ हिंदी' : 'हिंदी ↔ En'}
          </button>
          <button
            type="button"
            onClick={() => logout('nurse')}
            className="inline-flex items-center gap-1.5 px-3 min-h-[40px] sm:min-h-[44px] rounded-xl bg-stone-900 text-white text-xs font-semibold cursor-pointer whitespace-nowrap"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            <span>{lang === 'hi' ? 'लॉग आउट' : 'Log Out'}</span>
          </button>
        </div>
      </header>

      <div className="flex-1 max-w-[1440px] w-full mx-auto p-4 md:p-6 space-y-5">
        {/* Global Nurse Search */}
        <section className="bg-white border border-stone-200 rounded-2xl p-4">
          <SmartSearchBar branchFilter={user?.branchId || 'blossom'} tourId="nurse-search" />
        </section>

        {statusMsg && (
          <div className="rounded-xl bg-emerald-900 text-white px-4 py-3 text-sm font-medium">
            {statusMsg}
          </div>
        )}

        {/* Landscape Tablet Split-Screen Layout */}
        <div className="grid grid-cols-1 md:grid-cols-12 gap-5 items-start">
          {/* Left Rail: Oversized Tap Resident List */}
          <aside className="md:col-span-4 lg:col-span-3 bg-white border border-stone-200 rounded-2xl p-3 space-y-2">
            <div className="px-2 py-1 text-xs font-semibold uppercase tracking-wide text-stone-500">
              {lang === 'hi' ? 'रेजिडेंट्स' : 'Assigned Residents'} ({state.residents.length})
            </div>
            {state.residents.map((r) => {
              const active = r.id === selected?.id;
              return (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => setSelectedId(r.id)}
                  className={`w-full text-left p-3.5 min-h-[64px] rounded-xl border-2 transition-colors cursor-pointer ${
                    active
                      ? 'bg-sage-700 text-white border-sage-700'
                      : 'bg-stone-50 text-stone-900 border-transparent hover:border-sage-300'
                  }`}
                >
                  <div className="font-semibold text-base">{r.preferredName}</div>
                  <div className={`text-xs ${active ? 'text-sage-100' : 'text-stone-600'}`}>
                    Rm {r.roomNumber} · {r.hasDementia ? 'Dementia' : r.conditions[0]}
                  </div>
                </button>
              );
            })}
          </aside>

          {/* Right Pane: Voice Logger + Vitals + MAR */}
          <div className="md:col-span-8 lg:col-span-9 space-y-5">
            {selected && (
              <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-2">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-display text-2xl font-medium text-stone-900">
                    {selected.fullName} · Rm {selected.roomNumber}
                  </h2>
                  <span className="text-xs text-stone-500">{selected.treatingDoctor.name}</span>
                </div>
                <p className="text-sm text-stone-700">
                  <strong>{lang === 'hi' ? 'चाय और पसंद: ' : 'Tea & Comfort: '}</strong>
                  {selected.lifeStory.favoriteTea} at {selected.lifeStory.teaTime} · {selected.lifeStory.calmingMusic}
                </p>
                {selected.lifeStory.knownTriggers.length > 0 && (
                  <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                    <strong>{lang === 'hi' ? 'ध्यान रखें: ' : 'Watch Triggers: '}</strong>
                    {selected.lifeStory.knownTriggers.join(' · ')}
                  </p>
                )}
              </section>
            )}

            {/* Groq Whisper + gpt-oss-20b Voice Logger */}
            <section
              data-tour="nurse-voice"
              className="bg-white border-2 border-sage-700/20 rounded-2xl p-5 space-y-3"
            >
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="min-w-0">
                  <h3 className="font-display text-lg font-medium text-stone-900">
                    {lang === 'hi'
                      ? 'हिंदी / अंग्रेज़ी वॉइस लॉगर'
                      : `Bilingual Voice Logger (${integrations.gemini ? 'Gemini Flash-Lite' : 'Groq Llama'})`}
                  </h3>
                  <p className="text-xs text-stone-600 mt-0.5">
                    {lang === 'hi'
                      ? 'बोलकर रिकॉर्ड करें। सेव करने से पहले 1-टैप पुष्टि कार्ड आएगा।'
                      : 'Record Hindi/Hinglish/English note → Confirm Card before saving to vitals.'}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={recording ? stopRecording : startRecording}
                  className={`w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 min-h-[48px] rounded-xl text-sm font-bold cursor-pointer shrink-0 ${
                    recording ? 'bg-red-700 text-white' : 'bg-sage-700 hover:bg-sage-900 text-white'
                  }`}
                >
                  {recording ? <Square className="w-4 h-4" /> : <Mic className="w-4 h-4" />}
                  {recording ? (lang === 'hi' ? 'रिकॉर्डिंग रोकें' : 'Stop Recording') : lang === 'hi' ? 'बोलें' : 'Record Note'}
                </button>
              </div>

              <textarea
                rows={2}
                value={transcript}
                onChange={(e) => setTranscript(e.target.value)}
                placeholder={
                  lang === 'hi'
                    ? `उदाहरण: मेहता जी कमरा ${selected?.roomNumber || '204'} BP 126/80 SpO2 97 सुबह की चाय ले ली`
                    : `Example: "Mehta ji room ${selected?.roomNumber || '204'} BP 126/80 SpO2 97 morning tea taken"`
                }
                className="w-full p-3 rounded-xl border border-stone-300 text-sm outline-none focus:border-sage-700"
              />

              <button
                type="button"
                disabled={voiceBusy || !transcript.trim()}
                onClick={handleExtractVoice}
                className="w-full sm:w-auto px-5 min-h-[46px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-sm font-semibold cursor-pointer disabled:opacity-50"
              >
                {voiceBusy ? 'Extracting via AI…' : lang === 'hi' ? 'पुष्टि कार्ड बनाएं' : 'Build Confirm Card'}
              </button>

              {voiceError && (
                <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 p-3 text-xs">
                  {voiceError}
                </div>
              )}

              {confirmDraft && (
                <div className="rounded-xl border-2 border-emerald-600 bg-emerald-50 p-4 space-y-3">
                  <div className="text-sm font-semibold text-emerald-950">
                    Confirm Extracted Entry — {confirmDraft.residentName}
                  </div>
                  <div className="text-xs text-emerald-900">
                    BP {confirmDraft.systolic}/{confirmDraft.diastolic} · SpO₂ {confirmDraft.spo2}% · Pulse{' '}
                    {confirmDraft.pulse} bpm · {confirmDraft.note}
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        handleConfirmSaveVitals({
                          residentId: confirmDraft.residentId,
                          systolic: confirmDraft.systolic,
                          diastolic: confirmDraft.diastolic,
                          spo2: confirmDraft.spo2,
                          pulse: confirmDraft.pulse,
                          source: 'voice_copilot',
                          note: confirmDraft.note,
                        })
                      }
                      className="px-4 min-h-[48px] rounded-xl bg-emerald-700 text-white text-sm font-bold cursor-pointer"
                    >
                      1-Tap Confirm &amp; Save
                    </button>
                    <button
                      type="button"
                      onClick={() => setConfirmDraft(null)}
                      className="px-4 min-h-[48px] rounded-xl border border-stone-400 bg-white text-sm font-medium cursor-pointer"
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </section>

            {/* Manual Vitals + MAR Register */}
            <div data-tour="nurse-vitals" className="grid grid-cols-1 lg:grid-cols-2 gap-5">
              <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-lg font-medium text-stone-900">
                  {lang === 'hi' ? 'वाइटल्स दर्ज करें' : 'Quick Bedside Vitals'}
                </h3>
                <div className="grid grid-cols-2 gap-2.5 text-xs font-medium">
                  <label className="space-y-1">
                    <span>Systolic BP</span>
                    <input value={bpSys} onChange={(e) => setBpSys(e.target.value)} className="w-full min-h-[48px] px-3 rounded-xl border border-stone-300 text-base tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span>Diastolic BP</span>
                    <input value={bpDia} onChange={(e) => setBpDia(e.target.value)} className="w-full min-h-[48px] px-3 rounded-xl border border-stone-300 text-base tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span>SpO₂ (%)</span>
                    <input value={spo2} onChange={(e) => setSpo2(e.target.value)} className="w-full min-h-[48px] px-3 rounded-xl border border-stone-300 text-base tabular-nums" />
                  </label>
                  <label className="space-y-1">
                    <span>Sugar (mg/dL)</span>
                    <input value={sugar} onChange={(e) => setSugar(e.target.value)} className="w-full min-h-[48px] px-3 rounded-xl border border-stone-300 text-base tabular-nums" />
                  </label>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    selected &&
                    handleConfirmSaveVitals({
                      residentId: selected.id,
                      systolic: Number(bpSys) || 126,
                      diastolic: Number(bpDia) || 80,
                      spo2: Number(spo2) || 97,
                      pulse: 76,
                      sugar: Number(sugar) || 110,
                      source: 'manual',
                    })
                  }
                  className="w-full min-h-[52px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-sm font-bold cursor-pointer"
                >
                  {lang === 'hi' ? 'वाइटल्स सेव करें' : 'Save Reading'}
                </button>
                <div className="pt-2 space-y-1 text-xs text-stone-600">
                  {residentVitals.map((v) => (
                    <div key={v.id} className="flex justify-between">
                      <span>BP {v.systolic}/{v.diastolic} · SpO₂ {v.spo2}%</span>
                      <span className={v.heldForClinician ? 'text-amber-800 font-semibold' : 'text-emerald-700'}>
                        {v.heldForClinician ? 'Held for Dr.' : 'Verified'}
                      </span>
                    </div>
                  ))}
                </div>
              </section>

              <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <h3 className="font-display text-lg font-medium text-stone-900">
                  {lang === 'hi' ? 'दवा रजिस्टर (MAR)' : 'Medication Administration (MAR)'}
                </h3>
                <div className="space-y-2">
                  {residentMar.length === 0 ? (
                    <div className="text-xs text-stone-500">No active MAR schedule for this resident.</div>
                  ) : (
                    residentMar.map((m) => (
                      <button
                        key={m.id}
                        type="button"
                        onClick={() => handleMarToggle(m.id)}
                        className={`w-full text-left p-3.5 min-h-[56px] rounded-xl border-2 flex items-center justify-between gap-2 cursor-pointer transition-colors ${
                          m.givenToday
                            ? 'bg-emerald-50 border-emerald-500 text-emerald-950'
                            : 'bg-stone-50 border-stone-200 text-stone-900 hover:border-sage-400'
                        }`}
                      >
                        <div>
                          <div className="font-semibold text-sm">
                            {m.medicationName} {m.dosage}
                          </div>
                          <div className="text-xs text-stone-600">
                            {m.scheduleTime} · {m.route}
                          </div>
                        </div>
                        <span className="inline-flex items-center gap-1 text-xs font-bold shrink-0">
                          {m.givenToday && <Check className="w-4 h-4 text-emerald-700" />}
                          {m.givenToday ? m.givenAt || 'Given' : 'Tap to Give'}
                        </span>
                      </button>
                    ))
                  )}
                </div>
              </section>
            </div>

            {/* AI Evening Family Digest & Safety-Gated Timeline Publisher */}
            {selected && (
              <section className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="font-display text-lg font-medium text-stone-900">
                      {lang === 'hi' ? 'AI शाम का परिवार अपडेट' : 'AI Evening Family Update & Safety Gate'}
                    </h3>
                    <p className="text-xs text-stone-600">
                      {lang === 'hi'
                        ? 'संक्षिप्त नर्स नोट को परिवार के लिए सम्मानजनक अपडेट में बदलें।'
                        : `Rewrite terse shift notes into a warm update for ${selected.guardian.name} (abnormal vitals auto-held).`}
                    </p>
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={shiftDigestNotes}
                  onChange={(e) => setShiftDigestNotes(e.target.value)}
                  className="w-full p-3 rounded-xl border border-stone-300 text-sm outline-none focus:border-sage-700"
                />

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={digestBusy || !shiftDigestNotes.trim()}
                    onClick={handleDraftDigest}
                    className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    {digestBusy ? 'Drafting AI Update…' : lang === 'hi' ? 'AI अपडेट लिखें' : 'Draft Warm Family Update'}
                  </button>
                </div>

                {digestError && (
                  <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 p-3 text-xs">
                    {digestError}
                  </div>
                )}

                {draftedDigest && (
                  <div className="rounded-xl border border-sage-300 bg-sage-50 p-4 space-y-3 text-sm">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <span className="font-semibold text-sage-950">AI Preview — {selected.preferredName}</span>
                      <span
                        className={`text-[11px] font-semibold px-2 py-0.5 rounded-md ${
                          draftedDigest.heldForClinician
                            ? 'bg-amber-200 text-amber-950'
                            : 'bg-emerald-200 text-emerald-950'
                        }`}
                      >
                        {draftedDigest.heldForClinician
                          ? 'Safety Gate Hold (Abnormal Vitals Omitted)'
                          : 'Cleared for Family Portal'}
                      </span>
                    </div>
                    <p className="text-stone-800 leading-relaxed">{draftedDigest.text}</p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={digestBusy}
                        onClick={handlePublishDigest}
                        className="inline-flex items-center gap-1.5 px-4 min-h-[44px] rounded-xl bg-stone-900 hover:bg-stone-800 text-white text-xs font-bold cursor-pointer disabled:opacity-50"
                      >
                        <Send className="w-3.5 h-3.5" />
                        {draftedDigest.heldForClinician ? 'Save Internally (Held)' : 'Publish to Family Timeline'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setDraftedDigest(null)}
                        className="px-4 min-h-[44px] rounded-xl border border-stone-300 bg-white text-xs font-medium cursor-pointer"
                      >
                        Discard
                      </button>
                    </div>
                  </div>
                )}
              </section>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
