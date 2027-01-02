import { useState } from 'react';
import { Bell, CheckCircle2, MessageSquare, Send, X } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type { AlertSettings, LeadAlert } from '../types/sabali';

interface AlertsDrawerProps {
  open: boolean;
  onClose: () => void;
  alerts: LeadAlert[];
  alertSettings: AlertSettings;
  isAdmin: boolean;
  onAlertsUpdated: (alerts: LeadAlert[]) => void;
  onSettingsUpdated: (settings: AlertSettings) => void;
  onOpenLead: (leadId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function AlertsDrawer({
  open,
  onClose,
  alerts,
  alertSettings,
  isAdmin,
  onAlertsUpdated,
  onSettingsUpdated,
  onOpenLead,
  onNotify,
}: AlertsDrawerProps) {
  const [form, setForm] = useState<AlertSettings>(alertSettings);
  const [saving, setSaving] = useState(false);
  const [testing, setTesting] = useState(false);
  const [tab, setTab] = useState<'queue' | 'settings'>('queue');

  if (!open) return null;

  const unresolvedCount = alerts.filter((a) => !a.resolved).length;

  const handleResolve = async (alertId: string) => {
    try {
      const res = await apiFetch<{ alerts: LeadAlert[] }>(`/api/alerts/${alertId}/resolve`, {
        method: 'POST',
      });
      onAlertsUpdated(res.alerts);
      onNotify('Alert marked resolved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not resolve alert', 'error');
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ alertSettings: AlertSettings }>('/api/alerts/settings', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      setForm(res.alertSettings);
      onSettingsUpdated(res.alertSettings);
      onNotify('Lead alert webhook settings saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save alert settings', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSendTest = async () => {
    setTesting(true);
    try {
      const res = await apiFetch<{ alerts: LeadAlert[] }>('/api/alerts/test', {
        method: 'POST',
      });
      onAlertsUpdated(res.alerts);
      onNotify('Test alert triggered.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Test alert failed', 'error');
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-slate-950/50" role="dialog" aria-modal="true">
      <div className="w-full max-w-md h-full bg-white dark:bg-slate-900 border-l border-slate-200 dark:border-slate-800 shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Bell className="h-4 w-4 text-amber-700 dark:text-amber-400" />
            <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Lead Alerts {unresolvedCount > 0 ? `(${unresolvedCount})` : ''}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close alerts"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="px-5 pt-3 flex gap-2 border-b border-slate-200 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setTab('queue')}
            className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
              tab === 'queue'
                ? 'border-amber-700 text-amber-800 dark:text-amber-300'
                : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
            }`}
          >
            Queue ({unresolvedCount} open)
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => {
                setForm(alertSettings);
                setTab('settings');
              }}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors ${
                tab === 'settings'
                  ? 'border-amber-700 text-amber-800 dark:text-amber-300'
                  : 'border-transparent text-slate-500 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              Webhook Settings
            </button>
          )}
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {tab === 'queue' ? (
            alerts.length === 0 ? (
              <div className="rounded-xl border border-slate-200 dark:border-slate-800 p-6 text-center text-xs text-slate-500 dark:text-slate-400">
                No lead alerts yet. Escalations, opt-outs, and human-reply requests appear here instantly.
              </div>
            ) : (
              alerts.map((alert) => (
                <div
                  key={alert.id}
                  className={`rounded-xl border p-4 space-y-2 ${
                    alert.resolved
                      ? 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-950/40 opacity-75'
                      : 'border-amber-300 dark:border-amber-800 bg-amber-50/60 dark:bg-amber-950/25'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        {alert.leadName}
                      </div>
                      <div className="text-[11px] text-slate-500 dark:text-slate-400">
                        {alert.reason.replace(/_/g, ' ')} ·{' '}
                        {new Date(alert.createdAt).toLocaleString()}
                      </div>
                    </div>
                    {alert.resolved && (
                      <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                    )}
                  </div>
                  <p className="text-xs text-slate-700 dark:text-slate-300">{alert.summary}</p>
                  <div className="flex items-center gap-2 pt-1">
                    {alert.leadId && alert.leadId !== 'test_lead' && (
                      <button
                        type="button"
                        onClick={() => {
                          onOpenLead(alert.leadId);
                          onClose();
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1.5 text-[11px] font-medium rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900 hover:opacity-90"
                      >
                        <MessageSquare className="h-3 w-3" />
                        <span>Open in Inbox</span>
                      </button>
                    )}
                    {!alert.resolved && (
                      <button
                        type="button"
                        onClick={() => void handleResolve(alert.id)}
                        className="px-2.5 py-1.5 text-[11px] font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                      >
                        Mark resolved
                      </button>
                    )}
                  </div>
                </div>
              ))
            )
          ) : (
            <form onSubmit={handleSaveSettings} className="space-y-4 text-xs">
              <p className="text-slate-600 dark:text-slate-400">
                Optionally forward human-reply alerts to Slack, Discord, Zapier, or Make via an incoming webhook URL.
              </p>

              <label className="flex items-center gap-2 font-medium text-slate-800 dark:text-slate-200">
                <input
                  type="checkbox"
                  checked={form.enabled}
                  onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
                />
                <span>Enable external alert webhook</span>
              </label>

              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Webhook URL</span>
                <input
                  type="url"
                  placeholder="https://hooks.slack.com/services/..."
                  value={form.webhookUrl}
                  onChange={(e) => setForm({ ...form, webhookUrl: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
                />
              </label>

              <div className="space-y-2 pt-1">
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={form.notifyOnEscalation}
                    onChange={(e) => setForm({ ...form, notifyOnEscalation: e.target.checked })}
                  />
                  <span>Booking confirmations, discounts &amp; escalations</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={form.notifyOnOptOut}
                    onChange={(e) => setForm({ ...form, notifyOnOptOut: e.target.checked })}
                  />
                  <span>Customer opt-out requests</span>
                </label>
                <label className="flex items-center gap-2 text-slate-700 dark:text-slate-300">
                  <input
                    type="checkbox"
                    checked={form.notifyOnHumanTakeover}
                    onChange={(e) => setForm({ ...form, notifyOnHumanTakeover: e.target.checked })}
                  />
                  <span>Manual human takeover messages</span>
                </label>
              </div>

              <div className="flex items-center gap-2 pt-2">
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-60"
                >
                  {saving ? 'Saving...' : 'Save alert settings'}
                </button>
                <button
                  type="button"
                  onClick={() => void handleSendTest()}
                  disabled={testing}
                  className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
                >
                  <Send className="h-3.5 w-3.5" />
                  <span>{testing ? 'Sending...' : 'Send test'}</span>
                </button>
              </div>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}
