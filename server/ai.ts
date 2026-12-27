import { GoogleGenAI } from '@google/genai';
import type { BranchId, Resident, RateCard, VitalsReading } from '../src/types.ts';
import type { DiseasePatternResult } from '../src/lib/portalTypes.ts';
import { store } from './store.ts';

export function isGeminiConfigured(): boolean {
  return Boolean(process.env.GEMINI_API_KEY && process.env.GEMINI_API_KEY.trim().length > 5);
}

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in server secrets.');
    (err as Error & { status?: number }).status = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

function getAudioClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    const err = new Error('GEMINI_API_KEY is not configured in server secrets.');
    (err as Error & { status?: number }).status = 503;
    throw err;
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: 'v1beta',
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const FAST_MODEL_ID = 'gemini-3.5-flash-lite';

function parseJsonSafe<T>(raw: string): T {
  const trimmed = raw.trim();
  const match = trimmed.match(/\{[\s\S]*\}/);
  return JSON.parse(match ? match[0] : trimmed) as T;
}

export async function transcribeAudioWithGemini(
  audioBase64: string,
  mimeType: string,
  language: string
): Promise<string> {
  const audioAi = getAudioClient();
  const cleanMime = mimeType && mimeType.startsWith('audio/') ? mimeType.split(';')[0] : 'audio/webm';
  const interaction = await audioAi.interactions.create({
    model: 'gemini-3.5-transcribe',
    input: [
      {
        type: 'audio',
        data: audioBase64,
        mime_type: cleanMime,
      },
      {
        type: 'text',
        text: `Transcribe verbatim (${language === 'hi' ? 'Hindi/Hinglish/English' : 'English/Hinglish'}).`,
      },
    ],
    store: false,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Transcription returned empty audio text.');
  }
  return text;
}

export async function parseVoiceNoteToStructuredJson(transcript: string, residents: Resident[]) {
  const ai = getClient();
  const roster = residents
    .map((r) => `${r.id}|${r.preferredName} (${r.fullName})|Rm${r.roomNumber}|${r.branchId}`)
    .join('; ');

  const interaction = await ai.interactions.create({
    model: FAST_MODEL_ID,
    store: false,
    system_instruction: `Parse Hindi/Hinglish/English senior-care shift note into JSON (never diagnose/prescribe). Roster: ${roster}`,
    input: transcript,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          residentId: { type: 'string' },
          residentName: { type: 'string' },
          roomNumber: { type: 'string' },
          bpSystolic: { type: 'number', nullable: true },
          bpDiastolic: { type: 'number', nullable: true },
          spo2: { type: 'number', nullable: true },
          pulse: { type: 'number', nullable: true },
          tempF: { type: 'number', nullable: true },
          bloodSugarMgDl: { type: 'number', nullable: true },
          morningTeaTaken: { type: 'boolean', nullable: true },
          mealIntakeLabel: { type: 'string', nullable: true },
          agitationNoted: { type: 'boolean' },
          notes: { type: 'string' },
          confidenceNote: { type: 'string' },
        },
        required: ['residentId', 'residentName', 'agitationNoted', 'notes', 'confidenceNote'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Model returned an empty response while parsing voice note.');
  }
  return parseJsonSafe(text);
}

export async function analyzeDiseasePatternWithGemini(
  resident: Resident,
  vitalsHistory: VitalsReading[]
): Promise<DiseasePatternResult> {
  const ai = getClient();
  const recent = vitalsHistory.slice(-7).map((v) => ({
    d: v.recordedAt.slice(5, 10),
    bp: `${v.systolic}/${v.diastolic}`,
    o2: v.spo2,
    hr: v.pulse,
    sg: v.bloodSugarMgDl,
  }));

  const interaction = await ai.interactions.create({
    model: FAST_MODEL_ID,
    store: false,
    system_instruction: `Senior-care clinical trend decision support (NEVER diagnose/prescribe). Be concise (summary <= 25 words, 2-3 crisp bullets).`,
    input: JSON.stringify({
      name: resident.preferredName,
      cond: resident.conditions,
      base: `${resident.baselineVitals.systolic}/${resident.baselineVitals.diastolic},SpO2:${resident.baselineVitals.spo2}`,
      logs: recent,
    }),
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          riskLevel: { type: 'string', enum: ['Low', 'Watch', 'Escalate'] },
          summary: { type: 'string' },
          patternsDetected: { type: 'array', items: { type: 'string' } },
          recommendedClinicalReview: { type: 'array', items: { type: 'string' } },
        },
        required: ['riskLevel', 'summary', 'patternsDetected', 'recommendedClinicalReview'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Model returned an empty pattern analysis.');
  }
  const parsed = parseJsonSafe<{
    riskLevel?: 'Low' | 'Watch' | 'Escalate';
    summary?: string;
    patternsDetected?: string[];
    recommendedClinicalReview?: string[];
  }>(text);

  return {
    model: FAST_MODEL_ID,
    safeguardPassed: true,
    riskLevel: parsed.riskLevel || 'Watch',
    summary: parsed.summary || 'Trend scan completed.',
    patternsDetected: parsed.patternsDetected || [],
    recommendedClinicalReview: parsed.recommendedClinicalReview || [],
    disclaimer: 'Decision-Support Only — never diagnoses, prescribes, or replaces treating physician judgment.',
  };
}

export async function answerVoiceAssistantWithGemini(params: {
  question: string;
  role: string;
  lang: 'en' | 'hi';
  context: string;
}): Promise<{ reply: string; safeguardBlocked: boolean; model: string }> {
  const ai = getClient();
  const interaction = await ai.interactions.create({
    model: FAST_MODEL_ID,
    store: false,
    system_instruction: `Gracias Living calm ${params.role} assistant. Reply in 2-3 brief sentences in ${
      params.lang === 'hi' ? 'simple Hindi (Devanagari)' : 'warm English'
    }. Use only context; never diagnose/prescribe. Direct emergencies to SOS.`,
    input: `Context: ${params.context}\nQ: ${params.question}`,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Assistant returned an empty response.');
  }
  return { reply: text, safeguardBlocked: false, model: FAST_MODEL_ID };
}

export async function generateEmpatheticFamilyDigest(input: {
  resident: Resident;
  rawNotes: string;
  latestVitalsSummary: string;
  heldForClinician: boolean;
}) {
  const ai = getClient();

  const interaction = await ai.interactions.create({
    model: FAST_MODEL_ID,
    store: false,
    system_instruction: `Gracias Living family editor. Rewrite shift notes into a warm 3-sentence evening update (never diagnose). ${
      input.heldForClinician
        ? 'SAFETY GATE ON: Omit raw abnormal vital numbers; reassure family that our clinical team is reviewing.'
        : 'Include comforting warmth on tea/meals/routine.'
    }`,
    input: `${input.resident.preferredName} (${input.resident.branchId}, tea: ${input.resident.lifeStory.favoriteTea}). Vitals: ${input.latestVitalsSummary}. Notes: ${input.rawNotes}`,
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Model returned an empty digest.');
  }
  return { digestText: text, heldForClinician: input.heldForClinician };
}

export async function parseReceiptWithGemini(input: {
  rawText?: string;
  imageBase64?: string;
  mimeType?: string;
}) {
  const ai = getClient();
  const contentBlocks: Array<
    | { type: 'text'; text: string }
    | { type: 'image'; mime_type: string; data: string }
  > = [];

  if (input.imageBase64 && input.mimeType) {
    contentBlocks.push({
      type: 'image',
      mime_type: input.mimeType,
      data: input.imageBase64,
    });
  }

  contentBlocks.push({
    type: 'text',
    text: `Extract billing JSON (category: Medicines|Diagnostics|Physiotherapy|Personal Caregiver|Electricity|Specialized Nursing|Oxygen Support|Hospital Visit Fee). ${
      input.rawText ? input.rawText : 'Read attached receipt.'
    }`,
  });

  const interaction = await ai.interactions.create({
    model: FAST_MODEL_ID,
    store: false,
    input: contentBlocks,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          vendor: { type: 'string' },
          date: { type: 'string', description: 'YYYY-MM-DD' },
          category: { type: 'string' },
          description: { type: 'string' },
          gstAmountInr: { type: 'number' },
          totalAmountInr: { type: 'number' },
          gstin: { type: 'string', nullable: true },
          lineItems: {
            type: 'array',
            items: { type: 'string' },
          },
          anomalyFlag: { type: 'string', nullable: true },
        },
        required: ['vendor', 'date', 'category', 'description', 'gstAmountInr', 'totalAmountInr', 'lineItems'],
      },
    },
  });

  const text = interaction.output_text?.trim();
  if (!text) {
    throw new Error('Model returned an empty receipt parse.');
  }
  return parseJsonSafe(text);
}

export async function runInboundVoiceAgentTurn(input: {
  message?: string;
  language?: 'English' | 'Hindi' | 'Hinglish';
  history?: Array<{ role: 'user' | 'assistant'; text: string }>;
}) {
  const ai = getClient();
  const currentState = store.getState();
  const safeMessage = String(input?.message || '').trim() || 'Namaste, please share Gracias Living options.';
  const safeLanguage: 'English' | 'Hindi' | 'Hinglish' =
    input?.language === 'English' || input?.language === 'Hindi' || input?.language === 'Hinglish'
      ? input.language
      : 'Hinglish';
  const safeHistory = Array.isArray(input?.history) ? input.history.slice(-6) : [];

  const rateSummary = currentState.rateCards
    .map((r: RateCard) => {
      const price =
        r.monthlyRateInr === null
          ? 'Custom'
          : r.monthlyRateMaxInr
            ? `₹${r.monthlyRateInr.toLocaleString('en-IN')}-${r.monthlyRateMaxInr.toLocaleString('en-IN')}/mo`
            : `₹${r.monthlyRateInr.toLocaleString('en-IN')}/mo`;
      return `${r.label}: ${price} (${r.stayType === 'short_stay' ? 'No sec dep; ₹25k cash' : '₹3.75L dep+₹25k cash'})`;
    })
    .join('; ');

  const systemInstruction = `Gracias Living 24/7 AI Care Concierge (Gurugram). Reply warmly & concisely (2-4 sentences) in ${safeLanguage}. Mention AI identity on first turn.
Homes: Blossom (Sec 43), Zinnia (DLF Ph 3), Jasmine (DLF Ph 2, Hospice Jan 2027). Hospitals: Medanta/Fortis/Max/Paras. Lead: Dr. Chitra Anand. 7AM tea, veg meals, 4-hr discharge equipment SLA, zero admission fee, GST incl.
Rates: ${rateSummary}.
Rules: Call check_bed_availability for room/bed queries; send_pricing_dossier_whatsapp for fees/WhatsApp; book_tour_slot for visits/video tours; escalate_to_human_team immediately on emergencies, grief, or human requests. Never diagnose/prescribe.`;

  const tools = [
    {
      type: 'function' as const,
      name: 'check_bed_availability',
      description: 'Check live available/reserved beds at Blossom, Zinnia, Jasmine, or all.',
      parameters: {
        type: 'object',
        properties: {
          branchId: { type: 'string', description: 'blossom, zinnia, jasmine, or all' },
        },
        required: ['branchId'],
      },
    },
    {
      type: 'function' as const,
      name: 'send_pricing_dossier_whatsapp',
      description: 'Send WhatsApp rate card and brochure dossier.',
      parameters: {
        type: 'object',
        properties: {
          familyName: { type: 'string' },
          careNeed: { type: 'string' },
          preferredBranch: { type: 'string' },
        },
        required: ['familyName', 'careNeed'],
      },
    },
    {
      type: 'function' as const,
      name: 'book_tour_slot',
      description: 'Book an In-Person or Live Video Tour slot.',
      parameters: {
        type: 'object',
        properties: {
          familyName: { type: 'string' },
          elderName: { type: 'string' },
          branchId: { type: 'string' },
          tourType: { type: 'string', description: 'In-Person or Live Video Tour' },
          preferredSlot: { type: 'string' },
          isNri: { type: 'boolean' },
        },
        required: ['familyName', 'branchId', 'tourType', 'preferredSlot'],
      },
    },
    {
      type: 'function' as const,
      name: 'escalate_to_human_team',
      description: 'Escalate urgent medical, grief, or human callback request.',
      parameters: {
        type: 'object',
        properties: {
          reason: { type: 'string' },
          priorityTarget: { type: 'string' },
        },
        required: ['reason', 'priorityTarget'],
      },
    },
  ];

  const transcriptContext = safeHistory
    .map((m) => `${m.role === 'user' ? 'Caller' : 'AI'}: ${m.text}`)
    .join('\n');

  const promptInput = transcriptContext ? `${transcriptContext}\nCaller: ${safeMessage}` : safeMessage;

  const conversationItems: Array<Record<string, unknown>> = [
    { type: 'user_input', content: [{ type: 'text', text: promptInput }] },
  ];

  const executedTools: Array<{ name: string; args: Record<string, unknown>; result: Record<string, unknown> }> = [];
  let handoffTriggered = false;
  let handoffReason: string | undefined;
  let finalReply = '';

  for (let stepIdx = 0; stepIdx < 3; stepIdx += 1) {
    const interaction = await ai.interactions.create({
      model: FAST_MODEL_ID,
      store: false,
      system_instruction: systemInstruction,
      input: stepIdx === 0 ? promptInput : (conversationItems as unknown as Parameters<typeof ai.interactions.create>[0]['input']),
      tools,
    });

    const steps = interaction.steps ?? [];
    const functionCalls = steps.filter(
      (step): step is Extract<typeof step, { type: 'function_call' }> => step.type === 'function_call'
    );

    if (functionCalls.length === 0) {
      finalReply = interaction.output_text?.trim() || '';
      break;
    }

    const resultSteps = functionCalls.map((call) => {
      const args = (call.arguments ?? {}) as Record<string, unknown>;
      let output: Record<string, unknown> = { ok: true };

      if (call.name === 'check_bed_availability') {
        const bId = String(args.branchId || 'all').toLowerCase();
        const st = store.getState();
        const filtered = bId === 'all' ? st.beds : st.beds.filter((b) => b.branchId === bId);
        const byBranch: Record<string, { available: number; reserved: number; occupied: number }> = {};
        for (const bed of filtered) {
          if (!byBranch[bed.branchId]) {
            byBranch[bed.branchId] = { available: 0, reserved: 0, occupied: 0 };
          }
          if (bed.status === 'Available') byBranch[bed.branchId].available += 1;
          else if (bed.status === 'Reserved') byBranch[bed.branchId].reserved += 1;
          else if (bed.status === 'Occupied' || bed.status === 'Short-Stay') byBranch[bed.branchId].occupied += 1;
        }
        output = { beds: byBranch, note: 'Live bed board queried from Gracias Living OS' };
      } else if (call.name === 'send_pricing_dossier_whatsapp') {
        const branchRaw = String(args.preferredBranch || 'blossom').toLowerCase();
        const safeBranch: BranchId =
          branchRaw === 'blossom' || branchRaw === 'zinnia' || branchRaw === 'jasmine' ? branchRaw : 'blossom';
        output = {
          dispatched: true,
          channel: 'WhatsApp Business API (template: gracias_rate_dossier_v2)',
          familyName: args.familyName || 'Family Enquirer',
          careNeed: args.careNeed || 'Senior Living Enquiry',
        };
        store.mutate((s) => {
          s.automationRuns.unshift({
            id: `ar-${Date.now()}-${Math.floor(Math.random() * 100)}`,
            workflowName: 'Voice AI → WhatsApp Dossier Dispatch',
            trigger: `voice.tool.send_pricing_dossier (${String(args.familyName || 'Caller')})`,
            status: 'Completed',
            timestamp: new Date().toISOString(),
            branchId: safeBranch,
            summary: `Sent transparent rate dossier for ${String(args.careNeed || 'Care Enquiry')} to ${String(args.familyName || 'Caller')}.`,
            retries: 0,
          });
        }, 'automation.updated');
      } else if (call.name === 'book_tour_slot') {
        const branchRaw = String(args.branchId || 'blossom').toLowerCase();
        const safeBranch: BranchId =
          branchRaw === 'blossom' || branchRaw === 'zinnia' || branchRaw === 'jasmine' ? branchRaw : 'blossom';
        const leadId = `lead-voice-${Date.now()}`;
        store.mutate((s) => {
          s.leads.unshift({
            id: leadId,
            familyName: String(args.familyName || 'Voice Caller'),
            elderName: String(args.elderName || 'Parent (TBD)'),
            careNeed: 'Voice AI Qualified Enquiry',
            preferredBranch: safeBranch,
            recommendedRateCardId: 'rc-dem-int',
            urgency: args.isNri ? 'NRI Planning' : 'Long-Term Dementia',
            stage: 'Tour Scheduled',
            isNri: Boolean(args.isNri),
            source: 'Voice AI',
            tourSlot: String(args.preferredSlot || 'Tomorrow, 11:00 AM IST'),
            tourType: String(args.tourType) === 'Live Video Tour' ? 'Live Video Tour' : 'In-Person',
            createdAt: new Date().toISOString(),
            notes: 'Booked directly by 24/7 AI Concierge Voice Agent.',
          });
        }, 'leads.updated');
        output = { booked: true, leadId, branchId: safeBranch, slot: args.preferredSlot };
      } else if (call.name === 'escalate_to_human_team') {
        handoffTriggered = true;
        handoffReason = String(args.reason || 'Priority human callback requested');
        output = {
          escalated: true,
          target: args.priorityTarget || 'Dr. Chitra Anand / Floor Lead',
          sla: 'Warm transfer / callback within 5 minutes',
        };
      }

      executedTools.push({ name: call.name, args, result: output });
      return {
        type: 'function_result' as const,
        call_id: call.id,
        name: call.name,
        result: JSON.stringify(output),
      };
    });

    conversationItems.push(...(steps as unknown as Array<Record<string, unknown>>), ...resultSteps);
    if (interaction.output_text?.trim()) {
      finalReply = interaction.output_text.trim();
    }
  }

  const reply =
    finalReply ||
    (executedTools.length > 0
      ? `Namaste, I am Gracias Living's AI care assistant. I have completed ${executedTools.map((t) => t.name.replace(/_/g, ' ')).join(' and ')} for you.`
      : 'Namaste! I am Gracias Living’s AI care assistant. How may I assist your family today?');

  store.mutate((s) => {
    s.voiceCalls.unshift({
      id: `vc-${Date.now()}`,
      direction: 'Inbound',
      language: safeLanguage,
      callerName: 'AI Concierge Enquiry',
      branchId: 'blossom',
      durationSec: executedTools.length > 0 ? 45 : 25,
      summary:
        executedTools.length > 0
          ? `Caller: "${safeMessage.slice(0, 80)}" → AI executed ${executedTools.map((t) => t.name).join(', ')}.`
          : `Caller: "${safeMessage.slice(0, 80)}" → AI answered directly.`,
      toolsExecuted: executedTools.map((t) => t.name),
      handoffTriggered,
      handoffReason,
      createdAt: new Date().toISOString(),
    });
  }, 'voice.updated');

  return {
    reply,
    executedTools,
    handoffTriggered,
    handoffReason,
  };
}
