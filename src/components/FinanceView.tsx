import { useState } from 'react';
import { Receipt, Check, AlertCircle, Upload } from 'lucide-react';
import type { AppStatePayload, BranchId, ExpenseItem } from '../types';
import { computePettyCashLedger, formatInr } from '../lib/domainRules';
import { createExpense, parseReceiptAi, updateExpenseStatus } from '../lib/api';

interface Props {
  state: AppStatePayload;
  branchFilter: BranchId | 'all';
  onStateChange: (next: AppStatePayload) => void;
}

export function FinanceView({ state, branchFilter, onStateChange }: Props) {
  const residents = branchFilter === 'all' ? state.residents : state.residents.filter((r) => r.branchId === branchFilter);
  const expenses = branchFilter === 'all' ? state.expenses : state.expenses.filter((e) => e.branchId === branchFilter);
  const refunds = branchFilter === 'all' ? state.refunds : state.refunds.filter((r) => r.branchId === branchFilter);

  const [selectedResidentId, setSelectedResidentId] = useState(residents[0]?.id ?? state.residents[0]?.id);
  const [receiptText, setReceiptText] = useState(
    'Apollo Pharmacy Sec 43 Gurugram\nGSTIN: 06AAACA5443N1Z5\nDate: 2026-12-27\nDonepezil 10mg strip x2 - Rs 1420\nGlucometer strips 50s - Rs 980\nGST (12%): Rs 257\nGrand Total: Rs 2400'
  );
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [parsedReceipt, setParsedReceipt] = useState<{
    vendor: string;
    date: string;
    category: string;
    description: string;
    gstAmountInr: number;
    totalAmountInr: number;
    lineItems: string[];
    anomalyFlag?: string | null;
  } | null>(null);
  const [savingReceipt, setSavingReceipt] = useState(false);

  const handleParseText = async () => {
    setOcrError(null);
    setOcrLoading(true);
    try {
      const res = await parseReceiptAi({ rawText: receiptText });
      setParsedReceipt(res);
    } catch (err) {
      setOcrError(err instanceof Error ? err.message : 'Receipt extraction failed');
    } finally {
      setOcrLoading(false);
    }
  };

  const handleImageUpload = async (file: File) => {
    setOcrError(null);
    setOcrLoading(true);
    try {
      const reader = new FileReader();
      reader.onload = async () => {
        try {
          const resultStr = String(reader.result || '');
          const base64 = resultStr.split(',')[1];
          const res = await parseReceiptAi({ imageBase64: base64, mimeType: file.type || 'image/jpeg' });
          setParsedReceipt(res);
        } catch (err) {
          setOcrError(err instanceof Error ? err.message : 'Image OCR failed');
        } finally {
          setOcrLoading(false);
        }
      };
      reader.readAsDataURL(file);
    } catch {
      setOcrLoading(false);
      setOcrError('Could not read uploaded image.');
    }
  };

  const handleCommitReceipt = async () => {
    if (!parsedReceipt) return;
    setSavingReceipt(true);
    const validCategories: ExpenseItem['category'][] = [
      'Medicines',
      'Diagnostics',
      'Physiotherapy',
      'Personal Caregiver',
      'Electricity',
      'Specialized Nursing',
      'Oxygen Support',
      'Hospital Visit Fee',
    ];
    const safeCat = validCategories.includes(parsedReceipt.category as ExpenseItem['category'])
      ? (parsedReceipt.category as ExpenseItem['category'])
      : 'Medicines';
    try {
      const next = await createExpense({
        residentId: selectedResidentId,
        vendor: parsedReceipt.vendor,
        category: safeCat,
        description: parsedReceipt.description,
        gstAmountInr: Number(parsedReceipt.gstAmountInr || 0),
        totalAmountInr: Number(parsedReceipt.totalAmountInr || 0),
        status: 'Approved',
        source: 'OCR',
        date: parsedReceipt.date,
        receiptSummary: parsedReceipt.lineItems.join(' · '),
      });
      onStateChange(next);
      setParsedReceipt(null);
    } finally {
      setSavingReceipt(false);
    }
  };

  const handleExpenseDecision = async (id: string, status: 'Approved' | 'Rejected') => {
    const next = await updateExpenseStatus(id, status);
    onStateChange(next);
  };

  return (
    <div className="space-y-8">
      <div>
        <h1 className="font-display text-3xl font-medium text-stone-900">Finance, Petty Cash &amp; Deposit Refunds</h1>
        <p className="text-sm text-stone-600 mt-1">
          ₹25,000 refundable petty cash accounts (auto-alerts below ₹5,000), Gemini Receipt OCR, separately billed add-on ledger, and 30–45 day deposit refund tracking.
        </p>
      </div>

      {/* Resident Petty Cash Balances */}
      <section className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-4 gap-4">
        {residents.slice(0, 4).map((res) => {
          const resExp = state.expenses.filter((e) => e.residentId === res.id);
          const ledger = computePettyCashLedger(res.pettyCashOpeningInr, resExp);
          return (
            <div key={res.id} className={`bg-white border rounded-xl p-5 ${ledger.isLowBalance ? 'border-red-300' : 'border-stone-200'}`}>
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="font-medium text-sm text-stone-900">{res.preferredName}</div>
                  <div className="text-xs text-stone-500 capitalize">{res.branchId} · Rm {res.roomNumber}</div>
                </div>
                {ledger.isLowBalance && <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />}
              </div>
              <div className={`text-2xl font-semibold tabular-nums mt-3 ${ledger.isLowBalance ? 'text-red-700' : 'text-stone-900'}`}>
                {formatInr(ledger.remainingBalanceInr)}
              </div>
              <div className="text-xs text-stone-500 mt-1 tabular-nums">
                Opening ₹25,000 · Spent {formatInr(ledger.approvedSpendInr)}
              </div>
              {ledger.isLowBalance && (
                <div className="text-xs font-medium text-red-700 mt-2">
                  Below ₹5,000 — Top-up link: {formatInr(ledger.recommendedTopUpInr)}
                </div>
              )}
            </div>
          );
        })}
      </section>

      {/* AI Receipt OCR Parser */}
      <section className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-medium text-stone-900">Receipt Photo / Text → Petty Cash Ledger (AI OCR)</h2>
            <p className="text-xs text-stone-500 mt-0.5">Extracts vendor, GST, date, and line items via server-side Gemini before Finance approval</p>
          </div>
          <label className="cursor-pointer px-3.5 py-2 text-xs font-medium border border-stone-300 rounded-lg hover:bg-stone-50 inline-flex items-center gap-1.5">
            <Upload className="w-3.5 h-3.5" />
            Upload Receipt Image
            <input
              type="file"
              accept="image/*"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) handleImageUpload(file);
              }}
            />
          </label>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4">
          <div className="lg:col-span-4">
            <label className="block text-xs font-medium text-stone-700 mb-1">Assign to Resident</label>
            <select
              value={selectedResidentId}
              onChange={(e) => setSelectedResidentId(e.target.value)}
              className="w-full px-3 py-2 text-sm border border-stone-300 rounded-lg"
            >
              {state.residents.map((r) => (
                <option key={r.id} value={r.id}>
                  {r.fullName} (Rm {r.roomNumber})
                </option>
              ))}
            </select>
            <p className="text-xs text-stone-500 mt-2">
              All variable expenses (medicines, diagnostics, extra physio, oxygen, hospital visit fee) map straight to the resident’s monthly GST-itemized statement.
            </p>
          </div>
          <div className="lg:col-span-8 space-y-3">
            <textarea
              value={receiptText}
              onChange={(e) => setReceiptText(e.target.value)}
              rows={5}
              className="w-full p-3 text-xs font-mono border border-stone-300 rounded-lg"
            />
            <button
              onClick={handleParseText}
              disabled={ocrLoading}
              className="px-4 py-2 text-sm font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg inline-flex items-center gap-2"
            >
              <Receipt className="w-4 h-4" />
              {ocrLoading ? 'Parsing receipt…' : 'Extract GST & Line Items'}
            </button>
          </div>
        </div>

        {ocrError && <p className="text-xs text-red-700">{ocrError}</p>}

        {parsedReceipt && (
          <div className="p-4 rounded-xl bg-ivory border border-stone-200 flex flex-wrap items-center justify-between gap-4">
            <div className="space-y-1 text-sm">
              <div className="font-semibold text-stone-900">
                {parsedReceipt.vendor} · {parsedReceipt.category}
              </div>
              <div className="text-xs text-stone-600">{parsedReceipt.description} · {parsedReceipt.date}</div>
              <div className="text-sm tabular-nums text-stone-800">
                Total: <strong>{formatInr(parsedReceipt.totalAmountInr)}</strong> (GST incl. {formatInr(parsedReceipt.gstAmountInr)})
              </div>
            </div>
            <div className="flex gap-2">
              <button onClick={() => setParsedReceipt(null)} className="px-3 py-2 text-xs text-stone-700 border border-stone-300 rounded-lg">
                Cancel
              </button>
              <button
                onClick={handleCommitReceipt}
                disabled={savingReceipt}
                className="px-4 py-2 text-xs font-medium text-white bg-stone-900 rounded-lg inline-flex items-center gap-1.5"
              >
                <Check className="w-3.5 h-3.5" />
                {savingReceipt ? 'Approving…' : 'Approve & Deduct from Petty Cash'}
              </button>
            </div>
          </div>
        )}
      </section>

      {/* Add-On Expense Ledger */}
      <section className="bg-white border border-stone-200 rounded-xl p-6">
        <h2 className="font-display text-xl font-medium text-stone-900 mb-4">Add-On Variable Ledger &amp; OCR Approvals</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-xs font-medium text-stone-500">
                <th className="py-3 pr-4">Date</th>
                <th className="py-3 pr-4">Resident</th>
                <th className="py-3 pr-4">Vendor / Description</th>
                <th className="py-3 pr-4">Category</th>
                <th className="py-3 pr-4 text-right">GST</th>
                <th className="py-3 pr-4 text-right">Total</th>
                <th className="py-3 pr-4">Status</th>
                <th className="py-3 text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {expenses.map((exp) => {
                const res = state.residents.find((r) => r.id === exp.residentId);
                return (
                  <tr key={exp.id} className="hover:bg-stone-50/70">
                    <td className="py-3 pr-4 font-mono text-xs text-stone-500 tabular-nums">{exp.date}</td>
                    <td className="py-3 pr-4 font-medium text-stone-900">{res?.preferredName ?? exp.residentId}</td>
                    <td className="py-3 pr-4">
                      <div className="text-stone-900">{exp.vendor}</div>
                      <div className="text-xs text-stone-500">{exp.description} · {exp.source}</div>
                    </td>
                    <td className="py-3 pr-4 text-stone-700">{exp.category}</td>
                    <td className="py-3 pr-4 text-right tabular-nums text-stone-600">{formatInr(exp.gstAmountInr)}</td>
                    <td className="py-3 pr-4 text-right tabular-nums font-semibold text-stone-900">{formatInr(exp.totalAmountInr)}</td>
                    <td className="py-3 pr-4 text-xs">
                      <span className={exp.status === 'Approved' ? 'text-emerald-700 font-medium' : exp.status === 'Rejected' ? 'text-red-700' : 'text-amber-700 font-medium'}>
                        {exp.status}
                      </span>
                    </td>
                    <td className="py-3 text-right">
                      {exp.status === 'Pending Review' && (
                        <div className="inline-flex gap-2">
                          <button onClick={() => handleExpenseDecision(exp.id, 'Approved')} className="text-xs font-medium text-sage-700 hover:underline">
                            Approve
                          </button>
                          <button onClick={() => handleExpenseDecision(exp.id, 'Rejected')} className="text-xs font-medium text-red-700 hover:underline">
                            Reject
                          </button>
                        </div>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </section>

      {/* 30–45 Day Security Deposit Refund Tracker */}
      <section className="bg-white border border-stone-200 rounded-xl p-6">
        <h2 className="font-display text-xl font-medium text-stone-900 mb-4">₹3,75,000 Security Deposit Refund Tracker (30–45 Day Window)</h2>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-stone-200 text-xs font-medium text-stone-500">
                <th className="py-3 pr-4">Former Resident</th>
                <th className="py-3 pr-4">Branch</th>
                <th className="py-3 pr-4 text-right">Security Deposit</th>
                <th className="py-3 pr-4 text-right">Petty Cash Rem.</th>
                <th className="py-3 pr-4 text-right">Deductions</th>
                <th className="py-3 pr-4 text-right">Net Refund</th>
                <th className="py-3 pr-4">Refund Window</th>
                <th className="py-3">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-stone-100">
              {refunds.map((ref) => (
                <tr key={ref.id}>
                  <td className="py-3 pr-4 font-medium text-stone-900">{ref.residentName}</td>
                  <td className="py-3 pr-4 capitalize text-stone-600">{ref.branchId}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{formatInr(ref.securityDepositInr)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums">{formatInr(ref.pettyCashBalanceInr)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums text-stone-600">{formatInr(ref.deductionsInr)}</td>
                  <td className="py-3 pr-4 text-right tabular-nums font-semibold text-stone-900">
                    {formatInr(ref.securityDepositInr + ref.pettyCashBalanceInr - ref.deductionsInr)}
                  </td>
                  <td className="py-3 pr-4 font-mono text-xs text-stone-600 tabular-nums">
                    {ref.refundDueStart} → {ref.refundDueEnd}
                  </td>
                  <td className="py-3 text-xs font-medium text-stone-800">{ref.status}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
