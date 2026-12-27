import { GoogleGenAI } from '@google/genai';
import type { BranchId, Resident, RateCard } from '../src/types.ts';
import { store } from './store.ts';

function getClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error('GEMINI_API_KEY is not configured in server secrets.');
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });
}

const MODEL_ID = 'gemini-helium';

export async function parseVoiceNoteToStructuredJson(transcript: string, residents: Resident[]) {
  const ai = getClient();
  const roster = residents
    .map((r) => `${r.id}: ${r.preferredName} (${r.fullName}), Room ${r.roomNumber}, ${r.branchId}`)
    .join('\n');

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    store: false,
    system_instruction: `You are Gracias Living's Nurse & Caregiver Voice Logging Co-Pilot.
Parse Hindi, Hinglish, or English shift notes spoken by busy senior-care nurses into structured JSON.
NEVER diagnose, prescribe, or suggest medication changes.
Match the resident from this live roster:
${roster}
If a value is not mentioned, omit it or use null. Return clean JSON matching the schema.`,
    input: `Nurse spoken note: "${transcript}"`,
    response_format: {
      type: 'text',
      mime_type: 'application/json',
      schema: {
        type: 'object',
        properties: {
          residentId: { type: 'string', description: 'Best matching resident id from roster' },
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
  return JSON.parse(text);
}

export async function generateEmpatheticFamilyDigest(input: {
  resident: Resident;
  rawNotes: string;
  latestVitalsSummary: string;
  heldForClinician: boolean;
}) {
  const ai = getClient();

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
    store: false,
    system_instruction: `You are the empathetic Family Communications editor for Gracias Living, a quiet luxury senior living residence in Gurugram.
Transform terse English, Hindi, or Hinglish nurse notes into a warm, dignified, calm evening WhatsApp/Portal update for the resident's family (many are NRIs living abroad in the UK, US, Singapore, UAE).
Rules:
- Never diagnose or invent clinical numbers.
- If heldForClinician is true, politely omit alarming unreviewed numbers and reassure the family that our clinical team is monitoring closely and Dr. Chitra Anand's office will call directly if needed.
- Keep it concise (4–6 warm sentences), human, unhurried, and respectful (use "ji" / "Saab" if natural).`,
    input: `Resident: ${input.resident.fullName} (preferred: ${input.resident.preferredName}), ${input.resident.branchId} home.
Favorite tea: ${input.resident.lifeStory.favoriteTea}.
Latest vitals summary: ${input.latestVitalsSummary}.
Held for clinician review: ${input.heldForClinician ? 'YES — do NOT reveal raw abnormal numbers.' : 'NO — vitals within baseline.'}
Raw shift notes: "${input.rawNotes}"`,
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
    text: `Extract structured billing data from this pharmacy, lab, oxygen, or physiotherapy receipt for Gracias Living's ₹25,000 resident petty cash ledger.
Categorize strictly as one of: Medicines, Diagnostics, Physiotherapy, Personal Caregiver, Electricity, Specialized Nursing, Oxygen Support, Hospital Visit Fee.
${input.rawText ? `Receipt text:\n${input.rawText}` : 'Read the attached receipt image carefully.'}`,
  });

  const interaction = await ai.interactions.create({
    model: MODEL_ID,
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
  return JSON.parse(text);
}

export async function runInboundVoiceAgentTurn(input: {
  message: string;
  language: 'English' | 'Hindi' | 'Hinglish';
  history: Array<{ role: 'user' | 'assistant'; text: string }>;
}) {
  const ai = getClient();
  const currentState = store.getState();

  const rateSummary = currentState.rateCards
    .map((r: RateCard) => {
      const price =
        r.monthlyRateInr === null
          ? 'Custom quote'
          : r.monthlyRateMaxInr
            ? `₹${r.monthlyRateInr.toLocaleString('en-IN')}–₹${r.monthlyRateMaxInr.toLocaleString('en-IN')}/month`
            : `₹${r.monthlyRateInr.toLocaleString('en-IN')}/month`;
      return `${r.label}: ${price} (${r.stayType === 'short_stay' ? 'No security deposit; ₹25k refundable petty cash only' : '₹3,75,000 refundable security deposit + ₹25,000 petty cash, 11-month agreement, 2-month notice'})`;
    })
    .join('\n');

  const systemInstruction = `You are Gracias Living's warm, calm, patient 24/7 AI Family Enquiry & Triage Assistant for Gurugram luxury senior & assisted living homes.
Language preference: ${input.language}. Match the caller's tone in natural, respectful ${input.language} (never rushed, never robotic).
Always disclose on the first reply that you are Gracias Living's AI care assistant.

Verified Gracias Living facts:
- Branches: Blossom (901P, Sector 43), Zinnia (S-27/6, DLF Phase 3), Jasmine (DLF Phase 2, launching Jan 2027 with dedicated Hospice Wing).
- Nearby hospitals: Medanta, Fortis, Max, Paras, and Narayana.
- 304+ residents served; ~70% live with dementia.
- Promise: quiet luxury + clinical dependability — 7 AM bedside tea, fresh vegetarian meals (non-veg 2x/week), 24/7 nurses & caregivers, residents keep their own treating doctors, same-day hospital discharge admission with equipment within 4 hours, daily family updates (local NCR & NRI).
- Leadership: Dr. Chitra Anand (Head of Medical Services), Dr. Vishal Siwach (Co-Founder & COO), Meenakshi Dawar (CEO).
- Transparent pricing (GST included, ZERO admission fee):
${rateSummary}

Safety & Hard Handoff Rules:
- NEVER diagnose, prescribe medications, or give hospice prognoses.
- If the caller describes an active medical emergency, grief/end-of-life distress, complex pricing negotiation, or asks for a human, IMMEDIATELY call escalate_to_human_team.`;

  const tools = [
    {
      type: 'function' as const,
      name: 'check_bed_availability',
      description: 'Check live available and reserved beds across Blossom, Zinnia, and Jasmine branches.',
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
      description: 'Trigger WhatsApp Business API to send the transparent rate card and brochure dossier.',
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
      description: 'Create a CRM lead and schedule an in-person or live NRI video tour slot.',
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
      description: 'Immediately trigger a priority warm handoff to Dr. Chitra Anand (Clinical) or Relationship Manager.',
      parameters: {
        type: 'object',
        properties: {
          reason: { type: 'string' },
          priorityTarget: { type: 'string', description: 'Clinical Lead (Dr. Chitra Anand) or Founder/RM Office' },
        },
        required: ['reason', 'priorityTarget'],
      },
    },
  ];

  const transcriptContext = input.history
    .map((m) => `${m.role === 'user' ? 'Caller' : 'Assistant'}: ${m.text}`)
    .join('\n');

  const promptInput = transcriptContext
    ? `Conversation so far:\n${transcriptContext}\n\nCaller now says: "${input.message}"`
    : `Caller says: "${input.message}"`;

  const interaction1 = await ai.interactions.create({
    model: MODEL_ID,
    store: false,
    system_instruction: systemInstruction,
    input: promptInput,
    tools,
  });

  const functionCalls = (interaction1.steps ?? []).filter(
    (step): step is Extract<typeof step, { type: 'function_call' }> => step.type === 'function_call'
  );

  const executedTools: Array<{ name: string; args: Record<string, unknown>; result: Record<string, unknown> }> = [];
  let handoffTriggered = false;
  let handoffReason: string | undefined;

  if (functionCalls.length > 0) {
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
        output = {
          dispatched: true,
          channel: 'WhatsApp Business API (template: gracias_rate_dossier_v2)',
          familyName: args.familyName,
          careNeed: args.careNeed,
        };
        store.mutate((s) => {
          s.automationRuns.unshift({
            id: `ar-${Date.now()}`,
            workflowName: 'Voice AI → WhatsApp Dossier Dispatch',
            trigger: `voice.tool.send_pricing_dossier (${String(args.familyName)})`,
            status: 'Completed',
            timestamp: new Date().toISOString(),
            branchId: (String(args.preferredBranch || 'jasmine') as BranchId) || 'jasmine',
            summary: `Sent transparent rate dossier for ${String(args.careNeed)} to ${String(args.familyName)}.`,
            retries: 0,
          });
        }, 'automation.updated');
      } else if (call.name === 'book_tour_slot') {
        const branchRaw = String(args.branchId || 'jasmine').toLowerCase();
        const safeBranch: BranchId =
          branchRaw === 'blossom' || branchRaw === 'zinnia' || branchRaw === 'jasmine' ? branchRaw : 'jasmine';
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
            notes: 'Booked directly by Inbound 24/7 Voice Enquiry Agent.',
          });
        }, 'leads.updated');
        output = { booked: true, leadId, branchId: safeBranch, slot: args.preferredSlot };
      } else if (call.name === 'escalate_to_human_team') {
        handoffTriggered = true;
        handoffReason = String(args.reason || 'Priority human callback requested');
        output = {
          escalated: true,
          target: args.priorityTarget,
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

    const interaction2 = await ai.interactions.create({
      model: MODEL_ID,
      store: false,
      system_instruction: systemInstruction,
      input: [
        { type: 'user_input' as const, content: [{ type: 'text' as const, text: promptInput }] },
        ...(interaction1.steps ?? []),
        ...resultSteps,
      ],
      tools,
    });

    const reply = interaction2.output_text?.trim() || 'Thank you. I have completed that request for you.';
    store.mutate((s) => {
      s.voiceCalls.unshift({
        id: `vc-${Date.now()}`,
        direction: 'Inbound',
        language: input.language,
        callerName: 'Live Simulator Caller',
        branchId: 'jasmine',
        durationSec: 45,
        summary: `Caller: "${input.message.slice(0, 80)}" → AI responded with ${executedTools.length} tool call(s).`,
        toolsExecuted: executedTools.map((t) => t.name),
        handoffTriggered,
        handoffReason,
        createdAt: new Date().toISOString(),
      });
    }, 'voice.updated');

    return { reply, executedTools, handoffTriggered, handoffReason };
  }

  return {
    reply: interaction1.output_text?.trim() || 'Namaste! How may I assist your family today?',
    executedTools: [],
    handoffTriggered: false,
  };
}
