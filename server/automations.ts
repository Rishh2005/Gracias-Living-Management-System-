import type { AutomationRuleConfig, NotificationLog } from '../src/lib/portalTypes.ts';
import type { AppStatePayload, MarItem, Resident, VitalsReading } from '../src/types.ts';
import {
  buildDailyDigestEmailHtml,
  computeRetryBackoffMs,
  escapeHtml,
} from '../src/lib/securityRules.ts';
import { computePettyCashLedger, formatInr } from '../src/lib/domainRules.ts';
import { generateEmpatheticFamilyDigest, isGeminiConfigured } from './ai.ts';
import { draftFamilyDigestGroq, isGroqConfigured } from './groq.ts';

class AutomationDispatcher {
  private logs: NotificationLog[] = [
    {
      id: 'nl-1',
      recipient: 'ananya.mehta@example.co.uk',
      channel: 'email',
      templateName: 'daily_family_digest',
      status: 'sent',
      retryCount: 0,
      subject: 'Evening Update for Ramesh Chandra Mehta — Blossom Sec 43',
      timestamp: '2026-12-26T19:02:00+05:30',
    },
    {
      id: 'nl-2',
      recipient: 'harpreet.bhatia@example.in',
      channel: 'whatsapp',
      templateName: 'low_petty_cash_alert',
      status: 'sent',
      retryCount: 1,
      subject: 'Petty Cash Balance Below ₹5,000 — Top-Up Link Ready',
      timestamp: '2026-12-26T15:18:00+05:30',
    },
    {
      id: 'nl-3',
      recipient: 'dr.chitra.anand@graciasliving.in',
      channel: 'in_app',
      templateName: 'abnormal_vitals_safety_hold',
      status: 'held_safety_gate',
      retryCount: 0,
      subject: 'SAFETY HOLD: Bhatia Saab SpO₂ Drift — Review Required',
      timestamp: '2026-12-27T07:35:00+05:30',
    },
  ];

  private rules: AutomationRuleConfig[] = [
    {
      id: 'rule-daily-digest',
      name: '7:00 PM IST Daily Family Digest (AI + Safety Gate)',
      triggerType: 'cron',
      scheduleOrEvent: 'Daily 19:00 IST · AI rewrites shift notes & withholds unreviewed abnormal vitals',
      enabled: true,
      runCount: 14,
      lastRunAt: '2026-12-26T19:02:00+05:30',
    },
    {
      id: 'rule-safety-hold',
      name: 'Abnormal Vitals Safety Gate Alert',
      triggerType: 'event',
      scheduleOrEvent: 'On POST /api/vitals when BP/SpO₂/Temp/Sugar breaches baseline',
      enabled: true,
      runCount: 6,
      lastRunAt: '2026-12-27T07:35:00+05:30',
    },
    {
      id: 'rule-petty-cash',
      name: 'Low Petty Cash Alert (< ₹5,000 Threshold)',
      triggerType: 'event',
      scheduleOrEvent: 'On expense approval when ₹25,000 deposit balance drops below ₹5,000',
      enabled: true,
      runCount: 4,
      lastRunAt: '2026-12-26T15:18:00+05:30',
    },
    {
      id: 'rule-equipment-sla',
      name: '4-Hour Same-Day Hospital Discharge Equipment Fan-Out',
      triggerType: 'event',
      scheduleOrEvent: 'On Immediate Hospital Discharge lead or admission → 4-party vendor/clinical alert',
      enabled: true,
      runCount: 3,
      lastRunAt: '2026-12-27T08:15:00+05:30',
    },
    {
      id: 'rule-doctor-weekly',
      name: 'Weekly Treating Doctor Magic-Link Summary',
      triggerType: 'cron',
      scheduleOrEvent: 'Sundays 09:00 IST · Mints 72h read-only vitals + MAR summary link',
      enabled: true,
      runCount: 8,
      lastRunAt: '2026-12-25T09:00:00+05:30',
    },
  ];

  private idempotencyCache = new Map<string, NotificationLog[]>();

  getLogs(): NotificationLog[] {
    return this.logs;
  }

  getRules(): AutomationRuleConfig[] {
    return this.rules;
  }

  isRuleEnabled(ruleId: string): boolean {
    return this.rules.find((r) => r.id === ruleId)?.enabled ?? true;
  }

