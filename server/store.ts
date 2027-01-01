import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type {
  AIPersonality,
  BusinessProfile,
  CalendarSettings,
  ConversationMessage,
  DashboardStats,
  FollowUpConfig,
  Lead,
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

export interface SabaliStoreData {
  businessProfile: BusinessProfile;
  packages: PackageItem[];
  media: MediaAsset[];
  aiPersonality: AIPersonality;
  calendarSettings: CalendarSettings;
  followUpConfig: FollowUpConfig;
  whatsappConfig: WhatsAppStoredConfig;
  sheetSync: SheetSyncState;
  team: TeamMember[];
  leads: Lead[];
  messages: ConversationMessage[];
  processedWaMessageIds: string[];
  logs: WebhookLog[];
}

const DATA_DIR = process.env['VERCEL']
  ? path.join('/tmp', 'sabali-data')
  : path.resolve(process.cwd(), 'data');
const STORE_PATH = path.join(DATA_DIR, 'sabali-store.json');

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
    messages: [],
    processedWaMessageIds: [],
    logs: [],
  };
}

let cachedStore: SabaliStoreData | null = null;

function ensureDataDir(): void {
  if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
  }
}

export function loadStore(): SabaliStoreData {
  if (cachedStore) return cachedStore;
  ensureDataDir();
  if (fs.existsSync(STORE_PATH)) {
    try {
      const raw = fs.readFileSync(STORE_PATH, 'utf8');
      const parsed = JSON.parse(raw) as Partial<SabaliStoreData>;
      const defaults = createInitialStore();
      cachedStore = {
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
        messages: Array.isArray(parsed.messages) ? parsed.messages : [],
        processedWaMessageIds: Array.isArray(parsed.processedWaMessageIds)
          ? parsed.processedWaMessageIds
          : [],
        logs: Array.isArray(parsed.logs) ? parsed.logs : [],
      };
      return cachedStore;
    } catch (err) {
      console.error('Failed to read store file, initializing defaults:', err);
    }
  }
  cachedStore = createInitialStore();
  saveStore();
  return cachedStore;
}

export function saveStore(): void {
  if (!cachedStore) return;
  ensureDataDir();
  // Trim very long arrays to keep store file crisp
  if (cachedStore.processedWaMessageIds.length > 5000) {
    cachedStore.processedWaMessageIds = cachedStore.processedWaMessageIds.slice(-4000);
  }
  if (cachedStore.logs.length > 500) {
    cachedStore.logs = cachedStore.logs.slice(0, 500);
  }
  const tmpPath = `${STORE_PATH}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(cachedStore, null, 2), 'utf8');
  fs.renameSync(tmpPath, STORE_PATH);
}

export function ensureTeamMemberForUser(email: string, name: string): TeamMember | null {
  const store = loadStore();
  const normalized = email.toLowerCase().trim();
  if (!normalized) return null;

  const existing = store.team.find((m) => m.email.toLowerCase() === normalized);
  if (existing) {
    if (!existing.active) return null;
    return existing;
  }

  // First authenticated user automatically claims the Admin seat
  if (store.team.length === 0) {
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

  // Env-listed admins always allowed
  const envAdmins = (process.env['SABALI_ADMIN_EMAILS'] ?? '')
    .split(',')
    .map((e) => e.trim().toLowerCase())
    .filter(Boolean);
  if (envAdmins.includes(normalized)) {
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
  const store = loadStore();
  const cfg = store.whatsappConfig;
  return {
    businessPhoneNumber: cfg.businessPhoneNumber || process.env['WHATSAPP_BUSINESS_NUMBER'] || '',
    metaBusinessAccountId:
      cfg.metaBusinessAccountId || process.env['META_BUSINESS_ACCOUNT_ID'] || '',
    whatsappBusinessAccountId:
      cfg.whatsappBusinessAccountId || process.env['WHATSAPP_BUSINESS_ACCOUNT_ID'] || '',
    phoneNumberId: cfg.phoneNumberId || process.env['WHATSAPP_PHONE_NUMBER_ID'] || '',
    accessToken:
      decryptSecret(cfg.accessTokenEnc) || process.env['WHATSAPP_ACCESS_TOKEN'] || '',
    appSecret: decryptSecret(cfg.appSecretEnc) || process.env['WHATSAPP_APP_SECRET'] || '',
    verifyToken:
      decryptSecret(cfg.verifyTokenEnc) || process.env['WHATSAPP_VERIFY_TOKEN'] || '',
  };
}

export function getPublicWhatsAppConfig(): WhatsAppPublicConfig {
  const store = loadStore();
  const cfg = store.whatsappConfig;
  const secrets = getDecryptedWhatsAppSecrets();
  const baseUrl = (process.env['APP_URL'] ?? '').replace(/\/+$/, '');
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
    webhookUrl: baseUrl ? `${baseUrl}/api/webhook/whatsapp` : '/api/webhook/whatsapp',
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

  return [
    {
      id: 'admin',
      stepNumber: 1,
      title: 'Create administrator account',
      description: 'Sign in with Google to claim admin access for Sabali CRM.',
      status: hasAdmin ? 'completed' : 'pending',
      detail: hasAdmin
        ? `Admin active (${store.team.find((m) => m.role === 'admin')?.email})`
        : 'Sign in required',
      targetSection: 'sheets',
    },
    {
      id: 'business',
      stepNumber: 2,
      title: 'Enter Sabali business details',
      description: 'Band profile, Pune base city, experience, genres, and socials.',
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
      description: 'Grant read-only access to list Sabali booking calendars.',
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
      title: 'Enter band packages and pricing',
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
