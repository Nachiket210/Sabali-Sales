import { useState } from 'react';
import { Save } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type { BusinessProfile, SetupStepStatus } from '../types/sabali';

interface BusinessSectionProps {
  profile: BusinessProfile;
  onUpdated: (profile: BusinessProfile, steps: SetupStepStatus[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const BANNER_IMG = '/src/assets/images/sabali_event_sangeet_1798617086058.jpg';

export function BusinessSection({ profile, onUpdated, onNotify }: BusinessSectionProps) {
  const [form, setForm] = useState({
    ...profile,
    genresText: profile.genres.join(', '),
    eventTypesText: profile.eventTypes.join(', '),
    bandSizesText: profile.bandSizes.join(', '),
  });
  const [saving, setSaving] = useState(false);
  const [imgErr, setImgErr] = useState(false);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{
        businessProfile: BusinessProfile;
        setupSteps: SetupStepStatus[];
      }>('/api/business-profile', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          genres: form.genresText,
          eventTypes: form.eventTypesText,
          bandSizes: form.bandSizesText,
        }),
      });
      onUpdated(res.businessProfile, res.setupSteps);
      onNotify('Sabali business profile saved.', 'success');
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
          Business Information
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Everything you edit here is immediately used by Sabali&apos;s AI sales assistant when answering customer questions.
        </p>
      </div>

      {/* Subtle concert banner */}
      <div className="relative h-44 rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-900">
        {!imgErr ? (
          <img
            src={BANNER_IMG}
            alt="Sabali live outdoor sangeet concert"
            referrerPolicy="no-referrer"
            onError={() => setImgErr(true)}
            className="h-full w-full object-cover"
          />
        ) : (
          <div className="h-full w-full bg-gradient-to-r from-slate-900 via-amber-950/60 to-slate-900" />
        )}
        <div className="absolute inset-0 bg-gradient-to-t from-slate-950/85 via-slate-950/35 to-transparent flex items-end p-6">
          <div>
            <div className="font-display text-xl font-semibold text-white">
              {form.bandName || 'Sabali'}
            </div>
            <div className="text-xs text-slate-200 mt-0.5">
              {form.baseCity} · {form.performancesCompleted} · {form.recognition}
            </div>
          </div>
        </div>
      </div>

      <form
        onSubmit={handleSave}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5"
      >
        <div className="grid sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Band name</span>
            <input
              required
              value={form.bandName}
              onChange={(e) => setForm({ ...form, bandName: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Base city</span>
            <input
              required
              value={form.baseCity}
              onChange={(e) => setForm({ ...form, baseCity: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Established year</span>
            <input
              value={form.establishedYear}
              onChange={(e) => setForm({ ...form, establishedYear: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Years of experience</span>
            <input
              value={form.yearsOfExperience}
              onChange={(e) => setForm({ ...form, yearsOfExperience: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Performances completed</span>
            <input
              value={form.performancesCompleted}
              onChange={(e) => setForm({ ...form, performancesCompleted: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Recognition / awards</span>
            <input
              value={form.recognition}
              onChange={(e) => setForm({ ...form, recognition: e.target.value })}
              className={inputCls}
            />
          </label>
        </div>

        <label className="block space-y-1.5 text-xs">
          <span className="font-medium text-slate-700 dark:text-slate-300">About the band</span>
          <textarea
            rows={3}
            value={form.about}
            onChange={(e) => setForm({ ...form, about: e.target.value })}
            className={inputCls}
          />
        </label>

        <div className="grid sm:grid-cols-3 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Music genres (comma-separated)
            </span>
            <input
              value={form.genresText}
              onChange={(e) => setForm({ ...form, genresText: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Event types (comma-separated)
            </span>
            <input
              value={form.eventTypesText}
              onChange={(e) => setForm({ ...form, eventTypesText: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Band sizes (comma-separated)
            </span>
            <input
              value={form.bandSizesText}
              onChange={(e) => setForm({ ...form, bandSizesText: e.target.value })}
              className={inputCls}
            />
          </label>
        </div>

        <div className="border-t border-slate-200 dark:border-slate-800 pt-5 grid sm:grid-cols-2 gap-4">
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Contact phone</span>
            <input
              value={form.contactPhone}
              onChange={(e) => setForm({ ...form, contactPhone: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Contact email</span>
            <input
              type="email"
              value={form.contactEmail}
              onChange={(e) => setForm({ ...form, contactEmail: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Website</span>
            <input
              placeholder="https://..."
              value={form.website}
              onChange={(e) => setForm({ ...form, website: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Instagram</span>
            <input
              placeholder="https://instagram.com/..."
              value={form.instagram}
              onChange={(e) => setForm({ ...form, instagram: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">YouTube channel</span>
            <input
              placeholder="https://youtube.com/..."
              value={form.youtube}
              onChange={(e) => setForm({ ...form, youtube: e.target.value })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1.5 text-xs">
            <span className="font-medium text-slate-700 dark:text-slate-300">Other social links</span>
            <input
              value={form.otherLinks}
              onChange={(e) => setForm({ ...form, otherLinks: e.target.value })}
              className={inputCls}
            />
          </label>
        </div>

        <div className="flex items-center justify-between pt-2">
          <span className="text-xs text-slate-500 font-mono tabular-nums">
            Last updated: {new Date(profile.updatedAt).toLocaleString()}
          </span>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-2 px-5 py-2.5 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-50 transition-colors"
          >
            <Save className="h-3.5 w-3.5" />
            <span>{saving ? 'Saving...' : 'Save business details'}</span>
          </button>
        </div>
      </form>
    </div>
  );
}
