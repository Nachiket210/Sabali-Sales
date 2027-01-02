import { useState } from 'react';
import { Calendar as CalendarIcon, Plus, RefreshCw, Save, Trash2 } from 'lucide-react';
import { apiFetch } from '../lib/firebase';
import type {
  AvailabilityCheckResult,
  CalendarEventSummary,
  CalendarSettings,
  SetupStepStatus,
} from '../types/sabali';

interface CalendarSectionProps {
  settings: CalendarSettings;
  isAdmin: boolean;
  hasGoogleToken: boolean;
  onReconnectGoogle: () => Promise<void>;
  onReconnectGoogleRedirect?: () => Promise<void>;
  onUpdated: (settings: CalendarSettings, steps: SetupStepStatus[]) => void;
  onNotify: (msg: string, type?: 'success' | 'error') => void;
}

interface CalOption {
  id: string;
  summary: string;
  primary?: boolean;
}

export function CalendarSection({
  settings,
  isAdmin,
  hasGoogleToken,
  onReconnectGoogle,
  onReconnectGoogleRedirect,
  onUpdated,
  onNotify,
}: CalendarSectionProps) {
  const [form, setForm] = useState({
    ...settings,
    slotsText: settings.slotHours.join(', '),
  });
  const [calendars, setCalendars] = useState<CalOption[]>([]);
  const [events, setEvents] = useState<CalendarEventSummary[]>([]);
  const [loadingCals, setLoadingCals] = useState(false);
  const [loadingEvents, setLoadingEvents] = useState(false);
  const [saving, setSaving] = useState(false);
  const [blackoutDate, setBlackoutDate] = useState('');
  const [blackoutReason, setBlackoutReason] = useState('');
  const [checkDate, setCheckDate] = useState('');
  const [checkCity, setCheckCity] = useState('Pune');
  const [checkResult, setCheckResult] = useState<AvailabilityCheckResult | null>(null);
  const [checking, setChecking] = useState(false);
  const [credMode, setCredMode] = useState<'service_account' | 'refresh_token'>('service_account');
  const [serviceAccountJson, setServiceAccountJson] = useState('');
  const [oauthClientId, setOauthClientId] = useState('');
  const [oauthClientSecret, setOauthClientSecret] = useState('');
  const [oauthRefreshToken, setOauthRefreshToken] = useState('');
  const [savingCreds, setSavingCreds] = useState(false);
  const [manualCalendarId, setManualCalendarId] = useState(settings.selectedCalendarId || '');
  const hasLiveAccess = hasGoogleToken || Boolean(settings.hasServerCredentials);

  const handleSaveServerCreds = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingCreds(true);
    try {
      const payload =
        credMode === 'service_account'
          ? { serviceAccountJson }
          : { oauthClientId, oauthClientSecret, oauthRefreshToken };
      const res = await apiFetch<{
        verified: boolean;
        calendarSettings: CalendarSettings;
        setupSteps: SetupStepStatus[];
      }>('/api/calendar/server-credentials', {
        method: 'PUT',
        body: JSON.stringify(payload),
      });
      setServiceAccountJson('');
      setOauthClientSecret('');
      setOauthRefreshToken('');
      onUpdated(res.calendarSettings, res.setupSteps);
      onNotify('Always-on server calendar access verified & saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not verify credentials', 'error');
    } finally {
      setSavingCreds(false);
    }
  };

  const handleRemoveServerCreds = async () => {
    try {
      const res = await apiFetch<{
        calendarSettings: CalendarSettings;
        setupSteps: SetupStepStatus[];
      }>('/api/calendar/server-credentials', { method: 'DELETE' });
      onUpdated(res.calendarSettings, res.setupSteps);
      onNotify('Removed server calendar credentials.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Failed to remove credentials', 'error');
    }
  };

  const loadCalendars = async () => {
    setLoadingCals(true);
    try {
      const res = await apiFetch<{
        calendars: CalOption[];
        calendarSettings: CalendarSettings;
        setupSteps: SetupStepStatus[];
      }>('/api/calendar/list', {}, { includeGoogleToken: true });
      setCalendars(res.calendars);
      setForm((prev) => ({
        ...prev,
        selectedCalendarId: res.calendarSettings.selectedCalendarId,
        selectedCalendarName: res.calendarSettings.selectedCalendarName,
        verified: res.calendarSettings.verified,
        lastVerifiedAt: res.calendarSettings.lastVerifiedAt,
      }));
      setManualCalendarId(res.calendarSettings.selectedCalendarId);
      onUpdated(res.calendarSettings, res.setupSteps);
      if (res.calendars.length === 0) {
        onNotify(
          'Connected, but no calendars were listed. If using a Service Account, share your calendar with its client_email or enter the Calendar ID below.',
          'error',
        );
      } else {
        onNotify(
          `Loaded ${res.calendars.length} calendar(s)${res.calendarSettings.selectedCalendarName ? ` — active: ${res.calendarSettings.selectedCalendarName}` : ''}.`,
          'success',
        );
      }
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load calendars', 'error');
    } finally {
      setLoadingCals(false);
    }
  };

  const persistSelectedCalendar = async (calendarId: string, calendarName: string) => {
    const trimmedId = calendarId.trim();
    const trimmedName = (calendarName || trimmedId).trim();
    setForm((prev) => ({
      ...prev,
      selectedCalendarId: trimmedId,
      selectedCalendarName: trimmedName,
    }));
    setManualCalendarId(trimmedId);
    try {
      const res = await apiFetch<{
        calendarSettings: CalendarSettings;
        setupSteps: SetupStepStatus[];
      }>('/api/calendar/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          selectedCalendarId: trimmedId,
          selectedCalendarName: trimmedName,
          slotHours: form.slotsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      onUpdated(res.calendarSettings, res.setupSteps);
      onNotify(
        trimmedId
          ? `Active booking calendar saved: ${trimmedName}.`
          : 'Cleared active booking calendar.',
        'success',
      );
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Could not save selected calendar', 'error');
    }
  };

  const loadEvents = async (calId?: string) => {
    const id = calId || form.selectedCalendarId;
    if (!id) return;
    setLoadingEvents(true);
    try {
      const res = await apiFetch<{ events: CalendarEventSummary[] }>(
        `/api/calendar/events?calendarId=${encodeURIComponent(id)}`,
        {},
        { includeGoogleToken: true },
      );
      setEvents(res.events);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Unable to load events', 'error');
    } finally {
      setLoadingEvents(false);
    }
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const res = await apiFetch<{
        calendarSettings: CalendarSettings;
        setupSteps: SetupStepStatus[];
      }>('/api/calendar/settings', {
        method: 'PUT',
        body: JSON.stringify({
          ...form,
          slotHours: form.slotsText
            .split(',')
            .map((s) => s.trim())
            .filter(Boolean),
        }),
      });
      onUpdated(res.calendarSettings, res.setupSteps);
      onNotify('Availability rules saved.', 'success');
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  const addBlackout = () => {
    if (!blackoutDate) return;
    setForm((prev) => ({
      ...prev,
      blackoutDates: [
        ...prev.blackoutDates,
        { id: `bo_${Date.now()}`, date: blackoutDate, reason: blackoutReason.trim() || 'Blocked' },
      ],
    }));
    setBlackoutDate('');
    setBlackoutReason('');
  };

  const removeBlackout = (id: string) => {
    setForm((prev) => ({
      ...prev,
      blackoutDates: prev.blackoutDates.filter((b) => b.id !== id),
    }));
  };

  const handleTestAvailability = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!checkDate) return;
    setChecking(true);
    try {
      const res = await apiFetch<{ result: AvailabilityCheckResult }>(
        '/api/calendar/check-availability',
        {
          method: 'POST',
          body: JSON.stringify({ date: checkDate, city: checkCity }),
        },
        { includeGoogleToken: true },
      );
      setCheckResult(res.result);
    } catch (err) {
      onNotify(err instanceof Error ? err.message : 'Check failed', 'error');
    } finally {
      setChecking(false);
    }
  };

  const inputCls =
    'w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm text-slate-900 dark:text-white focus:outline-none focus:ring-2 focus:ring-amber-600';

  return (
    <div className="space-y-6 max-w-4xl">
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-slate-900 dark:text-white">
            Google Calendar (Read-Only)
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-400">
            Select Sabali&apos;s booking calendar and define buffers, travel time, slots, and blackout dates.
          </p>
        </div>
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

      {!hasLiveAccess && (
        <div className="rounded-xl border border-amber-200 dark:border-amber-900/60 bg-amber-50 dark:bg-amber-950/30 p-4 flex flex-wrap items-center justify-between gap-3 text-xs text-amber-900 dark:text-amber-200">
          <span>
            Google Calendar live access is not active for this session. Click{' '}
            <strong>Reconnect Google</strong> (or save 24/7 server credentials below) so live checks
            can read your calendar.
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={onReconnectGoogle}
              className="px-3 py-1.5 rounded-lg bg-amber-700 text-white font-medium hover:bg-amber-800"
            >
              Reconnect Google
            </button>
            {onReconnectGoogleRedirect && (
              <button
                type="button"
                onClick={onReconnectGoogleRedirect}
                className="px-3 py-1.5 rounded-lg border border-amber-300 dark:border-amber-800 text-amber-900 dark:text-amber-200 font-medium hover:bg-amber-100 dark:hover:bg-amber-900/40"
              >
                Redirect instead
              </button>
            )}
          </div>
        </div>
      )}

      {/* Calendar Selection */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
              Booking calendar selection
            </h2>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
              Status:{' '}
              {hasLiveAccess && settings.selectedCalendarId ? (
                <span className="font-medium text-emerald-700 dark:text-emerald-400">
                  Live &amp; active ({settings.selectedCalendarName || settings.selectedCalendarId})
                  {' · '}
                  {settings.hasServerCredentials ? '24/7 server credentials' : 'this browser session'}
                </span>
              ) : settings.selectedCalendarId ? (
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  Saved ({settings.selectedCalendarName || settings.selectedCalendarId}), but live
                  access needs Reconnect Google or server credentials
                </span>
              ) : hasLiveAccess ? (
                <span className="font-medium text-amber-700 dark:text-amber-400">
                  Connected — click Load calendars to pick your booking calendar
                </span>
              ) : (
                'Not connected yet'
              )}
            </p>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={loadCalendars}
              disabled={loadingCals || !hasLiveAccess}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${loadingCals ? 'animate-spin' : ''}`} />
              <span>{loadingCals ? 'Loading...' : 'Load calendars'}</span>
            </button>
            <button
              type="button"
              onClick={() => loadEvents()}
              disabled={loadingEvents || !hasLiveAccess || !form.selectedCalendarId}
              className="inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 disabled:opacity-50"
            >
              <CalendarIcon className="h-3.5 w-3.5" />
              <span>Preview events</span>
            </button>
          </div>
        </div>

        {calendars.length > 0 ? (
          <select
            value={form.selectedCalendarId}
            onChange={(e) => {
              const found = calendars.find((c) => c.id === e.target.value);
              void persistSelectedCalendar(e.target.value, found?.summary || e.target.value);
            }}
            className={inputCls}
          >
            <option value="">Select a calendar...</option>
            {calendars.map((c) => (
              <option key={c.id} value={c.id}>
                {c.summary} {c.primary ? '(Primary)' : ''}
              </option>
            ))}
          </select>
        ) : (
          <p className="text-xs text-slate-500">
            Click <strong>Load calendars</strong> to fetch real calendars from your Google account
            {settings.hasServerCredentials ? ' (or enter a shared Calendar ID below).' : '.'}
          </p>
        )}

        {settings.hasServerCredentials && calendars.length === 0 && (
          <div className="flex flex-wrap gap-2 pt-1 text-xs">
            <input
              placeholder="Calendar ID (e.g. primary or your-email@gmail.com)"
              value={manualCalendarId}
              onChange={(e) => setManualCalendarId(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs flex-1 min-w-[220px]"
            />
            <button
              type="button"
              onClick={() => void persistSelectedCalendar(manualCalendarId, manualCalendarId)}
              disabled={!manualCalendarId.trim()}
              className="px-3 py-2 rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900 font-medium disabled:opacity-50"
            >
              Use calendar ID
            </button>
          </div>
        )}

        {events.length > 0 && (
          <div className="border-t border-slate-100 dark:border-slate-800 pt-3 space-y-2">
            <div className="text-xs font-medium text-slate-700 dark:text-slate-300">
              Upcoming events (next 60 days)
            </div>
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {events.slice(0, 8).map((ev) => (
                <div key={ev.id} className="py-2 flex items-center justify-between gap-3">
                  <div>
                    <div className="font-medium text-slate-900 dark:text-white">{ev.summary}</div>
                    {ev.location && (
                      <div className="text-slate-500">{ev.location}</div>
                    )}
                  </div>
                  <div className="font-mono text-slate-500 tabular-nums shrink-0">
                    {ev.start.slice(0, 10)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      {/* Availability Rules */}
      <div className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4">
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Duration, buffers &amp; slot rules
        </h2>
        <div className="grid sm:grid-cols-3 gap-4 text-xs">
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Performance duration (min)
            </span>
            <input
              type="number"
              min={30}
              value={form.defaultDurationMinutes}
              onChange={(e) =>
                setForm({ ...form, defaultDurationMinutes: Number(e.target.value) })
              }
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Setup buffer before (min)
            </span>
            <input
              type="number"
              min={0}
              value={form.bufferBeforeMinutes}
              onChange={(e) => setForm({ ...form, bufferBeforeMinutes: Number(e.target.value) })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Wrap-up buffer after (min)
            </span>
            <input
              type="number"
              min={0}
              value={form.bufferAfterMinutes}
              onChange={(e) => setForm({ ...form, bufferAfterMinutes: Number(e.target.value) })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Outstation travel buffer (min)
            </span>
            <input
              type="number"
              min={0}
              value={form.travelSetupMinutes}
              onChange={(e) => setForm({ ...form, travelSetupMinutes: Number(e.target.value) })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Max performances per day
            </span>
            <input
              type="number"
              min={1}
              max={5}
              value={form.maxPerformancesPerDay}
              onChange={(e) => setForm({ ...form, maxPerformancesPerDay: Number(e.target.value) })}
              className={inputCls}
            />
          </label>
          <label className="space-y-1">
            <span className="font-medium text-slate-700 dark:text-slate-300">
              Slots (comma-separated HH:MM-HH:MM)
            </span>
            <input
              value={form.slotsText}
              onChange={(e) => setForm({ ...form, slotsText: e.target.value })}
              className={inputCls}
            />
          </label>
        </div>

        {/* Blackout dates */}
        <div className="border-t border-slate-100 dark:border-slate-800 pt-4 space-y-3">
          <div className="text-xs font-medium text-slate-700 dark:text-slate-300">Blackout dates</div>
          <div className="flex flex-wrap gap-2">
            <input
              type="date"
              value={blackoutDate}
              onChange={(e) => setBlackoutDate(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs"
            />
            <input
              placeholder="Reason (e.g. Band break)"
              value={blackoutReason}
              onChange={(e) => setBlackoutReason(e.target.value)}
              className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-xs flex-1 min-w-[180px]"
            />
            <button
              type="button"
              onClick={addBlackout}
              className="inline-flex items-center gap-1 px-3 py-2 text-xs font-medium rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800"
            >
              <Plus className="h-3.5 w-3.5" />
              <span>Add</span>
            </button>
          </div>
          {form.blackoutDates.length > 0 && (
            <div className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
              {form.blackoutDates.map((b) => (
                <div key={b.id} className="py-2 flex items-center justify-between">
                  <span>
                    <strong className="font-mono tabular-nums">{b.date}</strong> · {b.reason}
                  </span>
                  <button
                    type="button"
                    onClick={() => removeBlackout(b.id)}
                    className="p-1 text-slate-400 hover:text-red-600"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Live Availability Tester */}
      <form
        onSubmit={handleTestAvailability}
        className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
      >
        <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
          Test live availability check
        </h2>
        <div className="flex flex-wrap gap-3 text-xs">
          <input
            type="date"
            required
            value={checkDate}
            onChange={(e) => setCheckDate(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm"
          />
          <input
            placeholder="City (e.g. Pune or Mumbai)"
            value={checkCity}
            onChange={(e) => setCheckCity(e.target.value)}
            className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 text-sm flex-1 min-w-[160px]"
          />
          <button
            type="submit"
            disabled={checking}
            className="px-4 py-2 text-xs font-medium rounded-lg bg-slate-900 dark:bg-slate-100 text-white dark:text-slate-900"
          >
            {checking ? 'Checking...' : 'Check date'}
          </button>
        </div>

        {checkResult && (
          <div className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 p-4 text-xs space-y-1">
            <div className="font-semibold capitalize text-slate-900 dark:text-white">
              Status: {checkResult.status.replace(/_/g, ' ')} · Source: {checkResult.source}
            </div>
            <p className="text-slate-600 dark:text-slate-300">{checkResult.message}</p>
            {checkResult.availableSlots.length > 0 && (
              <p className="text-slate-500 font-mono">
                Open slots: {checkResult.availableSlots.join(', ')}
              </p>
            )}
          </div>
        )}
      </form>

      {isAdmin && (
        <form
          onSubmit={handleSaveServerCreds}
          className="rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
            <div>
              <h2 className="font-display text-sm font-semibold text-slate-900 dark:text-white">
                Always-on calendar check for live WhatsApp webhooks
              </h2>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Browser OAuth tokens expire when you close the tab. Add encrypted read-only server credentials so live WhatsApp inquiries check real availability 24/7.
              </p>
            </div>
            <span
              className={`text-xs font-medium shrink-0 ${
                settings.hasServerCredentials
                  ? 'text-emerald-700 dark:text-emerald-400'
                  : 'text-amber-700 dark:text-amber-400'
              }`}
            >
              {settings.hasServerCredentials
                ? `Active (${settings.serverCredentialType === 'service_account' ? 'Service Account' : 'OAuth Refresh'})`
                : 'Not configured'}
            </span>
          </div>

          <div className="flex gap-2 text-xs">
            <button
              type="button"
              onClick={() => setCredMode('service_account')}
              className={`px-3 py-1.5 rounded-lg border font-medium ${
                credMode === 'service_account'
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              Service Account JSON
            </button>
            <button
              type="button"
              onClick={() => setCredMode('refresh_token')}
              className={`px-3 py-1.5 rounded-lg border font-medium ${
                credMode === 'refresh_token'
                  ? 'border-amber-600 bg-amber-50 dark:bg-amber-950/40 text-amber-800 dark:text-amber-300'
                  : 'border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-400'
              }`}
            >
              OAuth Refresh Token
            </button>
          </div>

          {credMode === 'service_account' ? (
            <label className="block space-y-1 text-xs">
              <span className="font-medium text-slate-700 dark:text-slate-300">
                Paste Google Service Account JSON (share your booking calendar read-only with its client_email)
              </span>
              <textarea
                rows={4}
                placeholder='{"type":"service_account","client_email":"...","private_key":"-----BEGIN PRIVATE KEY-----..."}'
                value={serviceAccountJson}
                onChange={(e) => setServiceAccountJson(e.target.value)}
                className="w-full rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2 font-mono text-[11px]"
              />
            </label>
          ) : (
            <div className="grid sm:grid-cols-3 gap-3 text-xs">
              <input
                placeholder="OAuth Client ID"
                value={oauthClientId}
                onChange={(e) => setOauthClientId(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              />
              <input
                type="password"
                placeholder="OAuth Client Secret"
                value={oauthClientSecret}
                onChange={(e) => setOauthClientSecret(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              />
              <input
                type="password"
                placeholder="OAuth Refresh Token"
                value={oauthRefreshToken}
                onChange={(e) => setOauthRefreshToken(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-950 px-3 py-2"
              />
            </div>
          )}

          <div className="flex items-center gap-2">
            <button
              type="submit"
              disabled={savingCreds}
              className="px-4 py-2 text-xs font-medium rounded-lg bg-amber-700 hover:bg-amber-800 text-white disabled:opacity-60"
            >
              {savingCreds ? 'Verifying...' : 'Verify & save encrypted'}
            </button>
            {settings.hasServerCredentials && (
              <button
                type="button"
                onClick={() => void handleRemoveServerCreds()}
                className="px-3 py-2 text-xs font-medium rounded-lg border border-red-200 dark:border-red-900 text-red-700 dark:text-red-400 hover:bg-red-50 dark:hover:bg-red-950/30"
              >
                Remove credentials
              </button>
            )}
          </div>
        </form>
      )}
    </div>
  );
}
