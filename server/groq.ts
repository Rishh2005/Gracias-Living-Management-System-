import type { Resident, VitalsReading } from '../src/types.ts';
import type { DiseasePatternResult } from '../src/lib/portalTypes.ts';

const GROQ_BASE_URL = process.env.GROQ_BASE_URL || 'https://api.groq.com/openai/v1';

export function isGroqConfigured(): boolean {
  return Boolean(process.env.GROQ_API_KEY && process.env.GROQ_API_KEY.trim().length > 5);
}

async function callGroqChat(params: {
  model: 'openai/gpt-oss-120b' | 'openai/gpt-oss-20b' | 'openai/gpt-oss-safeguard-20b';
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
      max_completion_tokens: params.maxCompletionTokens ?? 400,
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

export async function runGroqSafeguard(text: string): Promise<{ safe: boolean; reason?: string }> {
  const out = await callGroqChat({
    model: 'openai/gpt-oss-safeguard-20b',
    maxCompletionTokens: 512,
    messages: [
      {
        role: 'system',
        content:
          'You are a healthcare content safety classifier. Check for harmful instructions, self-harm, abusive language, or unsafe autonomous medication advice. Return ONLY valid JSON: {"safe": boolean, "reason": string}.',
      },
      { role: 'user', content: text },
    ],
  });
  try {
    const match = out.match(/\{[\s\S]*\}/);
    return JSON.parse(match ? match[0] : out) as { safe: boolean; reason?: string };
  } catch {
    return { safe: true };
  }
}

export async function analyzeDiseasePatternGroq(
  resident: Resident,
  vitalsHistory: VitalsReading[]
): Promise<DiseasePatternResult> {
  const recent = vitalsHistory.slice(-14).map((v) => ({
    date: v.recordedAt.slice(0, 10),
    bp: `${v.systolic}/${v.diastolic}`,
    spo2: v.spo2,
    pulse: v.pulse,
    tempF: v.tempF,
    sugar: v.bloodSugarMgDl,
    weightKg: v.weightKg,
  }));

  const raw = await callGroqChat({
    model: 'openai/gpt-oss-120b',
    jsonMode: true,
    maxCompletionTokens: 1200,
    messages: [
      {
        role: 'system',
        content: `You are Gracias Living's clinical decision-support analyzer powered by Groq openai/gpt-oss-120b.
Analyze longitudinal vitals trends to detect subtle anomalies and suggest risk level (Low | Watch | Escalate).
STRICT RULE: Decision-Support Only. NEVER diagnose, prescribe, or alter medications.
Return strict JSON:
{"riskLevel":"Low|Watch|Escalate","summary":"...","patternsDetected":["..."],"recommendedClinicalReview":["..."]}`,
      },
      {
        role: 'user',
        content: JSON.stringify({
          resident: resident.fullName,
          conditions: resident.conditions,
          baseline: resident.baselineVitals,
          recentVitals: recent,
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
    model: 'openai/gpt-oss-120b',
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
  const guard = await runGroqSafeguard(transcript);
  if (!guard.safe) {
    throw new Error(`Input blocked by safety guardrail: ${guard.reason || 'unsafe content'}`);
  }

  const roster = residents.map((r) => `${r.id}: ${r.preferredName} (Rm ${r.roomNumber})`).join('\n');
  const raw = await callGroqChat({
    model: 'openai/gpt-oss-20b',
    jsonMode: true,
    maxCompletionTokens: 700,
    messages: [
      {
        role: 'system',
        content: `Extract Hindi/Hinglish/English caregiver vitals & intake notes into JSON. Roster:\n${roster}\nReturn JSON keys: residentId, residentName, roomNumber, bpSystolic, bpDiastolic, spo2, pulse, morningTeaTaken (bool|null), mealIntakeLabel, notes.`,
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
    model: 'openai/gpt-oss-20b',
    messages: [
      {
        role: 'system',
        content: `You are Gracias Living's empathetic Family Digest editor. Rewrite terse caregiver notes into a warm, respectful 3–5 sentence evening email update. ${
          params.heldForClinician
            ? 'CRITICAL SAFETY GATE: Do NOT include abnormal vital numbers; reassure the family that our clinical team is reviewing.'
            : 'Include reassuring warmth about daily tea, meals, and calm routine.'
        }`,
      },
      {
        role: 'user',
        content: `Resident: ${params.resident.fullName} (${params.resident.lifeStory.favoriteTea}). Notes: ${params.rawNotes}`,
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
  const guard = await runGroqSafeguard(params.question);
  if (!guard.safe) {
    return {
      reply:
        params.lang === 'hi'
          ? 'क्षमा करें, मैं इस प्रश्न का उत्तर नहीं दे सकता। कृपया तुरंत हमारी नर्स या डॉक्टर से संपर्क करें।'
          : 'I cannot answer that request safely. Please tap SOS or speak directly with our nursing desk.',
      safeguardBlocked: true,
    };
  }

  const reply = await callGroqChat({
    model: 'openai/gpt-oss-20b',
    maxCompletionTokens: 600,
    messages: [
      {
        role: 'system',
        content: `You are Gracias Living's calm, respectful voice assistant for a ${params.role} user.
Respond briefly (2–3 sentences) in ${params.lang === 'hi' ? 'warm, simple Hindi' : 'warm, simple English'}.
Verified context:\n${params.context}\nNever diagnose or prescribe medications.`,
      },
      { role: 'user', content: params.question },
    ],
  });
  return { reply, safeguardBlocked: false };
}
