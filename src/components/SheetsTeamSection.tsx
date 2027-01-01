import { useState } from 'react';
import {
  ArrowDownToLine,
  ArrowUpFromLine,
  ExternalLink,
  FileSpreadsheet,
  Plus,
  Trash2,
} from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type {
  Lead,
  MediaAsset,
  PackageItem,
  SheetSyncState,
  TeamMember,
  UserRole,
  WebhookLog,
} from '../types/sabali';

interface SheetsTeamSectionProps {
  sheetSync: SheetSyncState;
  team: TeamMember[];
  logs: WebhookLog[];
  currentUserRole: UserRole;
  currentUserEmail: string;
  hasGoogleToken: boolean;
  onReconnectGoogle: () => Promise<void>;
  onSheetUpdated: (sync: SheetSyncState) => void;
  onPullSynced: (payload: {
    sheetSync: SheetSyncState;
    leads: Lead[];
    packages: PackageItem[];
    media: MediaAsset[];
  }) => void;
  onTeamUpdated: (team: TeamMember[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

export function SheetsTeamSection({
  sheetSync,
  team,
  logs,
  currentUserRole,
  currentUserEmail,
  hasGoogleToken,
  onReconnectGoogle,
  onSheetUpdated,
  onPullSynced,
  onTeamUpdated,
  onNotify,
}: SheetsTeamSectionProps) {
  const [newSheetTitle, setNewSheetTitle] = useState('Sabali AI Sales Assistant CRM');
  const [linkInput, setLinkInput] = useState(sheetSync.spreadsheetId ?? '');
  const [busy, setBusy] = useState(false);
  const [memberEmail, setMemberEmail] = useState('');
  const [memberName, setMemberName] = useState('');
  const [memberRole, setMemberRole] = useState<UserRole>('sales');

  const isAdmin = currentUserRole === 'admin';

  const handleCreateSheet = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ sheetSync: SheetSyncState; rowsWritten: number }>(
        '/api/sheets/create',
        { method: 'POST', body: JSON.stringify({ title: newSheetTitle }) },
        { includeGoogleToken: true },
      );
      onSheetUpdated(res.sheetSync);
      setLinkInput(res.sheetSync.spreadsheetId ?? '');
      onNotify(`Google Sheet created and synced (${res.rowsWritten} rows).`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Sheet creation failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleLinkSheet = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ sheetSync: SheetSyncState }>('/api/sheets/link', {
        method: 'POST',
        body: JSON.stringify({ spreadsheetIdOrUrl: linkInput }),
      });
      onSheetUpdated(res.sheetSync);
      onNotify('Google Sheet linked. Click Push Sync to populate tabs.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Link failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePush = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{ sheetSync: SheetSyncState; rowsWritten: number }>(
        '/api/sheets/sync-push',
        { method: 'POST' },
        { includeGoogleToken: true },
      );
      onSheetUpdated(res.sheetSync);
      onNotify(`Pushed ${res.rowsWritten} rows to your Google Sheet.`, 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Push sync failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handlePull = async () => {
    setBusy(true);
    try {
      const res = await apiFetch<{
        sheetSync: SheetSyncState;
        leads: Lead[];
        packages: PackageItem[];
        media: MediaAsset[];
        updatedLeads: number;
        updatedPackages: number;
        updatedMedia: number;
      }>('/api/sheets/sync-pull', { method: 'POST' }, { includeGoogleToken: true });
      onPullSynced(res);
      onNotify(
        `Pulled updates (${res.updatedLeads} leads, ${res.updatedPackages} packages, ${res.updatedMedia} media).`,
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Pull sync failed', 'error');
    } finally {
      setBusy(false);
    }
  };

  const handleAddMember = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const res = await apiFetch<{ team: TeamMember[] }>('/api/team', {
        method: 'POST',
        body: JSON.stringify({ email: memberEmail, name: memberName, role: memberRole }),
      });
      onTeamUpdated(res.team);
      setMemberEmail('');
      setMemberName('');
      onNotify('Team member saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to save member', 'error');
    }
  };

  const handleRemoveMember = async (id: string) => {
    try {
      const res = await apiFetch<{ team: TeamMember[] }>(`/api/team/${id}`, {
        method: 'DELETE',
      });
      onTeamUpdated(res.team);
      onNotify('Team member removed.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove member', 'error');
    }
  };

  const inputCls =
    'rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600';

  return (
    <div className="space-y-6 max-w-5xl">
      <div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
          Google Sheets, Team &amp; Logs
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
          Store and edit all Sabali CRM data in your own Google Sheet, manage sales team access, and audit webhook logs.
        </p>
      </div>

      {!hasGoogleToken && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <span>Reconnect Google to grant an active session token for Google Sheets sync.</span>
          <button
            type="button"
            onClick={onReconnectGoogle}
            className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-medium hover:bg-amber-800"
          >
            Reconnect Google
          </button>
        </div>
      )}

      {/* Google Sheets Card */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-5">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div className="flex items-start gap-3">
            <FileSpreadsheet className="h-5 w-5 text-emerald-700 dark:text-emerald-400 mt-0.5 shrink-0" />
            <div>
              <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
                {sheetSync.spreadsheetTitle || 'Sabali Google Sheet Database'}
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {sheetSync.spreadsheetId
                  ? `Connected · ID: ${sheetSync.spreadsheetId}`
                  : 'No spreadsheet connected yet. Create one with 8 organized tabs in one click.'}
              </p>
              {sheetSync.lastSyncedAt && (
                <p className="text-xs text-slate-500 mt-0.5 font-mono tabular-nums">
                  Last {sheetSync.lastSyncDirection} sync:{' '}
                  {new Date(sheetSync.lastSyncedAt).toLocaleString()}
                </p>
              )}
              {sheetSync.lastSyncError && (
                <p className="text-xs text-red-600 mt-1">{sheetSync.lastSyncError}</p>
              )}
            </div>
          </div>

          {sheetSync.spreadsheetUrl && (
            <a
              href={sheetSync.spreadsheetUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <span>Open in Google Sheets</span>
              <ExternalLink className="h-3.5 w-3.5" />
            </a>
          )}
        </div>

        <div className="grid md:grid-cols-2 gap-4 border-t border-slate-100 dark:border-slate-800 pt-4">
          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Create a new Sabali spreadsheet (8 tabs)
            </label>
            <div className="flex gap-2">
              <input
                value={newSheetTitle}
                onChange={(e) => setNewSheetTitle(e.target.value)}
                className={`${inputCls} flex-1`}
              />
              <button
                type="button"
                onClick={handleCreateSheet}
                disabled={busy || !hasGoogleToken}
                className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-50 whitespace-nowrap"
              >
                Create Sheet
              </button>
            </div>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-slate-700 dark:text-slate-300">
              Or link existing spreadsheet URL / ID
            </label>
            <div className="flex gap-2">
              <input
                placeholder="https://docs.google.com/spreadsheets/d/..."
                value={linkInput}
                onChange={(e) => setLinkInput(e.target.value)}
                className={`${inputCls} flex-1`}
              />
              <button
                type="button"
                onClick={handleLinkSheet}
                disabled={busy || !linkInput.trim()}
                className="px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
              >
                Link
              </button>
            </div>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-3 pt-1">
          <button
            type="button"
            onClick={handlePush}
            disabled={busy || !hasGoogleToken || !sheetSync.spreadsheetId}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 disabled:opacity-50"
          >
            <ArrowUpFromLine className="h-3.5 w-3.5" />
            <span>Push all data to Sheet</span>
          </button>
          <button
            type="button"
            onClick={handlePull}
            disabled={busy || !hasGoogleToken || !sheetSync.spreadsheetId}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
          >
            <ArrowDownToLine className="h-3.5 w-3.5" />
            <span>Pull edits from Sheet</span>
          </button>
          <span className="text-xs text-slate-500">
            Tabs: Leads · Conversations · BusinessProfile · Packages · Media · AISettings · FollowUps · Logs
          </span>
        </div>
      </div>

      {/* Team & Role Access */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
          Team access &amp; roles
        </h2>
        <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
          {team.map((m) => (
            <div key={m.id} className="py-2.5 flex items-center justify-between gap-3">
              <div>
                <div className="font-medium text-slate-900 dark:text-white">
                  {m.name} {m.email.toLowerCase() === currentUserEmail.toLowerCase() && '(You)'}
                </div>
                <div className="text-slate-500 font-mono">{m.email}</div>
              </div>
              <div className="flex items-center gap-3">
                <span className="capitalize font-medium text-slate-700 dark:text-slate-300">
                  {m.role}
                </span>
                {isAdmin && m.email.toLowerCase() !== currentUserEmail.toLowerCase() && (
                  <button
                    type="button"
                    onClick={() => handleRemoveMember(m.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                    aria-label="Remove team member"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>

        {isAdmin && (
          <form onSubmit={handleAddMember} className="flex flex-wrap gap-2 pt-2">
            <input
              required
              type="email"
              placeholder="Salesperson Google email"
              value={memberEmail}
              onChange={(e) => setMemberEmail(e.target.value)}
              className={`${inputCls} flex-1 min-w-[200px]`}
            />
            <input
              placeholder="Name"
              value={memberName}
              onChange={(e) => setMemberName(e.target.value)}
              className={`${inputCls} w-40`}
            />
            <select
              value={memberRole}
              onChange={(e) => setMemberRole(e.target.value as UserRole)}
              className={`${inputCls} w-28`}
            >
              <option value="sales">Sales</option>
              <option value="admin">Admin</option>
            </select>
            <button
              type="submit"
              className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </form>
        )}
      </div>

      {/* Activity & Webhook Logs */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-200 dark:border-slate-800">
          <h2 className="font-display text-base font-semibold text-slate-900 dark:text-white">
            Recent webhook &amp; automation logs
          </h2>
        </div>
        {logs.length === 0 ? (
          <div className="p-6 text-xs text-slate-500">No events logged yet.</div>
        ) : (
          <div className="overflow-x-auto max-h-80 overflow-y-auto">
            <table className="w-full text-xs">
              <tbody className="divide-y divide-slate-100 dark:divide-slate-800">
                {logs.map((lg) => (
                  <tr key={lg.id} className="hover:bg-slate-50 dark:hover:bg-slate-800/40">
                    <td className="px-5 py-2.5 font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {new Date(lg.createdAt).toLocaleTimeString()}
                    </td>
                    <td className="px-3 py-2.5 font-medium text-slate-700 dark:text-slate-300 whitespace-nowrap">
                      {lg.eventType}
                    </td>
                    <td
                      className={`px-3 py-2.5 font-medium whitespace-nowrap ${
                        lg.status === 'error'
                          ? 'text-red-600'
                          : lg.status === 'warning'
                            ? 'text-amber-700 dark:text-amber-400'
                            : 'text-emerald-700 dark:text-emerald-400'
                      }`}
                    >
                      {lg.status}
                    </td>
                    <td className="px-3 py-2.5 text-slate-700 dark:text-slate-300">
                      <div>{lg.summary}</div>
                      {lg.detail && <div className="text-slate-500 truncate max-w-md">{lg.detail}</div>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Deployment Guide */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-2 text-xs text-slate-600 dark:text-slate-400">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Deployment &amp; persistence guide
        </h2>
        <p className="leading-relaxed">
          This app runs a unified Node.js + Express backend (<code>server.ts</code>) alongside the
          React dashboard. Set <code>GEMINI_API_KEY</code>, <code>CREDENTIAL_ENCRYPTION_KEY</code>,
          and Meta variables from <code>.env.example</code> on your host (Cloud Run, Render, Fly.io,
          or Railway), then point your Meta WhatsApp webhook to{' '}
          <code>https://&lt;your-domain&gt;/api/webhook/whatsapp</code>. Because Meta webhooks run
          24/7 even when no browser is open, the server writes immediately to its local store and
          syncs cleanly with your Google Sheet whenever you push or pull from this dashboard.
        </p>
      </div>
    </div>
  );
}
