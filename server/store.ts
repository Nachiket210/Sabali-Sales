import { AsyncLocalStorage } from 'node:async_hooks';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AIPersonality,
  AlertSettings,
  BusinessProfile,
  CalendarSettings,
  ClientSummary,
  ConversationMessage,
  DashboardStats,
  FollowUpConfig,
  Lead,
  LeadAlert,
  MediaAsset,
  PackageItem,
  SetupStepStatus,
  SheetSyncState,
  TeamMember,
  WebhookLog,
  WhatsAppPublicConfig,
} from '../src/types/sabali.ts';
import { decryptSecret, encryptSecret, safeHint } from './crypto.ts';

export interface WhatsAppStoredConfig {
  businessPhoneNumber: string;
  metaBusinessAccountId: string;
  whatsappBusinessAccountId: string;
  phoneNumberId: string;
  accessTokenEnc: string;
  appSecretEnc: string;
  verifyTokenEnc: string;
  coexistenceMode: boolean;
  verified: boolean;
  verifiedName: string | null;
  qualityRating: string | null;
  aiActive: boolean;
  lastVerifiedAt: string | null;
  lastError: string | null;
  lastTestSentAt: string | null;
}

export interface CalendarServerAuthEnc {
  serviceAccountJsonEnc?: string;
  oauthRefreshTokenEnc?: string;
  oauthClientIdEnc?: string;
  oauthClientSecretEnc?: string;
}

export interface SabaliStoreData {
  businessProfile: BusinessProfile;
  packages: PackageItem[];
  media: MediaAsset[];
  aiPersonality: AIPersonality;
  calendarSettings: CalendarSettings;
  calendarAuthEnc?: CalendarServerAuthEnc;
  followUpConfig: FollowUpConfig;
  whatsappConfig: WhatsAppStoredConfig;
  sheetSync: SheetSyncState;
  team: TeamMember[];
  leads: Lead[];
  alerts: LeadAlert[];
  alertSettings: AlertSettings;
  messages: ConversationMessage[];
  processedWaMessageIds: string[];
  logs: WebhookLog[];
}

export const DEFAULT_CLIENT_ID = 'sabali';

const DATA_DIR = process.env['VERCEL']
  ? path.join('/tmp', 'sabali-data')
  : path.resolve(process.cwd(), 'data');
const CLIENTS_DIR = path.join(DATA_DIR, 'clients');
const CLIENTS_REGISTRY_PATH = path.join(DATA_DIR, 'clients.json');

const clientStorage = new AsyncLocalStorage<string>();

export function sanitizeClientId(raw: string | undefined | null): string | null {
  if (!raw) return null;
  const cleaned = raw.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(cleaned)) return null;
  return cleaned;
}

export function slugifyClientId(name: string): string {
  const base = name
    .toLowerCase()
    .trim()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 36);
  return base || `client-${crypto.randomBytes(3).toString('hex')}`;
}

export function getCurrentClientId(): string {
  return clientStorage.getStore() ?? DEFAULT_CLIENT_ID;
}

export function runWithClient<T>(clientId: string, fn: () => T): T {
  const safeId = sanitizeClientId(clientId) ?? DEFAULT_CLIENT_ID;
  return clientStorage.run(safeId, fn);
}

function getStorePathForClient(clientId: string): string {
  if (clientId === DEFAULT_CLIENT_ID) {
    return path.join(DATA_DIR, 'sabali-store.json');
  }
  return path.join(CLIENTS_DIR, `${clientId}.json`);
}

export function genId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(6).toString('hex')}`;
}

export function normalizePhone(raw: string): string {
  const digits = raw.replace(/[^\d]/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`; // Default India country code
  return digits;
}

function nowIso(): string {
  return new Date().toISOString();
}

