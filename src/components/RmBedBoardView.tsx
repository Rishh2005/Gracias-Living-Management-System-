import { useEffect, useState } from 'react';
import { Clock, CheckSquare, Square, Plus, ArrowRight } from 'lucide-react';
import type { AppStatePayload, BedStatus, BranchId, LeadStage } from '../types';
import { computeEquipmentSlaRemainingMinutes } from '../lib/domainRules';
import { moveLeadStage, updateBedStatus, updateEquipment } from '../lib/api';

interface Props {
  state: AppStatePayload;
  branchFilter: BranchId | 'all';
  onStateChange: (next: AppStatePayload) => void;
  onOpenAssessment: () => void;
}

const STAGES: LeadStage[] = [
  'New Enquiry',
  'Tour Scheduled',
  'Assessment',
  'Deposit Confirmed',
  'Same-Day Admitted',
];

const BED_STATUS_STYLE: Record<BedStatus, string> = {
  Occupied: 'bg-sage-50 border-sage-200 text-sage-900',
  'Short-Stay': 'bg-sky-50 border-sky-200 text-sky-900',
  Reserved: 'bg-amber-50 border-amber-200 text-amber-900',
  Available: 'bg-white border-stone-300 text-stone-800',
  Turnover: 'bg-stone-100 border-stone-300 text-stone-700',
  Maintenance: 'bg-red-50 border-red-200 text-red-900',
};

