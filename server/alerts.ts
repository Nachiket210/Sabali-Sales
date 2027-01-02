import { isSafeHttpUrl } from './crypto.ts';
import { addLog, genId, getCurrentClientId, loadStore, saveStore } from './store.ts';
import type { LeadAlert } from '../src/types/sabali.ts';

export async function dispatchLeadAlert(params: {
  leadId: string;
  leadName: string;
  phone: string;
  reason: string;
  summary: string;
  kind: 'escalation' | 'human_takeover' | 'opt_out';
}): Promise<LeadAlert> {
  const store = loadStore();
  const clientId = getCurrentClientId();
  const now = new Date().toISOString();

  const alert: LeadAlert = {
    id: genId('alt'),
    clientId,
    leadId: params.leadId,
    leadName: params.leadName || params.phone || 'Lead',
    phone: params.phone,
    reason: params.reason.slice(0, 120),
    summary: params.summary.slice(0, 300),
    resolved: false,
    resolvedBy: null,
    resolvedAt: null,
    createdAt: now,
  };

  store.alerts.unshift(alert);
  if (store.alerts.length > 200) {
    store.alerts.length = 200;
  }
  saveStore();

  const settings = store.alertSettings;
  const shouldNotifyWebhook =
    settings.enabled &&
    settings.webhookUrl &&
    isSafeHttpUrl(settings.webhookUrl) &&
    ((params.kind === 'escalation' && settings.notifyOnEscalation) ||
      (params.kind === 'human_takeover' && settings.notifyOnHumanTakeover) ||
      (params.kind === 'opt_out' && settings.notifyOnOptOut));

  if (shouldNotifyWebhook) {
    try {
      const payload = {
        text: `[${store.businessProfile.bandName || clientId}] Human reply needed (${params.reason}) — ${alert.leadName} (${alert.phone}): ${alert.summary}`,
        clientId,
        clientName: store.businessProfile.bandName || clientId,
        alert,
      };
      await fetch(settings.webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(5000),
      });
      addLog({
        eventType: 'escalation',
        phone: params.phone,
        status: 'ok',
        summary: `Alert webhook notified (${params.reason})`,
      });
    } catch (err) {
      addLog({
        eventType: 'error',
        phone: params.phone,
        status: 'warning',
        summary: 'Lead alert webhook failed to send',
        detail: err instanceof Error ? err.message : 'Network error',
      });
    }
  }

  return alert;
}
