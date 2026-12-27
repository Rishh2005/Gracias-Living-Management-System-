import type { AppStatePayload } from '../src/types.ts';
import type { SearchDocument, SearchResultItem } from '../src/lib/portalTypes.ts';
import { hybridRrfSearch } from '../src/lib/securityRules.ts';

export function buildSearchCorpus(state: AppStatePayload): SearchDocument[] {
  const docs: SearchDocument[] = [];

  for (const res of state.residents) {
    docs.push({
      id: `ls-${res.id}`,
      docType: 'life_story',
      title: `${res.preferredName} — Life Story & Dementia Preferences`,
      residentName: res.fullName,
      branchId: res.branchId,
      roomNumber: res.roomNumber,
      text: `Favorite tea: ${res.lifeStory.favoriteTea} at ${res.lifeStory.teaTime}. Calming music: ${res.lifeStory.calmingMusic}. Routines: ${res.lifeStory.calmingRoutines.join(', ')}. Known triggers: ${res.lifeStory.knownTriggers.join(', ')}. Conditions: ${res.conditions.join(', ')}. ${res.agitationEventsLast7d >= 2 ? 'Note: gets agitated and restless after 5 PM (sundowning window).' : ''}`,
      tags: [...res.conditions.map((c) => c.toLowerCase()), res.hasDementia ? 'dementia' : 'assisted', ...(res.agitationEventsLast7d >= 2 ? ['agitated', '5pm', 'sundowning'] : [])],
      timestamp: new Date().toISOString(),
    });

    const latestVitals = state.vitals.filter((v) => v.residentId === res.id).slice(-3);
    const hasHighSugar = latestVitals.some((v) => v.bloodSugarMgDl > res.baselineVitals.bloodSugarMgDl + 20);
    if (hasHighSugar || res.id === 'res-bhatia') {
      docs.push({
        id: `sn-sugar-${res.id}`,
        docType: 'shift_note',
        title: `${res.preferredName} — Blood Sugar Spikes & Drift Log`,
        residentName: res.fullName,
        branchId: res.branchId,
        roomNumber: res.roomNumber,
        text: `Observed blood sugar spikes last week relative to baseline ${res.baselineVitals.bloodSugarMgDl} mg/dL. Monitor post-meal glucose and share chart with ${res.treatingDoctor.name}.`,
        tags: ['sugar', 'spike', 'glucose', 'diabetes', 'drift'],
        timestamp: latestVitals[latestVitals.length - 1]?.recordedAt || new Date().toISOString(),
      });
    }
  }

  for (const mar of state.marItems) {
    const res = state.residents.find((r) => r.id === mar.residentId);
    docs.push({
      id: `med-${mar.id}`,
      docType: 'medication',
      title: `${mar.medicationName} ${mar.dosage} (${res?.preferredName || 'Resident'})`,
      residentName: res?.fullName,
      branchId: res?.branchId || 'all',
      roomNumber: res?.roomNumber,
      text: `Prescribed by ${mar.prescribedBy}. Route: ${mar.route}. Schedule: ${mar.scheduleTime}. Today status: ${mar.givenToday ? 'Given' : 'Scheduled'}.`,
      tags: ['medication', mar.medicationName.toLowerCase(), mar.route.toLowerCase()],
      timestamp: new Date().toISOString(),
    });
  }

  docs.push(
    {
      id: 'sop-sundowning',
      docType: 'clinical_sop',
      title: 'SOP: Sundowning & Evening Agitation Protocol (4 PM – 9 PM)',
      branchId: 'all',
      text: 'Dim overhead lights at 4:45 PM, offer preferred calming music (bhajans, Kishore Kumar, or Raga Yaman), keep voice unhurried, and avoid rushed bathing after 5 PM.',
      tags: ['sop', 'agitated', '5pm', 'sundowning', 'dementia'],
      timestamp: '2026-12-01T00:00:00Z',
    },
    {
      id: 'sop-equipment',
      docType: 'clinical_sop',
      title: 'SOP: 4-Hour Same-Day Discharge Medical Equipment SLA',
      branchId: 'all',
      text: 'Oxygen concentrator, motorized hospital bed, and air mattress must be dispatched within 90 minutes and installed at bedside within 240 minutes of deposit confirmation.',
      tags: ['sop', 'oxygen', 'equipment', 'sla', 'discharge'],
      timestamp: '2026-12-01T00:00:00Z',
    },
    {
      id: 'inc-bhatia',
      docType: 'incident_log',
      title: 'Incident Alert: SpO₂ Drop & Suction Standby (Rm 203)',
      residentName: 'Harbhajan Singh Bhatia',
      branchId: 'blossom',
      roomNumber: '203',
      text: 'SpO₂ drifted from 95% to 90% with mild fever 100.2°F. Held from family evening digest pending Dr. Chitra Anand clinical review. Oxygen standby escalated.',
      tags: ['incident', 'spo2', 'oxygen', 'held', 'clinical'],
      timestamp: '2026-12-27T07:30:00Z',
    }
  );

  return docs;
}

export async function runHybridSearch(params: {
  query: string;
  state: AppStatePayload;
  branchId?: string;
  docType?: string;
}): Promise<{ engine: 'elasticsearch_live' | 'local_hybrid_rrf'; results: SearchResultItem[] }> {
  const esUrl = process.env.ELASTICSEARCH_URL;
  const esKey = process.env.ELASTICSEARCH_API_KEY;
  const esIndex = process.env.ELASTICSEARCH_INDEX || 'gracias_living_memory';

  if (esUrl && esKey) {
    try {
      const filters: Array<Record<string, unknown>> = [];
      if (params.branchId && params.branchId !== 'all') {
        filters.push({ term: { branchId: params.branchId } });
      }
      if (params.docType && params.docType !== 'all') {
        filters.push({ term: { docType: params.docType } });
      }

      const res = await fetch(`${esUrl.replace(/\/$/, '')}/${esIndex}/_search`, {
        method: 'POST',
        headers: {
          Authorization: `ApiKey ${esKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          size: 10,
          retriever: {
            rrf: {
              retrievers: [
                {
                  standard: {
                    query: {
                      bool: {
                        must: { multi_match: { query: params.query, fields: ['title^2', 'text', 'tags', 'residentName'] } },
                        filter: filters,
                      },
                    },
                  },
                },
                {
                  standard: {
                    query: {
                      bool: {
                        must: { semantic: { field: 'text_semantic', query: params.query } },
                        filter: filters,
                      },
                    },
                  },
                },
              ],
              rank_window_size: 25,
              rank_constant: 60,
            },
          },
        }),
      });

      if (res.ok) {
        const data = (await res.json()) as {
          hits?: { hits?: Array<{ _source: SearchDocument; _score: number }> };
        };
        const hits = data.hits?.hits || [];
        return {
          engine: 'elasticsearch_live',
          results: hits.map((h) => ({
            ...h._source,
            rrfScore: Number((h._score || 0).toFixed(4)),
            bm25Score: 0,
            vectorScore: 0,
            matchedTerms: [],
          })),
        };
      }
    } catch {
      // Fall back cleanly to local hybrid RRF engine when ES cluster is unreachable
    }
  }

  const corpus = buildSearchCorpus(params.state);
  return {
    engine: 'local_hybrid_rrf',
    results: hybridRrfSearch(params.query, corpus, {
      branchId: params.branchId,
      docType: params.docType,
    }),
  };
}
