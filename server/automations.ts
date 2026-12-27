import type { NotificationLog } from '../src/lib/portalTypes.ts';
import type { AppStatePayload } from '../src/types.ts';
import {
  buildDailyDigestEmailHtml,
  computeRetryBackoffMs,
} from '../src/lib/securityRules.ts';
import { computePettyCashLedger, formatInr } from '../src/lib/domainRules.ts';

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

  private idempotencyCache = new Map<string, NotificationLog[]>();

  getLogs(): NotificationLog[] {
    return this.logs;
  }

  private async sendViaResend(to: string, subject: string, html: string): Promise<{ ok: boolean; error?: string }> {
    const key = process.env.RESEND_API_KEY;
    const from = process.env.SMTP_FROM_EMAIL || 'care@graciasliving.in';
    if (!key) {
      return { ok: true }; // Queued in demo mode without external API key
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

  private async dispatchWithRetry(log: Omit<NotificationLog, 'id' | 'timestamp' | 'status' | 'retryCount'>, html?: string) {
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

  async runDailyDigestBatch(state: AppStatePayload, appUrl: string, idempotencyKey?: string) {
    if (idempotencyKey && this.idempotencyCache.has(idempotencyKey)) {
      return this.idempotencyCache.get(idempotencyKey)!;
    }
    const dispatched: NotificationLog[] = [];
    for (const res of state.residents) {
      const vitals = state.vitals.filter((v) => v.residentId === res.id);
      const latest = vitals[vitals.length - 1];
      const held = vitals.some((v) => v.heldForClinician);
      const branch = state.branches.find((b) => b.id === res.branchId);

      const html = buildDailyDigestEmailHtml({
        residentName: res.fullName,
        branchName: branch?.name || res.branchId,
        warmSummary: held
          ? `${res.preferredName} enjoyed a gentle morning with ${res.lifeStory.favoriteTea} and calm companionship. Our nursing team is reviewing today's vitals closely.`
          : `${res.preferredName} had a peaceful, steady day with ${res.lifeStory.favoriteTea}, fresh meals, and ${res.lifeStory.calmingMusic}.`,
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
        dispatched.push(alertEntry);
      } else {
        const emailLog = await this.dispatchWithRetry(
          {
            recipient: res.guardian.email,
            channel: 'email',
            templateName: 'daily_family_digest',
            subject: `Evening Update for ${res.fullName} — ${branch?.name || res.branchId}`,
          },
          html
        );
        dispatched.push(emailLog);
      }
    }
    if (idempotencyKey) {
      this.idempotencyCache.set(idempotencyKey, dispatched);
    }
    return dispatched;
  }

  async runLowPettyCashAlerts(state: AppStatePayload) {
    const sent: NotificationLog[] = [];
    for (const res of state.residents) {
      const ledger = computePettyCashLedger(
        res.pettyCashOpeningInr,
        state.expenses.filter((e) => e.residentId === res.id)
      );
      if (ledger.isLowBalance) {
        const entry = await this.dispatchWithRetry({
          recipient: res.guardian.email,
          channel: 'whatsapp',
          templateName: 'low_petty_cash_alert',
          subject: `Balance ${formatInr(ledger.remainingBalanceInr)} (< ₹5,000) · UPI Top-Up ${formatInr(ledger.recommendedTopUpInr)}`,
        });
        sent.push(entry);
      }
    }
    return sent;
  }

  async runEquipmentSlaFanout(residentName: string, branchName: string) {
    const targets = [
      { recipient: 'branch.manager@graciasliving.in', role: 'Branch Manager' },
      { recipient: 'housekeeping@graciasliving.in', role: 'Housekeeping' },
      { recipient: 'dr.chitra.anand@graciasliving.in', role: 'Clinical Lead' },
      { recipient: 'dispatch@lifecaremedequip.in', role: 'Equipment Vendor (4-hr SLA)' },
    ];
    const results: NotificationLog[] = [];
    for (const t of targets) {
      const entry = await this.dispatchWithRetry({
        recipient: t.recipient,
        channel: 'email',
        templateName: 'same_day_discharge_sla_fanout',
        subject: `4-Hr Equipment SLA Triggered · ${residentName} (${branchName}) → ${t.role}`,
      });
      results.push(entry);
    }
    return results;
  }
}

export const automationDispatcher = new AutomationDispatcher();
