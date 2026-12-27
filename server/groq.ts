import type { Resident, VitalsReading } from '../src/types.ts';
import type { DiseasePatternResult } from '../src/lib/portalTypes.ts';

const GROQ_BASE_URL = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';

// Token-efficient, fast Llama models (replaces verbose reasoning-token heavy gpt-oss models)
export const GROQ_FAST_MODEL = process.env.GROQ_MODEL_FAST || 'llama-3.1-8b-instant';
export const GROQ_CLINICAL_MODEL = process.env.GROQ_MODEL_CLINICAL || 'llama-3.3-70b-versatile';

export function isGroqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim().length > 5);
}

// Instant zero-token local safety pre-screen before LLM inference
export function quickSafetyScreen(text: string): { safe: boolean; reason?: string } {
  const lower = text.toLowerCase();
  if (/(suicide|self[- ]?harm|overdose|kill myself|end my life)/i.test(lower)) {
    return { safe: false, reason: 'Acute self-harm distress detected — route immediately to SOS / nursing desk.' };
  }
  if (/(prescribe dose|increase insulin|double the tablet|stop taking bp pill)/i.test(lower)) {
    return { safe: false, reason: 'Autonomous medication changes require the treating physician or Dr. Chitra Anand.' };
  }
  return { safe: true };
}

async function callGroqChat(params: {
  model: string;
  messages: Array<{ role: 'system' | 'user' | 'assistant'; content: string }>;
  jsonMode?: boolean;
  maxCompletionTokens?: number;
}) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY is not configured. Add GROQ_API_KEY in Settings > Secrets to enable live Groq inference.');
    (err as Error & { status?: number }).status = 503;
    throw err;
  }

  const res = await fetch(`${GROQ_BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: params.model,
      messages: params.messages,
      temperature: 0.2,
      max_completion_tokens: params.maxCompletionTokens ?? 240,
      response_format: params.jsonMode ? { type: 'json_object' } : undefined,
    }),
  });

  if (!res.ok) {
    const detail = await res.text().catch(() => '');
    throw new Error(`Groq API error (${res.status}): ${detail.slice(0, 180)}`);
  }

  const data = (await res.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content?.trim() || '';
}

export async function analyzeDiseasePatternGroq(
  resident: Resident,
  vitalsHistory: VitalsReading[]
): Promise<DiseasePatternResult> {
  // Send compact 7-day readings to keep input tokens lean
  const recent = vitalsHistory.slice(-7).map((v) => ({
    d: v.recordedAt.slice(5, 10),
    bp: `${v.systolic}/${v.diastolic}`,
    o2: v.spo2,
    hr: v.pulse,
    sg: v.bloodSugarMgDl,
  }));

  const raw = await callGroqChat({
    model: GROQ_CLINICAL_MODEL,
    jsonMode: true,
    maxCompletionTokens: 320,
    messages: [
      {
        role: 'system',
        content: `Senior-care vitals decision support (never diagnose/prescribe). Return strict JSON: {"riskLevel":"Low|Watch|Escalate","summary":"max 25 words","patternsDetected":["short"],"recommendedClinicalReview":["short"]}`,
      },
      {
        role: 'user',
        content: JSON.stringify({
          name: resident.preferredName,
          cond: resident.conditions,
          base: `${resident.baselineVitals.systolic}/${resident.baselineVitals.diastolic},SpO2:${resident.baselineVitals.spo2}`,
          logs: recent,
        }),
      },
    ],
  });

  const parsed = JSON.parse(raw) as {
    riskLevel?: 'Low' | 'Watch' | 'Escalate';
    summary?: string;
    patternsDetected?: string[];
    recommendedClinicalReview?: string[];
  };

  return {
    model: GROQ_CLINICAL_MODEL,
    safeguardPassed: true,
    riskLevel: parsed.riskLevel || 'Watch',
    summary: parsed.summary || 'Analysis completed.',
    patternsDetected: parsed.patternsDetected || [],
    recommendedClinicalReview: parsed.recommendedClinicalReview || [],
    disclaimer: 'Decision-Support Only — never diagnoses, prescribes, or replaces treating physician judgment.',
  };
}

export async function transcribeAudioGroqWhisper(audioBase64: string, mimeType: string, language: string) {
  const apiKey = process.env.GROQ_API_KEY;
  if (!apiKey) {
    const err = new Error('GROQ_API_KEY is not configured. Add GROQ_API_KEY in Settings > Secrets to use Whisper STT.');
    (err as Error & { status?: number }).status = 503;
    throw err;
  }

  const buffer = Buffer.from(audioBase64, 'base64');
  const form = new FormData();
  const ext = mimeType.includes('mp4') ? 'm4a' : mimeType.includes('wav') ? 'wav' : 'webm';
  form.append('file', new Blob([buffer], { type: mimeType || 'audio/webm' }), `voice.${ext}`);
  form.append('model', 'whisper-large-v3-turbo');
  form.append('language', language === 'hi' ? 'hi' : 'en');

  const res = await fetch(`${GROQ_BASE_URL}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });

  if (!res.ok) {
    throw new Error(`Groq Whisper transcription failed (${res.status})`);
  }
  const data = (await res.json()) as { text?: string };
  return data.text?.trim() || '';
}

