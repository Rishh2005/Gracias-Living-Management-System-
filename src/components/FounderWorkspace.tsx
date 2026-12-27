import { useCallback, useEffect, useState } from 'react';
import {
  Activity,
  BedDouble,
  BookOpen,
  Bot,
  Download,
  LogOut,
  Mail,
  PanelLeftClose,
  PanelLeftOpen,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Wallet,
  X,
  Zap,
} from 'lucide-react';
import type { AppStatePayload, BranchId } from '../types';
import type { AutomationRuleConfig, DiseasePatternResult, NotificationLog } from '../lib/portalTypes';
import { useApp } from '../contexts/AppContext';
import {
  downloadAuditCsv,
  fetchAutomationRules,
  fetchFounderSecurity,
  freezeFounderAccount,
  groqDiseasePatternApi,
  revokeFounderSession,
  toggleAutomationRule,
  triggerAutomation,
  type FounderSecuritySnapshot,
} from '../lib/portalApi';
import { formatInr } from '../lib/domainRules';
import { SmartSearchBar } from './SmartSearchBar';
import { ExecutiveView } from './ExecutiveView';
import { RmBedBoardView } from './RmBedBoardView';
import { FinanceView } from './FinanceView';
import { BlueprintView } from './BlueprintView';
import { AssessmentModal } from './AssessmentModal';
import { VoiceConciergePanel } from './VoiceConciergePanel';

type FounderTab = 'command' | 'ai' | 'executive' | 'rm' | 'finance' | 'security' | 'blueprint';

const NAV_TABS: Array<{ id: FounderTab; label: string; icon: typeof Activity }> = [
  { id: 'command', label: 'Live Command', icon: Activity },
  { id: 'ai', label: 'AI & Rules', icon: Bot },
  { id: 'executive', label: 'Executive KPIs', icon: Sparkles },
  { id: 'rm', label: 'Beds & CRM', icon: BedDouble },
  { id: 'finance', label: 'Finance & Cash', icon: Wallet },
  { id: 'security', label: 'Security & Audit', icon: ShieldCheck },
  { id: 'blueprint', label: 'Architecture', icon: BookOpen },
];

