import { useEffect, useState } from 'react';
import { Printer, ArrowLeft } from 'lucide-react';
import type { MarItem, Resident, VitalsReading } from '../types';

interface Props {
  token: string;
  onExit: () => void;
}

export function DoctorShareView({ token, onExit }: Props) {
  const [data, setData] = useState<{
    expiresAt: string;
    resident: Resident;
    vitals: VitalsReading[];
    marItems: MarItem[];
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    fetch(`/api/doctor-links/${encodeURIComponent(token)}`)
      .then(async (res) => {
        if (!res.ok) throw new Error('This read-only clinical link has expired or is invalid.');
        return res.json();
      })
      .then(setData)
      .catch((err) => setError(err instanceof Error ? err.message : 'Unable to load clinical summary'));
  }, [token]);

  return (
    <div className="min-h-screen bg-ivory py-10 px-4">
      <div className="max-w-4xl mx-auto space-y-6">
        <div className="flex items-center justify-between gap-4 print:hidden">
          <button onClick={onExit} className="inline-flex items-center gap-1.5 text-sm text-stone-700 hover:text-stone-900">
            <ArrowLeft className="w-4 h-4" />
            Return to Gracias Living OS
          </button>
          <button
            onClick={() => window.print()}
            className="px-4 py-2 text-xs font-medium bg-sage-700 text-white rounded-lg inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            Download / Print Clinical Summary PDF
          </button>
        </div>

        {error ? (
          <div className="bg-white border border-red-200 rounded-xl p-8 text-center text-red-800">{error}</div>
        ) : !data ? (
          <div className="bg-white border border-stone-200 rounded-xl p-8 text-center text-stone-500">Loading expiring clinical summary…</div>
        ) : (
          <div className="bg-white border border-stone-200 rounded-2xl p-8 space-y-6">
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-stone-200 pb-5">
              <div>
                <p className="text-xs text-stone-500">Gracias Living · Read-Only External Treating Doctor View</p>
                <h1 className="font-display text-3xl font-medium text-stone-900 mt-1">{data.resident.fullName}</h1>
                <p className="text-sm text-stone-600 mt-1">
                  Age {data.resident.age} · Branch: <span className="capitalize">{data.resident.branchId}</span> · Room {data.resident.roomNumber} · {data.resident.conditions.join(', ')}
                </p>
              </div>
              <div className="text-right text-xs text-stone-500">
                <div>Attending: {data.resident.treatingDoctor.name}</div>
                <div>{data.resident.treatingDoctor.hospital}</div>
                <div className="font-mono mt-1">Expires: {new Date(data.expiresAt).toLocaleString('en-IN')}</div>
              </div>
            </div>

            <section className="space-y-3">
              <h2 className="font-display text-xl font-medium text-stone-900">Active Prescriptions (MAR)</h2>
              <table className="w-full text-left border-collapse text-sm">
                <thead>
                  <tr className="border-b border-stone-200 text-xs text-stone-500">
                    <th className="py-2 pr-4">Medication</th>
                    <th className="py-2 pr-4">Dosage</th>
                    <th className="py-2 pr-4">Time</th>
                    <th className="py-2">Today Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-stone-100">
                  {data.marItems.map((m) => (
                    <tr key={m.id}>
                      <td className="py-2.5 pr-4 font-medium text-stone-900">{m.medicationName}</td>
                      <td className="py-2.5 pr-4 text-stone-700">{m.dosage} · {m.route}</td>
                      <td className="py-2.5 pr-4 font-mono text-xs">{m.scheduleTime}</td>
                      <td className="py-2.5 text-xs">{m.givenToday ? `Given (${m.givenAt})` : 'Scheduled'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </section>

            <section className="space-y-3">
              <h2 className="font-display text-xl font-medium text-stone-900">Recent 14-Point Vitals Trend Log</h2>
              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-xs font-mono tabular-nums">
                  <thead>
                    <tr className="border-b border-stone-200 text-stone-500 font-sans">
                      <th className="py-2 pr-3">Date</th>
                      <th className="py-2 pr-3">BP (mmHg)</th>
                      <th className="py-2 pr-3">SpO₂</th>
                      <th className="py-2 pr-3">Pulse</th>
                      <th className="py-2 pr-3">Temp</th>
                      <th className="py-2 pr-3">Sugar</th>
                      <th className="py-2">Weight</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-stone-100">
                    {data.vitals.map((v) => (
                      <tr key={v.id}>
                        <td className="py-2 pr-3">{new Date(v.recordedAt).toLocaleDateString('en-IN', { day: '2-digit', month: 'short' })}</td>
                        <td className="py-2 pr-3">{v.systolic}/{v.diastolic}</td>
                        <td className="py-2 pr-3">{v.spo2}%</td>
                        <td className="py-2 pr-3">{v.pulse}</td>
                        <td className="py-2 pr-3">{v.tempF}°F</td>
                        <td className="py-2 pr-3">{v.bloodSugarMgDl}</td>
                        <td className="py-2">{v.weightKg} kg</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </section>
          </div>
        )}
      </div>
    </div>
  );
}
