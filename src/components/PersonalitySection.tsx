import { useState } from 'react';
import { Save, Shield } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type { AIPersonality, SetupStepStatus } from '../types/sabali';

interface PersonalitySectionProps {
  personality: AIPersonality;
  onUpdated: (p: AIPersonality, steps: SetupStepStatus[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function PersonalitySection({
  personality,
  onUpdated,
  onNotify,
}: PersonalitySectionProps) {
  const [form, setForm] = useState(personality);
  const [saving, setSaving] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{
        aiPersonality: AIPersonality;
        setupSteps: SetupStepStatus[];
      }>('/api/ai-personality', {
        method: 'PUT',
        body: JSON.stringify(form),
      });
      onUpdated(res.aiPersonality, res.setupSteps);
      onNotify('AI personality & conversation instructions saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600';

  return (
    <div className="space-y-6 max-w-4xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          AI Personality &amp; Instructions
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Shape how Sabali sounds on WhatsApp across English, Hindi, and Hinglish without editing code.
        </p>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
      >
        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">Assistant desk name</span>
          <input
            value={form.assistantName}
            onChange={(e) => setForm({ ...form, assistantName: e.target.value })}
            className={inputCls}
          />
        </label>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">Core personality</span>
          <textarea
            rows={3}
            value={form.personality}
            onChange={(e) => setForm({ ...form, personality: e.target.value })}
            className={inputCls}
          />
        </label>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">Tone &amp; style</span>
          <textarea
            rows={2}
            value={form.tone}
            onChange={(e) => setForm({ ...form, tone: e.target.value })}
            className={inputCls}
          />
        </label>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">
            Language handling (English / Hindi / Hinglish)
          </span>
          <textarea
            rows={2}
            value={form.languagePolicy}
            onChange={(e) => setForm({ ...form, languagePolicy: e.target.value })}
            className={inputCls}
          />
        </label>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">Default greeting</span>
          <textarea
            rows={2}
            value={form.greeting}
            onChange={(e) => setForm({ ...form, greeting: e.target.value })}
            className={inputCls}
          />
        </label>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">Custom sales instructions</span>
          <textarea
            rows={4}
            value={form.customInstructions}
            onChange={(e) => setForm({ ...form, customInstructions: e.target.value })}
            className={inputCls}
          />
        </label>

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-50"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save personality'}</span>
          </button>
        </div>
      </form>

      {/* Non-negotiable server-side safety guardrails */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6">
        <div className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-white">
          <Shield className="h-4 w-4 text-emerald-700 dark:text-emerald-400" />
          <span>Built-in safety guardrails (always enforced on server)</span>
        </div>
        <ul className="mt-3 grid sm:grid-cols-2 gap-2 text-xs text-slate-600 dark:text-slate-400 list-disc pl-5">
          <li>Never confirms calendar bookings independently</li>
          <li>Never quotes unapproved prices or invents discounts</li>
          <li>Never makes payment or advance commitments</li>
          <li>Stops instantly on human takeover or opt-out</li>
          <li>Asks one natural question at a time</li>
          <li>Protected against customer prompt-injection overrides</li>
        </ul>
      </div>
    </div>
  );
}