function createInitialStore(): SabaliStoreData {
  const ts = nowIso();
  const envAdmins = (process.env['SABALI_ADMIN_EMAILS'] ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);

  const initialTeam: TeamMember[] = envAdmins.map((email) => ({
    id: genId('usr'),
    email,
    name: email.split('@')[0],
    role: 'admin',
    active: true,
    createdAt: ts,
  }));

  return {
    businessProfile: {
      bandName: 'Sabali',
      about:
        'Sabali is a high-energy fusion and hip-hop live music band based in Pune, India, blending contemporary hip-hop, Bollywood fusion, indie rock, and live percussion for unforgettable concerts, weddings, sangeets, and corporate shows.',
      baseCity: 'Pune, India',
      yearsOfExperience: '10+ years',
      performancesCompleted: '2,000+ live performances',
      establishedYear: '2015–2016',
      recognition: 'Times of India Best Band 2019',
      genres: ['Fusion', 'Hip-Hop', 'Bollywood Live', 'Indie Rock', 'Commercial'],
      eventTypes: [
        'Wedding Sangeet',
        'Corporate Gala',
        'College Festival',
        'Concert / Live Gig',
        'Private Party',
        'Cocktail Night',
      ],
      bandSizes: ['6-piece', '7-piece'],
      contactPhone: process.env['WHATSAPP_BUSINESS_NUMBER'] ?? '',
      contactEmail: '',
      website: '',
      instagram: '',
      youtube: '',
      otherLinks: '',
      updatedAt: ts,
    },
    packages: [
      {
        id: 'pkg_6pc_starter',
        name: 'Sabali 6-Piece Live Set',
        configuration: '6-piece',
        price: null,
        currency: 'INR',
        durationMinutes: 120,
        artistCount: 6,
        inclusions:
          'Full 6-piece live fusion & hip-hop band performance, custom setlist discussion, soundcheck coordination',
        exclusions:
          'Sound/lighting production, stage setup, outstation travel, accommodation & hospitality (unless confirmed)',
        technicalRequirements:
          'Standard live band PA system, monitor wedges, vocal mics, drum kit & DI boxes (full tech rider shared post inquiry)',
        additionalCharges: 'Extra set duration, outstation travel & lodging billed separately',
        available: true,
        approved: false, // Must be explicitly priced & approved before AI quotes it
        updatedAt: ts,
      },
      {
        id: 'pkg_7pc_starter',
        name: 'Sabali 7-Piece Grand Event Set',
        configuration: '7-piece',
        price: null,
        currency: 'INR',
        durationMinutes: 150,
        artistCount: 7,
        inclusions:
          'Complete 7-piece signature fusion & hip-hop concert experience with expanded percussion/vocals and curated show flow',
        exclusions:
          'PA/lights/LED, travel outside Pune, hotel stay & artist hospitality (unless confirmed)',
        technicalRequirements:
          'Full concert-grade PA, digital console, monitor mixes, percussion/guitar/keys backline',
        additionalCharges: 'Extended performance hours, festival staging, and travel confirmed on quote',
        available: true,
        approved: false,
        updatedAt: ts,
      },
    ],
    media: [],
    aiPersonality: {
      assistantName: 'Sabali Booking Desk',
      personality:
        "You are Sabali's friendly, professional and experienced sales representative. You should sound like a real person having a WhatsApp conversation.",
      tone: 'Warm, conversational, upbeat, casual yet professional — never robotic or overly formal.',
      languagePolicy:
        'Understand English, Hindi, and Hinglish naturally. Always mirror the language and script style the customer uses (e.g. if they write Hinglish, reply in crisp Hinglish; if Hindi, reply in natural Hindi; if English, reply in warm English).',
      greeting:
        "Hey! Thanks for reaching out to Sabali 😊 We'd love to bring our live set to your event. What kind of occasion are you planning?",
      customInstructions:
        'Keep every message short (2–4 short sentences max, ideal for WhatsApp). Ask only ONE question at a time so it never feels like a form. Use emojis sparingly (0–2 max). Do not reveal you are an AI unless directly asked. Never invent prices, discounts, or calendar availability. Never confirm bookings or payment commitments — escalate those to the human team.',
      updatedAt: ts,
    },
    calendarSettings: {
      selectedCalendarId: '',
      selectedCalendarName: '',
      timezone: 'Asia/Kolkata',
      defaultDurationMinutes: 120,
      bufferBeforeMinutes: 90,
      bufferAfterMinutes: 60,
      travelSetupMinutes: 120,
      maxPerformancesPerDay: 1,
      slotHours: ['18:00-21:00', '21:30-23:30'],
      blackoutDates: [],
      verified: false,
      lastVerifiedAt: null,
    },
    followUpConfig: {
      enabled: true,
      maxAttempts: 3,
      respect24HourWindow: true,
      stopOnReply: true,
      stopOnOptOut: true,
      stopOnHumanTakeover: true,
      steps: [
        {
          id: 'fu_1',
          stepNumber: 1,
          name: 'First check-in after portfolio',
          delayHours: 6,
          message:
            'Hey {{name}}! Hope you got a chance to check out Sabali’s clips. Did any vibe stand out for your {{eventType}}? Happy to share availability whenever you’re ready 😊',
          templateName: 'sabali_portfolio_followup',
          condition: 'portfolio_sent_no_reply',
          active: true,
        },
        {
          id: 'fu_2',
          stepNumber: 2,
          name: 'Second follow-up',
          delayHours: 24,
          message:
            'Hi {{name}}, just checking back in about {{eventDate}}! Peak season dates fill up pretty fast, so let me know if you’d like us to hold a tentative check for your event.',
          templateName: 'sabali_date_checkin',
          condition: 'no_reply_after_previous',
          active: true,
        },
        {
          id: 'fu_3',
          stepNumber: 3,
          name: 'Final polite check-in',
          delayHours: 72,
          message:
            'Hey {{name}}, last quick note from Sabali! No rush at all — if you’d still like live music for your event or want a quick call with our team, just drop a message here anytime. Wishing you an awesome event!',
          templateName: 'sabali_final_checkin',
          condition: 'final_checkin',
          active: true,
        },
      ],
      updatedAt: ts,
    },
    whatsappConfig: {
      businessPhoneNumber: process.env['WHATSAPP_BUSINESS_NUMBER'] ?? '',
      metaBusinessAccountId: process.env['META_BUSINESS_ACCOUNT_ID'] ?? '',
      whatsappBusinessAccountId: process.env['WHATSAPP_BUSINESS_ACCOUNT_ID'] ?? '',
      phoneNumberId: process.env['WHATSAPP_PHONE_NUMBER_ID'] ?? '',
      accessTokenEnc: process.env['WHATSAPP_ACCESS_TOKEN']
        ? encryptSecret(process.env['WHATSAPP_ACCESS_TOKEN'])
        : '',
      appSecretEnc: process.env['WHATSAPP_APP_SECRET']
        ? encryptSecret(process.env['WHATSAPP_APP_SECRET'])
        : '',
      verifyTokenEnc: process.env['WHATSAPP_VERIFY_TOKEN']
        ? encryptSecret(process.env['WHATSAPP_VERIFY_TOKEN'])
        : '',
      coexistenceMode: false,
      verified: false,
      verifiedName: null,
      qualityRating: null,
      aiActive: false,
      lastVerifiedAt: null,
      lastError: null,
      lastTestSentAt: null,
    },
    sheetSync: {
      spreadsheetId: process.env['SABALI_GOOGLE_SHEET_ID']?.trim() || null,
      spreadsheetUrl: process.env['SABALI_GOOGLE_SHEET_ID']?.trim()
        ? `https://docs.google.com/spreadsheets/d/${process.env['SABALI_GOOGLE_SHEET_ID'].trim()}`
        : null,
      spreadsheetTitle: null,
      lastSyncedAt: null,
      lastSyncDirection: null,
      lastSyncError: null,
      autoSyncEnabled: true,
    },
    team: initialTeam,
    leads: [],
    alerts: [],
    alertSettings: {
      webhookUrl: '',
      enabled: false,
      notifyOnEscalation: true,
      notifyOnHumanTakeover: true,
      notifyOnOptOut: true,
    },
    calendarAuthEnc: {},
    messages: [],
    processedWaMessageIds: [],
    logs: [],
  };
}

