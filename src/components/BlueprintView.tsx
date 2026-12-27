import { useState } from 'react';
import { Copy, Check, Download } from 'lucide-react';
import {
  API_SPEC_JSON,
  ARCHITECTURE_MERMAID,
  AUTOMATION_WORKFLOWS,
  BUILD_PLAN_14_WEEKS,
  ML_PIPELINE_SPECS,
  MONOREPO_TREE,
  POSTGRES_SCHEMA_SQL,
  VOICE_AGENT_PROMPTS,
} from '../data/blueprintData';

type BlueprintTab = 'arch' | 'sql' | 'api' | 'voice' | 'workflows' | 'ml' | 'monorepo' | 'plan';

const TABS: Array<{ id: BlueprintTab; label: string }> = [
  { id: 'arch', label: '1. Architecture' },
  { id: 'sql', label: '2. PostgreSQL DDL' },
  { id: 'api', label: '3. API Spec' },
  { id: 'voice', label: '4. Voice Prompts' },
  { id: 'workflows', label: '5. Automations' },
  { id: 'ml', label: '6. ML Pipeline' },
  { id: 'monorepo', label: '7. Monorepo' },
  { id: 'plan', label: '8. 14-Week Plan' },
];

export function BlueprintView() {
  const [tab, setTab] = useState<BlueprintTab>('arch');
  const [copiedKey, setCopiedKey] = useState<string | null>(null);

  const handleCopy = async (key: string, text: string) => {
    await navigator.clipboard.writeText(text);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const handleDownloadSql = () => {
    const blob = new Blob([POSTGRES_SCHEMA_SQL], { type: 'text/sql;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = 'gracias_living_os_schema.sql';
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div className="max-w-2xl">
          <h1 className="font-display text-3xl font-medium text-stone-900">Engineering Blueprint &amp; Specifications</h1>
          <p className="text-sm text-stone-600 mt-1">
            Implementation-ready technical architecture for Mumbai data residency (ap-south-1), DPDP Act 2023/2025 compliance, Voice AI, ML decision support &amp; 14-week rollout.
          </p>
        </div>
        <button
          onClick={handleDownloadSql}
          className="px-4 py-2 text-xs font-medium text-white bg-sage-700 hover:bg-sage-900 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
        >
          <Download className="w-3.5 h-3.5" />
          Download SQL DDL
        </button>
      </div>

      {/* Horizontal section switcher */}
      <div className="flex flex-wrap gap-1.5 p-1 bg-stone-100 rounded-xl border border-stone-200">
        {TABS.map((t) => (
          <button
            key={t.id}
            onClick={() => setTab(t.id)}
            className={`px-3 py-2 text-xs font-medium rounded-lg transition-colors whitespace-nowrap shrink-0 ${
              tab === t.id ? 'bg-white text-stone-900 shadow-xs' : 'text-stone-600 hover:text-stone-900'
            }`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {/* Tab 1: Architecture Diagram */}
      {tab === 'arch' && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-6">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-medium text-stone-900">High-Level System Architecture (ap-south-1 Mumbai)</h2>
            <button
              onClick={() => handleCopy('arch', ARCHITECTURE_MERMAID)}
              className="px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-md inline-flex items-center gap-1.5 hover:bg-stone-50"
            >
              {copiedKey === 'arch' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'arch' ? 'Copied Mermaid' : 'Copy Mermaid'}
            </button>
          </div>

          {/* Crisp layered architecture SVG */}
          <div className="rounded-xl bg-ivory border border-stone-200 p-5 overflow-x-auto">
            <svg viewBox="0 0 920 380" className="w-full min-w-[700px] h-auto" role="img" aria-label="Gracias Living OS Layered System Architecture">
              {/* Layer 1: Clients */}
              <rect x="20" y="20" width="880" height="72" rx="10" fill="#ffffff" stroke="#d6d3d1" />
              <text x="36" y="42" fontSize="11" fontWeight="600" fill="#57534e">CLIENT LAYER (NEXT.JS APP ROUTER + TAILWIND + PWA)</text>
              {[
                ['7-Step Widget', 36],
                ['Family / NRI Portal', 208],
                ['Nurse Tablet (En/Hi)', 380],
                ['Ops / Finance Console', 552],
                ['Doctor Magic Link', 724],
              ].map(([label, x]) => (
                <g key={label as string}>
                  <rect x={x as number} y="52" width="156" height="28" rx="6" fill="#f3f6f4" stroke="#9eb5a8" />
                  <text x={(x as number) + 78} y="70" fontSize="11" fontWeight="500" fill="#1c2c25" textAnchor="middle">{label as string}</text>
                </g>
              ))}

              {/* Arrows down */}
              <line x1="460" y1="92" x2="460" y2="118" stroke="#78716c" strokeWidth="1.5" />

              {/* Layer 2: Edge & Core */}
              <rect x="20" y="118" width="560" height="84" rx="10" fill="#ffffff" stroke="#d6d3d1" />
              <text x="36" y="140" fontSize="11" fontWeight="600" fill="#57534e">CORE PLATFORM (MODULAR MONOLITH · TLS 1.3 · BRANCH-SCOPED RLS)</text>
              {[
                ['REST API + RBAC', 36],
                ['SSE Live Alerts', 214],
                ['BullMQ / Celery Queue', 392],
              ].map(([label, x]) => (
                <g key={label as string}>
                  <rect x={x as number} y="152" width="166" height="36" rx="6" fill="#2f473c" />
                  <text x={(x as number) + 83} y="174" fontSize="11" fontWeight="500" fill="#ffffff" textAnchor="middle">{label as string}</text>
                </g>
              ))}

              {/* Integrations Box */}
              <rect x="600" y="118" width="300" height="84" rx="10" fill="#ffffff" stroke="#d6d3d1" />
              <text x="616" y="140" fontSize="11" fontWeight="600" fill="#57534e">EXTERNAL INTEGRATIONS</text>
              <text x="616" y="162" fontSize="11" fill="#292524">WhatsApp Business (Gupshup / Interakt)</text>
              <text x="616" y="179" fontSize="11" fill="#292524">Razorpay UPI · Digio E-Sign · Twilio/Exotel</text>

              {/* Connecting line */}
              <line x1="580" y1="160" x2="600" y2="160" stroke="#78716c" strokeWidth="1.5" />
              <line x1="300" y1="202" x2="300" y2="226" stroke="#78716c" strokeWidth="1.5" />
              <line x1="650" y1="202" x2="650" y2="226" stroke="#78716c" strokeWidth="1.5" />

              {/* Layer 3: AI & ML */}
              <rect x="20" y="226" width="880" height="68" rx="10" fill="#ffffff" stroke="#d6d3d1" />
              <text x="36" y="246" fontSize="11" fontWeight="600" fill="#57534e">AI, VOICE &amp; ML SERVICES (DECISION-SUPPORT ONLY · HUMAN REVIEW GATES)</text>
              {[
                ['Voice AI (<800ms · LiveKit + Sarvam + Gemini)', 36, 286],
                ['Automation Engine (n8n / Temporal Sagas)', 338, 260],
                ['Python ML (Anomaly · Sundowning · Fall Index)', 614, 270],
              ].map(([label, x, w]) => (
                <g key={label as string}>
                  <rect x={x as number} y="254" width={w as number} height="28" rx="6" fill="#fef3c7" stroke="#d97706" />
                  <text x={(x as number) + (w as number) / 2} y="272" fontSize="10.5" fontWeight="500" fill="#78350f" textAnchor="middle">{label as string}</text>
                </g>
              ))}

              {/* Layer 4: Data Residency */}
              <line x1="460" y1="294" x2="460" y2="312" stroke="#78716c" strokeWidth="1.5" />
              <rect x="20" y="312" width="880" height="52" rx="10" fill="#1c2c25" />
              <text x="460" y="335" fontSize="11" fontWeight="600" fill="#e4ebe6" textAnchor="middle">
                INDIAN DATA RESIDENCY · AWS ap-south-1 (MUMBAI) · DPDP ACT 2023 &amp; RULES 2025 READY
              </text>
              <text x="460" y="352" fontSize="11" fill="#cbd5e1" textAnchor="middle">
                PostgreSQL 16 (26 Tables + RLS + Immutable Audit Triggers)  ·  Encrypted S3 (AES-256 KMS Pre-signed URLs)  ·  Redis Streams
              </text>
            </svg>
          </div>

          <pre className="p-4 rounded-xl bg-stone-900 text-stone-100 text-xs font-mono overflow-x-auto leading-relaxed">
            {ARCHITECTURE_MERMAID}
          </pre>
        </div>
      )}

      {/* Tab 2: PostgreSQL Schema */}
      {tab === 'sql' && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-xl font-medium text-stone-900">Complete PostgreSQL 16 Schema (26 Tables + RLS + Audit Triggers)</h2>
              <p className="text-xs text-stone-500 mt-0.5">Configurable rate_cards table, multi-branch Row-Level Security, and append-only audit_logs</p>
            </div>
            <button
              onClick={() => handleCopy('sql', POSTGRES_SCHEMA_SQL)}
              className="px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-md inline-flex items-center gap-1.5 hover:bg-stone-50"
            >
              {copiedKey === 'sql' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'sql' ? 'Copied SQL' : 'Copy SQL DDL'}
            </button>
          </div>
          <pre className="p-4 rounded-xl bg-stone-900 text-stone-100 text-xs font-mono overflow-x-auto max-h-[600px] leading-relaxed">
            {POSTGRES_SCHEMA_SQL}
          </pre>
        </div>
      )}

      {/* Tab 3: API Spec */}
      {tab === 'api' && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-5">
          <div>
            <h2 className="font-display text-xl font-medium text-stone-900">REST API &amp; Webhook Specification</h2>
            <p className="text-xs text-stone-500 mt-1 font-mono">
              Base: {API_SPEC_JSON.baseUrl} · Auth: {API_SPEC_JSON.auth}
            </p>
          </div>
          <div className="space-y-4">
            {API_SPEC_JSON.endpoints.map((ep) => (
              <div key={`${ep.method}-${ep.path}`} className="border border-stone-200 rounded-xl p-4 space-y-2">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="font-mono text-sm font-semibold text-stone-900">
                    <span className="text-sage-700 mr-2">{ep.method}</span>
                    {ep.path}
                  </div>
                  <span className="text-xs text-stone-500">{ep.rbac}</span>
                </div>
                <pre className="p-3 rounded-lg bg-stone-50 border border-stone-200 text-xs font-mono overflow-x-auto text-stone-800">
                  {JSON.stringify(ep, null, 2)}
                </pre>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Tab 4: Voice Prompts */}
      {tab === 'voice' && (
        <div className="space-y-5">
          {[
            ['Inbound 24/7 Family Enquiry Agent System Prompt', VOICE_AGENT_PROMPTS.inboundSystemPrompt, 'vp1'],
            ['Nurse / Caregiver Hindi-Hinglish Logging Co-Pilot Prompt', VOICE_AGENT_PROMPTS.caregiverSystemPrompt, 'vp2'],
            ['Function / Tool-Calling JSON Schemas', VOICE_AGENT_PROMPTS.toolSchemasJson, 'vp3'],
          ].map(([title, content, key]) => (
            <div key={key} className="bg-white border border-stone-200 rounded-xl p-6 space-y-3">
              <div className="flex items-center justify-between gap-3">
                <h2 className="font-display text-lg font-medium text-stone-900">{title}</h2>
                <button
                  onClick={() => handleCopy(key, content)}
                  className="px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-md inline-flex items-center gap-1.5"
                >
                  {copiedKey === key ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
                  {copiedKey === key ? 'Copied' : 'Copy'}
                </button>
              </div>
              <pre className="p-4 rounded-xl bg-stone-900 text-stone-100 text-xs font-mono overflow-x-auto whitespace-pre-wrap leading-relaxed">
                {content}
              </pre>
            </div>
          ))}
        </div>
      )}

      {/* Tab 5: Automations */}
      {tab === 'workflows' && (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
          {AUTOMATION_WORKFLOWS.map((wf) => (
            <div key={wf.name} className="bg-white border border-stone-200 rounded-xl p-5 space-y-3">
              <h2 className="font-display text-lg font-medium text-stone-900">{wf.name}</h2>
              <p className="text-xs font-mono text-sage-700">Trigger: {wf.trigger}</p>
              <ol className="list-decimal list-inside text-sm text-stone-700 space-y-1">
                {wf.steps.map((s) => (
                  <li key={s}>{s}</li>
                ))}
              </ol>
              <div className="pt-2 border-t border-stone-100 text-xs text-stone-600 space-y-1">
                <div><strong>Retries:</strong> {wf.retries}</div>
                <div><strong>DLQ:</strong> {wf.dlq}</div>
                <div><strong>Human Gate:</strong> {wf.gate}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 6: ML Pipeline */}
      {tab === 'ml' && (
        <div className="space-y-4">
          {ML_PIPELINE_SPECS.map((m) => (
            <div key={m.model} className="bg-white border border-stone-200 rounded-xl p-5 grid grid-cols-1 md:grid-cols-12 gap-4">
              <div className="md:col-span-4">
                <h2 className="font-display text-lg font-medium text-stone-900">{m.model}</h2>
                <p className="text-xs font-mono text-sage-700 mt-1">{m.algorithm}</p>
              </div>
              <div className="md:col-span-8 text-xs text-stone-700 space-y-1.5">
                <div><strong>Features:</strong> {m.features}</div>
                <div><strong>Evaluation Metrics:</strong> {m.metrics}</div>
                <div><strong>Drift Monitoring:</strong> {m.drift}</div>
                <div className="text-stone-900 font-medium">Safety Cutoff: {m.safety}</div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Tab 7: Monorepo */}
      {tab === 'monorepo' && (
        <div className="bg-white border border-stone-200 rounded-xl p-6 space-y-4">
          <div className="flex items-center justify-between gap-3">
            <h2 className="font-display text-xl font-medium text-stone-900">Recommended Monorepo Structure</h2>
            <button
              onClick={() => handleCopy('mono', MONOREPO_TREE)}
              className="px-3 py-1.5 text-xs font-medium border border-stone-300 rounded-md inline-flex items-center gap-1.5"
            >
              {copiedKey === 'mono' ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copiedKey === 'mono' ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-5 rounded-xl bg-stone-900 text-stone-100 text-xs font-mono overflow-x-auto leading-relaxed">
            {MONOREPO_TREE}
          </pre>
        </div>
      )}

      {/* Tab 8: 14-Week Plan */}
      {tab === 'plan' && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {BUILD_PLAN_14_WEEKS.map((p) => (
            <div key={p.phase} className="bg-white border border-stone-200 rounded-xl p-6 space-y-4 flex flex-col">
              <div>
                <p className="text-xs font-mono font-medium text-sage-700">{p.phase}</p>
                <h2 className="font-display text-xl font-medium text-stone-900 mt-1">{p.title}</h2>
                <p className="text-xs text-stone-600 mt-2 leading-relaxed">{p.focus}</p>
              </div>
              <ul className="space-y-2 text-sm text-stone-800 border-t border-stone-100 pt-4">
                {p.deliverables.map((d) => (
                  <li key={d} className="flex items-start gap-2">
                    <Check className="w-4 h-4 text-sage-700 shrink-0 mt-0.5" />
                    <span>{d}</span>
                  </li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
