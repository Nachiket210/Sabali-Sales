import crypto from 'node:crypto';
import type {
  AvailabilityCheckResult,
  CalendarEventSummary,
  CalendarSettings,
} from '../src/types/sabali.ts';
import { getCurrentClientId, getDecryptedCalendarAuth } from './store.ts';

const tokenCache = new Map<string, { token: string; expiresAt: number }>();

function base64Url(input: string | Buffer): string {
  return Buffer.from(input).toString('base64url');
}

export async function resolveServerCalendarAccessToken(): Promise<string | undefined> {
  const clientId = getCurrentClientId();
  const cached = tokenCache.get(clientId);
  if (cached && cached.expiresAt > Date.now() + 60_000) {
    return cached.token;
  }

  const creds = getDecryptedCalendarAuth();

  // Option 1: Service Account JSON (share the target calendar read-only with client_email)
  if (creds.serviceAccountJson) {
    try {
      const sa = JSON.parse(creds.serviceAccountJson) as {
        client_email?: string;
        private_key?: string;
        token_uri?: string;
      };
      if (!sa.client_email || !sa.private_key) return undefined;
      const nowSec = Math.floor(Date.now() / 1000);
      const tokenUri = sa.token_uri || 'https://oauth2.googleapis.com/token';
      const header = base64Url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const claim = base64Url(
        JSON.stringify({
          iss: sa.client_email,
          scope: 'https://www.googleapis.com/auth/calendar.readonly',
          aud: tokenUri,
          iat: nowSec,
          exp: nowSec + 3600,
        }),
      );
      const unsigned = `${header}.${claim}`;
      const signer = crypto.createSign('RSA-SHA256');
      signer.update(unsigned);
      signer.end();
      const signature = base64Url(signer.sign(sa.private_key));
      const assertion = `${unsigned}.${signature}`;

      const res = await fetch(tokenUri, {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
          assertion,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        console.error('Google Service Account token exchange failed:', res.status, body.slice(0, 200));
        return undefined;
      }
      const data = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) return undefined;
      tokenCache.set(clientId, {
        token: data.access_token,
        expiresAt: Date.now() + (data.expires_in ?? 3000) * 1000,
      });
      return data.access_token;
    } catch (err) {
      console.error('Google Service Account token error:', err instanceof Error ? err.message : err);
      return undefined;
    }
  }

  // Option 2: OAuth Refresh Token exchange
  if (creds.oauthRefreshToken && creds.oauthClientId && creds.oauthClientSecret) {
    try {
      const res = await fetch('https://oauth2.googleapis.com/token', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          grant_type: 'refresh_token',
          refresh_token: creds.oauthRefreshToken,
          client_id: creds.oauthClientId,
          client_secret: creds.oauthClientSecret,
        }),
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        const body = await res.text().catch(() => '');
        console.error('Google OAuth refresh token exchange failed:', res.status, body.slice(0, 200));
        return undefined;
      }
      const data = (await res.json()) as { access_token?: string; expires_in?: number };
      if (!data.access_token) return undefined;
      tokenCache.set(clientId, {
        token: data.access_token,
        expiresAt: Date.now() + (data.expires_in ?? 3000) * 1000,
      });
      return data.access_token;
    } catch (err) {
      console.error('Google OAuth refresh token error:', err instanceof Error ? err.message : err);
      return undefined;
    }
  }

  return undefined;
}

export function clearServerCalendarTokenCache(clientId?: string): void {
  if (clientId) {
    tokenCache.delete(clientId);
  } else {
    tokenCache.clear();
  }
}

export interface GoogleCalendarListItem {
  id: string;
  summary: string;
  primary?: boolean;
  timeZone?: string;
  accessRole?: string;
}