export interface CreateClientInput {
  name: string;
  industry?: string;
  baseCity?: string;
  about?: string;
  assistantName?: string;
  contactPhone?: string;
  contactEmail?: string;
  slug?: string;
}

function createBlankClientStore(
  input: CreateClientInput,
  ownerEmail: string,
  ownerName: string,
): SabaliStoreData {
  const ts = nowIso();
  const name = input.name.trim();
  const city = (input.baseCity ?? '').trim();
  const industry = (input.industry ?? '').trim();
  const assistantName = (input.assistantName ?? '').trim() || `${name} Sales Desk`;
  const about =
    (input.about ?? '').trim() ||
    `${name}${industry ? ` (${industry})` : ''}${city ? ` based in ${city}` : ''}.`;

  const ownerTeam: TeamMember[] = ownerEmail
    ? [
        {
          id: genId('usr'),
          email: ownerEmail.toLowerCase().trim(),
          name: ownerName || ownerEmail.split('@')[0],
          role: 'admin',
          active: true,
          createdAt: ts,
        },
      ]
    : [];

  return {
    businessProfile: {
      bandName: name,
      about,
      baseCity: city,
      yearsOfExperience: '',
      performancesCompleted: '',
      establishedYear: '',
      recognition: '',
      genres: industry ? [industry] : [],
      eventTypes: [],
      bandSizes: [],
      contactPhone: (input.contactPhone ?? '').trim(),
      contactEmail: (input.contactEmail ?? '').trim(),
      website: '',
      instagram: '',
      youtube: '',
      otherLinks: '',
      updatedAt: ts,
    },
    packages: [],
    media: [],
    aiPersonality: {
      assistantName,
      personality: `You are ${name}'s friendly, professional and experienced sales representative. You should sound like a real person having a WhatsApp conversation.`,
      tone: 'Warm, conversational, upbeat, casual yet professional — never robotic or overly formal.',
      languagePolicy:
        'Understand English, Hindi, and Hinglish naturally. Always mirror the language and script style the customer uses.',
      greeting: `Hi! Thanks for reaching out to ${name}. How can we help you today?`,
      customInstructions:
        'Keep every message short (2–4 short sentences max, ideal for WhatsApp). Ask only ONE question at a time so it never feels like a form. Use emojis sparingly (0–2 max). Do not reveal you are an AI unless directly asked. Never invent prices, discounts, or calendar availability. Never confirm bookings or payment commitments — escalate those to the human team.',
      updatedAt: ts,
    },
    calendarSettings: {
      selectedCalendarId: '',
      selectedCalendarName: '',
      timezone: 'Asia/Kolkata',
      defaultDurationMinutes: 60,
      bufferBeforeMinutes: 30,
      bufferAfterMinutes: 30,
      travelSetupMinutes: 0,
      maxPerformancesPerDay: 3,
      slotHours: ['10:00-13:00', '14:00-18:00', '18:00-21:00'],
      blackoutDates: [],
      verified: false,
      lastVerifiedAt: null,
    },
    followUpConfig: {
      enabled: true,
      maxAttempts: 3,
      respect24HourWindow: true,
      stopOnReply: true,
      stopOnOptOut: true,
      stopOnHumanTakeover: true,
      steps: [
        {
          id: 'fu_1',
          stepNumber: 1,
          name: 'First check-in',
          delayHours: 6,
          message: `Hi {{name}}! Hope you got a chance to review details from ${name}. Let us know if you have any questions or would like to check availability!`,
          templateName: 'client_first_followup',
          condition: 'portfolio_sent_no_reply',
          active: true,
        },
        {
          id: 'fu_2',
          stepNumber: 2,
          name: 'Second follow-up',
          delayHours: 24,
          message:
            'Hi {{name}}, just checking back in! Let us know if you would like to take this forward or speak with our team.',
          templateName: 'client_second_checkin',
          condition: 'no_reply_after_previous',
          active: true,
        },
        {
          id: 'fu_3',
          stepNumber: 3,
          name: 'Final polite check-in',
          delayHours: 72,
          message: `Hey {{name}}, one last quick note from ${name}. No rush at all — just drop a message here anytime you're ready!`,
          templateName: 'client_final_checkin',
          condition: 'final_checkin',
          active: true,
        },
      ],
      updatedAt: ts,
    },
    whatsappConfig: {
      businessPhoneNumber: '',
      metaBusinessAccountId: '',
      whatsappBusinessAccountId: '',
      phoneNumberId: '',
      accessTokenEnc: '',
      appSecretEnc: '',
      verifyTokenEnc: '',
      coexistenceMode: false,
      verified: false,
      verifiedName: null,
      qualityRating: null,
      aiActive: false,
      lastVerifiedAt: null,
      lastError: null,
      lastTestSentAt: null,
    },
    sheetSync: {
      spreadsheetId: null,
      spreadsheetUrl: null,
      spreadsheetTitle: null,
      lastSyncedAt: null,
      lastSyncDirection: null,
      lastSyncError: null,
      autoSyncEnabled: true,
    },
    team: ownerTeam,
    leads: [],
    alerts: [],
    alertSettings: {
      webhookUrl: '',
      enabled: false,
      notifyOnEscalation: true,
      notifyOnHumanTakeover: true,
      notifyOnOptOut: true,
    },
    calendarAuthEnc: {},
    messages: [],
    processedWaMessageIds: [],
    logs: [],
  };
}