export function FounderWorkspace({
  state,
  onStateChange,
}: {
  state: AppStatePayload;
  onStateChange: (next: AppStatePayload) => void;
}) {
  const { token, user, logout, logoutAll, integrations } = useApp();
  const [tab, setTab] = useState<FounderTab>('command');
  const [branchFilter, setBranchFilter] = useState<BranchId | 'all'>('all');
  const [collapsed, setCollapsed] = useState(false);
  const [searchModalOpen, setSearchModalOpen] = useState(false);
  const [assessmentOpen, setAssessmentOpen] = useState(false);

  // Live security snapshot
  const [security, setSecurity] = useState<FounderSecuritySnapshot | null>(null);
  const [secBusy, setSecBusy] = useState(false);

  // Groq Disease Pattern Analyzer
  const [selectedResidentId, setSelectedResidentId] = useState<string>(
    state.residents.find((r) => r.id === 'res-bhatia')?.id || state.residents[0]?.id || ''
  );
  const [analysis, setAnalysis] = useState<DiseasePatternResult | null>(null);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [analyzing, setAnalyzing] = useState(false);

  // Automations
  const [autoLogs, setAutoLogs] = useState<NotificationLog[]>([]);
  const [autoRules, setAutoRules] = useState<AutomationRuleConfig[]>([]);
  const [autoBusy, setAutoBusy] = useState<string | null>(null);
  const [previewLog, setPreviewLog] = useState<NotificationLog | null>(null);
  const [toast, setToast] = useState<string | null>(null);

  const loadSecurity = useCallback(async () => {
    if (!token) return;
    try {
      const [snap, autoSnap] = await Promise.all([
        fetchFounderSecurity(token),
        fetchAutomationRules(token),
      ]);
      setSecurity(snap);
      if (snap.notificationLogs.length > 0) {
        setAutoLogs(snap.notificationLogs);
      }
      if (autoSnap.rules.length > 0) {
        setAutoRules(autoSnap.rules);
      }
    } catch {
      // ignore
    }
  }, [token]);

  useEffect(() => {
    loadSecurity();
    const timer = setInterval(loadSecurity, 15_000);
    return () => clearInterval(timer);
  }, [loadSecurity]);

  // Global Cmd+K / Ctrl+K shortcut for hybrid search
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setSearchModalOpen((v) => !v);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const flash = (msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 4000);
  };

  const handleAnalyzeDisease = async () => {
    if (!token || !selectedResidentId) return;
    setAnalyzing(true);
    setAnalysisError(null);
    setAnalysis(null);
    try {
      const res = await groqDiseasePatternApi(token, selectedResidentId);
      setAnalysis(res);
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'Unable to run Groq pattern analysis.');
    } finally {
      setAnalyzing(false);
    }
  };

  const handleTriggerAutomation = async (kind: 'daily-digest' | 'low-petty-cash' | 'equipment-sla' | 'doctor-weekly') => {
    if (!token) return;
    setAutoBusy(kind);
    try {
      const res = await triggerAutomation(
        token,
        kind,
        kind === 'doctor-weekly' ? { residentId: selectedResidentId } : undefined
      );
      setAutoLogs((prev) => [...res.logs, ...prev]);
      if (res.rules) setAutoRules(res.rules);
      if (res.state) onStateChange(res.state);
      flash(
        kind === 'doctor-weekly'
          ? 'Minted 72h doctor magic link & dispatched clinical summary email.'
          : `Dispatched ${res.logs.length} notification log${res.logs.length === 1 ? '' : 's'}.`
      );
      loadSecurity();
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Automation failed');
    } finally {
      setAutoBusy(null);
    }
  };

  const handleToggleRule = async (ruleId: string) => {
    if (!token) return;
    try {
      const res = await toggleAutomationRule(token, ruleId);
      setAutoRules(res.rules);
      flash(`${res.rule.name}: ${res.rule.enabled ? 'Enabled' : 'Paused'}`);
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Unable to update rule');
    }
  };

  const handleRevoke = async (sessionId: string) => {
    if (!token) return;
    setSecBusy(true);
    try {
      await revokeFounderSession(token, sessionId);
      flash('Session revoked immediately.');
      await loadSecurity();
    } finally {
      setSecBusy(false);
    }
  };

  const handleFreeze = async (userId: string, frozen: boolean) => {
    if (!token) return;
    setSecBusy(true);
    try {
      await freezeFounderAccount(token, userId, frozen);
      flash(frozen ? 'Account frozen and all sessions revoked.' : 'Account restored.');
      await loadSecurity();
    } finally {
      setSecBusy(false);
    }
  };

  const handleExportCsv = async () => {
    if (!token) return;
    try {
      await downloadAuditCsv(token);
      flash('Exported gracias_audit_logs.csv');
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Export failed');
    }
  };

  // Financial & Live Occupancy Metrics
  const filteredBeds = state.beds.filter((b) => branchFilter === 'all' || b.branchId === branchFilter);
  const occupiedCount = filteredBeds.filter((b) => b.status === 'Occupied').length;
  const reservedCount = filteredBeds.filter((b) => b.status === 'Reserved').length;
  const turnoverCount = filteredBeds.filter((b) => b.status === 'Turnover').length;
  const availCount = filteredBeds.filter((b) => b.status === 'Available').length;
  const shortStayCount = filteredBeds.filter((b) => b.status === 'Short-Stay').length;

  const filteredResidents = state.residents.filter((r) => branchFilter === 'all' || r.branchId === branchFilter);
  const longStayResidents = filteredResidents.filter((r) => r.stayType === 'long_stay');
  const depositPool = longStayResidents.length * 375000;
  const estimatedMrr = filteredResidents.reduce((acc, r) => {
    const card = state.rateCards.find((c) => c.id === r.rateCardId);
    return acc + (card?.monthlyRateInr || 95500);
  }, 0);

  const lowPettyCashResidents = filteredResidents.filter((r) => {
    const spent = state.expenses
      .filter((e) => e.residentId === r.id && e.status === 'Approved')
      .reduce((s, e) => s + e.totalAmountInr, 0);
    return 25000 - spent < 5000;
  });

  const heldVitalsCount = state.vitals.filter((v) => v.heldForClinician).length;

  const shiftCompliance = [
    { home: 'Blossom Sec 43', morning: '98%', evening: '94%', night: '92%' },
    { home: 'Zinnia DLF 3', morning: '96%', evening: '91%', night: '95%' },
    { home: 'Jasmine DLF 2', morning: 'Pre-launch', evening: 'Pre-launch', night: 'Jan 2027' },
  ];

  return (
    <div className="min-h-[calc(100vh-44px)] flex bg-[#f4f5f7] text-stone-900">
      {/* Collapsible Dark Slate Executive Sidebar */}
      <aside
        className={`hidden lg:flex flex-col bg-slate-950 text-slate-200 border-r border-slate-800 sticky top-[44px] h-[calc(100vh-44px)] transition-all shrink-0 ${
          collapsed ? 'w-[72px]' : 'w-[248px]'
        }`}
      >
        <div className="px-4 py-5 border-b border-slate-800 flex items-center justify-between gap-2">
          {!collapsed && (
            <div className="min-w-0">
              <div className="font-display text-xl text-white truncate">Gracias Command</div>
              <div className="text-[11px] text-emerald-300 truncate">Super Admin · MFA Active</div>
            </div>
          )}
          <button
            type="button"
            aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
            onClick={() => setCollapsed((v) => !v)}
            className="p-2 rounded-lg text-slate-400 hover:bg-slate-800 hover:text-white cursor-pointer"
          >
            {collapsed ? <PanelLeftOpen className="w-4 h-4" /> : <PanelLeftClose className="w-4 h-4" />}
          </button>
        </div>

        <nav className="flex-1 p-2.5 space-y-1 overflow-y-auto" aria-label="Founder navigation">
          {NAV_TABS.map((item) => {
            const Icon = item.icon;
            const active = tab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`w-full flex items-center gap-3 px-3 min-h-[44px] rounded-xl text-sm transition-colors cursor-pointer ${
                  active ? 'bg-emerald-500/15 text-emerald-300 font-semibold' : 'text-slate-300 hover:bg-slate-900'
                }`}
              >
                <Icon className="w-4 h-4 shrink-0" />
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            );
          })}
        </nav>

        <div className="p-3 border-t border-slate-800 space-y-2">
          {!collapsed && (
            <div className="px-2 text-xs text-slate-400 truncate">
              {user?.fullName}
              <div className="text-[11px] text-slate-500 truncate">{user?.email}</div>
            </div>
          )}
          <button
            type="button"
            onClick={() => logout('founder')}
            className="w-full flex items-center justify-center gap-2 px-3 min-h-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 text-slate-200 text-xs font-medium cursor-pointer"
          >
            <LogOut className="w-4 h-4 shrink-0" />
            {!collapsed && <span>Sign Out</span>}
          </button>
        </div>
      </aside>

      {/* Main Content */}
      <div className="flex-1 min-w-0 flex flex-col pb-20 lg:pb-0">
        {/* Top Executive Bar */}
        <header className="sticky top-[44px] z-30 bg-slate-900 text-white border-b border-slate-800 px-3.5 sm:px-4 md:px-6 py-2.5 space-y-2 lg:space-y-0 lg:min-h-[60px] flex flex-col lg:flex-row lg:items-center lg:justify-between lg:gap-3">
          <div className="flex items-center justify-between gap-2 min-w-0">
            <div className="min-w-0">
              <div className="text-sm font-semibold truncate">
                Founder Console · {NAV_TABS.find((n) => n.id === tab)?.label}
              </div>
              <div className="text-[11px] text-slate-400 truncate">
                Live SSE stream · 60-min lock ·{' '}
                {integrations.gemini ? 'Gemini Flash-Lite Live' : integrations.groq ? 'Groq Llama Live' : 'AI key pending'}
              </div>
            </div>
            <button
              type="button"
              onClick={() => logout('founder')}
              aria-label="Sign Out"
              className="lg:hidden inline-flex items-center gap-1 px-2.5 min-h-[36px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-[11px] font-medium text-slate-200 cursor-pointer shrink-0"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Sign Out</span>
            </button>
          </div>

          <div className="flex items-center gap-2 overflow-x-auto pb-0.5 lg:pb-0">
            <button
              type="button"
              data-tour="founder-search"
              onClick={() => setSearchModalOpen(true)}
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 min-h-[38px] rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-xs text-slate-200 cursor-pointer shrink-0"
            >
              <Search className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">Search Memory</span>
              <span className="font-mono text-[10px] text-slate-400 hidden xl:inline">⌘K</span>
            </button>

            <div className="flex items-center gap-0.5 p-0.5 bg-slate-800 rounded-lg border border-slate-700 shrink-0">
              {([
                ['all', 'All'],
                ['blossom', 'Blossom'],
                ['zinnia', 'Zinnia'],
                ['jasmine', 'Jasmine'],
              ] as const).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setBranchFilter(id)}
                  className={`px-2 sm:px-2.5 py-1.5 text-[11px] sm:text-xs font-medium rounded-md cursor-pointer whitespace-nowrap ${
                    branchFilter === id ? 'bg-emerald-500 text-slate-950' : 'text-slate-300 hover:text-white'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setAssessmentOpen(true)}
              className="px-3 min-h-[38px] rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 text-xs font-semibold cursor-pointer whitespace-nowrap shrink-0"
            >
              Assess Care
            </button>
          </div>
        </header>

        {toast && (
          <div className="mx-4 md:mx-6 mt-3 px-4 py-2.5 rounded-xl bg-slate-900 text-emerald-300 text-xs font-medium border border-emerald-500/40">
            {toast}
          </div>
        )}

        <main className="flex-1 p-4 md:p-6 max-w-[1380px] w-full mx-auto space-y-6">
          {tab === 'command' && (
            <>
              {/* Cross-Branch KPI Grid */}
              <section className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-3.5">
                <div className="bg-white border border-stone-200 rounded-2xl p-3.5 sm:p-4 space-y-1">
                  <div className="text-[11px] sm:text-xs text-stone-500">Live Occupancy</div>
                  <div className="text-xl sm:text-2xl font-semibold tabular-nums text-stone-900 leading-tight">
                    {occupiedCount} / {filteredBeds.length} beds
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-600 leading-snug">
                    {reservedCount} reserved · {turnoverCount} turnover · {availCount} open · {shortStayCount} short-stay
                  </div>
                </div>
                <div className="bg-white border border-stone-200 rounded-2xl p-3.5 sm:p-4 space-y-1">
                  <div className="text-[11px] sm:text-xs text-stone-500">Estimated Monthly MRR</div>
                  <div className="text-xl sm:text-2xl font-semibold tabular-nums text-stone-900 leading-tight">
                    {formatInr(estimatedMrr)}
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-600 leading-snug">GST inclusive · ₹0 admission fee</div>
                </div>
                <div className="bg-white border border-stone-200 rounded-2xl p-3.5 sm:p-4 space-y-1">
                  <div className="text-[11px] sm:text-xs text-stone-500">Security Deposit Pool</div>
                  <div className="text-xl sm:text-2xl font-semibold tabular-nums text-stone-900 leading-tight">
                    {formatInr(depositPool)}
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-600 leading-snug">
                    ₹3,75,000 × {longStayResidents.length} long-stay · 30–45d refund
                  </div>
                </div>
                <div className="bg-white border border-stone-200 rounded-2xl p-3.5 sm:p-4 space-y-1">
                  <div className="text-[11px] sm:text-xs text-stone-500">Clinical &amp; Cash Alerts</div>
                  <div className="text-xl sm:text-2xl font-semibold tabular-nums text-amber-800 leading-tight">
                    {heldVitalsCount} held · {lowPettyCashResidents.length} low cash
                  </div>
                  <div className="text-[11px] sm:text-xs text-stone-600 leading-snug">₹25k petty cash alert below ₹5,000</div>
                </div>
              </section>

              {/* Inline Hybrid Search Preview */}
              <section className="bg-slate-900 text-white rounded-2xl p-4 sm:p-5 space-y-3 border border-slate-800">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <h2 className="font-display text-base sm:text-lg font-medium">
                    Global Hybrid Memory Search (Vector + BM25 RRF)
                  </h2>
                  <span className="text-[11px] sm:text-xs text-slate-400">
                    {integrations.elasticsearch ? 'Elasticsearch · Local RRF fallback' : 'Local Hybrid Vector + BM25 RRF'}
                  </span>
                </div>
                <SmartSearchBar branchFilter={branchFilter} dark />
              </section>

              {/* Groq Disease Pattern Analyzer + Automations Grid */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                {/* Groq Disease Pattern Analysis */}
                <section
                  data-tour="founder-groq"
                  className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <h2 className="font-display text-lg font-medium text-stone-900">
                        AI Clinical Pattern Analysis
                      </h2>
                      <span className="font-mono text-[11px] text-stone-500">
                        {integrations.gemini ? 'gemini-3.5-flash-lite' : integrations.groq ? 'llama-3.3-70b-versatile' : 'AI Ready'}
                      </span>
                    </div>
                    <p className="text-xs text-stone-600">
                      Scans 14-day longitudinal vitals for subtle drift and clinical review priority. Strictly{' '}
                      <strong className="text-stone-900">Decision-Support Only</strong> — never diagnoses or prescribes.
                    </p>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <select
                      aria-label="Select resident for pattern analysis"
                      value={selectedResidentId}
                      onChange={(e) => setSelectedResidentId(e.target.value)}
                      className="flex-1 min-w-[180px] min-h-[44px] px-3 rounded-xl border border-stone-300 text-sm bg-white"
                    >
                      {state.residents.map((r) => (
                        <option key={r.id} value={r.id}>
                          {r.preferredName} — Rm {r.roomNumber} ({r.branchId})
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      onClick={handleAnalyzeDisease}
                      disabled={analyzing}
                      className="px-4 min-h-[44px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {analyzing ? 'Analyzing…' : 'Run Pattern Scan'}
                    </button>
                  </div>

                  {analysisError && (
                    <div className="rounded-xl border border-amber-300 bg-amber-50 text-amber-950 p-3.5 text-xs leading-relaxed">
                      {analysisError}
                    </div>
                  )}

                  {analysis && (
                    <div className="rounded-xl border border-stone-200 bg-stone-50 p-4 space-y-2.5 text-xs">
                      <div className="flex items-center justify-between gap-2 font-semibold text-sm">
                        <span>Risk Level: {analysis.riskLevel}</span>
                        <span className="font-mono text-[11px] text-stone-500">{analysis.model}</span>
                      </div>
                      <p className="text-stone-800 leading-relaxed">{analysis.summary}</p>
                      {analysis.patternsDetected.length > 0 && (
                        <div>
                          <div className="font-semibold text-stone-900 mb-1">Patterns Observed:</div>
                          <ul className="list-disc pl-4 space-y-0.5 text-stone-700">
                            {analysis.patternsDetected.map((p) => (
                              <li key={p}>{p}</li>
                            ))}
                          </ul>
                        </div>
                      )}
                      <div className="pt-2 border-t border-stone-200 text-[11px] font-medium text-amber-900">
                        {analysis.disclaimer}
                      </div>
                    </div>
                  )}

                  {/* Shift Compliance Heatmap */}
                  <div className="pt-3 border-t border-stone-100 space-y-2">
                    <div className="text-xs font-semibold text-stone-800">Shift Logging Compliance</div>
                    <div className="overflow-x-auto">
                      <table className="w-full text-xs">
                        <thead>
                          <tr className="text-left text-stone-500 border-b border-stone-200">
                            <th className="py-1.5 pr-2 font-medium">Home</th>
                            <th className="py-1.5 px-2 font-medium">7 AM</th>
                            <th className="py-1.5 px-2 font-medium">2 PM</th>
                            <th className="py-1.5 pl-2 font-medium">10 PM</th>
                          </tr>
                        </thead>
                        <tbody>
                          {shiftCompliance.map((row) => (
                            <tr key={row.home} className="border-b border-stone-100 last:border-0">
                              <td className="py-2 pr-2 font-medium text-stone-800">{row.home}</td>
                              <td className="py-2 px-2 tabular-nums text-emerald-800 font-medium">{row.morning}</td>
                              <td className="py-2 px-2 tabular-nums text-stone-700">{row.evening}</td>
                              <td className="py-2 pl-2 tabular-nums text-stone-700">{row.night}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </section>

                {/* Safety-Gated Automations & Delivery Logs */}
                <section
                  data-tour="founder-automations"
                  className="bg-white border border-stone-200 rounded-2xl p-5 space-y-4"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="space-y-1">
                      <h2 className="font-display text-lg font-medium text-stone-900">
                        Automations &amp; Multi-Channel Delivery Logs
                      </h2>
                      <p className="text-xs text-stone-600">
                        Email + WhatsApp with 3× backoff. Abnormal vitals are held automatically at the Safety Gate.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTab('ai')}
                      className="text-xs font-semibold text-sage-700 hover:underline cursor-pointer shrink-0"
                    >
                      Open AI Concierge &amp; Rules →
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={autoBusy !== null}
                      onClick={() => handleTriggerAutomation('daily-digest')}
                      className="px-3.5 min-h-[42px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {autoBusy === 'daily-digest' ? 'Drafting AI Digests…' : 'Send Daily Digests'}
                    </button>
                    <button
                      type="button"
                      disabled={autoBusy !== null}
                      onClick={() => handleTriggerAutomation('doctor-weekly')}
                      className="px-3.5 min-h-[42px] rounded-xl border border-sage-400 bg-sage-50 hover:bg-sage-100 text-sage-900 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {autoBusy === 'doctor-weekly' ? 'Minting Link…' : 'Weekly Doctor Summary'}
                    </button>
                    <button
                      type="button"
                      disabled={autoBusy !== null}
                      onClick={() => handleTriggerAutomation('low-petty-cash')}
                      className="px-3.5 min-h-[42px] rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {autoBusy === 'low-petty-cash' ? 'Checking…' : 'Check Petty Cash (<₹5k)'}
                    </button>
                    <button
                      type="button"
                      disabled={autoBusy !== null}
                      onClick={() => handleTriggerAutomation('equipment-sla')}
                      className="px-3.5 min-h-[42px] rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-stone-800 text-xs font-semibold cursor-pointer disabled:opacity-60"
                    >
                      {autoBusy === 'equipment-sla' ? 'Alerting…' : 'Fire 4-Hr Equipment SLA'}
                    </button>
                  </div>

                  <div className="max-h-[260px] overflow-y-auto divide-y divide-stone-100 border border-stone-200 rounded-xl">
                    {autoLogs.length === 0 ? (
                      <div className="p-4 text-xs text-stone-500 text-center">
                        No dispatch logs yet. Trigger an automation above to inspect HTML email previews and safety holds.
                      </div>
                    ) : (
                      autoLogs.slice(0, 12).map((log) => (
                        <div key={log.id} className="p-3 text-xs flex items-start justify-between gap-2">
                          <div className="min-w-0 space-y-0.5">
                            <div className="font-medium text-stone-900 truncate">
                              {log.templateName} · {log.channel.toUpperCase()}
                            </div>
                            <div className="text-stone-600 truncate">
                              {log.recipient} ·{' '}
                              <span
                                className={
                                  log.status === 'held_safety_gate'
                                    ? 'text-amber-800 font-semibold'
                                    : log.status === 'sent'
                                      ? 'text-emerald-800 font-medium'
                                      : 'text-red-700 font-medium'
                                }
                              >
                                {log.status.replace(/_/g, ' ')}
                              </span>
                            </div>
                          </div>
                          {log.htmlPreview && (
                            <button
                              type="button"
                              onClick={() => setPreviewLog(log)}
                              className="inline-flex items-center gap-1 text-sage-700 hover:underline shrink-0 cursor-pointer"
                            >
                              <Mail className="w-3.5 h-3.5" />
                              Preview
                            </button>
                          )}
                        </div>
                      ))
                    )}
                  </div>
                </section>
              </div>

              {/* Compact Security Monitor Preview Card */}
              <section
                data-tour="founder-security"
                className="bg-white border border-stone-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4"
              >
                <div className="space-y-1">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="w-4 h-4 text-sage-700" />
                    <h2 className="font-display text-lg font-medium text-stone-900">
                      Security &amp; DPDP Audit Center
                    </h2>
                  </div>
                  <p className="text-xs text-stone-600">
                    {security?.sessions.length ?? 0} active device session(s) · {security?.auditLogs.length ?? 0} immutable audit entries · 90-day DPDP request SLA
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-xl border border-stone-300 bg-white hover:bg-stone-50 text-xs font-semibold text-stone-800 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    Export Audit CSV
                  </button>
                  <button
                    type="button"
                    onClick={() => setTab('security')}
                    className="px-3.5 min-h-[42px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Manage Sessions &amp; Accounts
                  </button>
                </div>
              </section>
            </>
          )}

          {tab === 'ai' && (
            <div className="space-y-6">
              <VoiceConciergePanel state={state} onStateChange={onStateChange} />

              <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
                <div className="lg:col-span-7 bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <Zap className="w-4 h-4 text-sage-700" />
                      <h2 className="font-display text-lg font-medium text-stone-900">
                        Event-Driven &amp; Scheduled Automation Rules
                      </h2>
                    </div>
                    <span className="text-xs text-stone-500">{autoRules.filter((r) => r.enabled).length} Active</span>
                  </div>
                  <div className="divide-y divide-stone-100">
                    {autoRules.map((rule) => (
                      <div key={rule.id} className="py-3 flex items-start justify-between gap-3 text-xs">
                        <div className="space-y-0.5 min-w-0">
                          <div className="font-semibold text-stone-900">
                            {rule.name}{' '}
                            <span className="ml-1 font-mono text-[10px] uppercase px-1.5 py-0.5 rounded bg-stone-100 text-stone-600">
                              {rule.triggerType}
                            </span>
                          </div>
                          <div className="text-stone-600">{rule.scheduleOrEvent}</div>
                          <div className="text-[11px] text-stone-500 tabular-nums">
                            {rule.runCount} run(s) · Last: {new Date(rule.lastRunAt).toLocaleString('en-IN')}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => handleToggleRule(rule.id)}
                          className={`px-3 min-h-[34px] rounded-lg border text-xs font-semibold shrink-0 cursor-pointer ${
                            rule.enabled
                              ? 'bg-emerald-50 border-emerald-400 text-emerald-900'
                              : 'bg-stone-100 border-stone-300 text-stone-600'
                          }`}
                        >
                          {rule.enabled ? 'Active' : 'Paused'}
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="lg:col-span-5 bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                  <h2 className="font-display text-lg font-medium text-stone-900">
                    Live Workflow Executions ({state.automationRuns.length})
                  </h2>
                  <div className="divide-y divide-stone-100 max-h-[340px] overflow-y-auto">
                    {state.automationRuns.slice(0, 10).map((run) => (
                      <div key={run.id} className="py-2.5 text-xs space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <span className="font-semibold text-stone-900 truncate">{run.workflowName}</span>
                          <span
                            className={`text-[11px] font-semibold shrink-0 ${
                              run.status === 'Awaiting Approval'
                                ? 'text-amber-800'
                                : run.status === 'Completed'
                                  ? 'text-emerald-800'
                                  : 'text-stone-600'
                            }`}
                          >
                            {run.status}
                          </span>
                        </div>
                        <p className="text-stone-600 leading-relaxed">{run.summary}</p>
                        <div className="font-mono text-[10px] text-stone-400">
                          {run.trigger} · {new Date(run.timestamp).toLocaleTimeString('en-IN')}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              </section>
            </div>
          )}

          {tab === 'executive' && (
            <ExecutiveView
              state={state}
              branchFilter={branchFilter}
              onStateChange={onStateChange}
              onNavigate={(next) => {
                if (next === 'rm' || next === 'finance' || next === 'blueprint') setTab(next);
              }}
            />
          )}

          {tab === 'rm' && (
            <RmBedBoardView
              state={state}
              branchFilter={branchFilter}
              onStateChange={onStateChange}
              onOpenAssessment={() => setAssessmentOpen(true)}
            />
          )}

          {tab === 'finance' && (
            <FinanceView state={state} branchFilter={branchFilter} onStateChange={onStateChange} />
          )}

          {tab === 'security' && (
            <div className="space-y-6">
              <div className="flex flex-wrap items-center justify-between gap-3 bg-white border border-stone-200 rounded-2xl p-5">
                <div>
                  <h2 className="font-display text-2xl font-medium text-stone-900">
                    Security, Sessions &amp; Audit Center
                  </h2>
                  <p className="text-xs text-stone-600 mt-0.5">
                    Append-only audit trail · Instant session revocation · Account freeze controls
                  </p>
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={handleExportCsv}
                    className="inline-flex items-center gap-1.5 px-3.5 min-h-[42px] rounded-xl border border-stone-300 text-xs font-semibold cursor-pointer hover:bg-stone-50"
                  >
                    <Download className="w-4 h-4" />
                    Export 1-Yr Audit CSV
                  </button>
                  <button
                    type="button"
                    onClick={logoutAll}
                    className="px-3.5 min-h-[42px] rounded-xl bg-red-700 hover:bg-red-800 text-white text-xs font-semibold cursor-pointer"
                  >
                    Log Out All My Devices
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
                <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-stone-900">
                    Active Device Sessions ({security?.sessions.length ?? 0})
                  </h3>
                  <div className="divide-y divide-stone-100">
                    {(security?.sessions || []).map((s) => (
                      <div key={s.sessionId} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-stone-900 truncate">
                            {s.fullName} · {s.role}
                          </div>
                          <div className="text-stone-500 truncate">
                            {s.ipAddress} · {s.deviceLabel}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={secBusy}
                          onClick={() => handleRevoke(s.sessionId)}
                          className="px-3 min-h-[36px] rounded-lg border border-red-300 text-red-700 hover:bg-red-50 font-medium shrink-0 cursor-pointer"
                        >
                          Revoke Session
                        </button>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                  <h3 className="font-semibold text-sm text-stone-900">Portal Accounts</h3>
                  <div className="divide-y divide-stone-100">
                    {(security?.accounts || []).map((acc) => (
                      <div key={acc.id} className="py-3 flex items-center justify-between gap-3 text-xs">
                        <div className="min-w-0">
                          <div className="font-semibold text-stone-900 truncate">
                            {acc.fullName} · {acc.role}
                          </div>
                          <div className="text-stone-500 truncate">
                            {acc.email} · {acc.frozen ? 'FROZEN' : 'Active'}
                          </div>
                        </div>
                        {acc.id !== user?.id && (
                          <button
                            type="button"
                            disabled={secBusy}
                            onClick={() => handleFreeze(acc.id, !acc.frozen)}
                            className={`px-3 min-h-[36px] rounded-lg border font-medium shrink-0 cursor-pointer ${
                              acc.frozen
                                ? 'border-emerald-400 text-emerald-800 hover:bg-emerald-50'
                                : 'border-amber-400 text-amber-900 hover:bg-amber-50'
                            }`}
                          >
                            {acc.frozen ? 'Restore' : 'Freeze Account'}
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="bg-white border border-stone-200 rounded-2xl p-5 space-y-3">
                <h3 className="font-semibold text-sm text-stone-900">
                  Immutable Audit Log ({security?.auditLogs.length ?? 0})
                </h3>
                <div className="overflow-x-auto max-h-[340px] overflow-y-auto">
                  <table className="w-full text-xs">
                    <thead>
                      <tr className="text-left text-stone-500 border-b border-stone-200">
                        <th className="py-2 pr-3 font-medium">Time</th>
                        <th className="py-2 pr-3 font-medium">Role</th>
                        <th className="py-2 pr-3 font-medium">Action</th>
                        <th className="py-2 pr-3 font-medium">Entity</th>
                        <th className="py-2 font-medium">Detail</th>
                      </tr>
                    </thead>
                    <tbody>
                      {(security?.auditLogs || []).slice(0, 40).map((log) => (
                        <tr key={log.id} className="border-b border-stone-100 last:border-0">
                          <td className="py-2 pr-3 font-mono text-[11px] text-stone-500 whitespace-nowrap">
                            {new Date(log.timestamp).toLocaleTimeString('en-IN')}
                          </td>
                          <td className="py-2 pr-3 font-medium">{log.role}</td>
                          <td className="py-2 pr-3 font-mono text-[11px] text-sage-800">{log.action}</td>
                          <td className="py-2 pr-3 text-stone-600">{log.entity}</td>
                          <td className="py-2 text-stone-700">{log.detail}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {tab === 'blueprint' && <BlueprintView />}
        </main>
      </div>

      {/* Mobile Bottom Nav Bar */}
      <nav
        aria-label="Founder mobile navigation"
        className="lg:hidden fixed bottom-0 left-0 right-0 z-40 bg-slate-950 text-slate-300 border-t border-slate-800 flex items-center justify-around px-1 py-1"
      >
        {[NAV_TABS[0], NAV_TABS[1], NAV_TABS[3], NAV_TABS[4], NAV_TABS[5]].map((item) => {
          const Icon = item.icon;
          const active = tab === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={`flex flex-col items-center justify-center gap-0.5 px-2 min-h-[48px] min-w-[56px] rounded-lg text-[10px] font-medium cursor-pointer ${
                active ? 'text-emerald-300' : 'text-slate-400'
              }`}
            >
              <Icon className="w-4 h-4" />
              <span className="truncate">{item.label.split(' ')[0]}</span>
            </button>
          );
        })}
      </nav>

      {/* Cmd+K Search Modal */}
      <SmartSearchBar
        branchFilter={branchFilter}
        modalOpenExternal={searchModalOpen}
        onCloseModalExternal={() => setSearchModalOpen(false)}
      />

      {/* HTML Email Preview Modal */}
      {previewLog && (
        <div
          className="fixed inset-0 z-[95] flex items-center justify-center p-4 bg-stone-950/60"
          onClick={() => setPreviewLog(null)}
          role="dialog"
          aria-modal="true"
          aria-label="Email preview"
        >
          <div
            className="w-full max-w-xl bg-white rounded-2xl border border-stone-200 shadow-2xl overflow-hidden"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-5 py-3.5 bg-stone-50 border-b border-stone-200 flex items-center justify-between">
              <div className="text-sm font-semibold text-stone-900 truncate">
                {previewLog.subject || previewLog.templateName}
              </div>
              <button
                type="button"
                aria-label="Close email preview"
                onClick={() => setPreviewLog(null)}
                className="p-1.5 rounded-lg text-stone-500 hover:bg-stone-200 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <iframe
              title="Sanitized HTML email preview"
              sandbox=""
              srcDoc={previewLog.htmlPreview || ''}
              className="w-full h-[380px] border-0 bg-white"
            />
          </div>
        </div>
      )}

      <AssessmentModal
        open={assessmentOpen}
        rateCards={state.rateCards}
        onClose={() => setAssessmentOpen(false)}
        onLeadCreated={(next) => {
          onStateChange(next);
          setTab('rm');
        }}
      />
    </div>
  );
}
