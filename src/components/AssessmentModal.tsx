import { useState } from 'react';
import { X, ArrowLeft, ArrowRight, Check } from 'lucide-react';
import type { AppStatePayload, BranchId, RateCard } from '../types';
import { calculateDepositSchedule, formatInr, recommendCarePackageFromAssessment } from '../lib/domainRules';
import { createLead } from '../lib/api';

interface Props {
  open: boolean;
  rateCards: RateCard[];
  onClose: () => void;
  onLeadCreated: (next: AppStatePayload) => void;
}

export function AssessmentModal({ open, rateCards, onClose, onLeadCreated }: Props) {
  const [step, setStep] = useState(1);
  const [careNeedCode, setCareNeedCode] = useState('dementia_intermediate');
  const [stayLength, setStayLength] = useState<'long' | 'short'>('long');
  const [occupancy, setOccupancy] = useState<'twin' | 'single' | 'double'>('single');
  const [branch, setBranch] = useState<BranchId>('jasmine');
  const [urgency, setUrgency] = useState<'Immediate Hospital Discharge' | 'Long-Term Dementia' | 'NRI Planning' | 'Short-Term Respite'>('NRI Planning');
  const [isNri, setIsNri] = useState(false);
  const [tourType, setTourType] = useState<'In-Person' | 'Live Video Tour'>('Live Video Tour');
  const [tourSlot, setTourSlot] = useState('Tomorrow, 7:30 PM IST');
  const [familyName, setFamilyName] = useState('');
  const [elderName, setElderName] = useState('');
  const [notes, setNotes] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [successName, setSuccessName] = useState<string | null>(null);

  if (!open) return null;

  const recommended = recommendCarePackageFromAssessment({
    careNeed: careNeedCode,
    occupancy,
    stayLength,
    rateCards,
  });
  const deposit = recommended ? calculateDepositSchedule(recommended) : null;

  const handleSubmit = async () => {
    if (!familyName.trim() || !elderName.trim()) {
      setError('Please enter both family contact name and elder name.');
      return;
    }
    setError(null);
    setSubmitting(true);
    try {
      const res = await createLead({
        familyName: familyName.trim(),
        elderName: elderName.trim(),
        careNeed: recommended?.label ?? 'Assisted Living',
        careNeedCode,
        occupancy,
        stayLength,
        preferredBranch: branch,
        urgency,
        isNri,
        tourType,
        tourSlot,
        notes,
        source: '7-Step Assessment',
      });
      onLeadCreated(res.state);
      setSuccessName(elderName.trim());
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to save assessment.');
    } finally {
      setSubmitting(false);
    }
  };

  const resetAndClose = () => {
    setStep(1);
    setSuccessName(null);
    setError(null);
    onClose();
  };

  return (
    <div className="fixed inset-0 z-50 bg-stone-900/45 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="bg-white border border-stone-200 rounded-2xl w-full max-w-xl p-6 md:p-8 shadow-xl max-h-[90vh] overflow-y-auto">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <p className="text-xs text-stone-500">
              Gracias Living · Step {step} of 7 · Transparent Rate Match
            </p>
            <h2 className="font-display text-2xl font-medium text-stone-900 mt-1">
              Care Assessment &amp; Tour Scheduler
            </h2>
          </div>
          <button aria-label="Close assessment" onClick={resetAndClose} className="p-1 text-stone-500 hover:text-stone-900">
            <X className="w-5 h-5" />
          </button>
        </div>

        {successName ? (
          <div className="py-8 text-center space-y-4">
            <div className="w-12 h-12 rounded-full bg-sage-100 text-sage-700 mx-auto flex items-center justify-center">
              <Check className="w-6 h-6" />
            </div>
            <h3 className="font-display text-2xl text-stone-900">Enquiry added for {successName}</h3>
            <p className="text-sm text-stone-600 max-w-md mx-auto">
              Matched to <strong>{recommended?.label}</strong>. The Smart Lead Triage workflow has logged your CRM card and queued a transparent rate dossier for WhatsApp.
            </p>
            <button onClick={resetAndClose} className="px-5 py-2.5 text-sm font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg">
              Return to CRM Board
            </button>
          </div>
        ) : (
          <div className="space-y-6">
            {/* Subtle progress rule */}
            <div className="h-1 bg-stone-200 rounded-full overflow-hidden">
              <div className="h-full bg-sage-700 transition-all duration-300" style={{ width: `${(step / 7) * 100}%` }} />
            </div>

            {step === 1 && (
              <div className="space-y-3">
                <p className="text-sm font-medium text-stone-800">1. Primary care need</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {[
                    ['assisted', 'Assisted Living'],
                    ['dementia_intermediate', 'Dementia Care (Intermediate)'],
                    ['dementia_extensive', 'Dementia / Alzheimer’s (Extensive)'],
                    ['stroke_rehab', 'Post-Stroke Rehab (daily physio)'],
                    ['palliative', 'Palliative / Hospice Care'],
                    ['parkinsons', 'Parkinson’s / Post-Op Recovery'],
                  ].map(([code, label]) => (
                    <button
                      key={code}
                      onClick={() => setCareNeedCode(code)}
                      className={`p-3.5 text-left text-sm rounded-xl border transition-colors ${
                        careNeedCode === code ? 'bg-sage-50 border-sage-700 text-sage-900 font-medium' : 'border-stone-200 hover:border-stone-400'
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 2 && (
              <div className="space-y-3">
                <p className="text-sm font-medium text-stone-800">2. Expected stay duration</p>
                <div className="grid grid-cols-2 gap-3">
                  <button
                    onClick={() => setStayLength('long')}
                    className={`p-4 text-left rounded-xl border ${stayLength === 'long' ? 'bg-sage-50 border-sage-700' : 'border-stone-200'}`}
                  >
                    <div className="font-medium text-sm text-stone-900">Long Stay (11-mo agreement)</div>
                    <div className="text-xs text-stone-600 mt-1">₹3,75,000 refundable deposit + ₹25,000 petty cash</div>
                  </button>
                  <button
                    onClick={() => {
                      setStayLength('short');
                      setUrgency('Short-Term Respite');
                    }}
                    className={`p-4 text-left rounded-xl border ${stayLength === 'short' ? 'bg-sage-50 border-sage-700' : 'border-stone-200'}`}
                  >
                    <div className="font-medium text-sm text-stone-900">Short Stay / Respite (≤ 3 weeks)</div>
                    <div className="text-xs text-stone-600 mt-1">Zero security deposit · ₹25,000 petty cash only</div>
                  </button>
                </div>
              </div>
            )}

            {step === 3 && (
              <div className="space-y-3">
                <p className="text-sm font-medium text-stone-800">3. Preferred room occupancy</p>
                <div className="grid grid-cols-3 gap-3">
                  {([
                    ['twin', 'Twin Sharing', '₹69,000/mo base'],
                    ['single', 'Single Suite', '₹95,500/mo base'],
                    ['double', 'Double (Couple)', '₹1,35,900/mo base'],
                  ] as const).map(([val, title, sub]) => (
                    <button
                      key={val}
                      onClick={() => setOccupancy(val)}
                      className={`p-3.5 text-left rounded-xl border ${occupancy === val ? 'bg-sage-50 border-sage-700' : 'border-stone-200'}`}
                    >
                      <div className="font-medium text-sm text-stone-900">{title}</div>
                      <div className="text-xs text-stone-500 mt-1 tabular-nums">{sub}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 4 && (
              <div className="space-y-3">
                <p className="text-sm font-medium text-stone-800">4. Preferred Gurugram residence</p>
                <div className="space-y-2.5">
                  {([
                    ['blossom', 'Blossom · 901P, Sector 43', 'Near Fortis, Paras & Max'],
                    ['zinnia', 'Zinnia · S-27/6, DLF Phase 3', 'Near Medanta, Narayana & Max'],
                    ['jasmine', 'Jasmine · DLF Phase 2 (Jan 2027)', 'New flagship with dedicated Hospice Wing'],
                  ] as const).map(([id, title, sub]) => (
                    <button
                      key={id}
                      onClick={() => setBranch(id)}
                      className={`w-full p-3.5 text-left rounded-xl border ${branch === id ? 'bg-sage-50 border-sage-700' : 'border-stone-200'}`}
                    >
                      <div className="font-medium text-sm text-stone-900">{title}</div>
                      <div className="text-xs text-stone-500 mt-0.5">{sub}</div>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {step === 5 && (
              <div className="space-y-4">
                <p className="text-sm font-medium text-stone-800">5. Timeline &amp; family location</p>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                  {([
                    'Immediate Hospital Discharge',
                    'Long-Term Dementia',
                    'NRI Planning',
                    'Short-Term Respite',
                  ] as const).map((u) => (
                    <button
                      key={u}
                      onClick={() => setUrgency(u)}
                      className={`p-3 text-left text-sm rounded-xl border ${urgency === u ? 'bg-sage-50 border-sage-700 font-medium' : 'border-stone-200'}`}
                    >
                      {u}
                    </button>
                  ))}
                </div>
                <label className="flex items-center gap-2 text-sm text-stone-700">
                  <input type="checkbox" checked={isNri} onChange={(e) => setIsNri(e.target.checked)} className="rounded border-stone-300" />
                  Primary family decision-maker is an NRI living abroad
                </label>
              </div>
            )}

            {step === 6 && (
              <div className="space-y-4">
                <p className="text-sm font-medium text-stone-800">6. Schedule tour or live NRI video walkthrough</p>
                <div className="flex gap-2">
                  {(['Live Video Tour', 'In-Person'] as const).map((t) => (
                    <button
                      key={t}
                      onClick={() => setTourType(t)}
                      className={`px-4 py-2 text-sm rounded-lg border ${tourType === t ? 'bg-sage-700 text-white border-sage-700' : 'border-stone-300 text-stone-700'}`}
                    >
                      {t}
                    </button>
                  ))}
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-600 mb-1">Preferred slot (IST)</label>
                  <select
                    value={tourSlot}
                    onChange={(e) => setTourSlot(e.target.value)}
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  >
                    <option>Today, 4:30 PM IST</option>
                    <option>Tomorrow, 11:00 AM IST</option>
                    <option>Tomorrow, 7:30 PM IST (NRI Evening)</option>
                    <option>Dec 29, 10:30 AM IST</option>
                  </select>
                </div>
              </div>
            )}

            {step === 7 && (
              <div className="space-y-4">
                <p className="text-sm font-medium text-stone-800">7. Confirm details &amp; transparent estimate</p>
                {recommended && deposit && (
                  <div className="p-4 rounded-xl bg-ivory border border-stone-200 text-sm space-y-1">
                    <div className="font-medium text-stone-900">{recommended.label}</div>
                    <div className="text-stone-700 tabular-nums">
                      Monthly: {recommended.monthlyRateInr === null
                        ? 'Custom quote'
                        : recommended.monthlyRateMaxInr
                          ? `${formatInr(recommended.monthlyRateInr)} – ${formatInr(recommended.monthlyRateMaxInr)}`
                          : formatInr(recommended.monthlyRateInr)} (GST included · ₹0 admission fee)
                    </div>
                    <div className="text-xs text-stone-600 tabular-nums">
                      Upfront refundable deposit: {formatInr(deposit.securityDepositInr)} security + {formatInr(deposit.pettyCashInr)} petty cash
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Family contact name</label>
                    <input
                      value={familyName}
                      onChange={(e) => setFamilyName(e.target.value)}
                      placeholder="e.g., Priya Malhotra"
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                    />
                  </div>
                  <div>
                    <label className="block text-xs font-medium text-stone-700 mb-1">Elder’s name &amp; age</label>
                    <input
                      value={elderName}
                      onChange={(e) => setElderName(e.target.value)}
                      placeholder="e.g., Mohan Malhotra (79)"
                      className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                    />
                  </div>
                </div>
                <div>
                  <label className="block text-xs font-medium text-stone-700 mb-1">Hospital / medical notes (optional)</label>
                  <textarea
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    rows={2}
                    placeholder="e.g., Discharging from Medanta on Friday; requires oxygen standby."
                    className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
                  />
                </div>
                {error && <p className="text-xs text-red-700">{error}</p>}
              </div>
            )}

            <div className="flex items-center justify-between pt-3 border-t border-stone-200">
              <button
                onClick={() => setStep((s) => Math.max(1, s - 1))}
                disabled={step === 1}
                className="inline-flex items-center gap-1.5 text-sm text-stone-600 disabled:opacity-40 hover:text-stone-900"
              >
                <ArrowLeft className="w-4 h-4" />
                Back
              </button>
              {step < 7 ? (
                <button
                  onClick={() => setStep((s) => Math.min(7, s + 1))}
                  className="px-4 py-2 text-sm font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg inline-flex items-center gap-1.5"
                >
                  Continue
                  <ArrowRight className="w-4 h-4" />
                </button>
              ) : (
                <button
                  onClick={handleSubmit}
                  disabled={submitting}
                  className="px-5 py-2.5 text-sm font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg"
                >
                  {submitting ? 'Submitting…' : 'Submit & Book Slot'}
                </button>
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
