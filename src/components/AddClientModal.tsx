import { useState } from 'react';
import { Building2, X } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type { ClientSummary } from '../types/sabali';

interface AddClientModalProps {
  open: boolean;
  onClose: () => void;
  onCreated: (client: ClientSummary, clients: ClientSummary[]) => void;
  onNotify: (message: string, type?: 'success' | 'error') => void;
}

export function AddClientModal({ open, onClose, onCreated, onNotify }: AddClientModalProps) {
  const [name, setName] = useState('');
  const [industry, setIndustry] = useState('');
  const [baseCity, setBaseCity] = useState('');
  const [assistantName, setAssistantName] = useState('');
  const [about, setAbout] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [contactEmail, setContactEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);

  if (!open) return null;

  const reset = () => {
    setName('');
    setIndustry('');
    setBaseCity('');
    setAssistantName('');
    setAbout('');
    setContactPhone('');
    setContactEmail('');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName.length < 2) {
      onNotify('Enter a client name (at least 2 characters).', 'error');
      return;
    }

    setSubmitting(true);
    try {
      const res = await apiFetch<{ client: ClientSummary; clients: ClientSummary[] }>(
        '/api/clients',
        {
          method: 'POST',
          body: JSON.stringify({
            name: trimmedName,
            industry: industry.trim() || undefined,
            baseCity: baseCity.trim() || undefined,
            assistantName: assistantName.trim() || undefined,
            about: about.trim() || undefined,
            contactPhone: contactPhone.trim() || undefined,
            contactEmail: contactEmail.trim() || undefined,
          }),
        },
      );
      reset();
      onCreated(res.client, res.clients);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to create client workspace.', 'error');
    } finally {
      setSubmitting(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600';

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4"
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-client-title"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="h-8 w-8 rounded-lg bg-amber-100 dark:bg-amber-950/60 flex items-center justify-center text-amber-700 dark:text-amber-400">
              <Building2 className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="add-client-title"
                className="font-display text-base font-semibold text-slate-900 dark:text-white"
              >
                Add new client workspace
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Gets its own CRM, AI personality, WhatsApp webhook, Calendar &amp; Sheet.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800"
            aria-label="Close modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          <div className="grid sm:grid-cols-2 gap-4 text-xs">
            <label className="space-y-1 sm:col-span-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Business / client name *
              </span>
              <input
                required
                autoFocus
                placeholder="e.g. Velvet Events"
                value={name}
                onChange={(e) => setName(e.target.value)}
                className={inputCls}
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Industry / category
              </span>
              <input
                placeholder="e.g. Event Management, Studio, Band"
                value={industry}
                onChange={(e) => setIndustry(e.target.value)}
                className={inputCls}
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">Base city</span>
              <input
                placeholder="e.g. Mumbai, India"
                value={baseCity}
                onChange={(e) => setBaseCity(e.target.value)}
                className={inputCls}
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                AI assistant display name
              </span>
              <input
                placeholder={name.trim() ? `${name.trim()} Sales Desk` : 'e.g. Velvet Booking Desk'}
                value={assistantName}
                onChange={(e) => setAssistantName(e.target.value)}
                className={inputCls}
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Contact phone
              </span>
              <input
                placeholder="+91 98XXXXXXXX"
                value={contactPhone}
                onChange={(e) => setContactPhone(e.target.value)}
                className={inputCls}
              />
            </label>

            <label className="space-y-1">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Contact email
              </span>
              <input
                type="email"
                placeholder="hello@client.com"
                value={contactEmail}
                onChange={(e) => setContactEmail(e.target.value)}
                className={inputCls}
              />
            </label>

            <label className="space-y-1 sm:col-span-2">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Short business description
              </span>
              <textarea
                rows={3}
                placeholder="What they offer, target customers, and unique highlights..."
                value={about}
                onChange={(e) => setAbout(e.target.value)}
                className={inputCls}
              />
            </label>
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-200 dark:border-slate-800">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-60"
            >
              {submitting ? 'Creating...' : 'Create client workspace'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
