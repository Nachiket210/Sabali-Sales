import { useState } from 'react';
import { ExternalLink, Film, Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type { MediaAsset, MediaCategory, SetupStepStatus } from '../types/sabali';

interface MediaSectionProps {
  media: MediaAsset[];
  onUpdated: (media: MediaAsset[], steps: SetupStepStatus[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const STUDIO_IMG = '/src/assets/images/sabali_studio_session_1798617083970.jpg';

const CATEGORIES: Array<{ value: MediaCategory; label: string }> = [
  { value: 'performance_video', label: 'Performance video' },
  { value: 'youtube', label: 'YouTube link' },
  { value: 'drive', label: 'Google Drive link' },
  { value: 'instagram', label: 'Instagram reel/post' },
  { value: 'artist_profile', label: 'Artist profile' },
  { value: 'event_photo', label: 'Event photo' },
  { value: 'promo_video', label: 'Promotional video' },
  { value: 'intro_video', label: 'Band intro video' },
];

export function MediaSection({ media, onUpdated, onNotify }: MediaSectionProps) {
  const [modalOpen, setModalOpen] = useState(false);
  const [filterCat, setFilterCat] = useState<string>('all');
  const [bannerErr, setBannerErr] = useState(false);
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    title: '',
    category: 'youtube' as MediaCategory,
    url: '',
    description: '',
    keywordsText: '',
    eventTypesText: '',
    active: true,
  });

  const filtered =
    filterCat === 'all' ? media : media.filter((m) => m.category === filterCat);

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await apiFetch<{ media: MediaAsset[]; setupSteps: SetupStepStatus[] }>(
        '/api/media',
        {
          method: 'POST',
          body: JSON.stringify({
            title: form.title.trim(),
            category: form.category,
            url: form.url.trim(),
            description: form.description.trim(),
            keywords: form.keywordsText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            eventTypes: form.eventTypesText
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
            active: form.active,
          }),
        },
      );
      onUpdated(res.media, res.setupSteps);
      setModalOpen(false);
      setForm({
        title: '',
        category: 'youtube',
        url: '',
        description: '',
        keywordsText: '',
        eventTypesText: '',
        active: true,
      });
      onNotify('Portfolio asset added.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id: string) => {
    try {
      const res = await apiFetch<{ media: MediaAsset[]; setupSteps: SetupStepStatus[] }>(
        `/api/media/${id}`,
        { method: 'DELETE' },
      );
      onUpdated(res.media, res.setupSteps);
      onNotify('Portfolio item removed.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed', 'error');
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600';

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Media &amp; Portfolio Library
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Assign keywords and event types so the AI shares only the 1–2 most relevant clips per inquiry.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add media link</span>
        </button>
      </div>

      <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-x-auto">
        <button
          type="button"
          onClick={() => setFilterCat('all')}
          className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
            filterCat === 'all'
              ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
              : 'text-slate-600 dark:text-slate-400'
          }`}
        >
          All ({media.length})
        </button>
        {CATEGORIES.map((c) => (
          <button
            key={c.value}
            type="button"
            onClick={() => setFilterCat(c.value)}
            className={`px-3 py-1.5 text-xs font-medium rounded-md whitespace-nowrap shrink-0 ${
              filterCat === c.value
                ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                : 'text-slate-600 dark:text-slate-400'
            }`}
          >
            {c.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden grid md:grid-cols-2">
          <div className="relative h-56 md:h-auto bg-slate-900">
            {!bannerErr ? (
              <img
                src={STUDIO_IMG}
                alt="Sabali band studio rehearsal"
                referrerPolicy="no-referrer"
                onError={() => setBannerErr(true)}
                className="h-full w-full object-cover"
              />
            ) : (
              <div className="h-full w-full bg-gradient-to-br from-slate-800 to-slate-950" />
            )}
          </div>
          <div className="p-8 flex flex-col justify-center">
            <Film className="h-7 w-7 text-amber-700 dark:text-amber-400" />
            <h2 className="mt-3 font-display text-lg font-semibold text-slate-900 dark:text-white">
              Add your first performance video or deck
            </h2>
            <p className="mt-1.5 text-xs leading-relaxed text-slate-600 dark:text-slate-400">
              Paste YouTube performance clips, Google Drive press kits, Instagram reels, or artist
              profile PDFs. Tag each with keywords like <em>sangeet, corporate, hip-hop, 7-piece</em>{' '}
              so Gemini picks the right match automatically.
            </p>
            <button
              type="button"
              onClick={() => setModalOpen(true)}
              className="mt-5 self-start inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add media link</span>
            </button>
          </div>
        </div>
      ) : (
        <div className="grid md:grid-cols-2 xl:grid-cols-3 gap-4">
          {filtered.map((item) => (
            <div
              key={item.id}
              className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 flex flex-col justify-between gap-4"
            >
              <div className="space-y-2">
                <div className="flex items-start justify-between gap-2">
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {CATEGORIES.find((c) => c.value === item.category)?.label ?? item.category}
                    {item.active ? '' : ' · Inactive'}
                  </div>
                  <button
                    type="button"
                    onClick={() => handleDelete(item.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    aria-label="Delete media"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
                <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                  {item.title}
                </h3>
                <p className="text-xs text-slate-600 dark:text-slate-400 leading-relaxed">
                  {item.description || 'No description added.'}
                </p>
                {item.keywords.length > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Keywords: {item.keywords.join(' · ')}
                  </p>
                )}
                {item.eventTypes.length > 0 && (
                  <p className="text-[11px] text-slate-500 dark:text-slate-400">
                    Events: {item.eventTypes.join(' · ')}
                  </p>
                )}
              </div>

              <a
                href={item.url}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-1.5 text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline truncate"
              >
                <span className="truncate">{item.url}</span>
                <ExternalLink className="h-3.5 w-3.5 shrink-0" />
              </a>
            </div>
          ))}
        </div>
      )}

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleSave}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Add portfolio link
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Title *</span>
                <input
                  required
                  placeholder="Sabali Live Sangeet Medley"
                  value={form.title}
                  onChange={(e) => setForm({ ...form, title: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Category *</span>
                <select
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value as MediaCategory })}
                  className={inputCls}
                >
                  {CATEGORIES.map((c) => (
                    <option key={c.value} value={c.value}>
                      {c.label}
                    </option>
                  ))}
                </select>
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">URL *</span>
                <input
                  required
                  type="url"
                  placeholder="https://youtube.com/watch?v=..."
                  value={form.url}
                  onChange={(e) => setForm({ ...form, url: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="block space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Description</span>
                <textarea
                  rows={2}
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  className={inputCls}
                />
              </label>
              <div className="grid sm:grid-cols-2 gap-3">
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Keywords (comma-separated)
                  </span>
                  <input
                    placeholder="hip-hop, bollywood, energy"
                    value={form.keywordsText}
                    onChange={(e) => setForm({ ...form, keywordsText: e.target.value })}
                    className={inputCls}
                  />
                </label>
                <label className="block space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">
                    Event types (comma-separated)
                  </span>
                  <input
                    placeholder="Wedding Sangeet, Corporate"
                    value={form.eventTypesText}
                    onChange={(e) => setForm({ ...form, eventTypesText: e.target.value })}
                    className={inputCls}
                  />
                </label>
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white"
              >
                {saving ? 'Saving...' : 'Add link'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