export async function extractVoiceLogGroq(transcript: string, residents: Resident[]) {
  const guard = quickSafetyScreen(transcript);
  if (!guard.safe) {
    throw new Error(`Input flagged: ${guard.reason || 'unsafe content'}`);
  }

  const roster = residents.map((r) => `${r.id}|${r.preferredName}|Rm${r.roomNumber}`).join('; ');
  const raw = await callGroqChat({
    model: GROQ_FAST_MODEL,
    jsonMode: true,
    maxCompletionTokens: 200,
    messages: [
      {
        role: 'system',
        content: `Parse Hindi/Hinglish/English nurse vitals note to JSON (never diagnose). Roster: ${roster}. Keys: residentId,residentName,roomNumber,bpSystolic,bpDiastolic,spo2,pulse,morningTeaTaken,mealIntakeLabel,notes`,
      },
      { role: 'user', content: transcript },
    ],
  });
  return JSON.parse(raw);
}

export async function draftFamilyDigestGroq(params: {
  resident: Resident;
  rawNotes: string;
  heldForClinician: boolean;
}) {
  const raw = await callGroqChat({
    model: GROQ_FAST_MODEL,
    maxCompletionTokens: 160,
    messages: [
      {
        role: 'system',
        content: `Gracias Living family editor. Rewrite shift note into 3 calm sentences for NRI family. ${
          params.heldForClinician
            ? 'SAFETY GATE: Omit abnormal vital numbers; say clinical team is reviewing.'
            : 'Mention tea, meals & calm routine warmly.'
        }`,
      },
      {
        role: 'user',
        content: `${params.resident.preferredName} (tea: ${params.resident.lifeStory.favoriteTea}): ${params.rawNotes}`,
      },
    ],
  });
  return raw;
}

export async function answerVoiceAssistantGroq(params: {
  question: string;
  role: string;
  lang: 'en' | 'hi';
  context: string;
}) {
  const guard = quickSafetyScreen(params.question);
  if (!guard.safe) {
    return {
      reply:
        params.lang === 'hi'
          ? 'क्षमा करें, कृपया तुरंत हमारी नर्स या SOS बटन से संपर्क करें।'
          : 'Please tap SOS or speak directly with our 24/7 nursing desk.',
      safeguardBlocked: true,
    };
  }

  const reply = await callGroqChat({
    model: GROQ_FAST_MODEL,
    maxCompletionTokens: 160,
    messages: [
      {
        role: 'system',
        content: `Gracias Living calm ${params.role} assistant. Answer in 2-3 brief sentences in ${
          params.lang === 'hi' ? 'simple Hindi' : 'warm English'
        }. Never diagnose/prescribe.\nContext: ${params.context}`,
      },
      { role: 'user', content: params.question },
    ],
  });
  return { reply, safeguardBlocked: false };
}