export function RmBedBoardView({ state, branchFilter, onStateChange, onOpenAssessment }: Props) {
  const [nowMs, setNowMs] = useState(Date.now());
  const [selectedBedId, setSelectedBedId] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 30000);
    return () => clearInterval(id);
  }, []);

  const scopedLeads = branchFilter === 'all' ? state.leads : state.leads.filter((l) => l.preferredBranch === branchFilter);
  const scopedBeds = branchFilter === 'all' ? state.beds : state.beds.filter((b) => b.branchId === branchFilter);
  const scopedEquipment =
    branchFilter === 'all'
      ? state.equipmentRequests
      : state.equipmentRequests.filter((e) => e.branchId === branchFilter);

  const selectedBed = scopedBeds.find((b) => b.id === selectedBedId) ?? null;

  const handleAdvanceLead = async (leadId: string, currentStage: LeadStage) => {
    const idx = STAGES.indexOf(currentStage);
    if (idx < 0 || idx >= STAGES.length - 1) return;
    setBusyId(leadId);
    try {
      const next = await moveLeadStage(leadId, STAGES[idx + 1]);
      onStateChange(next);
    } finally {
      setBusyId(null);
    }
  };

  const handleBedStatus = async (bedId: string, status: BedStatus) => {
    setBusyId(bedId);
    try {
      const next = await updateBedStatus(bedId, status);
      onStateChange(next);
    } finally {
      setBusyId(null);
    }
  };

  const handleChecklistToggle = async (
    eqId: string,
    key: 'dischargeSummary' | 'idVerification' | 'eSignAgreement' | 'depositConfirmed' | 'lifeStoryCollected',
    currentVal: boolean
  ) => {
    const next = await updateEquipment(eqId, { checklistKey: key, checklistValue: !currentVal });
    onStateChange(next);
  };

  const handleEquipmentStatus = async (eqId: string, status: 'Ordered' | 'Dispatched' | 'Installed' | 'Breached') => {
    const next = await updateEquipment(eqId, { status });
    onStateChange(next);
  };

  return (
    <div className="space-y-8">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-medium text-stone-900">Admissions, Bed Board &amp; Discharge SLA</h1>
          <p className="text-sm text-stone-600 mt-1">
            Live room inventory across Gurugram homes, NRI video-tour pipeline, and same-day hospital discharge 4-hour equipment orchestration.
          </p>
        </div>
        <button
          onClick={onOpenAssessment}
          className="px-4 py-2.5 text-sm font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg inline-flex items-center gap-2 whitespace-nowrap shrink-0"
        >
          <Plus className="w-4 h-4" />
          7-Step Care Assessment
        </button>
      </div>

      {/* Same-Day Hospital Discharge Workspace */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-5">
          <div>
            <h2 className="font-display text-xl font-medium text-stone-900">Same-Day Hospital Discharge &amp; 4-Hour Equipment SLA</h2>
            <p className="text-xs text-stone-500 mt-0.5">Oxygen concentrators, motorized beds &amp; air mattresses arranged within 240 minutes</p>
          </div>
        </div>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          {scopedEquipment.map((eq) => {
            const sla = computeEquipmentSlaRemainingMinutes(eq.requestedAt, eq.slaMinutes, nowMs);
            const checklistLabels: Array<[keyof typeof eq.checklistCompleted, string]> = [
              ['dischargeSummary', 'Hospital discharge summary reviewed'],
              ['idVerification', 'Resident & guardian Aadhaar/Passport verified'],
              ['eSignAgreement', '11-month agreement e-signed (Digio/Leegality)'],
              ['depositConfirmed', '₹3,75,000 + ₹25,000 payment confirmed'],
              ['lifeStoryCollected', 'Life Story dementia preferences captured'],
            ];
            return (
              <div key={eq.id} className="border border-stone-200 rounded-xl p-5 bg-stone-50/40 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <h3 className="font-medium text-stone-900">{eq.residentOrLeadName}</h3>
                    <p className="text-xs text-stone-500 capitalize mt-0.5">
                      {eq.branchId} · Rm {eq.roomNumber} · {eq.vendor}
                    </p>
                  </div>
                  <div className={`text-right text-xs font-mono font-medium tabular-nums ${eq.status === 'Installed' ? 'text-emerald-700' : sla.breached ? 'text-red-700' : 'text-amber-700'}`}>
                    <span className="inline-flex items-center gap-1">
                      <Clock className="w-3.5 h-3.5" />
                      {eq.status === 'Installed' ? 'Completed' : sla.label}
                    </span>
                    <div className="text-stone-500 font-sans mt-0.5">{eq.status}</div>
                  </div>
                </div>

                <div className="text-xs text-stone-700">
                  Equipment: <span className="font-medium">{eq.items.join(' · ')}</span>
                </div>

                <div className="space-y-1.5 pt-1">
                  {checklistLabels.map(([key, label]) => {
                    const checked = eq.checklistCompleted[key];
                    return (
                      <button
                        key={key}
                        onClick={() => handleChecklistToggle(eq.id, key, checked)}
                        className="w-full flex items-center gap-2 text-left text-xs py-1 text-stone-700 hover:text-stone-900"
                      >
                        {checked ? <CheckSquare className="w-4 h-4 text-sage-700 shrink-0" /> : <Square className="w-4 h-4 text-stone-400 shrink-0" />}
                        <span className={checked ? 'line-through text-stone-500' : ''}>{label}</span>
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap gap-2 pt-2 border-t border-stone-200/80">
                  {(['Ordered', 'Dispatched', 'Installed'] as const).map((st) => (
                    <button
                      key={st}
                      onClick={() => handleEquipmentStatus(eq.id, st)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                        eq.status === st ? 'bg-sage-700 text-white border-sage-700' : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-50'
                      }`}
                    >
                      Mark {st}
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Live Bed Board Matrix */}
      <section className="bg-white border border-stone-200/90 rounded-xl p-6">
        <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
          <div>
            <h2 className="font-display text-xl font-medium text-stone-900">Live Floor / Room / Bed Matrix</h2>
            <p className="text-xs text-stone-500 mt-0.5">Select any suite to inspect details or update live availability status</p>
          </div>
          <div className="text-xs text-stone-500">
            Occupied · Short-Stay · Reserved · Available · Turnover · Maintenance
          </div>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-3">
          {scopedBeds.map((bed) => {
            const resident = bed.residentId ? state.residents.find((r) => r.id === bed.residentId) : undefined;
            const active = selectedBedId === bed.id;
            return (
              <button
                key={bed.id}
                onClick={() => setSelectedBedId(active ? null : bed.id)}
                className={`text-left p-3.5 rounded-xl border transition-all ${BED_STATUS_STYLE[bed.status]} ${
                  active ? 'ring-2 ring-sage-700' : 'hover:border-stone-400'
                }`}
              >
                <div className="flex items-baseline justify-between gap-1">
                  <span className="font-mono text-sm font-semibold tabular-nums">Rm {bed.bedLabel}</span>
                  <span className="text-[11px] capitalize opacity-75">{bed.branchId}</span>
                </div>
                <div className="text-xs font-medium mt-1.5">{bed.status}</div>
                <div className="text-[11px] opacity-80 truncate mt-0.5">
                  {resident ? resident.preferredName : bed.roomType}
                </div>
              </button>
            );
          })}
        </div>

        {selectedBed && (
          <div className="mt-5 p-4 rounded-xl bg-stone-50 border border-stone-200 flex flex-wrap items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-stone-900 capitalize">
                {selectedBed.branchId} · Floor {selectedBed.floor} · Room {selectedBed.bedLabel}
              </div>
              <div className="text-xs text-stone-600 mt-0.5">
                {selectedBed.roomType} · Current status: {selectedBed.status}
              </div>
            </div>
            <div className="flex flex-wrap gap-1.5">
              {(['Available', 'Reserved', 'Turnover', 'Maintenance', 'Occupied', 'Short-Stay'] as BedStatus[]).map((st) => (
                <button
                  key={st}
                  disabled={busyId === selectedBed.id}
                  onClick={() => handleBedStatus(selectedBed.id, st)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                    selectedBed.status === st
                      ? 'bg-sage-700 text-white border-sage-700'
                      : 'bg-white text-stone-700 border-stone-300 hover:bg-stone-100'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
        )}
      </section>

      {/* CRM Lead Pipeline Kanban */}
      <section className="space-y-4">
        <h2 className="font-display text-xl font-medium text-stone-900">Lead-to-Admission CRM Pipeline</h2>
        <div className="grid grid-cols-1 md:grid-cols-3 xl:grid-cols-5 gap-4">
          {STAGES.map((stage) => {
            const items = scopedLeads.filter((l) => l.stage === stage);
            const canAdvance = STAGES.indexOf(stage) < STAGES.length - 1;
            return (
              <div key={stage} className="bg-stone-100/70 border border-stone-200/80 rounded-xl p-3 flex flex-col min-h-[240px]">
                <div className="flex items-baseline justify-between px-1 mb-3">
                  <span className="text-xs font-semibold text-stone-800">{stage}</span>
                  <span className="text-xs font-mono text-stone-500 tabular-nums">{items.length}</span>
                </div>
                <div className="space-y-2.5 flex-1">
                  {items.length === 0 ? (
                    <div className="text-xs text-stone-400 px-1 py-4">No families in stage</div>
                  ) : (
                    items.map((lead) => (
                      <div key={lead.id} className="bg-white border border-stone-200 rounded-lg p-3 space-y-1.5">
                        <div className="font-medium text-sm text-stone-900">{lead.elderName}</div>
                        <div className="text-xs text-stone-600">
                          {lead.familyName} · <span className="capitalize">{lead.preferredBranch}</span>
                        </div>
                        <div className="text-[11px] text-stone-500">
                          {lead.urgency} · {lead.source}
                        </div>
                        {lead.tourSlot && (
                          <div className="text-[11px] text-sage-700 font-medium">
                            {lead.tourType}: {lead.tourSlot}
                          </div>
                        )}
                        {canAdvance && (
                          <button
                            disabled={busyId === lead.id}
                            onClick={() => handleAdvanceLead(lead.id, stage)}
                            className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-sage-700 hover:text-sage-900 pt-1"
                          >
                            {busyId === lead.id ? 'Updating…' : `Move to ${STAGES[STAGES.indexOf(stage) + 1]}`}
                            <ArrowRight className="w-3 h-3" />
                          </button>
                        )}
                      </div>
                    ))
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
