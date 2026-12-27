import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  LineChart,
  Line,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Link2, ShieldCheck, Check, HeartHandshake, Printer } from 'lucide-react';
import type { AppStatePayload, DoctorShareLinkResponse } from '../types';
import { computeDpdpDaysRemaining, computePettyCashLedger, formatInr } from '../lib/domainRules';
import { addHospiceLog, createDoctorShareLink, createDpdpRequest, toggleConsent } from '../lib/api';

const FALLBACK_PORTRAIT = '/src/assets/images/resident_mehta_portrait_1798366749365.jpg';

interface Props {
  state: AppStatePayload;
  onStateChange: (next: AppStatePayload) => void;
}

export function FamilyPortalView({ state, onStateChange }: Props) {
  const [selectedResidentId, setSelectedResidentId] = useState('res-mehta');
  const [rangeDays, setRangeDays] = useState<7 | 30 | 90>(30);
  const [doctorLink, setDoctorLink] = useState<DoctorShareLinkResponse | null>(null);
  const [mintingLink, setMintingLink] = useState(false);

  // DPDP form
  const [dpdpType, setDpdpType] = useState<'Access' | 'Correction' | 'Erasure' | 'Nomination'>('Access');
  const [dpdpSummary, setDpdpSummary] = useState('');
  const [dpdpSaved, setDpdpSaved] = useState(false);

  // Hospice log form
  const [painScore, setPainScore] = useState(2);
  const [comfortScore, setComfortScore] = useState(9);
  const [hospiceNote, setHospiceNote] = useState('');

  const resident = state.residents.find((r) => r.id === selectedResidentId) ?? state.residents[0];
  const branch = state.branches.find((b) => b.id === resident.branchId);
  const resExpenses = state.expenses.filter((e) => e.residentId === resident.id);
  const ledger = computePettyCashLedger(resident.pettyCashOpeningInr, resExpenses);
  const timeline = state.timeline.filter((t) => t.residentId === resident.id && t.approvedForFamily);
  const consents = state.consents.filter((c) => c.residentId === 'res-mehta');

  const vitalsChartData = useMemo(() => {
    const all = state.vitals.filter((v) => v.residentId === resident.id);
    const sliceCount = rangeDays === 7 ? 3 : rangeDays === 30 ? 10 : 30;
    return all.slice(-sliceCount).map((v) => ({
      date: new Date(v.recordedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' }),
      systolic: v.systolic,
      diastolic: v.diastolic,
      spo2: v.spo2,
      sugar: v.bloodSugarMgDl,
    }));
  }, [state.vitals, resident.id, rangeDays]);

  const handleMintDoctorLink = async () => {
    setMintingLink(true);
    try {
      const link = await createDoctorShareLink(resident.id);
      setDoctorLink(link);
    } finally {
      setMintingLink(false);
    }
  };

  const handleConsentToggle = async (id: string, current: boolean) => {
    const next = await toggleConsent(id, !current);
    onStateChange(next);
  };

  const handleDpdpSubmit = async () => {
    if (!dpdpSummary.trim()) return;
    const next = await createDpdpRequest({
      residentId: resident.id,
      type: dpdpType,
      requestedBy: resident.guardian.name,
      summary: dpdpSummary.trim(),
    });
    onStateChange(next);
    setDpdpSummary('');
    setDpdpSaved(true);
    setTimeout(() => setDpdpSaved(false), 3000);
  };

  const handleHospiceSubmit = async () => {
    if (!hospiceNote.trim()) return;
    const next = await addHospiceLog({
      residentId: 'res-desai',
      painScore,
      comfortScore,
      breathingCalm: true,
      prayerPreference: 'Evening 6:30 PM soft Gujarati prayer',
      homeFoodNote: 'Mild moong dal khichdi',
      overnightPassHolder: 'Meera Desai (Daughter)',
      notes: hospiceNote.trim(),
    });
    onStateChange(next);
    setHospiceNote('');
  };

  return (
    <div className="space-y-8">
      {/* Quiet luxury family header */}
      <section className="bg-ivory border border-stone-200/90 rounded-2xl p-5 sm:p-6 md:p-8 flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5 sm:gap-6">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-4 sm:gap-5 min-w-0">
          <div className="w-16 h-16 sm:w-20 sm:h-20 md:w-24 md:h-24 rounded-2xl overflow-hidden bg-stone-200 shrink-0">
            <img
              src={resident.portraitUrl || FALLBACK_PORTRAIT}
              alt={resident.fullName}
              referrerPolicy="no-referrer"
              className="w-full h-full object-cover"
            />
          </div>
          <div className="min-w-0">
            <p className="text-xs text-stone-500 leading-relaxed">
              {branch?.name} ({branch?.address}) · Room {resident.roomNumber} · {resident.careLevel} Care
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-medium text-stone-900 leading-tight mt-1">
              {resident.fullName}
            </h1>
            <p className="text-xs sm:text-sm text-stone-600 leading-relaxed mt-1">
              Treating Physician: {resident.treatingDoctor.name} ({resident.treatingDoctor.hospital}) · Family Portal for {resident.guardian.name}
            </p>
          </div>
        </div>
        <div className="w-full lg:w-auto flex flex-col sm:flex-row lg:flex-col lg:items-end gap-2 shrink-0">
          <select
            aria-label="Select family resident profile"
            value={selectedResidentId}
            onChange={(e) => {
              setSelectedResidentId(e.target.value);
              setDoctorLink(null);
            }}
            className="w-full sm:flex-1 lg:w-auto px-3 min-h-[42px] text-sm bg-white border border-stone-300 rounded-xl"
          >
            <option value="res-mehta">Ramesh Mehta (Blossom · Rm 204)</option>
            <option value="res-sharma">Savitri Sharma (Blossom · Rm 101)</option>
            <option value="res-desai">Kamala Desai (Jasmine · Hospice Suite)</option>
          </select>
          <button
            onClick={handleMintDoctorLink}
            disabled={mintingLink}
            className="w-full sm:w-auto px-4 min-h-[42px] text-xs font-semibold text-white bg-sage-700 hover:bg-sage-900 rounded-xl inline-flex items-center justify-center gap-1.5 cursor-pointer whitespace-nowrap"
          >
            <Link2 className="w-3.5 h-3.5 shrink-0" />
            {mintingLink ? 'Creating link…' : 'Share Doctor Magic Link (72h)'}
          </button>
        </div>
      </section>

      {/* Doctor Magic Link Banner */}
      {doctorLink && (
        <div className="bg-white border border-sage-300 rounded-xl p-5 flex flex-wrap items-center justify-between gap-4">
          <div className="space-y-1">
            <div className="text-xs font-medium text-sage-700">Zero-friction read-only link generated · Expires in 72 hours</div>
            <div className="font-mono text-sm text-stone-900 break-all">
              {window.location.origin}/{doctorLink.urlPath}
            </div>
            <div className="text-xs text-stone-500">
              Scoped strictly to {doctorLink.residentName} vitals trends, active MAR prescriptions, and printable summary.
            </div>
          </div>
          <div className="flex gap-2">
            <a
              href={doctorLink.urlPath}
              className="px-3.5 py-2 text-xs font-medium bg-sage-700 text-white rounded-lg hover:bg-sage-900"
            >
              Preview Doctor View
            </a>
            <button
              onClick={() => window.print()}
              className="px-3.5 py-2 text-xs font-medium border border-stone-300 rounded-lg inline-flex items-center gap-1.5"
            >
              <Printer className="w-3.5 h-3.5" />
              Print Summary
            </button>
          </div>
        </div>
      )}

      {/* Daily serene timeline + 7/30/90 day vitals trends */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <section className="lg:col-span-5 bg-white border border-stone-200/90 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-2xl font-medium text-stone-900">Today at {branch?.name}</h2>
            <p className="text-xs text-stone-500 mt-0.5">Bedside tea, fresh meals, gentle routines, and evening transparency</p>
          </div>
          <div className="space-y-5 divide-y divide-stone-100">
            {timeline.length === 0 ? (
              <p className="text-sm text-stone-500">Quiet morning logged. Afternoon updates publish after evening nurse review.</p>
            ) : (
              timeline.map((entry) => (
                <div key={entry.id} className="pt-4 first:pt-0 space-y-2">
                  <div className="flex items-baseline justify-between gap-2">
                    <h3 className="text-sm font-semibold text-stone-900">{entry.title}</h3>
                    <span className="font-mono text-xs text-stone-500 tabular-nums shrink-0">{entry.time}</span>
                  </div>
                  <p className="text-sm text-stone-600 leading-relaxed">{entry.detail}</p>
                  {entry.photoUrl && (
                    <div className="rounded-xl overflow-hidden aspect-[4/3] bg-stone-100 mt-2">
                      <img src={entry.photoUrl} alt={entry.title} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    </div>
                  )}
                </div>
              ))
            )}
          </div>
        </section>

        <section className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-stone-200/90 rounded-xl p-6">
            <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
              <div>
                <h2 className="font-display text-2xl font-medium text-stone-900">Vitals Trends</h2>
                <p className="text-xs text-stone-500 mt-0.5">Blood pressure (mmHg) &amp; SpO₂ (%) reviewed by our clinical team</p>
              </div>
              <div className="flex gap-1 p-1 bg-stone-100 rounded-lg">
                {([7, 30, 90] as const).map((d) => (
                  <button
                    key={d}
                    onClick={() => setRangeDays(d)}
                    className={`px-3 py-1 text-xs font-medium rounded-md ${rangeDays === d ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600'}`}
                  >
                    {d}D
                  </button>
                ))}
              </div>
            </div>
            <div className="h-64 w-full">
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={vitalsChartData} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                  <XAxis dataKey="date" tick={{ fontSize: 11, fill: '#57534e' }} />
                  <YAxis tick={{ fontSize: 11, fill: '#57534e' }} />
                  <Tooltip />
                  <Line type="monotone" dataKey="systolic" name="Systolic BP" stroke="#2f473c" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="diastolic" name="Diastolic BP" stroke="#64748b" strokeWidth={2} dot={false} />
                  <Line type="monotone" dataKey="spo2" name="SpO₂ (%)" stroke="#0f766e" strokeWidth={2} dot={false} />
                </LineChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Petty Cash & Receipts Vault */}
          <div className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-4">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <h2 className="font-display text-xl font-medium text-stone-900">Petty Cash &amp; Receipts Vault</h2>
                <p className="text-xs text-stone-500 mt-0.5">Live balance from ₹25,000 refundable account · GST-inclusive agreement</p>
              </div>
              <div className={`text-xl font-semibold tabular-nums ${ledger.isLowBalance ? 'text-red-700' : 'text-stone-900'}`}>
                {formatInr(ledger.remainingBalanceInr)} remaining
              </div>
            </div>
            <div className="divide-y divide-stone-100 text-sm">
              {resExpenses.length === 0 ? (
                <p className="text-stone-500 py-2">No variable expenses recorded this month.</p>
              ) : (
                resExpenses.map((e) => (
                  <div key={e.id} className="py-2.5 flex items-baseline justify-between gap-4">
                    <div>
                      <div className="text-stone-900">{e.vendor} · {e.category}</div>
                      <div className="text-xs text-stone-500">{e.date} · {e.description}</div>
                    </div>
                    <div className="text-right tabular-nums font-medium text-stone-900 shrink-0">
                      {formatInr(e.totalAmountInr)}
                    </div>
                  </div>
                ))
              )}
            </div>
          </div>
        </section>
      </div>

      {/* Hospice & Palliative Comfort Module (Jasmine Wing) */}
      <section className="bg-ivory border border-stone-200/90 rounded-xl p-6 space-y-5">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-xs text-stone-500">Jasmine (DLF Phase 2) · Launching January 2027</p>
            <h2 className="font-display text-2xl font-medium text-stone-900 mt-0.5 flex items-center gap-2">
              <HeartHandshake className="w-5 h-5 text-sage-700" />
              Hospice &amp; Palliative Comfort Sanctuary
            </h2>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <div className="lg:col-span-7 space-y-3">
            {state.hospiceLogs.map((log) => {
              const r = state.residents.find((x) => x.id === log.residentId);
              return (
                <div key={log.id} className="bg-white border border-stone-200 rounded-xl p-4 space-y-1.5 text-sm">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <span className="font-medium text-stone-900">{r?.fullName ?? 'Resident'}</span>
                    <span className="text-xs font-mono tabular-nums text-stone-600">
                      Pain {log.painScore}/10 · Comfort {log.comfortScore}/10
                    </span>
                  </div>
                  <p className="text-xs text-stone-600">Prayer: {log.prayerPreference} · Home food: {log.homeFoodNote}</p>
                  {log.overnightPassHolder && (
                    <p className="text-xs text-sage-700 font-medium">Overnight family visit pass: {log.overnightPassHolder}</p>
                  )}
                  <p className="text-stone-700 text-xs">{log.notes}</p>
                </div>
              );
            })}
          </div>
          <div className="lg:col-span-5 bg-white border border-stone-200 rounded-xl p-4 space-y-3">
            <h3 className="text-sm font-semibold text-stone-900">Record Comfort Check-In</h3>
            <div className="grid grid-cols-2 gap-3 text-xs">
              <label>
                Pain Score (0–10)
                <input type="number" min={0} max={10} value={painScore} onChange={(e) => setPainScore(Number(e.target.value))} className="w-full mt-1 px-2.5 py-2 border border-stone-300 rounded-lg" />
              </label>
              <label>
                Comfort Score (0–10)
                <input type="number" min={0} max={10} value={comfortScore} onChange={(e) => setComfortScore(Number(e.target.value))} className="w-full mt-1 px-2.5 py-2 border border-stone-300 rounded-lg" />
              </label>
            </div>
            <textarea
              rows={2}
              value={hospiceNote}
              onChange={(e) => setHospiceNote(e.target.value)}
              placeholder="Comfort observation, family prayer request, or home-food preference…"
              className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
            />
            <button onClick={handleHospiceSubmit} className="px-4 py-2 text-xs font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg">
              Save Comfort Note
            </button>
          </div>
        </div>
      </section>

      {/* DPDP Act 2023/2025 Privacy & Consent Center */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-6 space-y-6">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h2 className="font-display text-2xl font-medium text-stone-900 flex items-center gap-2">
              <ShieldCheck className="w-5 h-5 text-sage-700" />
              Privacy &amp; Consent Center (India DPDP Act Ready)
            </h2>
            <p className="text-xs text-stone-500 mt-1">
              Rule 3 &amp; Section 6 granular consents · Mandatory verified lawful guardian flow · Rule 6 ≥1-yr audit retention · Rule 7 72-hr breach reporting · Rule 14 90-day principal rights SLA
            </p>
          </div>
        </div>

        <div className="divide-y divide-stone-100">
          {consents.map((c) => (
            <div key={c.id} className="py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div className="max-w-2xl">
                <div className="text-sm font-medium text-stone-900">{c.title}</div>
                <p className="text-xs text-stone-600 mt-0.5 leading-relaxed">{c.plainLanguageNotice}</p>
                <div className="text-[11px] text-stone-500 mt-1">
                  {c.isGuardianConsent ? 'Verified Lawful Guardian Consent' : 'Self Consent'} · {c.noticeLanguage} · {c.version}
                </div>
              </div>
              <button
                onClick={() => handleConsentToggle(c.id, c.granted)}
                className={`px-4 py-2 text-xs font-medium rounded-lg border whitespace-nowrap shrink-0 transition-colors ${
                  c.granted
                    ? 'bg-sage-700 text-white border-sage-700 hover:bg-sage-900'
                    : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                }`}
              >
                {c.granted ? 'Granted (Tap to Withdraw)' : 'Withdrawn (Tap to Grant)'}
              </button>
            </div>
          ))}
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-4 border-t border-stone-200">
          <div className="lg:col-span-6 space-y-3">
            <h3 className="text-sm font-semibold text-stone-900">Submit Data Principal Rights Request (90-Day SLA)</h3>
            <div className="flex gap-2 flex-wrap">
              {(['Access', 'Correction', 'Erasure', 'Nomination'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setDpdpType(t)}
                  className={`px-3 py-1.5 text-xs rounded-md border ${dpdpType === t ? 'bg-stone-900 text-white border-stone-900' : 'border-stone-300 text-stone-700'}`}
                >
                  {t}
                </button>
              ))}
            </div>
            <textarea
              value={dpdpSummary}
              onChange={(e) => setDpdpSummary(e.target.value)}
              rows={2}
              placeholder="Describe your request (e.g., export 90-day clinical PDF or add secondary nominee)…"
              className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
            />
            <div className="flex items-center gap-3">
              <button onClick={handleDpdpSubmit} className="px-4 py-2 text-xs font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg">
                Submit Request
              </button>
              {dpdpSaved && (
                <span className="text-xs text-sage-700 font-medium inline-flex items-center gap-1">
                  <Check className="w-3.5 h-3.5" />
                  Logged with 90-day SLA tracker
                </span>
              )}
            </div>
          </div>
          <div className="lg:col-span-6 space-y-2">
            <h3 className="text-sm font-semibold text-stone-900">Active Requests</h3>
            {state.dpdpRequests.map((req) => (
              <div key={req.id} className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs space-y-1">
                <div className="flex justify-between font-medium text-stone-900">
                  <span>{req.type} · {req.requestedBy}</span>
                  <span className="text-sage-700">{req.status}</span>
                </div>
                <p className="text-stone-600">{req.summary}</p>
                <div className="text-stone-500 font-mono tabular-nums">
                  {computeDpdpDaysRemaining(req.dueDate)} days left in 90-day SLA
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>
    </div>
  );
}