const storeCache = new Map<string, SabaliStoreData>();
let cachedClientsRegistry: ClientSummary[] | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
  if (!fs.existsSync(CLIENTS_DIR)) {
    fs.mkdirSync(CLIENTS_DIR, { recursive: true });
  }
}

function defaultSabaliSummary(): ClientSummary {
  return {
    id: DEFAULT_CLIENT_ID,
    name: 'Sabali',
    industry: 'Live Music Band',
    baseCity: 'Pune, India',
    createdAt: '2026-01-01T00:00:00.000Z',
    isDefault: true,
  };
}

function loadClientsRegistry(): ClientSummary[] {
  if (cachedClientsRegistry) return cachedClientsRegistry;
  ensureDataDir();
  if (fs.existsSync(CLIENTS_REGISTRY_PATH)) {
    try {
      const raw = fs.readFileSync(CLIENTS_REGISTRY_PATH, 'utf8');
      const parsed = JSON.parse(raw) as unknown;
      if (Array.isArray(parsed)) {
        const list = parsed.filter(
          (c): c is ClientSummary =>
            Boolean(c) &&
            typeof c === 'object' &&
            typeof (c as ClientSummary).id === 'string' &&
            Boolean(sanitizeClientId((c as ClientSummary).id)) &&
            typeof (c as ClientSummary).name === 'string',
        );
        if (!list.some((c) => c.id === DEFAULT_CLIENT_ID)) {
          list.unshift(defaultSabaliSummary());
        }
        cachedClientsRegistry = list;
        return list;
      }
    } catch (err) {
      console.error('Failed to read clients registry, re-initializing:', err);
    }
  }
  cachedClientsRegistry = [defaultSabaliSummary()];
  saveClientsRegistry(cachedClientsRegistry);
  return cachedClientsRegistry;
}

function saveClientsRegistry(list: ClientSummary[]): void {
  ensureDataDir();
  cachedClientsRegistry = list;
  const tmpPath = `${CLIENTS_REGISTRY_PATH}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(tmpPath, CLIENTS_REGISTRY_PATH);
}

export function clientExists(clientId: string): boolean {
  const safeId = sanitizeClientId(clientId);
  if (!safeId) return false;
  return loadClientsRegistry().some((c) => c.id === safeId);
}

function loadStoreForClientId(clientId: string): SabaliStoreData {
  const safeId = sanitizeClientId(clientId) ?? DEFAULT_CLIENT_ID;
  const existing = storeCache.get(safeId);
  if (existing) return existing;

  ensureDataDir();
  const storePath = getStorePathForClient(safeId);
  const registryEntry = loadClientsRegistry().find((c) => c.id === safeId);
  const makeDefaults = () =>
    safeId === DEFAULT_CLIENT_ID
      ? createInitialStore()
      : createBlankClientStore(
          {
            name: registryEntry?.name || safeId,
            industry: registryEntry?.industry || '',
            baseCity: registryEntry?.baseCity || '',
          },
          '',
          '',
        );

  if (fs.existsSync(storePath)) {
    try {
      const raw = fs.readFileSync(storePath, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SabaliStoreData>;
      const defaults = makeDefaults();
      const merged: SabaliStoreData = {
        ...defaults,
        ...parsed,
        businessProfile: { ...defaults.businessProfile, ...(parsed.businessProfile ?? {}) },
        aiPersonality: { ...defaults.aiPersonality, ...(parsed.aiPersonality ?? {}) },
        calendarSettings: { ...defaults.calendarSettings, ...(parsed.calendarSettings ?? {}) },
        followUpConfig: { ...defaults.followUpConfig, ...(parsed.followUpConfig ?? {}) },
        whatsappConfig: { ...defaults.whatsappConfig, ...(parsed.whatsappConfig ?? {}) },
        sheetSync: { ...defaults.sheetSync, ...(parsed.sheetSync ?? {}) },
        packages: Array.isArray(parsed.packages) ? parsed.packages : defaults.packages,
        media: Array.isArray(parsed.media) ? parsed.media : defaults.media,
        team: Array.isArray(parsed.team) ? parsed.team : defaults.team,
        leads: Array.isArray(parsed.leads) ? parsed.leads : [],
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts : [],
        alertSettings: { ...defaults.alertSettings, ...(parsed.alertSettings ?? {}) },
        calendarAuthEnc: { ...(parsed.calendarAuthEnc ?? {}) },
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        processedWaMessageIds: Array.isArray(parsed.processedWaMessageIds)
          ? parsed.processedWaMessageIds
          : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
      storeCache.set(safeId, merged);
      return merged;
    } catch (err) {
      console.error(`Failed to read store for client "${safeId}", initializing defaults:`, err);
    }
  }

  const fresh = makeDefaults();
  storeCache.set(safeId, fresh);
  saveStoreForClientId(safeId);
  return fresh;
}

function saveStoreForClientId(clientId: string): void {
  const safeId = sanitizeClientId(clientId) ?? DEFAULT_CLIENT_ID;
  const data = storeCache.get(safeId);
  if (!data) return;
  ensureDataDir();
  if (data.processedWaMessageIds.length > 5000) {
    data.processedWaMessageIds = data.processedWaMessageIds.slice(-4000);
  }
  if (data.logs.length > 500) {
    data.logs = data.logs.slice(0, 500);
  }
  const storePath = getStorePathForClient(safeId);
  const tmpPath = `${storePath}.${process.pid}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  fs.renameSync(tmpPath, storePath);
}