export async function listGoogleCalendars(
  accessToken: string,
): Promise<GoogleCalendarListItem[]> {
  const res = await fetch('https://www.googleapis.com/calendar/v3/users/me/calendarList', {
    headers: { Authorization: `Bearer ${accessToken}` },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Calendar error (${res.status}): ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as { items?: GoogleCalendarListItem[] };
  return (data.items ?? []).map((item) => ({
    id: item.id,
    summary: item.summary,
    primary: item.primary,
    timeZone: item.timeZone,
    accessRole: item.accessRole,
  }));
}

export async function fetchCalendarEventsForRange(
  accessToken: string,
  calendarId: string,
  timeMinIso: string,
  timeMaxIso: string,
): Promise<CalendarEventSummary[]> {
  const params = new URLSearchParams({
    timeMin: timeMinIso,
    timeMax: timeMaxIso,
    singleEvents: 'true',
    orderBy: 'startTime',
    maxResults: '50',
  });
  const encodedCalId = encodeURIComponent(calendarId);
  const res = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodedCalId}/events?${params.toString()}`,
    {
      headers: { Authorization: `Bearer ${accessToken}` },
    },
  );
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Calendar events error (${res.status}): ${body.slice(0, 200)}`);
  }
  const data = (await res.json()) as {
    items?: Array<{
      id: string;
      summary?: string;
      status?: string;
      location?: string;
      start?: { dateTime?: string; date?: string };
      end?: { dateTime?: string; date?: string };
    }>;
  };
  return (data.items ?? [])
    .filter((ev) => ev.status !== 'cancelled')
    .map((ev) => ({
      id: ev.id,
      summary: ev.summary || 'Busy / Event',
      start: ev.start?.dateTime || ev.start?.date || '',
      end: ev.end?.dateTime || ev.end?.date || '',
      location: ev.location,
      status: ev.status,
    }));
}

function parseSlotToMinutes(slot: string): { startMin: number; endMin: number } | null {
  const match = slot.trim().match(/^(\d{1,2}):(\d{2})\s*-\s*(\d{1,2}):(\d{2})$/);
  if (!match) return null;
  const startMin = Number(match[1]) * 60 + Number(match[2]);
  const endMin = Number(match[3]) * 60 + Number(match[4]);
  if (Number.isNaN(startMin) || Number.isNaN(endMin) || endMin <= startMin) return null;
  return { startMin, endMin };
}

function toDayRangeIso(dateStr: string, timezone: string): { startIso: string; endIso: string } {
  // IST (+05:30) default for Pune; falls back cleanly to UTC bounds if custom timezone
  const offset = timezone === 'Asia/Kolkata' ? '+05:30' : 'Z';
  const start = new Date(`${dateStr}T00:00:00${offset}`);
  const end = new Date(`${dateStr}T23:59:59${offset}`);
  return { startIso: start.toISOString(), endIso: end.toISOString() };
}

function overlaps(aStart: number, aEnd: number, bStart: number, bEnd: number): boolean {
  return aStart < bEnd && bStart < aEnd;
}