  toggleRule(ruleId: string): AutomationRuleConfig | null {
    const rule = this.rules.find((r) => r.id === ruleId);
    if (!rule) return null;
    rule.enabled = !rule.enabled;
    return rule;
  }

  private bumpRule(ruleId: string) {
    const rule = this.rules.find((r) => r.id === ruleId);
    if (rule) {
      rule.runCount += 1;
      rule.lastRunAt = new Date().toISOString();
    }
  }

  private async sendViaResend(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.SMTP_FROM_EMAIL || 'care@graciasliving.in';
    if (!key) {
      return { ok: true };
    }
    try {
      const res = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({ from, to: [to], subject, html }),
      });
      if (!res.ok) return { ok: false, error: `Resend HTTP ${res.status}` };
      return { ok: true };
    } catch (err) {
      return { ok: false, error: err instanceof Error ? err.message : 'SMTP error' };
    }
  }

  private async dispatchWithRetry(
    log: Omit<NotificationLog, 'id' | 'timestamp' | 'status' | 'retryCount'>,
    html?: string
  ) {
    let retryCount = 0;
    let lastError: string | undefined;

    for (let attempt = 0; attempt < 3; attempt++) {
      if (log.channel === 'email' && html) {
        const res = await this.sendViaResend(log.recipient, log.subject || log.templateName, html);
        if (res.ok) {
          const entry: NotificationLog = {
            ...log,
            id: `nl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            status: 'sent',
            retryCount,
            htmlPreview: html,
            timestamp: new Date().toISOString(),
          };
          this.logs.unshift(entry);
          return entry;
        }
        lastError = res.error;
        retryCount += 1;
        await new Promise((r) => setTimeout(r, Math.min(200, computeRetryBackoffMs(attempt))));
      } else {
        const entry: NotificationLog = {
          ...log,
          id: `nl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
          status: 'sent',
          retryCount,
          htmlPreview: html,
          timestamp: new Date().toISOString(),
        };
        this.logs.unshift(entry);
        return entry;
      }
    }

    const failed: NotificationLog = {
      ...log,
      id: `nl-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      status: 'failed',
      retryCount,
      errorMessage: lastError || 'Max 3 retries exhausted',
      htmlPreview: html,
      timestamp: new Date().toISOString(),
    };
    this.logs.unshift(failed);
    return failed;
  }

  private async composeDigestNarrative(resident: Resident, latest: VitalsReading | undefined, held: boolean) {
    const rawNotes = `${resident.preferredName} had ${resident.lifeStory.favoriteTea} at ${resident.lifeStory.teaTime}, rested peacefully (${resident.lifeStory.calmingMusic}).`;
    const latestVitalsSummary = latest
      ? `BP ${latest.systolic}/${latest.diastolic}, SpO2 ${latest.spo2}%, Pulse ${latest.pulse}`
      : 'Vitals within calm baseline';

    if (isGeminiConfigured() && process.env.AI_PROVIDER !== 'groq') {
      try {
        const out = await generateEmpatheticFamilyDigest({
          resident,
          rawNotes,
          latestVitalsSummary,
          heldForClinician: held,
        });
        return out.digestText;
      } catch {
        // Fall through cleanly
      }
    }
    if (isGroqConfigured()) {
      try {
        return await draftFamilyDigestGroq({ resident, rawNotes, heldForClinician: held });
      } catch {
        // Fall through cleanly
      }
    }
    if (isGeminiConfigured()) {
      try {
        const out = await generateEmpatheticFamilyDigest({
          resident,
          rawNotes,
          latestVitalsSummary,
          heldForClinician: held,
        });
        return out.digestText;
      } catch {
        // Fall through cleanly
      }
    }
    return held
      ? `${resident.preferredName} enjoyed a gentle morning with ${resident.lifeStory.favoriteTea} and calm companionship. Our nursing team is reviewing today's vitals closely.`
      : `${resident.preferredName} had a peaceful, steady day with ${resident.lifeStory.favoriteTea}, fresh meals, and ${resident.lifeStory.calmingMusic}.`;
  }

  async runDailyDigestBatch(state: AppStatePayload, appUrl: string, idempotencyKey?: string) {
    if (idempotencyKey && this.idempotencyCache.has(idempotencyKey)) {
      return this.idempotencyCache.get(idempotencyKey)!;
    }

    const targets = state.residents.slice(0, 4);
    const results = await Promise.all(
      targets.map(async (res) => {
        const vitals = state.vitals.filter((v) => v.residentId === res.id);
        const latest = vitals[vitals.length - 1];
        const held = vitals.some((v) => v.heldForClinician);
        const branch = state.branches.find((b) => b.id === res.branchId);
        const warmSummary = await this.composeDigestNarrative(res, latest, held);

        const html = buildDailyDigestEmailHtml({
          residentName: res.fullName,
          branchName: branch?.name || res.branchId,
          warmSummary,
          bpLabel: latest ? `${latest.systolic}/${latest.diastolic} mmHg` : '—',
          spo2Label: latest ? `${latest.spo2}%` : '—',
          pulseLabel: latest ? `${latest.pulse} bpm` : '—',
          heldForClinician: held,
          timelineUrl: `${appUrl}/family`,
        });

        if (held) {
          const alertEntry: NotificationLog = {
            id: `nl-hold-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
            recipient: 'dr.chitra.anand@graciasliving.in',
            channel: 'email',
            templateName: 'abnormal_vitals_safety_hold',
            status: 'held_safety_gate',
            retryCount: 0,
            subject: `SAFETY HOLD: ${res.preferredName} abnormal vital withheld from family digest`,
            htmlPreview: html,
            timestamp: new Date().toISOString(),
          };
          this.logs.unshift(alertEntry);
          return alertEntry;
        }

        return this.dispatchWithRetry(
          {
            recipient: res.guardian.email,
            channel: 'email',
            templateName: 'daily_family_digest',
            subject: `Evening AI Update for ${res.fullName} — ${branch?.name || res.branchId}`,
          },
          html
        );
      })
    );

    this.bumpRule('rule-daily-digest');
    if (idempotencyKey) {
      this.idempotencyCache.set(idempotencyKey, results);
    }
    return results;
  }

  async runSafetyHoldAlert(resident: Resident, reasons: string[]) {
    if (!this.isRuleEnabled('rule-safety-hold')) return null;
    this.bumpRule('rule-safety-hold');
    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #fecaca;border-radius:12px;background:#fef2f2;color:#7f1d1d;">
      <h2 style="margin:0 0 8px 0;">Safety Gate Hold Triggered · ${escapeHtml(resident.fullName)}</h2>
      <p style="font-size:14px;">Room ${escapeHtml(resident.roomNumber)} (${escapeHtml(resident.branchId)}): ${escapeHtml(reasons.join(' · '))}</p>
      <p style="font-size:13px;">Raw numbers have been automatically withheld from the 7:00 PM Family Digest pending clinician sign-off by Dr. Chitra Anand.</p>
    </div>`;
    const entry: NotificationLog = {
      id: `nl-safety-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      recipient: 'dr.chitra.anand@graciasliving.in',
      channel: 'in_app',
      templateName: 'abnormal_vitals_safety_hold',
      status: 'held_safety_gate',
      retryCount: 0,
      subject: `SAFETY HOLD: ${resident.preferredName} — ${reasons[0] || 'Vitals review required'}`,
      htmlPreview: html,
      timestamp: new Date().toISOString(),
    };
    this.logs.unshift(entry);
    return entry;
  }

  async runLowPettyCashAlerts(state: AppStatePayload, residentIdFilter?: string) {
    if (!this.isRuleEnabled('rule-petty-cash') && residentIdFilter) return [];
    const sent: NotificationLog[] = [];
    const targets = residentIdFilter
      ? state.residents.filter((r) => r.id === residentIdFilter)
      : state.residents;

    for (const res of targets) {
      const resExpenses = state.expenses.filter((e) => e.residentId === res.id);
      const ledger = computePettyCashLedger(res.pettyCashOpeningInr, resExpenses);
      if (ledger.isLowBalance) {
        const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #e7e5e4;border-radius:12px;background:#faf8f4;color:#1c1917;">
          <div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#2f473c;">Gracias Living · Petty Cash Notice</div>
          <h2 style="margin:8px 0;">Balance Below ₹5,000 for ${escapeHtml(res.fullName)}</h2>
          <p style="font-size:14px;">Remaining balance from ₹25,000 deposit: <strong>${escapeHtml(formatInr(ledger.remainingBalanceInr))}</strong>.</p>
          <p style="font-size:14px;">Recommended top-up to restore ₹25,000 buffer: <strong>${escapeHtml(formatInr(ledger.recommendedTopUpInr))}</strong> via UPI/Razorpay.</p>
        </div>`;
        const entry = await this.dispatchWithRetry(
          {
            recipient: res.guardian.email,
            channel: 'whatsapp',
            templateName: 'low_petty_cash_alert',
            subject: `Balance ${formatInr(ledger.remainingBalanceInr)} (< ₹5,000) · UPI Top-Up ${formatInr(ledger.recommendedTopUpInr)}`,
          },
          html
        );
        sent.push(entry);
      }
    }
    if (sent.length > 0) this.bumpRule('rule-petty-cash');
    return sent;
  }

  async runEquipmentSlaFanout(residentName: string, branchName: string) {
    const targets = [
      { recipient: 'branch.manager@graciasliving.in', role: 'Branch Manager' },
      { recipient: 'housekeeping@graciasliving.in', role: 'Housekeeping' },
      { recipient: 'dr.chitra.anand@graciasliving.in', role: 'Clinical Lead' },
      { recipient: 'dispatch@lifecaremedequip.in', role: 'Equipment Vendor (4-hr SLA)' },
    ];
    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #fde68a;border-radius:12px;background:#fffbeb;color:#451a03;">
      <h2 style="margin:0 0 8px 0;">4-Hour Hospital Discharge Equipment SLA</h2>
      <p style="font-size:14px;">Resident: <strong>${escapeHtml(residentName)}</strong> · Home: <strong>${escapeHtml(branchName)}</strong></p>
      <p style="font-size:13px;">Required within 240 mins: Oxygen concentrator (5L), motorized ICU hospital bed, anti-decubitus air mattress & bedside sanitisation.</p>
    </div>`;
    const results: NotificationLog[] = [];
    for (const t of targets) {
      const entry = await this.dispatchWithRetry(
        {
          recipient: t.recipient,
          channel: 'email',
          templateName: 'same_day_discharge_sla_fanout',
          subject: `4-Hr Equipment SLA Triggered · ${residentName} (${branchName}) → ${t.role}`,
        },
        html
      );
      results.push(entry);
    }
    this.bumpRule('rule-equipment-sla');
    return results;
  }

  async runWeeklyDoctorSummary(
    resident: Resident,
    vitals: VitalsReading[],
    marItems: MarItem[],
    shareUrl: string,
    expiresAt: string
  ) {
    const latest = vitals[vitals.length - 1];
    const html = `<div style="font-family:Inter,Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px;border:1px solid #d6d3d1;border-radius:12px;background:#ffffff;color:#1c1917;">
      <div style="font-size:11px;text-transform:uppercase;letter-spacing:.08em;color:#2f473c;">Gracias Living · Treating Physician Digest</div>
      <h2 style="margin:8px 0;">7-Day Clinical Summary for ${escapeHtml(resident.fullName)}</h2>
      <p style="font-size:13px;color:#57534e;">Treating Physician: ${escapeHtml(resident.treatingDoctor.name)} (${escapeHtml(resident.treatingDoctor.hospital)})</p>
      <p style="font-size:14px;">Latest verified baseline: ${latest ? `BP ${latest.systolic}/${latest.diastolic} mmHg · SpO₂ ${latest.spo2}% · Pulse ${latest.pulse} bpm` : 'Steady'} · ${marItems.length} active MAR medication(s).</p>
      <p style="margin:18px 0;"><a href="${escapeHtml(shareUrl)}" style="background:#2f473c;color:#ffffff;padding:10px 18px;border-radius:8px;text-decoration:none;font-weight:600;font-size:13px;">Open 72-Hr Read-Only Chart</a></p>
      <p style="font-size:11px;color:#78716c;">Link expires automatically at ${escapeHtml(new Date(expiresAt).toLocaleString('en-IN'))}.</p>
    </div>`;

    const entry = await this.dispatchWithRetry(
      {
        recipient: `${resident.treatingDoctor.name.toLowerCase().replace(/[^a-z0-9]+/g, '.')}@hospital-partner.in`,
        channel: 'email',
        templateName: 'weekly_doctor_magic_link',
        subject: `Weekly Clinical Summary + 72h Magic Link · ${resident.fullName}`,
      },
      html
    );
    this.bumpRule('rule-doctor-weekly');
    return entry;
  }
}

export const automationDispatcher = new AutomationDispatcher();
