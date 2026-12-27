import { useCallback, useEffect, useState } from 'react';
import { Search, X } from 'lucide-react';
import { useApp } from '../contexts/AppContext';
import { hybridSearchApi } from '../lib/portalApi';
import type { SearchResultItem } from '../lib/portalTypes';

const EXAMPLE_QUERIES = [
  'residents who get agitated after 5 PM',
  'sugar spikes last week',
  '4-hour oxygen equipment SLA',
  'SpO2 drop room 203',
];

const DOC_TYPE_OPTIONS = [
  { id: 'all', label: 'All Records' },
  { id: 'life_story', label: 'Life Stories' },
  { id: 'shift_note', label: 'Shift Notes' },
  { id: 'medication', label: 'Medications' },
  { id: 'clinical_sop', label: 'SOPs' },
  { id: 'incident_log', label: 'Incidents' },
];

export function SmartSearchBar({
  branchFilter = 'all',
  compact = false,
  dark = false,
  tourId,
  modalOpenExternal,
  onCloseModalExternal,
}: {
  branchFilter?: string;
  compact?: boolean;
  dark?: boolean;
  tourId?: string;
  modalOpenExternal?: boolean;
  onCloseModalExternal?: () => void;
}) {
  const { token, lang } = useApp();
  const [query, setQuery] = useState('');
  const [docType, setDocType] = useState('all');
  const [results, setResults] = useState<SearchResultItem[]>([]);
  const [engine, setEngine] = useState<'elasticsearch_live' | 'local_hybrid_rrf' | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [open, setOpen] = useState(false);

  const isModal = modalOpenExternal !== undefined;
  const isVisible = isModal ? modalOpenExternal : open;

  const runSearch = useCallback(
    async (qText: string, typeFilter: string) => {
      if (!token) return;
      if (!qText.trim()) {
        setResults([]);
        setEngine(null);
        return;
      }
      setLoading(true);
      setError(null);
      try {
        const res = await hybridSearchApi(token, qText, typeFilter, branchFilter);
        setEngine(res.engine);
        setResults(res.results);
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Search failed');
      } finally {
        setLoading(false);
      }
    },
    [branchFilter, token]
  );

  useEffect(() => {
    if (!isModal) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && onCloseModalExternal) onCloseModalExternal();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isModal, onCloseModalExternal]);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setOpen(true);
    runSearch(query, docType);
  };

  const pickExample = (q: string) => {
    setQuery(q);
    setOpen(true);
    runSearch(q, docType);
  };

  const searchBody = (
    <div className="space-y-3">
      <form onSubmit={handleSubmit} className="flex items-center gap-2">
        <div className="relative flex-1">
          <Search
            className={`w-4 h-4 absolute left-3 top-1/2 -translate-y-1/2 ${
              dark && !isModal ? 'text-slate-400' : 'text-stone-400'
            }`}
            aria-hidden="true"
          />
          <input
            type="search"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            autoFocus={isModal}
            aria-label="Hybrid semantic and keyword search"
            placeholder={
              lang === 'hi'
                ? 'खोजें: शाम 5 बजे के बाद बेचैन रेजिडेंट, शुगर स्पाइक...'
                : 'Search memory: "agitated after 5 PM", "sugar spikes"...'
            }
            className={`w-full pl-9 pr-3 min-h-[46px] text-sm rounded-xl border outline-none transition-colors ${
              dark && !isModal
                ? 'bg-slate-800/90 border-slate-700 text-white placeholder:text-slate-400 focus:border-emerald-400'
                : 'bg-white border-stone-300 text-stone-900 placeholder:text-stone-400 focus:border-sage-700'
            }`}
          />
        </div>
        <button
          type="submit"
          className="px-4 min-h-[46px] rounded-xl bg-sage-700 hover:bg-sage-900 text-white text-sm font-medium shrink-0 cursor-pointer"
        >
          {lang === 'hi' ? 'खोजें' : 'Search'}
        </button>
      </form>

      <div className="flex flex-wrap items-center gap-1.5">
        {DOC_TYPE_OPTIONS.map((opt) => (
          <button
            key={opt.id}
            type="button"
            onClick={() => {
              setDocType(opt.id);
              if (query.trim()) runSearch(query, opt.id);
            }}
            className={`px-2.5 py-1 text-xs rounded-lg border cursor-pointer transition-colors ${
              docType === opt.id
                ? 'bg-sage-700 text-white border-sage-700'
                : dark && !isModal
                  ? 'bg-slate-800/70 text-slate-300 border-slate-700 hover:text-white'
                  : 'bg-stone-50 text-stone-700 border-stone-200 hover:bg-stone-100'
            }`}
          >
            {opt.label}
          </button>
        ))}
      </div>

      {!compact && (
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-xs">
          <span className={dark && !isModal ? 'text-slate-400' : 'text-stone-500'}>
            {lang === 'hi' ? 'उदाहरण:' : 'Try:'}
          </span>
          {EXAMPLE_QUERIES.map((ex) => (
            <button
              key={ex}
              type="button"
              onClick={() => pickExample(ex)}
              className={`underline underline-offset-2 cursor-pointer ${
                dark && !isModal ? 'text-emerald-300 hover:text-emerald-200' : 'text-sage-700 hover:text-sage-900'
              }`}
            >
              {ex}
            </button>
          ))}
        </div>
      )}

      {isVisible && (query.trim() || error) && (
        <div
          className={`rounded-xl border p-3.5 space-y-2.5 max-h-[340px] overflow-y-auto ${
            dark && !isModal
              ? 'bg-slate-900 border-slate-700 text-slate-100'
              : 'bg-white border-stone-200 text-stone-900'
          }`}
        >
          <div className="flex items-center justify-between text-xs pb-2 border-b border-stone-200/20">
            <span className={dark && !isModal ? 'text-slate-400' : 'text-stone-500'}>
              {loading
                ? 'Searching hybrid BM25 + dense vector index…'
                : `${results.length} ranked match${results.length === 1 ? '' : 'es'} · ${
                    engine === 'elasticsearch_live'
                      ? 'Elasticsearch VectorDB (live RRF)'
                      : 'Local Hybrid Vector + BM25 RRF'
                  }`}
            </span>
            {!isModal && (
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="text-stone-400 hover:text-stone-700 cursor-pointer"
                aria-label="Close search results"
              >
                <X className="w-4 h-4" />
              </button>
            )}
          </div>

          {error && <div className="text-xs text-red-600">{error}</div>}

          {!loading && !error && results.length === 0 && (
            <div className="text-xs text-stone-500 py-4 text-center">
              No matching records found for “{query}”.
            </div>
          )}

          {results.map((item) => (
            <div
              key={item.id}
              className={`rounded-lg p-3 border text-xs space-y-1 ${
                dark && !isModal
                  ? 'bg-slate-800/70 border-slate-700'
                  : 'bg-stone-50 border-stone-200/90'
              }`}
            >
              <div className="flex flex-wrap items-baseline justify-between gap-2">
                <div className="font-semibold text-sm">{item.title}</div>
                <div className="font-mono text-[11px] opacity-75">
                  RRF {item.rrfScore.toFixed(4)} · BM25 {item.bm25Score.toFixed(2)} · Vec {item.vectorScore.toFixed(2)}
                </div>
              </div>
              <div className="opacity-80">
                {item.docType.replace('_', ' ')} · {item.branchId}
                {item.roomNumber ? ` · Rm ${item.roomNumber}` : ''}
                {item.residentName ? ` · ${item.residentName}` : ''}
              </div>
              <p className="leading-relaxed opacity-90">{item.text}</p>
            </div>
          ))}
        </div>
      )}
    </div>
  );

  if (isModal) {
    if (!modalOpenExternal) return null;
    return (
      <div
        className="fixed inset-0 z-[90] flex items-start justify-center pt-[10vh] px-4 bg-stone-950/60"
        onClick={onCloseModalExternal}
        role="dialog"
        aria-modal="true"
        aria-label="Global hybrid memory search"
      >
        <div
          className="w-full max-w-2xl bg-white rounded-2xl shadow-2xl border border-stone-200 p-5 space-y-3"
          onClick={(e) => e.stopPropagation()}
        >
          <div className="flex items-center justify-between">
            <div>
              <h2 className="font-display text-lg font-medium text-stone-900">
                Gracias Memory Search · Vector + BM25 RRF
              </h2>
              <p className="text-xs text-stone-500">
                Press Esc to close · Search life stories, shift notes, medications, SOPs & incidents
              </p>
            </div>
            <button
              type="button"
              onClick={onCloseModalExternal}
              aria-label="Close search modal"
              className="p-2 rounded-lg text-stone-500 hover:bg-stone-100 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
          {searchBody}
        </div>
      </div>
    );
  }

  return (
    <div data-tour={tourId} className="w-full">
      {searchBody}
    </div>
  );
}
