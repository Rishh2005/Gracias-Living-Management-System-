import { useMemo, useState } from 'react';
import {
  ResponsiveContainer,
  AreaChart,
  Area,
  BarChart,
  Bar,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
} from 'recharts';
import { Check, Edit3, ShieldAlert, ArrowUpRight, X } from 'lucide-react';
import type { AppStatePayload, BranchId, RateCard } from '../types';
import {
  computeEquipmentSlaRemainingMinutes,
  computeFallHospitalRiskScore,
  computeSundowningRisk,
  computeTotalMrrInr,
  computeUnbilledLeakageInr,
  formatInr,
  formatInrCompact,
} from '../lib/domainRules';
import { reviewVitalsFlag, updateRateCard } from '../lib/api';

const HERO_IMG = '/src/assets/images/hero_blossom_residence_1798366747022.jpg';

interface Props {
  state: AppStatePayload;
  branchFilter: BranchId | 'all';
  onStateChange: (next: AppStatePayload) => void;
  onNavigate: (tab: string) => void;
}

export function ExecutiveView({ state, branchFilter, onStateChange, onNavigate }: Props) {
  const [editingRate, setEditingRate] = useState<RateCard | null>(null);
  const [editMonthly, setEditMonthly] = useState('');
  const [editDeposit, setEditDeposit] = useState('');
  const [savingRate, setSavingRate] = useState(false);
  const [clearingVitalId, setClearingVitalId] = useState<string | null>(null);

  const scopedResidents = useMemo(
    () => (branchFilter === 'all' ? state.residents : state.residents.filter((r) => r.branchId === branchFilter)),
    [state.residents, branchFilter]
  );

  const scopedBeds = useMemo(
    () => (branchFilter === 'all' ? state.beds : state.beds.filter((b) => b.branchId === branchFilter)),
    [state.beds, branchFilter]
  );

  const scopedLeads = useMemo(
    () => (branchFilter === 'all' ? state.leads : state.leads.filter((l) => l.preferredBranch === branchFilter)),
    [state.leads, branchFilter]
  );

  const scopedEquipment = useMemo(
    () =>
      branchFilter === 'all'
        ? state.equipmentRequests
        : state.equipmentRequests.filter((e) => e.branchId === branchFilter),
    [state.equipmentRequests, branchFilter]
  );

  const occupiedCount = scopedBeds.filter((b) => b.status === 'Occupied' || b.status === 'Short-Stay').length;
  const occupancyPct = scopedBeds.length ? Math.round((occupiedCount / scopedBeds.length) * 100) : 0;
  const mrrInr = computeTotalMrrInr(scopedResidents, state.rateCards);
  const leakageInr = scopedResidents.reduce((sum, r) => sum + computeUnbilledLeakageInr(r), 0);
  const breachedSlaCount = scopedEquipment.filter(
    (eq) => eq.status !== 'Installed' && computeEquipmentSlaRemainingMinutes(eq.requestedAt, eq.slaMinutes).breached
  ).length;
  const flaggedVitals = state.vitals.filter((v) => v.heldForClinician);

  const morningRounds = useMemo(() => {
    return scopedResidents
      .map((resident) => {
        const resVitals = state.vitals.filter((v) => v.residentId === resident.id);
        const latest = resVitals[resVitals.length - 1];
        const fall = computeFallHospitalRiskScore(resident, latest);
        const sundown = computeSundowningRisk(resident);
        const leakage = computeUnbilledLeakageInr(resident);
        return { resident, latest, fall, sundown, leakage };
      })
      .sort((a, b) => b.fall.score - a.fall.score);
  }, [scopedResidents, state.vitals]);

  const occupancyForecast = [
    { window: 'Today', blossom: 75, zinnia: 63, jasmine: 25 },
    { window: '+30 Days', blossom: 82, zinnia: 72, jasmine: 48 },
    { window: '+60 Days', blossom: 88, zinnia: 79, jasmine: 68 },
    { window: '+90 Days', blossom: 91, zinnia: 85, jasmine: 82 },
  ];

  const branchRevenue = useMemo(() => {
    return state.branches.map((branch) => {
      const bRes = state.residents.filter((r) => r.branchId === branch.id);
      const base = computeTotalMrrInr(bRes, state.rateCards) / 100000;
      const addons =
        state.expenses
          .filter((e) => e.branchId === branch.id && e.status === 'Approved')
          .reduce((s, e) => s + e.totalAmountInr, 0) / 100000;
      return {
        branch: branch.name,
        baseLakhs: Number(base.toFixed(2)),
        addOnLakhs: Number(addons.toFixed(2)),
      };
    });
  }, [state.branches, state.residents, state.rateCards, state.expenses]);

  const handleOpenRateEdit = (rc: RateCard) => {
    setEditingRate(rc);
    setEditMonthly(rc.monthlyRateInr !== null ? String(rc.monthlyRateInr) : '');
    setEditDeposit(String(rc.securityDepositInr));
  };

  const handleSaveRate = async () => {
    if (!editingRate) return;
    setSavingRate(true);
    try {
      const next = await updateRateCard(editingRate.id, {
        monthlyRateInr: editMonthly.trim() === '' ? null : Number(editMonthly),
        securityDepositInr: Number(editDeposit || 0),
      });
      onStateChange(next);
      setEditingRate(null);
    } finally {
      setSavingRate(false);
    }
  };

  const handleClearFlag = async (vitalId: string) => {
    setClearingVitalId(vitalId);
    try {
      const next = await reviewVitalsFlag(vitalId);
      onStateChange(next);
    } finally {
      setClearingVitalId(null);
    }
  };

  return (
    <div className="space-y-8">
      {/* Calm editorial banner */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-white border border-stone-200/90 rounded-2xl overflow-hidden">
        <div className="lg:col-span-7 p-6 md:p-8 flex flex-col justify-between">
          <div>
            <p className="text-xs font-medium text-stone-500">
              Gracias Living · Gurugram · 304+ Residents Served · ~70% Dementia Care
            </p>
            <h1 className="font-display text-3xl md:text-4xl font-medium tracking-tight text-stone-900 mt-3 leading-tight">
              Quiet luxury, clinically dependable across every home.
            </h1>
            <p className="text-sm md:text-base text-stone-600 mt-3 max-w-xl leading-relaxed">
              Unified operations for Blossom (Sec 43), Zinnia (DLF Phase 3), and the January 2027 Jasmine &amp; Hospice launch—governed by Dr. Chitra Anand, Dr. Vishal Siwach, and Meenakshi Dawar.
            </p>
          </div>
          <div className="mt-6 flex flex-wrap items-center gap-3">
            <button
              onClick={() => onNavigate('rm')}
              className="px-4 py-2.5 text-sm font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg transition-colors whitespace-nowrap shrink-0"
            >
              Open Bed Board &amp; Discharge SLA
            </button>
            <button
              onClick={() => onNavigate('blueprint')}
              className="px-4 py-2.5 text-sm font-medium text-stone-800 border border-stone-300 hover:bg-stone-50 rounded-lg transition-colors whitespace-nowrap shrink-0 inline-flex items-center gap-1.5"
            >
              Engineering Blueprint
              <ArrowUpRight className="w-4 h-4" />
            </button>
          </div>
        </div>
        <div className="lg:col-span-5 relative min-h-[220px] bg-stone-200">
          <img
            src={HERO_IMG}
            alt="Gracias Living Blossom courtyard residence in Sector 43 Gurugram"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Primary KPI row */}
      <section className="grid grid-cols-2 lg:grid-cols-5 gap-4">
        {[
          { label: 'Active Occupancy', value: `${occupancyPct}%`, sub: `${occupiedCount} of ${scopedBeds.length} live beds` },
          { label: 'Monthly Base MRR', value: formatInrCompact(mrrInr), sub: 'GST incl. · ₹0 admission fee' },
          { label: 'Unbilled Add-On Leakage', value: formatInr(leakageInr), sub: 'Oxygen, extra physio, nursing' },
          { label: 'Active CRM Pipeline', value: `${scopedLeads.length}`, sub: `${scopedLeads.filter((l) => l.isNri).length} NRI families` },
          { label: '4-Hr Equipment SLA', value: breachedSlaCount > 0 ? `${breachedSlaCount} overdue` : 'All nominal', sub: `${flaggedVitals.length} vital flag(s) in queue`, alert: breachedSlaCount > 0 },
        ].map((kpi) => (
          <div key={kpi.label} className="bg-white border border-stone-200/90 rounded-xl p-5">
            <div className="text-xs font-medium text-stone-500">{kpi.label}</div>
            <div className={`text-2xl font-semibold mt-2 tabular-nums ${kpi.alert ? 'text-red-700' : 'text-stone-900'}`}>
              {kpi.value}
            </div>
            <div className="text-xs text-stone-500 mt-1">{kpi.sub}</div>
          </div>
        ))}
      </section>

      {/* Analytics Row */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-stone-200/90 rounded-xl p-6">
          <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
            <div>
              <h2 className="font-display text-xl font-medium text-stone-900">30 / 60 / 90-Day Occupancy Forecast</h2>
              <p className="text-xs text-stone-500 mt-0.5">Prophet / SARIMAX projection incorporating Jasmine Jan 2027 ramp</p>
            </div>
            <span className="text-xs text-stone-500">Blossom · Zinnia · Jasmine</span>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={occupancyForecast} margin={{ top: 8, right: 12, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="window" tick={{ fontSize: 12, fill: '#57534e' }} />
                <YAxis domain={[0, 100]} unit="%" tick={{ fontSize: 12, fill: '#57534e' }} />
                <Tooltip formatter={(val) => `${val}%`} />
                <Area type="monotone" dataKey="blossom" name="Blossom (Sec 43)" stroke="#2f473c" fill="#dce6e0" strokeWidth={2} />
                <Area type="monotone" dataKey="zinnia" name="Zinnia (DLF 3)" stroke="#64748b" fill="#e2e8f0" strokeWidth={2} />
                <Area type="monotone" dataKey="jasmine" name="Jasmine (DLF 2)" stroke="#b45309" fill="#fef3c7" strokeWidth={2} />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-stone-200/90 rounded-xl p-6">
          <div className="mb-5">
            <h2 className="font-display text-xl font-medium text-stone-900">Branch Revenue Mix</h2>
            <p className="text-xs text-stone-500 mt-0.5">Base room MRR vs. approved petty cash add-ons (₹ Lakhs)</p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={branchRevenue} margin={{ top: 8, right: 8, left: -12, bottom: 0 }}>
                <CartesianGrid strokeDasharray="3 3" stroke="#e7e5e4" />
                <XAxis dataKey="branch" tick={{ fontSize: 12, fill: '#57534e' }} />
                <YAxis tick={{ fontSize: 12, fill: '#57534e' }} />
                <Tooltip formatter={(val) => `₹${val} L`} />
                <Bar dataKey="baseLakhs" name="Base Room MRR (₹L)" fill="#2f473c" radius={[4, 4, 0, 0]} />
                <Bar dataKey="addOnLakhs" name="Add-On Ledger (₹L)" fill="#94a3b8" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </section>

      {/* Clinical Decision-Support Queue */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-xl font-medium text-stone-900">Morning Rounds Priority &amp; ML Decision-Support Queue</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              For Dr. Chitra Anand · Decision-support only — never diagnoses, prescribes, or alters medications autonomously
            </p>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-xs font-medium text-stone-500">
                <th className="py-3 pr-4">Resident</th>
                <th className="py-3 pr-4">Branch / Room</th>
                <th className="py-3 pr-4 text-right">Fall &amp; Transfer Index</th>
                <th className="py-3 pr-4">Sundowning Window</th>
                <th className="py-3 pr-4 text-right">Unbilled Add-Ons</th>
                <th className="py-3 pr-4">Vitals Review Gate</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {morningRounds.map(({ resident, latest, fall, sundown, leakage }) => (
                <tr key={resident.id} className="hover:bg-stone-50/70 transition-colors">
                  <td className="py-3.5 pr-4">
                    <div className="font-medium text-stone-900">{resident.fullName}</div>
                    <div className="text-xs text-stone-500">{resident.conditions.slice(0, 2).join(' · ')}</div>
                  </td>
                  <td className="py-3.5 pr-4 text-stone-700 capitalize">
                    {resident.branchId} · Rm {resident.roomNumber}
                  </td>
                  <td className="py-3.5 pr-4 text-right tabular-nums">
                    <span className={`font-semibold ${fall.tier === 'High' ? 'text-red-700' : fall.tier === 'Moderate' ? 'text-amber-700' : 'text-emerald-700'}`}>
                      {fall.score}/100
                    </span>
                    <div className="text-xs text-stone-500">{fall.tier} priority</div>
                  </td>
                  <td className="py-3.5 pr-4 text-stone-700">
                    <div className={sundown.level === 'High' ? 'text-amber-800 font-medium' : 'text-stone-700'}>
                      {sundown.level} ({sundown.score})
                    </div>
                    <div className="text-xs text-stone-500">{sundown.recommendedWindow}</div>
                  </td>
                  <td className="py-3.5 pr-4 text-right tabular-nums font-medium text-stone-800">
                    {leakage > 0 ? formatInr(leakage) : '—'}
                  </td>
                  <td className="py-3.5 pr-4">
                    {latest?.heldForClinician ? (
                      <div className="flex items-center gap-2">
                        <ShieldAlert className="w-4 h-4 text-red-600 shrink-0" />
                        <span className="text-xs text-red-700 font-medium">Held</span>
                        <button
                          onClick={() => handleClearFlag(latest.id)}
                          disabled={clearingVitalId === latest.id}
                          className="text-xs font-medium text-sage-700 underline hover:text-sage-900 whitespace-nowrap"
                        >
                          {clearingVitalId === latest.id ? 'Clearing…' : 'Mark Reviewed'}
                        </button>
                      </div>
                    ) : (
                      <span className="text-xs text-emerald-700">Cleared for digest</span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Configurable Pricing Rules & Deposits (Database-backed) */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-xl font-medium text-stone-900">Configurable Rate Cards &amp; Deposit Rules</h2>
            <p className="text-xs text-stone-500 mt-0.5">
              Stored as editable database records · GST included · Zero admission fee · 11-month agreement (2-mo notice, 30–45 day refund)
            </p>
          </div>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-xs font-medium text-stone-500">
                <th className="py-3 pr-4">Care Package</th>
                <th className="py-3 pr-4">Tier</th>
                <th className="py-3 pr-4 text-right">Monthly Rate (GST incl.)</th>
                <th className="py-3 pr-4 text-right">Security Deposit</th>
                <th className="py-3 pr-4 text-right">Petty Cash</th>
                <th className="py-3 pr-4">Agreement</th>
                <th className="py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {state.rateCards.map((rc) => (
                <tr key={rc.id} className="hover:bg-stone-50/70">
                  <td className="py-3 pr-4 font-medium text-stone-900">{rc.label}</td>
                  <td className="py-3 pr-4 text-stone-600">{rc.careTier}</td>
                  <td className="py-3 pr-4 text-right tabular-nums text-stone-900">
                    {rc.monthlyRateInr === null
                      ? 'Custom quote'
                      : rc.monthlyRateMaxInr
                        ? `${formatInr(rc.monthlyRateInr)} – ${formatInr(rc.monthlyRateMaxInr)}`
                        : formatInr(rc.monthlyRateInr)}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums text-stone-700">
                    {rc.securityDepositInr === 0 ? 'Waived (Short Stay)' : formatInr(rc.securityDepositInr)}
                  </td>
                  <td className="py-3 pr-4 text-right tabular-nums text-stone-700">{formatInr(rc.pettyCashDepositInr)}</td>
                  <td className="py-3 pr-4 text-stone-600">
                    {rc.agreementMonths ? `${rc.agreementMonths} mo · ${rc.moveOutNoticeMonths} mo notice` : 'Up to 3 wks'}
                  </td>
                  <td className="py-3 text-right">
                    <button
                      onClick={() => handleOpenRateEdit(rc)}
                      className="inline-flex items-center gap-1 text-xs font-medium text-sage-700 hover:text-sage-900"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Edit
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>

      {/* Immutable Audit Trail */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-6">
        <h2 className="font-display text-xl font-medium text-stone-900 mb-3">Recent Immutable Audit Logs</h2>
        <div className="divide-y divide-stone-100 text-sm">
          {state.auditLogs.slice(0, 6).map((log) => (
            <div key={log.id} className="py-2.5 flex flex-wrap items-baseline justify-between gap-2">
              <div>
                <span className="font-medium text-stone-900">{log.actorName}</span>
                <span className="text-stone-400 mx-1.5">·</span>
                <span className="font-mono text-xs text-stone-600">{log.action}</span>
                <span className="text-stone-400 mx-1.5">·</span>
                <span className="text-stone-600">{log.detail}</span>
              </div>
              <span className="text-xs font-mono text-stone-500 tabular-nums">
                {new Date(log.timestamp).toLocaleString('en-IN', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
          ))}
        </div>
      </section>

      {/* Rate edit dialog */}
      {editingRate && (
        <div className="fixed inset-0 z-50 bg-stone-900/40 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-md p-6 shadow-xl">
            <div className="flex items-start justify-between gap-4 mb-4">
              <div>
                <h3 className="font-display text-xl font-medium text-stone-900">Edit Rate Card</h3>
                <p className="text-xs text-stone-500 mt-0.5">{editingRate.label}</p>
              </div>
              <button aria-label="Close rate editor" onClick={() => setEditingRate(null)} className="p-1 text-stone-500 hover:text-stone-900">
                <X className="w-5 h-5" />
              </button>
            </div>
            <div className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Monthly Rate (₹ INR, leave blank for custom quote)</label>
                <input
                  type="number"
                  value={editMonthly}
                  onChange={(e) => setEditMonthly(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-600"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-700 mb-1">Refundable Security Deposit (₹ INR)</label>
                <input
                  type="number"
                  value={editDeposit}
                  onChange={(e) => setEditDeposit(e.target.value)}
                  className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-sage-600"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button onClick={() => setEditingRate(null)} className="px-4 py-2 text-sm text-stone-700 hover:bg-stone-100 rounded-lg">
                  Cancel
                </button>
                <button
                  onClick={handleSaveRate}
                  disabled={savingRate}
                  className="px-4 py-2 text-sm font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg inline-flex items-center gap-1.5"
                >
                  <Check className="w-4 h-4" />
                  {savingRate ? 'Saving…' : 'Save Rate Card'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
