import { useState } from 'react';
import { Pencil, Plus, Trash2, X } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type { PackageItem, SetupStepStatus } from '../types/sabali';

interface PackagesSectionProps {
  packages: PackageItem[];
  onUpdated: (packages: PackageItem[], steps: SetupStepStatus[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const EMPTY_FORM = {
  name: '',
  configuration: '6-piece',
  price: '' as string,
  currency: 'INR',
  durationMinutes: 120,
  artistCount: 6,
  inclusions: '',
  exclusions: '',
  technicalRequirements: '',
  additionalCharges: '',
  available: true,
  approved: false,
};

export function PackagesSection({ packages, onUpdated, onNotify }: PackagesSectionProps) {
  const [editing, setEditing] = useState<PackageItem | null>(null);
  const [modalOpen, setModalOpen] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);

  const openNew = () => {
    setEditing(null);
    setForm(EMPTY_FORM);
    setModalOpen(true);
  };

  const openEdit = (pkg: PackageItem) => {
    setEditing(pkg);
    setForm({
      name: pkg.name,
      configuration: pkg.configuration,
      price: pkg.price !== null ? String(pkg.price) : '',
      currency: pkg.currency,
      durationMinutes: pkg.durationMinutes,
      artistCount: pkg.artistCount,
      inclusions: pkg.inclusions,
      exclusions: pkg.exclusions,
      technicalRequirements: pkg.technicalRequirements,
      additionalCharges: pkg.additionalCharges,
      available: pkg.available,
      approved: pkg.approved,
    });
    setModalOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const numericPrice = form.price.trim() ? Number(form.price) : null;
      const body = {
        ...form,
        price: numericPrice !== null && !Number.isNaN(numericPrice) ? numericPrice : null,
        durationMinutes: Number(form.durationMinutes) || 120,
        artistCount: Number(form.artistCount) || 6,
        approved: numericPrice !== null ? form.approved : false,
      };
      const res = editing
        ? await apiFetch<{ packages: PackageItem[]; setupSteps: SetupStepStatus[] }>(
            `/api/packages/${editing.id}`,
            { method: 'PUT', body: JSON.stringify(body) },
          )
        : await apiFetch<{ packages: PackageItem[]; setupSteps: SetupStepStatus[] }>(
            '/api/packages',
            { method: 'POST', body: JSON.stringify(body) },
          );
      onUpdated(res.packages, res.setupSteps);
      setModalOpen(false);
      onNotify(editing ? 'Package updated.' : 'Package added.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (pkg: PackageItem) => {
    try {
      const res = await apiFetch<{ packages: PackageItem[]; setupSteps: SetupStepStatus[] }>(
        `/api/packages/${pkg.id}`,
        { method: 'DELETE' },
      );
      onUpdated(res.packages, res.setupSteps);
      onNotify('Package deleted.', 'success');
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
            Packages &amp; Pricing
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            The AI only quotes packages with a saved price marked <strong>Approved for AI</strong>. Unapproved packages tell customers our team will confirm.
          </p>
        </div>
        <button
          type="button"
          onClick={openNew}
          className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white transition-colors whitespace-nowrap"
        >
          <Plus className="h-3.5 w-3.5" />
          <span>Add package</span>
        </button>
      </div>

      <div className="grid md:grid-cols-2 gap-5">
        {packages.map((pkg) => (
          <div
            key={pkg.id}
            className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 flex flex-col justify-between gap-4"
          >
            <div className="space-y-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="text-xs text-slate-500 dark:text-slate-400">
                    {pkg.configuration} · {pkg.artistCount} artists · {pkg.durationMinutes} min
                  </div>
                  <h2 className="mt-1 font-display text-lg font-semibold text-slate-900 dark:text-white">
                    {pkg.name}
                  </h2>
                </div>
                <div className="flex items-center gap-1 shrink-0">
                  <button
                    type="button"
                    onClick={() => openEdit(pkg)}
                    className="p-2 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800 hover:text-slate-900 dark:hover:text-white"
                    aria-label="Edit package"
                  >
                    <Pencil className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDelete(pkg)}
                    className="p-2 rounded-lg text-slate-400 hover:bg-red-50 dark:hover:bg-red-950/30 hover:text-red-600"
                    aria-label="Delete package"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              <div className="flex items-baseline justify-between border-y border-slate-100 dark:border-slate-800 py-3">
                <div className="font-mono text-2xl font-semibold text-slate-900 dark:text-white tabular-nums">
                  {pkg.price !== null
                    ? `${pkg.currency} ${pkg.price.toLocaleString('en-IN')}`
                    : 'Price pending'}
                </div>
                <div
                  className={`text-xs font-medium ${
                    pkg.approved && pkg.price !== null
                      ? 'text-emerald-700 dark:text-emerald-400'
                      : 'text-amber-700 dark:text-amber-400'
                  }`}
                >
                  {pkg.approved && pkg.price !== null
                    ? 'Approved for AI quoting'
                    : 'Draft — AI will escalate'}
                </div>
              </div>

              <div className="space-y-2 text-xs text-slate-600 dark:text-slate-300">
                <p>
                  <span className="font-medium text-slate-900 dark:text-white">Inclusions:</span>{' '}
                  {pkg.inclusions || '—'}
                </p>
                <p>
                  <span className="font-medium text-slate-900 dark:text-white">Exclusions:</span>{' '}
                  {pkg.exclusions || '—'}
                </p>
                <p>
                  <span className="font-medium text-slate-900 dark:text-white">Tech requirements:</span>{' '}
                  {pkg.technicalRequirements || '—'}
                </p>
                <p>
                  <span className="font-medium text-slate-900 dark:text-white">Additional charges:</span>{' '}
                  {pkg.additionalCharges || '—'}
                </p>
              </div>
            </div>

            <div className="text-xs text-slate-500 dark:text-slate-400">
              Status: {pkg.available ? 'Available for booking' : 'Temporarily unavailable'}
            </div>
          </div>
        ))}
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 overflow-y-auto">
          <form
            onSubmit={handleSave}
            className="w-full max-w-2xl rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4 my-8"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                {editing ? 'Edit package' : 'Add package'}
              </h2>
              <button type="button" onClick={() => setModalOpen(false)} className="p-1 text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Package name *</span>
                <input
                  required
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Configuration *</span>
                <input
                  required
                  placeholder="6-piece or 7-piece"
                  value={form.configuration}
                  onChange={(e) => setForm({ ...form, configuration: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Price (optional)</span>
                <input
                  type="number"
                  min={0}
                  placeholder="Leave blank if unapproved"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })}
                  className={inputCls}
                />
              </label>
              <div className="grid grid-cols-2 gap-2">
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Duration (min)</span>
                  <input
                    type="number"
                    min={30}
                    value={form.durationMinutes}
                    onChange={(e) =>
                      setForm({ ...form, durationMinutes: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
                <label className="space-y-1">
                  <span className="font-medium text-slate-700 dark:text-slate-300">Artists</span>
                  <input
                    type="number"
                    min={1}
                    value={form.artistCount}
                    onChange={(e) =>
                      setForm({ ...form, artistCount: Number(e.target.value) })
                    }
                    className={inputCls}
                  />
                </label>
              </div>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Inclusions</span>
                <textarea
                  rows={2}
                  value={form.inclusions}
                  onChange={(e) => setForm({ ...form, inclusions: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Exclusions</span>
                <textarea
                  rows={2}
                  value={form.exclusions}
                  onChange={(e) => setForm({ ...form, exclusions: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Technical requirements</span>
                <textarea
                  rows={2}
                  value={form.technicalRequirements}
                  onChange={(e) => setForm({ ...form, technicalRequirements: e.target.value })}
                  className={inputCls}
                />
              </label>
              <label className="space-y-1">
                <span className="font-medium text-slate-700 dark:text-slate-300">Additional charges</span>
                <textarea
                  rows={2}
                  value={form.additionalCharges}
                  onChange={(e) => setForm({ ...form, additionalCharges: e.target.value })}
                  className={inputCls}
                />
              </label>
            </div>

            <div className="flex flex-wrap gap-6 pt-1 text-xs">
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.available}
                  onChange={(e) => setForm({ ...form, available: e.target.checked })}
                  className="rounded border-slate-300 text-amber-700"
                />
                <span>Available for booking</span>
              </label>
              <label className="inline-flex items-center gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  disabled={!form.price.trim()}
                  checked={form.approved && Boolean(form.price.trim())}
                  onChange={(e) => setForm({ ...form, approved: e.target.checked })}
                  className="rounded border-slate-300 text-emerald-700"
                />
                <span>Approved for AI to quote exact price</span>
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setModalOpen(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="px-5 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-50"
              >
                {saving ? 'Saving...' : 'Save package'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