export async function checkDateAvailability(params: {
  date: string; // YYYY-MM-DD
  city?: string;
  settings: CalendarSettings;
  googleAccessToken?: string;
  brandName?: string;
  baseCity?: string;
}): Promise<AvailabilityCheckResult> {
  const { date, city, settings, googleAccessToken, brandName, baseCity } = params;
  const label = brandName?.trim() || 'The team';
  const homeCity = (baseCity ?? 'pune').trim().toLowerCase();

  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
    return {
      date,
      city,
      status: 'calendar_not_connected',
      message: 'Please specify an exact date (YYYY-MM-DD) so we can check availability.',
      conflictingEvents: [],
      availableSlots: [],
      source: 'unverified',
    };
  }

  // 1. Always enforce blackout dates immediately
  const blackout = settings.blackoutDates.find((b) => b.date === date);
  if (blackout) {
    return {
      date,
      city,
      status: 'blackout',
      message: `${label} is blocked / unavailable on ${date}${blackout.reason ? ` (${blackout.reason})` : ''}.`,
      conflictingEvents: [],
      availableSlots: [],
      source: 'blackout_rule',
    };
  }

  // 2. Real Google Calendar read-only verification (browser token or always-on server credentials)
  const effectiveToken = googleAccessToken || (await resolveServerCalendarAccessToken());
  if (!settings.selectedCalendarId) {
    return {
      date,
      city,
      status: 'calendar_not_connected',
      message: `No booking calendar is selected yet for ${label}. Open Google Calendar settings, load your calendars, and select one.`,
      conflictingEvents: [],
      availableSlots: [],
      source: 'unverified',
    };
  }
  if (!effectiveToken) {
    return {
      date,
      city,
      status: 'calendar_not_connected',
      message: `Live Google Calendar access is not active right now (session token expired and no 24/7 server credentials saved), so availability for this date must be confirmed by the ${label} team.`,
      conflictingEvents: [],
      availableSlots: [],
      source: 'unverified',
    };
  }

  const { startIso, endIso } = toDayRangeIso(date, settings.timezone || 'Asia/Kolkata');
  const events = await fetchCalendarEventsForRange(
    effectiveToken,
    settings.selectedCalendarId,
    startIso,
    endIso,
  );

  // Check all-day events or max performances per day
  const allDayEvents = events.filter((e) => !e.start.includes('T'));
  if (allDayEvents.length > 0) {
    return {
      date,
      city,
      status: 'unavailable',
      message: `${label} already has an all-day hold/booking on ${date}.`,
      conflictingEvents: events,
      availableSlots: [],
      source: 'google_calendar',
    };
  }

  if (events.length >= settings.maxPerformancesPerDay) {
    return {
      date,
      city,
      status: 'unavailable',
      message: `${label} has already reached the maximum of ${settings.maxPerformancesPerDay} booking(s) on ${date}.`,
      conflictingEvents: events,
      availableSlots: [],
      source: 'google_calendar',
    };
  }

  const bufferBefore =
    (settings.bufferBeforeMinutes || 0) +
    (city && homeCity && !city.toLowerCase().includes(homeCity.split(',')[0].trim())
      ? settings.travelSetupMinutes || 0
      : 0);
  const bufferAfter = settings.bufferAfterMinutes || 0;

  const eventIntervals = events
    .map((e) => {
      const s = new Date(e.start).getTime();
      const en = new Date(e.end).getTime();
      if (Number.isNaN(s) || Number.isNaN(en)) return null;
      return {
        start: s - bufferBefore * 60_000,
        end: en + bufferAfter * 60_000,
      };
    })
    .filter((v): v is { start: number; end: number } => v !== null);

  const offset = settings.timezone === 'Asia/Kolkata' ? '+05:30' : 'Z';
  const availableSlots: string[] = [];

  for (const slot of settings.slotHours) {
    const parsed = parseSlotToMinutes(slot);
    if (!parsed) continue;
    const h1 = String(Math.floor(parsed.startMin / 60)).padStart(2, '0');
    const m1 = String(parsed.startMin % 60).padStart(2, '0');
    const h2 = String(Math.floor(parsed.endMin / 60)).padStart(2, '0');
    const m2 = String(parsed.endMin % 60).padStart(2, '0');
    const slotStartMs = new Date(`${date}T${h1}:${m1}:00${offset}`).getTime();
    const slotEndMs = new Date(`${date}T${h2}:${m2}:00${offset}`).getTime();

    const conflict = eventIntervals.some((iv) => overlaps(slotStartMs, slotEndMs, iv.start, iv.end));
    if (!conflict) {
      availableSlots.push(slot);
    }
  }

  if (events.length === 0) {
    return {
      date,
      city,
      status: 'available',
      message: `${label} appears open on ${date} (no conflicting bookings found on the connected calendar; final confirmation requires human approval).`,
      conflictingEvents: [],
      availableSlots: availableSlots.length > 0 ? availableSlots : settings.slotHours,
      source: 'google_calendar',
    };
  }

  if (availableSlots.length > 0) {
    return {
      date,
      city,
      status: 'partial',
      message: `${label} has ${events.length} existing booking(s) on ${date}, with open slot(s) remaining after buffers: ${availableSlots.join(', ')}. Final confirmation requires human approval.`,
      conflictingEvents: events,
      availableSlots,
      source: 'google_calendar',
    };
  }

  return {
    date,
    city,
    status: 'unavailable',
    message: `${label} is unavailable on ${date} after accounting for existing event times, setup, and travel buffers.`,
    conflictingEvents: events,
    availableSlots: [],
    source: 'google_calendar',
  };
}