export function loadStore(): SabaliStoreData {
  return loadStoreForClientId(getCurrentClientId());
}

export function saveStore(): void {
  saveStoreForClientId(getCurrentClientId());
}

const DEFAULT_PLATFORM_ADMIN_EMAILS = ['deodikarnachiket@gmail.com'];

export function isPlatformAdminEmail(email: string): boolean {
  const normalized = email.toLowerCase().trim();
  if (!normalized) return false;
  if (DEFAULT_PLATFORM_ADMIN_EMAILS.includes(normalized)) return true;

  const envAdmins = (process.env['SABALI_ADMIN_EMAILS'] ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (envAdmins.includes(normalized)) return true;

  const defaultStore = loadStoreForClientId(DEFAULT_CLIENT_ID);
  return defaultStore.team.some(
    (m) => m.active && m.role === 'admin' && m.email.toLowerCase() === normalized,
  );
}

export function listAllClientIds(): string[] {
  return loadClientsRegistry().map((c) => c.id);
}

export function getPublicCalendarSettings(): CalendarSettings {
  const store = loadStore();
  const isDefault = getCurrentClientId() === DEFAULT_CLIENT_ID;
  const auth = store.calendarAuthEnc ?? {};
  const envSa = isDefault ? (process.env['GOOGLE_SERVICE_ACCOUNT_JSON'] ?? '').trim() : '';
  const envRt = isDefault ? (process.env['GOOGLE_OAUTH_REFRESH_TOKEN'] ?? '').trim() : '';
  const envCid = isDefault ? (process.env['GOOGLE_OAUTH_CLIENT_ID'] ?? '').trim() : '';
  const envCs = isDefault ? (process.env['GOOGLE_OAUTH_CLIENT_SECRET'] ?? '').trim() : '';

  const hasServiceAccount = Boolean(auth.serviceAccountJsonEnc || envSa);
  const hasRefreshToken = Boolean(
    (auth.oauthRefreshTokenEnc && auth.oauthClientIdEnc && auth.oauthClientSecretEnc) ||
      (envRt && envCid && envCs),
  );
  return {
    ...store.calendarSettings,
    hasServerCredentials: hasServiceAccount || hasRefreshToken,
    serverCredentialType: hasServiceAccount
      ? 'service_account'
      : hasRefreshToken
        ? 'refresh_token'
        : null,
  };
}

export function getDecryptedCalendarAuth(): {
  serviceAccountJson: string;
  oauthRefreshToken: string;
  oauthClientId: string;
  oauthClientSecret: string;
} {
  const isDefault = getCurrentClientId() === DEFAULT_CLIENT_ID;
  const auth = loadStore().calendarAuthEnc ?? {};
  const envSa = isDefault ? (process.env['GOOGLE_SERVICE_ACCOUNT_JSON'] ?? '').trim() : '';
  const envRt = isDefault ? (process.env['GOOGLE_OAUTH_REFRESH_TOKEN'] ?? '').trim() : '';
  const envCid = isDefault ? (process.env['GOOGLE_OAUTH_CLIENT_ID'] ?? '').trim() : '';
  const envCs = isDefault ? (process.env['GOOGLE_OAUTH_CLIENT_SECRET'] ?? '').trim() : '';

  return {
    serviceAccountJson: auth.serviceAccountJsonEnc
      ? decryptSecret(auth.serviceAccountJsonEnc)
      : envSa,
    oauthRefreshToken: auth.oauthRefreshTokenEnc
      ? decryptSecret(auth.oauthRefreshTokenEnc)
      : envRt,
    oauthClientId: auth.oauthClientIdEnc ? decryptSecret(auth.oauthClientIdEnc) : envCid,
    oauthClientSecret: auth.oauthClientSecretEnc
      ? decryptSecret(auth.oauthClientSecretEnc)
      : envCs,
  };
}

function enrichSummary(entry: ClientSummary): ClientSummary {
  const st = loadStoreForClientId(entry.id);
  return {
    ...entry,
    name: st.businessProfile.bandName || entry.name,
    baseCity: st.businessProfile.baseCity || entry.baseCity,
    isDefault: entry.id === DEFAULT_CLIENT_ID,
    leadCount: st.leads.length,
    aiActive: st.whatsappConfig.aiActive && st.whatsappConfig.verified,
    whatsappVerified: st.whatsappConfig.verified,
    unresolvedAlerts: (st.alerts ?? []).filter((a) => !a.resolved).length,
  };
}

export function getClientSummary(clientId: string): ClientSummary {
  const safeId = sanitizeClientId(clientId) ?? DEFAULT_CLIENT_ID;
  const entry =
    loadClientsRegistry().find((c) => c.id === safeId) ?? defaultSabaliSummary();
  return enrichSummary(entry);
}

export function listClientsForUser(email: string): ClientSummary[] {
  const normalized = email.toLowerCase().trim();
  const isOwner = isPlatformAdminEmail(normalized);
  return loadClientsRegistry()
    .filter((entry) => {
      if (isOwner) return true;
      const st = loadStoreForClientId(entry.id);
      return st.team.some((m) => m.active && m.email.toLowerCase() === normalized);
    })
    .map(enrichSummary);
}

export function createClient(
  input: CreateClientInput,
  ownerEmail: string,
  ownerName: string,
): ClientSummary {
  const registry = loadClientsRegistry();
  const baseSlug = sanitizeClientId(input.slug) ?? slugifyClientId(input.name);
  let candidate = baseSlug;
  let suffix = 2;
  while (registry.some((c) => c.id === candidate)) {
    const tail = `-${suffix}`;
    candidate = `${baseSlug.slice(0, 48 - tail.length)}${tail}`;
    suffix += 1;
  }

  const summary: ClientSummary = {
    id: candidate,
    name: input.name.trim(),
    industry: (input.industry ?? '').trim(),
    baseCity: (input.baseCity ?? '').trim(),
    createdAt: nowIso(),
    isDefault: false,
  };

  const blankStore = createBlankClientStore(input, ownerEmail, ownerName);
  storeCache.set(candidate, blankStore);
  saveStoreForClientId(candidate);
  saveClientsRegistry([...registry, summary]);
  return enrichSummary(summary);
}

export function updateClientMeta(
  clientId: string,
  patch: Partial<Pick<ClientSummary, 'name' | 'industry' | 'baseCity'>>,
): ClientSummary | null {
  const safeId = sanitizeClientId(clientId);
  if (!safeId) return null;
  const registry = loadClientsRegistry();
  const idx = registry.findIndex((c) => c.id === safeId);
  if (idx === -1) return null;
  const updated: ClientSummary = {
    ...registry[idx],
    ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
    ...(patch.industry !== undefined ? { industry: patch.industry.trim() } : {}),
    ...(patch.baseCity !== undefined ? { baseCity: patch.baseCity.trim() } : {}),
  };
  const next = [...registry];
  next[idx] = updated;
  saveClientsRegistry(next);
  return enrichSummary(updated);
}

export function deleteClient(clientId: string): boolean {
  const safeId = sanitizeClientId(clientId);
  if (!safeId || safeId === DEFAULT_CLIENT_ID) return false;
  const registry = loadClientsRegistry();
  if (!registry.some((c) => c.id === safeId)) return false;

  saveClientsRegistry(registry.filter((c) => c.id !== safeId));
  storeCache.delete(safeId);
  const storePath = getStorePathForClient(safeId);
  if (fs.existsSync(storePath)) {
    fs.unlinkSync(storePath);
  }
  return true;
}

export function ensureTeamMemberForUser(email: string, name: string): TeamMember | null {
  const clientId = getCurrentClientId();
  const store = loadStore();
  const normalized = email.toLowerCase().trim();
  if (!normalized) return null;

  const existing = store.team.find((m) => m.email.toLowerCase() === normalized);
  if (existing) {
    if (!existing.active) return null;
    return existing;
  }

  // First authenticated user on default client claims the platform Admin seat
  if (clientId === DEFAULT_CLIENT_ID && store.team.length === 0) {
    const admin: TeamMember = {
      id: genId('usr'),
      email: normalized,
      name: name || normalized.split('@')[0],
      role: 'admin',
      active: true,
      createdAt: nowIso(),
    };
    store.team.push(admin);
    saveStore();
    return admin;
  }

  // Platform admins (SABALI_ADMIN_EMAILS or active admins on default Sabali client) have admin access to every client
  if (isPlatformAdminEmail(normalized)) {
    const admin: TeamMember = {
      id: genId('usr'),
      email: normalized,
      name: name || normalized.split('@')[0],
      role: 'admin',
      active: true,
      createdAt: nowIso(),
    };
    store.team.push(admin);
    saveStore();
    return admin;
  }

  return null;
}

export function addLog(entry: Omit<WebhookLog, 'id' | 'createdAt'>): WebhookLog {
  const store = loadStore();
  const log: WebhookLog = {
    id: genId('log'),
    createdAt: nowIso(),
    ...entry,
  };
  store.logs.unshift(log);
  if (store.logs.length > 500) store.logs.length = 500;
  saveStore();
  return log;
}

export function getDecryptedWhatsAppSecrets() {
  const clientId = getCurrentClientId();
  const store = loadStore();
  const cfg = store.whatsappConfig;
  const allowEnvFallback = clientId === DEFAULT_CLIENT_ID;
  return {
    businessPhoneNumber:
      cfg.businessPhoneNumber || (allowEnvFallback ? process.env['WHATSAPP_BUSINESS_NUMBER'] || '' : ''),
    metaBusinessAccountId:
      cfg.metaBusinessAccountId ||
      (allowEnvFallback ? process.env['META_BUSINESS_ACCOUNT_ID'] || '' : ''),
    whatsappBusinessAccountId:
      cfg.whatsappBusinessAccountId ||
      (allowEnvFallback ? process.env['WHATSAPP_BUSINESS_ACCOUNT_ID'] || '' : ''),
    phoneNumberId:
      cfg.phoneNumberId || (allowEnvFallback ? process.env['WHATSAPP_PHONE_NUMBER_ID'] || '' : ''),
    accessToken:
      decryptSecret(cfg.accessTokenEnc) ||
      (allowEnvFallback ? process.env['WHATSAPP_ACCESS_TOKEN'] || '' : ''),
    appSecret:
      decryptSecret(cfg.appSecretEnc) ||
      (allowEnvFallback ? process.env['WHATSAPP_APP_SECRET'] || '' : ''),
    verifyToken:
      decryptSecret(cfg.verifyTokenEnc) ||
      (allowEnvFallback ? process.env['WHATSAPP_VERIFY_TOKEN'] || '' : ''),
  };
}

export function getPublicWhatsAppConfig(): WhatsAppPublicConfig {
  const clientId = getCurrentClientId();
  const store = loadStore();
  const cfg = store.whatsappConfig;
  const secrets = getDecryptedWhatsAppSecrets();
  const baseUrl = (process.env['APP_URL'] ?? '').replace(/\/+$/, '');
  const webhookPath =
    clientId === DEFAULT_CLIENT_ID
      ? '/api/webhook/whatsapp'
      : `/api/webhook/whatsapp/${clientId}`;
  return {
    businessPhoneNumber: secrets.businessPhoneNumber,
    metaBusinessAccountId: secrets.metaBusinessAccountId,
    whatsappBusinessAccountId: secrets.whatsappBusinessAccountId,
    phoneNumberId: secrets.phoneNumberId,
    hasAccessToken: Boolean(secrets.accessToken),
    hasAppSecret: Boolean(secrets.appSecret),
    hasVerifyToken: Boolean(secrets.verifyToken),
    verifyTokenHint: safeHint(secrets.verifyToken),
    coexistenceMode: cfg.coexistenceMode,
    verified: cfg.verified,
    verifiedName: cfg.verifiedName,
    qualityRating: cfg.qualityRating,
    aiActive: cfg.aiActive,
    lastVerifiedAt: cfg.lastVerifiedAt,
    lastError: cfg.lastError,
    lastTestSentAt: cfg.lastTestSentAt,
    webhookUrl: baseUrl ? `${baseUrl}${webhookPath}` : webhookPath,
  };
}

export function computeDashboardStats(): DashboardStats {
  const store = loadStore();
  const leads = store.leads;
  const totalInquiries = leads.length;
  const newLeads = leads.filter((l) => l.status === 'new').length;
  const activeConversations = leads.filter(
    (l) => l.status === 'active' || l.status === 'interested' || l.status === 'negotiating',
  ).length;
  const qualifiedLeads = leads.filter((l) => l.status === 'qualified').length;
  const bookingsConfirmed = leads.filter((l) => l.status === 'booked').length;
  const humanTakeoverCount = leads.filter((l) => l.aiPaused).length;
  const followUpsPending = leads.filter((l) => {
    if (l.optOut || l.aiPaused || l.status === 'booked' || l.status === 'lost') return false;
    if (!l.nextFollowUpAt) return false;
    return l.followUpCount < store.followUpConfig.maxAttempts;
  }).length;
  const conversionRate =
    totalInquiries > 0 ? Math.round((bookingsConfirmed / totalInquiries) * 1000) / 10 : 0;

  // Daily stats for last 14 days
  const today = new Date();
  const dailyMap = new Map<string, { inquiries: number; qualified: number; booked: number }>();
  for (let i = 13; i >= 0; i--) {
    const d = new Date(today);
    d.setDate(today.getDate() - i);
    const key = d.toISOString().slice(0, 10);
    dailyMap.set(key, { inquiries: 0, qualified: 0, booked: 0 });
  }
  for (const lead of leads) {
    const key = lead.createdAt.slice(0, 10);
    const entry = dailyMap.get(key);
    if (entry) {
      entry.inquiries += 1;
      if (lead.status === 'qualified' || lead.status === 'negotiating') entry.qualified += 1;
      if (lead.status === 'booked') entry.booked += 1;
    }
  }
  const dailyStats = Array.from(dailyMap.entries()).map(([date, val]) => ({
    date: date.slice(5), // MM-DD
    ...val,
  }));

  // Monthly stats for last 6 months
  const monthlyMap = new Map<string, { inquiries: number; qualified: number; booked: number }>();
  for (let i = 5; i >= 0; i--) {
    const d = new Date(today.getFullYear(), today.getMonth() - i, 1);
    const key = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    monthlyMap.set(key, { inquiries: 0, qualified: 0, booked: 0 });
  }
  for (const lead of leads) {
    const key = lead.createdAt.slice(0, 7);
    const entry = monthlyMap.get(key);
    if (entry) {
      entry.inquiries += 1;
      if (lead.status === 'qualified' || lead.status === 'negotiating') entry.qualified += 1;
      if (lead.status === 'booked') entry.booked += 1;
    }
  }
  const monthlyStats = Array.from(monthlyMap.entries()).map(([month, val]) => ({
    month,
    ...val,
  }));

  return {
    totalInquiries,
    newLeads,
    activeConversations,
    qualifiedLeads,
    bookingsConfirmed,
    followUpsPending,
    conversionRate,
    humanTakeoverCount,
    dailyStats,
    monthlyStats,
  };
}

export function computeSetupSteps(): SetupStepStatus[] {
  const store = loadStore();
  const waPub = getPublicWhatsAppConfig();
  const hasAdmin = store.team.some((m) => m.role === 'admin' && m.active);
  const profileReady = Boolean(
    store.businessProfile.bandName &&
      store.businessProfile.baseCity &&
      store.businessProfile.about &&
      store.businessProfile.performancesCompleted,
  );
  const waCredsEntered = Boolean(
    waPub.phoneNumberId && waPub.hasAccessToken && waPub.hasVerifyToken,
  );
  const approvedPackages = store.packages.filter((p) => p.approved && p.price !== null).length;
  const activeMedia = store.media.filter((m) => m.active).length;
  const personalityReady = Boolean(
    store.aiPersonality.personality && store.aiPersonality.greeting,
  );
  const followUpsReady =
    store.followUpConfig.steps.filter((s) => s.active).length > 0 &&
    store.followUpConfig.maxAttempts > 0;
  const calendarSelected = Boolean(store.calendarSettings.selectedCalendarId);
  const calendarVerified = store.calendarSettings.verified && calendarSelected;

  const brandLabel = store.businessProfile.bandName || 'Client';
  return [
    {
      id: 'admin',
      stepNumber: 1,
      title: 'Create administrator account',
      description: `Sign in with Google to claim admin access for ${brandLabel} CRM.`,
      status: hasAdmin ? 'completed' : 'pending',
      detail: hasAdmin
        ? `Admin active (${store.team.find((m) => m.role === 'admin')?.email})`
        : 'Sign in required',
      targetSection: 'sheets',
    },
    {
      id: 'business',
      stepNumber: 2,
      title: `Enter ${brandLabel} business details`,
      description: 'Brand profile, base city, experience, services, and socials.',
      status: profileReady ? 'completed' : 'pending',
      detail: profileReady
        ? `${store.businessProfile.bandName} · ${store.businessProfile.baseCity}`
        : 'Complete required profile fields',
      targetSection: 'business',
    },
    {
      id: 'wa_connect',
      stepNumber: 3,
      title: 'Connect WhatsApp Business through Meta',
      description: 'Enter Meta Business ID, WABA ID, Phone Number ID, and permanent token.',
      status: waCredsEntered ? 'completed' : waPub.lastError ? 'failed' : 'pending',
      detail: waCredsEntered
        ? 'Credentials saved securely on server'
        : waPub.lastError
          ? waPub.lastError
          : 'Waiting for Meta API credentials',
      targetSection: 'whatsapp',
    },
    {
      id: 'wa_verify',
      stepNumber: 4,
      title: 'Verify the WhatsApp number',
      description: 'Live Meta Graph API check confirming your phone number status.',
      status: waPub.verified ? 'completed' : waPub.lastError ? 'failed' : 'pending',
      detail: waPub.verified
        ? `Verified: ${waPub.verifiedName || waPub.businessPhoneNumber}`
        : waPub.lastError
          ? 'Verification failed — check token and Phone Number ID'
          : 'Not verified with Meta yet',
      targetSection: 'whatsapp',
    },
    {
      id: 'cal_connect',
      stepNumber: 5,
      title: 'Connect Google Calendar',
      description: `Grant read-only access to list ${brandLabel} booking calendars.`,
      status: calendarVerified ? 'completed' : 'pending',
      detail: calendarVerified
        ? 'Google Calendar read-only access verified'
        : 'Open Google Calendar section and load your calendars',
      targetSection: 'calendar',
    },
    {
      id: 'cal_select',
      stepNumber: 6,
      title: 'Select the availability calendar',
      description: 'Choose the exact calendar and set durations, buffers, and blackouts.',
      status: calendarSelected ? 'completed' : 'pending',
      detail: calendarSelected
        ? `Selected: ${store.calendarSettings.selectedCalendarName || store.calendarSettings.selectedCalendarId}`
        : 'No booking calendar selected yet',
      targetSection: 'calendar',
    },
    {
      id: 'packages',
      stepNumber: 7,
      title: 'Enter packages and pricing',
      description: 'Approve at least one package price so the AI can quote accurately.',
      status: approvedPackages > 0 ? 'completed' : 'pending',
      detail:
        approvedPackages > 0
          ? `${approvedPackages} approved package(s) ready to quote`
          : `${store.packages.length} draft package(s) — enter & approve prices`,
      targetSection: 'packages',
    },
    {
      id: 'media',
      stepNumber: 8,
      title: 'Upload portfolio videos and links',
      description: 'Add YouTube, Drive, Instagram, promo, or photo links with keywords.',
      status: activeMedia > 0 ? 'completed' : 'pending',
      detail:
        activeMedia > 0
          ? `${activeMedia} active portfolio asset(s)`
          : 'Add at least one video or portfolio link',
      targetSection: 'media',
    },
    {
      id: 'personality',
      stepNumber: 9,
      title: 'Configure AI personality',
      description: 'Customize tone, English/Hindi/Hinglish policy, greeting, and rules.',
      status: personalityReady ? 'completed' : 'pending',
      detail: personalityReady
        ? `${store.aiPersonality.assistantName} configured`
        : 'Add personality & greeting',
      targetSection: 'personality',
    },
    {
      id: 'followups',
      stepNumber: 10,
      title: 'Configure follow-ups',
      description: 'Set follow-up timing, templates, max attempts, and stop rules.',
      status: followUpsReady ? 'completed' : 'pending',
      detail: followUpsReady
        ? `${store.followUpConfig.steps.filter((s) => s.active).length} step(s) · Max ${store.followUpConfig.maxAttempts} attempts`
        : 'Configure at least one follow-up step',
      targetSection: 'followups',
    },
    {
      id: 'wa_test',
      stepNumber: 11,
      title: 'Send a test WhatsApp message',
      description: 'Confirm outbound delivery through Meta Cloud API (live test).',
      status: waPub.lastTestSentAt ? 'completed' : 'pending',
      detail: waPub.lastTestSentAt
        ? `Live test sent ${new Date(waPub.lastTestSentAt).toLocaleString()}`
        : 'No live Meta test sent yet (Simulator is separate)',
      targetSection: 'whatsapp',
    },
    {
      id: 'activate',
      stepNumber: 12,
      title: 'Activate the assistant',
      description: 'Switch on automatic replies once WhatsApp verification succeeds.',
      status: waPub.aiActive && waPub.verified ? 'completed' : 'pending',
      detail:
        waPub.aiActive && waPub.verified
          ? 'Live AI assistant active'
          : waPub.aiActive
            ? 'Paused until Meta WhatsApp number is verified'
            : 'Currently paused — enable in WhatsApp Setup',
      targetSection: 'whatsapp',
    },
  ];
}
