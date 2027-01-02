import { useState } from 'react';
import { ListChecks, Plus, Save, Send, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type { FollowUpConfig, FollowUpStep, SetupStepStatus } from '../types/sabali';

interface FollowUpsSectionProps {
  config: FollowUpConfig;
  isAdmin: boolean;
  onUpdated: (cfg: FollowUpConfig, steps: SetupStepStatus[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface EligibleLead {
  leadId: string;
  name: string;
  phone: string;
  stepNumber: number;
  messagePreview: string;
  requiresTemplate: boolean;
  reason: string;
}

export function FollowUpsSection({ config, isAdmin, onUpdated, onNotify }: FollowUpsSectionProps) {
  const [form, setForm] = useState<FollowUpConfig>(config);
  const [saving, setSaving] = useState(false);
  const [eligible, setEligible] = useState<EligibleLead[] | null>(null);
  const [evaluating, setEvaluating] = useState(false);
  const [running, setRunning] = useState(false);
  const [runSummary, setRunSummary] = useState<string | null>(null);

  const handleSave = async () => {
    setSaving(true);
    try {
      const normalized = {
        ...form,
        steps: form.steps.map((s, idx) => ({ ...s, stepNumber: idx + 1 })),
      };
      const res = await apiFetch<{
        followUpConfig: FollowUpConfig;
        setupSteps: SetupStepStatus[];
      }>('/api/follow-ups', {
        method: 'PUT',
        body: JSON.stringify(normalized),
      });
      setForm(res.followUpConfig);
      onUpdated(res.followUpConfig, res.setupSteps);
      onNotify('Follow-up automation rules saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleEvaluate = async () => {
    setEvaluating(true);
    try {
      const res = await apiFetch<{ eligible: EligibleLead[] }>('/api/follow-ups/evaluate', {
        method: 'POST',
      });
      setEligible(res.eligible);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Evaluation failed', 'error');
    } finally {
      setEvaluating(false);
    }
  };

  const handleRunNow = async () => {
    setRunning(true);
    setRunSummary(null);
    try {
      const res = await apiFetch<{
        checked: number;
        sent: number;
        skipped: number;
        failed: number;
      }>('/api/follow-ups/run', { method: 'POST' });
      const msg = `Checked ${res.checked}: ${res.sent} sent, ${res.skipped} skipped, ${res.failed} failed.`;
      setRunSummary(msg);
      onNotify(msg, res.failed > 0 ? 'error' : 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Follow-up run failed', 'error');
    } finally {
      setRunning(false);
    }
  };

  const addStep = () => {
    const step: FollowUpStep = {
      id: `fu_${Date.now()}`,
      stepNumber: form.steps.length + 1,
      name: `Follow-up ${form.steps.length + 1}`,
      delayHours: 48,
      message: 'Hey {{name}}, just checking in about your {{eventType}}!',
      templateName: '',
      condition: 'no_reply_after_previous',
      active: true,
    };
    setForm({ ...form, steps: [...form.steps, step] });
  };

  const updateStep = (id: string, patch: Partial<FollowUpStep>) => {
    setForm({
      ...form,
      steps: form.steps.map((s) => (s.id === id ? { ...s, ...patch } : s)),
    });
  };

  const removeStep = (id: string) => {
    setForm({
      ...form,
      steps: form.steps.filter((s) => s.id !== id),
    });
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600';

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Follow-Up Automation
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Configure polite check-ins while honoring WhatsApp&apos;s 24-hour window, approved template rules, and opt-outs.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleEvaluate}
            disabled={evaluating}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800"
          >
            <ListChecks className="h-3.5 w-3.5" />
            <span>{evaluating ? 'Checking...' : 'Check queue'}</span>
          </button>
          {isAdmin && (
            <button
              type="button"
              onClick={() => void handleRunNow()}
              disabled={running}
              className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/40 text-emerald-800 dark:text-emerald-300 hover:bg-emerald-100 dark:hover:bg-emerald-950/70"
            >
              <Send className="h-3.5 w-3.5" />
              <span>{running ? 'Sending...' : 'Send due now'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={handleSave}
            disabled={saving}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save rules'}</span>
          </button>
        </div>
      </div>

      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-900/60 px-4 py-3 text-xs text-slate-600 dark:text-slate-400">
        Scheduled automatically every 30 minutes on Vercel via <code className="font-mono">/api/cron/follow-ups</code> (set <code className="font-mono">CRON_SECRET</code> in Vercel Environment Variables).
        {runSummary && (
          <div className="mt-1 font-medium text-slate-900 dark:text-white">{runSummary}</div>
        )}
      </div>

      {/* Global policy toggles */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 grid sm:grid-cols-2 lg:grid-cols-3 gap-4 text-xs">
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.enabled}
            onChange={(e) => setForm({ ...form, enabled: e.target.checked })}
          />
          <span className="font-medium">Follow-up scheduling enabled</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.respect24HourWindow}
            onChange={(e) => setForm({ ...form, respect24HourWindow: e.target.checked })}
          />
          <span>Enforce Meta 24-hour window</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.stopOnReply}
            onChange={(e) => setForm({ ...form, stopOnReply: e.target.checked })}
          />
          <span>Stop when customer replies</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.stopOnOptOut}
            onChange={(e) => setForm({ ...form, stopOnOptOut: e.target.checked })}
          />
          <span>Stop on opt-out</span>
        </label>
        <label className="flex items-center gap-2 cursor-pointer">
          <input
            type="checkbox"
            checked={form.stopOnHumanTakeover}
            onChange={(e) => setForm({ ...form, stopOnHumanTakeover: e.target.checked })}
          />
          <span>Stop on human takeover</span>
        </label>
        <label className="flex items-center gap-2">
          <span className="whitespace-nowrap">Max attempts:</span>
          <input
            type="number"
            min={1}
            max={10}
            value={form.maxAttempts}
            onChange={(e) => setForm({ ...form, maxAttempts: Number(e.target.value) })}
            className="w-20 rounded-md border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-2 py-1 text-xs"
          />
        </label>
      </div>

      {/* Sequence Steps */}
      <div className="space-y-4">
        {form.steps.map((step, index) => (
          <div
            key={step.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3"
          >
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm font-semibold text-slate-900 dark:text-white">
                Step {index + 1}
              </div>
              <div className="flex items-center gap-3 text-xs">
                <label className="inline-flex items-center gap-1.5 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={step.active}
                    onChange={(e) => updateStep(step.id, { active: e.target.checked })}
                  />
                  <span>Active</span>
                </label>
                <button
                  type="button"
                  onClick={() => removeStep(step.id)}
                  className="p-1 text-slate-400 hover:text-red-600"
                  aria-label="Remove step"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-500">Step label</span>
                <input
                  value={step.name}
                  onChange={(e) => updateStep(step.id, { name: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Delay (hours)</span>
                <input
                  type="number"
                  min={1}
                  value={step.delayHours}
                  onChange={(e) => updateStep(step.id, { delayHours: Number(e.target.value) })}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-500">Meta template name (after 24h)</span>
                <input
                  placeholder="approved_template_name"
                  value={step.templateName}
                  onChange={(e) => updateStep(step.id, { templateName: e.target.value })}
                  className={inputCls}
                />
              </label>
            </div>

            <label className="block space-y-1 text-xs">
              <span className="text-slate-500">
                Message (supports {'{{name}}'}, {'{{eventType}}'}, {'{{eventDate}}'})
              </span>
              <textarea
                rows={2}
                value={step.message}
                onChange={(e) => updateStep(step.id, { message: e.target.value })}
                className={inputCls}
              />
            </label>
          </div>
        ))}

        <button
          type="button"
          onClick={addStep}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg border border-dashed border-slate-300 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add follow-up step</span>
        </button>
      </div>

      {eligible && (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 space-y-3">
          <h3 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
            Eligible follow-up queue ({eligible.length})
          </h3>
          {eligible.length === 0 ? (
            <p className="text-xs text-slate-500">
              No leads currently queued for follow-up.
            </p>
          ) : (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {eligible.map((item) => (
                <div key={item.leadId} className="py-2.5 space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 dark:text-white">
                      {item.name} (+{item.phone}) · Step {item.stepNumber}
                    </span>
                    <span className="text-slate-500">
                      {item.requiresTemplate ? 'Template required (>24h)' : 'Within 24h window'} ·{' '}
                      {item.reason}
                    </span>
                  </div>
                  <p className="text-slate-600 dark:text-slate-400">{item.messagePreview}</p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
