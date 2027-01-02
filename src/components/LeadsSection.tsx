import { useMemo, useState } from 'react';
import { ArrowUpDown, Download, Plus, Search, Trash2, X } from 'lucide-react';
import { apiFetch, auth, getActiveClientId } from '../lib/firebase';
import type { Lead, LeadStatus, PackageItem, TeamMember, UserRole } from '../types/sabali';

interface LeadsSectionProps {
  leads: Lead[];
  packages: PackageItem[];
  team: TeamMember[];
  currentUserRole: UserRole;
  onLeadCreated: (lead: Lead) => void;
  onLeadUpdated: (lead: Lead) => void;
  onLeadDeleted: (leadId: string) => void;
  onOpenInbox: (leadId: string) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

const STATUS_OPTIONS: LeadStatus[] = [
  'new',
  'active',
  'interested',
  'qualified',
  'negotiating',
  'booked',
  'lost',
];

export function LeadsSection({
  leads,
  packages,
  team,
  currentUserRole,
  onLeadCreated,
  onLeadUpdated,
  onLeadDeleted,
  onOpenInbox,
  onNotify,
}: LeadsSectionProps) {
  const [search, setSearch] = useState('');
  const [statusFilter, setStatusFilter] = useState<string>('all');
  const [sortBy, setSortBy] = useState<'lastConversationAt' | 'eventDate' | 'name'>(
    'lastConversationAt',
  );
  const [sortDir, setSortDir] = useState<'asc' | 'desc'>('desc');
  const [showAdd, setShowAdd] = useState(false);
  const [confirmDeleteLead, setConfirmDeleteLead] = useState<Lead | null>(null);
  const [form, setForm] = useState({
    name: '',
    phone: '',
    eventType: '',
    eventDate: '',
    city: '',
    venue: '',
    budget: '',
    requiredBandConfig: '6-piece',
    assignedTo: '',
    internalNotes: '',
  });

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return leads
      .filter((l) => {
        if (statusFilter !== 'all' && l.status !== statusFilter) return false;
        if (!q) return true;
        return (
          l.name.toLowerCase().includes(q) ||
          l.phone.includes(q) ||
          l.city.toLowerCase().includes(q) ||
          l.eventType.toLowerCase().includes(q) ||
          l.assignedTo.toLowerCase().includes(q)
        );
      })
      .sort((a, b) => {
        const av = a[sortBy] || '';
        const bv = b[sortBy] || '';
        return sortDir === 'asc' ? av.localeCompare(bv) : bv.localeCompare(av);
      });
  }, [leads, search, statusFilter, sortBy, sortDir]);

  const toggleSort = (field: typeof sortBy) => {
    if (sortBy === field) setSortDir((d) => (d === 'asc' ? 'desc' : 'asc'));
    else {
      setSortBy(field);
      setSortDir('asc');
    }
  };

  const handleExportCsv = async () => {
    try {
      const user = auth.currentUser;
      if (!user) throw new Error('Sign in required.');
      const token = await user.getIdToken();
      const clientId = getActiveClientId();
      const res = await fetch('/api/leads/export', {
        headers: {
          Authorization: `Bearer ${token}`,
          'x-client-id': clientId,
        },
      });
      if (!res.ok) throw new Error('Failed to export CSV');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `${clientId}-leads.csv`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      onNotify('Leads exported as CSV.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Export failed', 'error');
    }
  };

  const handleCreate = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ lead: Lead }>('/api/leads', {
        method: 'POST',
        body: JSON.stringify(form),
      });
      onLeadCreated(res.lead);
      setShowAdd(false);
      setForm({
        name: '',
        phone: '',
        eventType: '',
        eventDate: '',
        city: '',
        venue: '',
        budget: '',
        requiredBandConfig: '6-piece',
        assignedTo: '',
        internalNotes: '',
      });
      onNotify('Lead saved to CRM.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to create lead', 'error');
    }
  };

  const handlePatch = async (id: string, patch: Partial<Lead>) => {
    try {
      const res = await apiFetch<{ lead: Lead }>(`/api/leads/${id}`, {
        method: 'PATCH',
        body: JSON.stringify(patch),
      });
      onLeadUpdated(res.lead);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Update failed', 'error');
    }
  };

  const handleConfirmDelete = async () => {
    if (!confirmDeleteLead) return;
    try {
      await apiFetch(`/api/leads/${confirmDeleteLead.id}`, { method: 'DELETE' });
      onLeadDeleted(confirmDeleteLead.id);
      onNotify('Lead removed.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Delete failed', 'error');
    } finally {
      setConfirmDeleteLead(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Leads CRM
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            {filtered.length} of {leads.length} lead(s) shown · Synced with Google Sheets when connected
          </p>
        </div>

        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleExportCsv}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
          >
            <Download className="h-3.5 w-3.5" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={() => setShowAdd(true)}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white transition-colors"
          >
            <Plus className="h-3.5 w-3.5" />
            <span>Add lead</span>
          </button>
        </div>
      </div>

      {/* Filters toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="relative w-full md:max-w-sm">
          <Search className="h-4 w-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search name, phone, city, event, assignee..."
            className="w-full pl-9 pr-3 py-2 text-xs rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600"
          />
        </div>

        <div className="flex items-center gap-1 p-1 rounded-lg bg-slate-100 dark:bg-slate-800 overflow-x-auto">
          {['all', ...STATUS_OPTIONS].map((st) => (
            <button
              key={st}
              type="button"
              onClick={() => setStatusFilter(st)}
              className={`px-3 py-1.5 text-xs font-medium rounded-md capitalize transition-colors whitespace-nowrap shrink-0 ${
                statusFilter === st
                  ? 'bg-white dark:bg-slate-900 text-slate-900 dark:text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white'
              }`}
            >
              {st}
            </button>
          ))}
        </div>
      </div>

      {/* CRM table */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        {filtered.length === 0 ? (
          <div className="p-12 text-center">
            <p className="text-sm font-medium text-slate-900 dark:text-white">
              No leads match your current filter
            </p>
            <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
              Add a lead manually or run a simulated inquiry to populate Sabali&apos;s pipeline.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-200 dark:border-slate-800 text-left text-xs font-medium text-slate-500 dark:text-slate-400">
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('name')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>Lead &amp; WhatsApp</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('eventDate')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>Event &amp; Date</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3">Location</th>
                  <th className="px-4 py-3">Budget / Package</th>
                  <th className="px-4 py-3">Status</th>
                  <th className="px-4 py-3">Assignee</th>
                  <th className="px-4 py-3">
                    <button
                      type="button"
                      onClick={() => toggleSort('lastConversationAt')}
                      className="inline-flex items-center gap-1 hover:text-slate-900 dark:hover:text-white"
                    >
                      <span>Last Activity</span>
                      <ArrowUpDown className="h-3 w-3" />
                    </button>
                  </th>
                  <th className="px-4 py-3 text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800/80">
                {filtered.map((lead) => {
                  const pkg = packages.find((p) => p.id === lead.requiredPackageId);
                  return (
                    <tr
                      key={lead.id}
                      className="hover:bg-slate-50 dark:hover:bg-slate-800/40 transition-colors"
                    >
                      <td className="px-4 py-3">
                        <div className="font-medium text-slate-900 dark:text-white">
                          {lead.name || 'Unnamed inquiry'}
                        </div>
                        <div className="font-mono text-xs text-slate-500 dark:text-slate-400 tabular-nums">
                          +{lead.phone} · {lead.source === 'simulator' ? 'Sim' : lead.source}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                        <div>{lead.eventType || '—'}</div>
                        <div className="font-mono text-slate-500 dark:text-slate-400 tabular-nums">
                          {lead.eventDate || 'TBD'}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                        <div>{lead.city || '—'}</div>
                        <div className="text-slate-500 dark:text-slate-500 truncate max-w-[140px]">
                          {lead.venue || ''}
                        </div>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-700 dark:text-slate-300">
                        <div className="font-mono tabular-nums">{lead.budget || '—'}</div>
                        <div className="text-slate-500 dark:text-slate-500">
                          {pkg?.configuration || lead.requiredBandConfig || '—'}
                        </div>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={lead.status}
                          onChange={(e) =>
                            handlePatch(lead.id, { status: e.target.value as LeadStatus })
                          }
                          className="rounded-md border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs capitalize text-slate-900 dark:text-white"
                        >
                          {STATUS_OPTIONS.map((st) => (
                            <option key={st} value={st} className="bg-white dark:bg-slate-900">
                              {st}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3">
                        <select
                          value={lead.assignedTo}
                          onChange={(e) =>
                            handlePatch(lead.id, { assignedTo: e.target.value })
                          }
                          className="rounded-md border border-slate-200 dark:border-slate-700 bg-transparent px-2 py-1 text-xs text-slate-900 dark:text-white"
                        >
                          <option value="" className="bg-white dark:bg-slate-900">
                            Unassigned
                          </option>
                          {team.map((m) => (
                            <option
                              key={m.id}
                              value={m.name || m.email}
                              className="bg-white dark:bg-slate-900"
                            >
                              {m.name || m.email}
                            </option>
                          ))}
                        </select>
                      </td>
                      <td className="px-4 py-3 text-xs text-slate-500 dark:text-slate-400">
                        <div className="font-mono tabular-nums">
                          {new Date(lead.lastConversationAt).toLocaleDateString()}
                        </div>
                        {lead.nextFollowUpAt && (
                          <div className="text-[11px] text-amber-700 dark:text-amber-400">
                            FU: {new Date(lead.nextFollowUpAt).toLocaleDateString()}
                          </div>
                        )}
                      </td>
                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          onClick={() => onOpenInbox(lead.id)}
                          className="text-xs font-medium text-amber-700 dark:text-amber-400 hover:underline mr-3"
                        >
                          Open chat
                        </button>
                        {currentUserRole === 'admin' && (
                          <button
                            type="button"
                            onClick={() => setConfirmDeleteLead(lead)}
                            className="inline-flex items-center p-1 text-slate-400 hover:text-red-600 transition-colors"
                            aria-label="Delete lead"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                          </button>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add Lead Modal */}
      {showAdd && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <form
            onSubmit={handleCreate}
            className="w-full max-w-lg rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-semibold text-slate-900 dark:text-white">
                Add new lead
              </h2>
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="p-1 text-slate-400 hover:text-slate-700"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="grid sm:grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Customer name</span>
                <input
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">WhatsApp number *</span>
                <input
                  required
                  placeholder="9198XXXXXXXX"
                  value={form.phone}
                  onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Event type</span>
                <input
                  placeholder="Wedding Sangeet"
                  value={form.eventType}
                  onChange={(e) => setForm({ ...form, eventType: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Event date</span>
                <input
                  type="date"
                  value={form.eventDate}
                  onChange={(e) => setForm({ ...form, eventDate: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">City</span>
                <input
                  value={form.city}
                  onChange={(e) => setForm({ ...form, city: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600 dark:text-slate-400">Budget</span>
                <input
                  placeholder="e.g. 2.5L"
                  value={form.budget}
                  onChange={(e) => setForm({ ...form, budget: e.target.value })}
                  className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white"
                />
              </label>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setShowAdd(false)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white"
              >
                Save lead
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Delete Confirmation Modal */}
      {confirmDeleteLead && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4">
          <div className="w-full max-w-sm rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
            <h3 className="font-display text-base font-semibold text-slate-900 dark:text-white">
              Delete lead?
            </h3>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Remove <strong>{confirmDeleteLead.name || `+${confirmDeleteLead.phone}`}</strong> and
              all associated messages? This cannot be undone.
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDeleteLead(null)}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={handleConfirmDelete}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-red-600 hover:bg-red-700 text-white"
              >
                Delete
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
