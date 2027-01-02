import 'dotenv/config';
import express, { type Request } from 'express';
import { z } from 'zod';
import { dispatchLeadAlert } from './alerts.ts';
import { requireAdmin, requireAuth, type AuthRequest } from './auth.ts';
import {
  encryptSecret,
  isSafeHttpUrl,
  sanitizeCsvCell,
  verifyMetaSignature,
} from './crypto.ts';
import { isGeminiConfigured } from './gemini.ts';
import {
  checkDateAvailability,
  clearServerCalendarTokenCache,
  fetchCalendarEventsForRange,
  listGoogleCalendars,
  resolveServerCalendarAccessToken,
} from './googleCalendar.ts';
import {
  createSabaliSpreadsheet,
  pullUpdatesFromSheet,
  pushStoreToSheet,
} from './googleSheets.ts';
import { createRateLimiter } from './rateLimit.ts';
import {
  DEFAULT_CLIENT_ID,
  addLog,
  clientExists,
  computeDashboardStats,
  computeSetupSteps,
  createClient,
  deleteClient,
  genId,
  getClientSummary,
  getCurrentClientId,
  getDecryptedWhatsAppSecrets,
  getPublicCalendarSettings,
  getPublicWhatsAppConfig,
  isPlatformAdminEmail,
  listAllClientIds,
  listClientsForUser,
  loadStore,
  normalizePhone,
  runWithClient,
  sanitizeClientId,
  saveStore,
  updateClientMeta,
} from './store.ts';
import {
  downloadMetaMediaAsBase64,
  sendWhatsAppTemplateMessage,
  sendWhatsAppTextMessage,
  verifyWhatsAppConnection,
} from './whatsapp.ts';
import { findOrCreateLead, processIncomingMessageWorkflow } from './workflow.ts';
import type {
  AlertSettings,
  BootstrapResponse,
  ConversationMessage,
  Lead,
  LeadAlert,
  MediaAsset,
  PackageItem,
  TeamMember,
} from '../src/types/sabali.ts';

export const app = express();

// Capture rawBody for Meta webhook HMAC-SHA256 verification
interface RawBodyRequest extends Request {
  rawBody?: Buffer;
}

app.use(
  express.json({
    limit: '10mb',
    verify: (req, _res, buf) => {
      (req as RawBodyRequest).rawBody = buf;
    },
  }),
);

// Rate limiting
const apiLimiter = createRateLimiter({ windowMs: 60_000, max: 180, label: 'api' });
const aiLimiter = createRateLimiter({ windowMs: 60_000, max: 30, label: 'ai' });
const webhookLimiter = createRateLimiter({ windowMs: 60_000, max: 120, label: 'webhook' });

app.use('/api', apiLimiter);

// Safe health endpoint (no secrets exposed)
app.get('/api/health', (_req, res) => {
  res.json({ ok: true });
});

// Client scoping middleware for all API routes except health & webhooks (which set client explicitly)
app.use('/api', (req, res, next) => {
  if (
    req.path === '/health' ||
    req.path.startsWith('/webhook/') ||
    req.path.startsWith('/cron/')
  ) {
    next();
    return;
  }
  const rawHeader = req.header('x-client-id');
  const rawQuery = typeof req.query['clientId'] === 'string' ? req.query['clientId'] : undefined;
  const rawClientId = rawHeader || rawQuery;

  // Management routes operate across clients, defaulting context to sabali for auth checks
  if (req.path === '/clients' || req.path.startsWith('/clients/')) {
    runWithClient(DEFAULT_CLIENT_ID, () => next());
    return;
  }

  if (!rawClientId) {
    runWithClient(DEFAULT_CLIENT_ID, () => next());
    return;
  }

  const safeId = sanitizeClientId(rawClientId);
  if (!safeId || !clientExists(safeId)) {
    res.status(404).json({ error: 'Selected client workspace was not found.' });
    return;
  }

  runWithClient(safeId, () => next());
});

// =========================================================================
// PUBLIC META WHATSAPP CLOUD API WEBHOOKS (DEFAULT & PER-CLIENT)
// =========================================================================

function handleWebhookVerify(req: Request, res: express.Response): void {
  const mode = req.query['hub.mode'];
  const token = req.query['hub.verify_token'];
  const challenge = req.query['hub.challenge'];
  const secrets = getDecryptedWhatsAppSecrets();

  if (mode === 'subscribe' && secrets.verifyToken && token === secrets.verifyToken) {
    addLog({
      eventType: 'webhook_verify',
      status: 'ok',
      summary: 'Meta WhatsApp webhook verified successfully',
    });
    res.status(200).send(String(challenge ?? ''));
    return;
  }

  addLog({
    eventType: 'webhook_verify',
    status: 'error',
    summary: 'Meta webhook verification rejected (token mismatch or missing)',
  });
  res.sendStatus(403);
}

function handleWebhookPost(req: RawBodyRequest, res: express.Response): void {
  const clientId = getCurrentClientId();
  const secrets = getDecryptedWhatsAppSecrets();

  // Enforce HMAC signature verification whenever Meta App Secret is configured
  if (secrets.appSecret) {
    const signature = req.header('x-hub-signature-256');
    const valid = verifyMetaSignature(req.rawBody, signature, secrets.appSecret);
    if (!valid) {
      addLog({
        eventType: 'error',
        status: 'error',
        summary: 'Rejected Meta webhook due to invalid X-Hub-Signature-256',
      });
      res.sendStatus(403);
      return;
    }
  }

  // Always ACK Meta quickly with 200 OK to prevent retry storms
  res.sendStatus(200);

  const payload = req.body as {
    object?: string;
    entry?: Array<{
      changes?: Array<{
        field?: string;
        value?: {
          contacts?: Array<{ wa_id?: string; profile?: { name?: string } }>;
          messages?: Array<{
            id?: string;
            from?: string;
            type?: string;
            text?: { body?: string };
            audio?: { id?: string; mime_type?: string };
            image?: { id?: string; caption?: string };
            document?: { id?: string; caption?: string; filename?: string };
          }>;
          statuses?: Array<{
            id?: string;
            status?: 'sent' | 'delivered' | 'read' | 'failed';
            recipient_id?: string;
            errors?: Array<{ title?: string; message?: string }>;
          }>;
        };
      }>;
    }>;
  };

  if (payload?.object !== 'whatsapp_business_account') return;

  // Process asynchronously after ACK inside this exact client's isolated store context
  void runWithClient(clientId, async () => {
    const store = loadStore();
    for (const entry of payload.entry ?? []) {
      for (const change of entry.changes ?? []) {
        const val = change.value;
        if (!val) continue;

        // 1. Handle delivery status updates
        for (const st of val.statuses ?? []) {
          if (!st.id || !st.status) continue;
          const msg = store.messages.find((m) => m.waMessageId === st.id);
          if (msg) {
            msg.status = st.status;
            saveStore();
          }
          addLog({
            eventType: 'status_update',
            phone: st.recipient_id,
            status: st.status === 'failed' ? 'error' : 'ok',
            summary: `Delivery update: ${st.status}`,
            detail: st.errors?.[0]?.message || st.errors?.[0]?.title || st.id,
          });
        }

        // 2. Handle incoming customer messages
        const contacts = val.contacts ?? [];
        for (const message of val.messages ?? []) {
          if (!message.id || !message.from) continue;
          const contact = contacts.find((c) => c.wa_id === message.from);
          const profileName = contact?.profile?.name;

          try {
            if (message.type === 'audio' && message.audio?.id) {
              const audio = await downloadMetaMediaAsBase64(message.audio.id);
              await processIncomingMessageWorkflow({
                waMessageId: message.id,
                fromPhone: message.from,
                profileName,
                type: 'audio',
                text: '',
                audioBase64: audio?.base64,
                audioMimeType: audio?.mimeType || message.audio.mime_type,
                simulated: false,
              });
            } else if (message.type === 'image') {
              await processIncomingMessageWorkflow({
                waMessageId: message.id,
                fromPhone: message.from,
                profileName,
                type: 'image',
                text: message.image?.caption || '',
                simulated: false,
              });
            } else if (message.type === 'document') {
              await processIncomingMessageWorkflow({
                waMessageId: message.id,
                fromPhone: message.from,
                profileName,
                type: 'document',
                text: message.document?.caption || message.document?.filename || '',
                simulated: false,
              });
            } else {
              await processIncomingMessageWorkflow({
                waMessageId: message.id,
                fromPhone: message.from,
                profileName,
                type: 'text',
                text: message.text?.body || '',
                simulated: false,
              });
            }
          } catch (err) {
            addLog({
              eventType: 'error',
              phone: message.from,
              status: 'error',
              summary: 'Webhook workflow failed',
              detail: err instanceof Error ? err.message : 'Unexpected error',
            });
          }
        }
      }
    }
  });
}

// Default (Sabali) webhook routes for backwards compatibility
app.get('/api/webhook/whatsapp', webhookLimiter, (req, res) => {
  runWithClient(DEFAULT_CLIENT_ID, () => handleWebhookVerify(req, res));
});

app.post('/api/webhook/whatsapp', webhookLimiter, (req: RawBodyRequest, res) => {
  runWithClient(DEFAULT_CLIENT_ID, () => handleWebhookPost(req, res));
});

// Per-client webhook routes
app.get('/api/webhook/whatsapp/:clientId', webhookLimiter, (req, res) => {
  const safeId = sanitizeClientId(req.params['clientId']);
  if (!safeId || !clientExists(safeId)) {
    res.sendStatus(404);
    return;
  }
  runWithClient(safeId, () => handleWebhookVerify(req, res));
});

app.post('/api/webhook/whatsapp/:clientId', webhookLimiter, (req: RawBodyRequest, res) => {
  const safeId = sanitizeClientId(req.params['clientId']);
  if (!safeId || !clientExists(safeId)) {
    res.sendStatus(404);
    return;
  }
  runWithClient(safeId, () => handleWebhookPost(req, res));
});

// =========================================================================
// MULTI-CLIENT MANAGEMENT ROUTES
// =========================================================================

const createClientSchema = z.object({
  name: z.string().trim().min(2).max(80),
  industry: z.string().trim().max(80).optional(),
  baseCity: z.string().trim().max(80).optional(),
  about: z.string().trim().max(1000).optional(),
  assistantName: z.string().trim().max(80).optional(),
  contactPhone: z.string().trim().max(30).optional(),
  contactEmail: z.string().trim().max(120).optional(),
  slug: z.string().trim().max(48).optional(),
});

app.get('/api/clients', requireAuth, (req: AuthRequest, res) => {
  const clients = listClientsForUser(req.user!.email);
  res.json({ clients });
});

app.post('/api/clients', requireAuth, (req: AuthRequest, res) => {
  if (!isPlatformAdminEmail(req.user!.email)) {
    res.status(403).json({
      error: 'Only workspace administrators can add new client workspaces.',
    });
    return;
  }
  const parsed = createClientSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid client details.' });
    return;
  }
  const created = createClient(parsed.data, req.user!.email, req.user!.name);
  const clients = listClientsForUser(req.user!.email);
  res.status(201).json({ client: created, clients });
});

app.delete('/api/clients/:clientId', requireAuth, (req: AuthRequest, res) => {
  if (!isPlatformAdminEmail(req.user!.email)) {
    res.status(403).json({
      error: 'Only workspace administrators can delete client workspaces.',
    });
    return;
  }
  const safeId = sanitizeClientId(req.params['clientId']);
  if (!safeId) {
    res.status(400).json({ error: 'Invalid client ID.' });
    return;
  }
  if (safeId === DEFAULT_CLIENT_ID) {
    res.status(400).json({ error: 'The default Sabali client workspace cannot be deleted.' });
    return;
  }
  const deleted = deleteClient(safeId);
  if (!deleted) {
    res.status(404).json({ error: 'Client workspace not found.' });
    return;
  }
  res.json({ deleted: true, clients: listClientsForUser(req.user!.email) });
});

// =========================================================================
// AUTHENTICATED DASHBOARD & CRM ROUTES
// =========================================================================

app.get('/api/bootstrap', requireAuth, (req: AuthRequest, res) => {
  const store = loadStore();
  const activeClientId = getCurrentClientId();
  const payload: BootstrapResponse = {
    client: getClientSummary(activeClientId),
    clients: listClientsForUser(req.user!.email),
    isPlatformAdmin: isPlatformAdminEmail(req.user!.email),
    currentUser: {
      uid: req.user!.uid,
      email: req.user!.email,
      name: req.user!.name,
      role: req.user!.role,
    },
    businessProfile: store.businessProfile,
    packages: store.packages,
    media: store.media,
    aiPersonality: store.aiPersonality,
    calendarSettings: getPublicCalendarSettings(),
    followUpConfig: store.followUpConfig,
    whatsappConfig: getPublicWhatsAppConfig(),
    sheetSync: store.sheetSync,
    team: store.team,
    leads: [...store.leads].sort((a, b) =>
      b.lastConversationAt.localeCompare(a.lastConversationAt),
    ),
    alerts: [...(store.alerts ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    alertSettings: store.alertSettings,
    stats: computeDashboardStats(),
    setupSteps: computeSetupSteps(),
    logs: store.logs.slice(0, 100),
    geminiConfigured: isGeminiConfigured(),
  };
  res.json(payload);
});

// ---- FIRESTORE HYDRATION BRIDGE ----
// Allows the authenticated client to hydrate a fresh serverless instance from durable Firestore records.
app.post('/api/sync/hydrate', requireAuth, (req: AuthRequest, res) => {
  const store = loadStore();
  const body = req.body as {
    businessProfile?: typeof store.businessProfile;
    packages?: PackageItem[];
    media?: MediaAsset[];
    aiPersonality?: typeof store.aiPersonality;
    calendarSettings?: typeof store.calendarSettings;
    followUpConfig?: typeof store.followUpConfig;
    sheetSync?: typeof store.sheetSync;
    alertSettings?: AlertSettings;
    team?: TeamMember[];
    leads?: Lead[];
    messages?: ConversationMessage[];
    alerts?: LeadAlert[];
  };

  if (body.businessProfile && typeof body.businessProfile === 'object') {
    store.businessProfile = { ...store.businessProfile, ...body.businessProfile };
    updateClientMeta(getCurrentClientId(), {
      name: store.businessProfile.bandName,
      baseCity: store.businessProfile.baseCity,
    });
  }
  if (Array.isArray(body.packages)) store.packages = body.packages;
  if (Array.isArray(body.media)) store.media = body.media;
  if (body.aiPersonality && typeof body.aiPersonality === 'object') {
    store.aiPersonality = { ...store.aiPersonality, ...body.aiPersonality };
  }
  if (body.calendarSettings && typeof body.calendarSettings === 'object') {
    store.calendarSettings = {
      ...store.calendarSettings,
      ...body.calendarSettings,
    };
  }
  if (body.followUpConfig && typeof body.followUpConfig === 'object') {
    store.followUpConfig = { ...store.followUpConfig, ...body.followUpConfig };
  }
  if (body.sheetSync && typeof body.sheetSync === 'object') {
    store.sheetSync = { ...store.sheetSync, ...body.sheetSync };
  }
  if (body.alertSettings && typeof body.alertSettings === 'object') {
    store.alertSettings = { ...store.alertSettings, ...body.alertSettings };
  }
  if (Array.isArray(body.team) && body.team.length > 0 && req.user!.role === 'admin') {
    store.team = body.team;
  }
  if (Array.isArray(body.leads)) {
    const map = new Map<string, Lead>();
    for (const l of store.leads) map.set(l.id, l);
    for (const l of body.leads) {
      const existing = map.get(l.id);
      if (!existing || (l.updatedAt || '') >= (existing.updatedAt || '')) {
        map.set(l.id, l);
      }
    }
    store.leads = Array.from(map.values());
  }
  if (Array.isArray(body.messages)) {
    const map = new Map<string, ConversationMessage>();
    for (const m of store.messages) map.set(m.id, m);
    for (const m of body.messages) {
      if (!map.has(m.id)) map.set(m.id, m);
    }
    store.messages = Array.from(map.values()).sort((a, b) =>
      a.createdAt.localeCompare(b.createdAt),
    );
  }
  if (Array.isArray(body.alerts)) {
    const map = new Map<string, LeadAlert>();
    for (const a of store.alerts ?? []) map.set(a.id, a);
    for (const a of body.alerts) {
      if (!map.has(a.id)) map.set(a.id, a);
    }
    store.alerts = Array.from(map.values()).sort((a, b) =>
      b.createdAt.localeCompare(a.createdAt),
    );
  }

  saveStore();
  res.json({
    hydrated: true,
    client: getClientSummary(getCurrentClientId()),
    leadsCount: store.leads.length,
    alertsCount: store.alerts.length,
  });
});

// ---- LEAD ALERTS (HUMAN REPLY QUEUE) ----
app.get('/api/alerts', requireAuth, (_req, res) => {
  const store = loadStore();
  res.json({
    alerts: [...(store.alerts ?? [])].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
    alertSettings: store.alertSettings,
  });
});

app.post('/api/alerts/:alertId/resolve', requireAuth, (req: AuthRequest, res) => {
  const store = loadStore();
  const alert = (store.alerts ?? []).find((a) => a.id === req.params['alertId']);
  if (!alert) {
    res.status(404).json({ error: 'Alert not found.' });
    return;
  }
  alert.resolved = true;
  alert.resolvedBy = req.user!.email;
  alert.resolvedAt = new Date().toISOString();
  saveStore();
  res.json({
    alert,
    alerts: [...store.alerts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  });
});

app.put('/api/alerts/settings', requireAuth, requireAdmin, (req, res) => {
  const store = loadStore();
  const body = req.body as Partial<AlertSettings>;
  const webhookUrl = String(body.webhookUrl ?? '').trim();
  if (webhookUrl && !isSafeHttpUrl(webhookUrl)) {
    res.status(400).json({ error: 'Alert webhook URL must start with https:// or http://.' });
    return;
  }
  store.alertSettings = {
    webhookUrl,
    enabled: Boolean(body.enabled),
    notifyOnEscalation: body.notifyOnEscalation !== false,
    notifyOnHumanTakeover: body.notifyOnHumanTakeover !== false,
    notifyOnOptOut: body.notifyOnOptOut !== false,
  };
  saveStore();
  res.json({ alertSettings: store.alertSettings });
});

app.post('/api/alerts/test', requireAuth, requireAdmin, async (_req, res) => {
  const store = loadStore();
  const sampleLead = store.leads[0];
  const alert = await dispatchLeadAlert({
    leadId: sampleLead?.id || 'test_lead',
    leadName: sampleLead?.name || 'Test Inquiry',
    phone: sampleLead?.phone || '+91 90000 00000',
    reason: 'test_alert',
    summary: 'Test human-reply alert triggered from Alert Settings.',
    kind: 'escalation',
  });
  res.json({
    alert,
    alerts: [...store.alerts].sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
  });
});

// ---- LEADS CRM ----
app.get('/api/leads', requireAuth, (_req, res) => {
  const store = loadStore();
  res.json({
    leads: [...store.leads].sort((a, b) =>
      b.lastConversationAt.localeCompare(a.lastConversationAt),
    ),
  });
});

app.get('/api/leads/export', requireAuth, (_req, res) => {
  const store = loadStore();
  const headers = [
    'ID',
    'Name',
    'WhatsApp Phone',
    'Status',
    'Event Type',
    'Event Date',
    'City',
    'Venue',
    'Audience Size',
    'Duration',
    'Band Config',
    'Budget',
    'Assigned To',
    'Language',
    'AI Paused',
    'Opt Out',
    'Next Follow-Up',
    'Last Conversation',
    'Internal Notes',
    'Source',
  ];
  const lines = [
    headers.map(sanitizeCsvCell).join(','),
    ...store.leads.map((l) =>
      [
        l.id,
        l.name,
        l.phone,
        l.status,
        l.eventType,
        l.eventDate,
        l.city,
        l.venue,
        l.audienceSize,
        l.duration,
        l.requiredBandConfig,
        l.budget,
        l.assignedTo,
        l.language,
        l.aiPaused,
        l.optOut,
        l.nextFollowUpAt ?? '',
        l.lastConversationAt,
        l.internalNotes,
        l.source,
      ]
        .map(sanitizeCsvCell)
        .join(','),
    ),
  ];
  res.setHeader('Content-Type', 'text/csv; charset=utf-8');
  res.setHeader('Content-Disposition', 'attachment; filename="sabali-leads.csv"');
  res.send(lines.join('\n'));
});

const leadCreateSchema = z.object({
  name: z.string().max(120).optional().default(''),
  phone: z.string().min(6).max(25),
  eventType: z.string().max(100).optional().default(''),
  eventDate: z.string().max(40).optional().default(''),
  city: z.string().max(100).optional().default(''),
  venue: z.string().max(150).optional().default(''),
  budget: z.string().max(80).optional().default(''),
  requiredBandConfig: z.string().max(80).optional().default(''),
  assignedTo: z.string().max(120).optional().default(''),
  internalNotes: z.string().max(2000).optional().default(''),
});

app.post('/api/leads', requireAuth, (req, res) => {
  const parsed = leadCreateSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lead details.', details: parsed.error.flatten() });
    return;
  }
  const lead = findOrCreateLead(parsed.data.phone, parsed.data.name, 'manual');
  Object.assign(lead, {
    eventType: parsed.data.eventType || lead.eventType,
    eventDate: parsed.data.eventDate || lead.eventDate,
    city: parsed.data.city || lead.city,
    venue: parsed.data.venue || lead.venue,
    budget: parsed.data.budget || lead.budget,
    requiredBandConfig: parsed.data.requiredBandConfig || lead.requiredBandConfig,
    assignedTo: parsed.data.assignedTo || lead.assignedTo,
    internalNotes: parsed.data.internalNotes || lead.internalNotes,
    updatedAt: new Date().toISOString(),
  });
  saveStore();
  res.status(201).json({ lead });
});

const leadPatchSchema = z.object({
  name: z.string().max(120).optional(),
  eventType: z.string().max(100).optional(),
  eventDate: z.string().max(40).optional(),
  city: z.string().max(100).optional(),
  venue: z.string().max(150).optional(),
  audienceSize: z.string().max(80).optional(),
  duration: z.string().max(80).optional(),
  requiredBandConfig: z.string().max(80).optional(),
  budget: z.string().max(80).optional(),
  specialRequirements: z.string().max(1000).optional(),
  requiredPackageId: z.string().nullable().optional(),
  status: z
    .enum(['new', 'active', 'interested', 'qualified', 'negotiating', 'booked', 'lost'])
    .optional(),
  assignedTo: z.string().max(120).optional(),
  internalNotes: z.string().max(3000).optional(),
  aiPaused: z.boolean().optional(),
  optOut: z.boolean().optional(),
  escalationFlag: z.string().nullable().optional(),
  nextFollowUpAt: z.string().nullable().optional(),
});

app.patch('/api/leads/:id', requireAuth, (req, res) => {
  const store = loadStore();
  const lead = store.leads.find((l) => l.id === req.params['id']);
  if (!lead) {
    res.status(404).json({ error: 'Lead not found.' });
    return;
  }
  const parsed = leadPatchSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid lead update.', details: parsed.error.flatten() });
    return;
  }
  Object.assign(lead, parsed.data, { updatedAt: new Date().toISOString() });
  if (parsed.data.aiPaused === true && store.followUpConfig.stopOnHumanTakeover) {
    lead.nextFollowUpAt = null;
  }
  if (parsed.data.optOut === true) {
    lead.nextFollowUpAt = null;
  }
  saveStore();
  res.json({ lead, stats: computeDashboardStats() });
});

app.delete('/api/leads/:id', requireAuth, requireAdmin, (req, res) => {
  const store = loadStore();
  const idx = store.leads.findIndex((l) => l.id === req.params['id']);
  if (idx === -1) {
    res.status(404).json({ error: 'Lead not found.' });
    return;
  }
  const [removed] = store.leads.splice(idx, 1);
  store.messages = store.messages.filter((m) => m.leadId !== removed.id);
  saveStore();
  res.json({ ok: true, stats: computeDashboardStats() });
});

// ---- CONVERSATIONS & HUMAN TAKEOVER ----
app.get('/api/conversations/:leadId', requireAuth, (req, res) => {
  const store = loadStore();
  const lead = store.leads.find((l) => l.id === req.params['leadId']);
  if (!lead) {
    res.status(404).json({ error: 'Conversation not found.' });
    return;
  }
  const messages = store.messages.filter((m) => m.leadId === lead.id);
  res.json({ lead, messages });
});

app.post('/api/conversations/:leadId/toggle-ai', requireAuth, (req: AuthRequest, res) => {
  const store = loadStore();
  const lead = store.leads.find((l) => l.id === req.params['leadId']);
  if (!lead) {
    res.status(404).json({ error: 'Lead not found.' });
    return;
  }
  const paused = Boolean((req.body as { aiPaused?: boolean }).aiPaused);
  lead.aiPaused = paused;
  if (paused) {
    lead.escalationFlag = null;
    if (store.followUpConfig.stopOnHumanTakeover) lead.nextFollowUpAt = null;
  }
  lead.updatedAt = new Date().toISOString();
  saveStore();
  addLog({
    eventType: 'human_reply',
    phone: lead.phone,
    status: 'ok',
    summary: paused ? `AI paused by ${req.user!.name} (Human takeover)` : `AI resumed by ${req.user!.name}`,
  });
  res.json({ lead });
});

app.post('/api/conversations/:leadId/reply', requireAuth, async (req: AuthRequest, res) => {
  const store = loadStore();
  const lead = store.leads.find((l) => l.id === req.params['leadId']);
  if (!lead) {
    res.status(404).json({ error: 'Lead not found.' });
    return;
  }
  const text = String((req.body as { text?: string }).text ?? '').trim();
  if (!text) {
    res.status(400).json({ error: 'Reply text cannot be empty.' });
    return;
  }

  // Automatically pause AI on manual human reply
  lead.aiPaused = true;
  lead.escalationFlag = null;
  lead.nextFollowUpAt = null;

  const isSimulated = lead.source === 'simulator';
  let waId = genId('human_out');
  let status: 'sent' | 'failed' | 'simulated' = isSimulated ? 'simulated' : 'sent';
  let sendError: string | undefined;

  if (!isSimulated) {
    const sent = await sendWhatsAppTextMessage(lead.phone, text);
    if (sent.ok) {
      waId = sent.waMessageId || waId;
      status = 'sent';
    } else {
      status = 'failed';
      sendError = sent.error;
    }
  }

  const now = new Date().toISOString();
  const message = {
    id: genId('msg'),
    waMessageId: waId,
    leadId: lead.id,
    phone: lead.phone,
    direction: 'out' as const,
    sender: 'human' as const,
    type: 'text' as const,
    text,
    status,
    simulated: isSimulated,
    createdAt: now,
  };
  store.messages.push(message);
  lead.lastConversationAt = now;
  lead.lastMessagePreview = text.slice(0, 120);
  lead.updatedAt = now;
  saveStore();

  addLog({
    eventType: 'human_reply',
    phone: lead.phone,
    status: status === 'failed' ? 'error' : 'ok',
    summary: `${isSimulated ? '[Simulated] ' : ''}Human reply from ${req.user!.name}`,
    detail: sendError || text.slice(0, 120),
  });

  res.json({ message, lead, error: sendError });
});

// ---- BUSINESS PROFILE ----
app.put('/api/business-profile', requireAuth, (req, res) => {
  const store = loadStore();
  const body = req.body as Record<string, unknown>;
  const toStrArray = (v: unknown) =>
    Array.isArray(v)
      ? v.map((s) => String(s).trim()).filter(Boolean)
      : String(v ?? '')
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);

  store.businessProfile = {
    bandName: String(body['bandName'] ?? store.businessProfile.bandName).trim(),
    about: String(body['about'] ?? store.businessProfile.about).trim(),
    baseCity: String(body['baseCity'] ?? store.businessProfile.baseCity).trim(),
    yearsOfExperience: String(body['yearsOfExperience'] ?? '').trim(),
    performancesCompleted: String(body['performancesCompleted'] ?? '').trim(),
    establishedYear: String(body['establishedYear'] ?? '').trim(),
    recognition: String(body['recognition'] ?? '').trim(),
    genres: toStrArray(body['genres']),
    eventTypes: toStrArray(body['eventTypes']),
    bandSizes: toStrArray(body['bandSizes']),
    contactPhone: String(body['contactPhone'] ?? '').trim(),
    contactEmail: String(body['contactEmail'] ?? '').trim(),
    website: String(body['website'] ?? '').trim(),
    instagram: String(body['instagram'] ?? '').trim(),
    youtube: String(body['youtube'] ?? '').trim(),
    otherLinks: String(body['otherLinks'] ?? '').trim(),
    updatedAt: new Date().toISOString(),
  };
  saveStore();
  updateClientMeta(getCurrentClientId(), {
    name: store.businessProfile.bandName,
    baseCity: store.businessProfile.baseCity,
  });
  res.json({ businessProfile: store.businessProfile, setupSteps: computeSetupSteps() });
});

// ---- PACKAGES & PRICING ----
const packageSchema = z.object({
  name: z.string().min(1).max(120),
  configuration: z.string().min(1).max(60),
  price: z.number().nonnegative().nullable(),
  currency: z.string().min(1).max(10).default('INR'),
  durationMinutes: z.number().int().positive().max(600),
  artistCount: z.number().int().positive().max(30),
  inclusions: z.string().max(1500).default(''),
  exclusions: z.string().max(1500).default(''),
  technicalRequirements: z.string().max(1500).default(''),
  additionalCharges: z.string().max(1000).default(''),
  available: z.boolean().default(true),
  approved: z.boolean().default(false),
});

app.post('/api/packages', requireAuth, (req, res) => {
  const parsed = packageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid package details.', details: parsed.error.flatten() });
    return;
  }
  const store = loadStore();
  const pkg: PackageItem = {
    id: genId('pkg'),
    ...parsed.data,
    approved: parsed.data.price !== null ? parsed.data.approved : false,
    updatedAt: new Date().toISOString(),
  };
  store.packages.push(pkg);
  saveStore();
  res.status(201).json({ package: pkg, packages: store.packages, setupSteps: computeSetupSteps() });
});

app.put('/api/packages/:id', requireAuth, (req, res) => {
  const store = loadStore();
  const idx = store.packages.findIndex((p) => p.id === req.params['id']);
  if (idx === -1) {
    res.status(404).json({ error: 'Package not found.' });
    return;
  }
  const parsed = packageSchema.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: 'Invalid package details.', details: parsed.error.flatten() });
    return;
  }
  store.packages[idx] = {
    ...store.packages[idx],
    ...parsed.data,
    approved: parsed.data.price !== null ? parsed.data.approved : false,
    updatedAt: new Date().toISOString(),
  };
  saveStore();
  res.json({ package: store.packages[idx], packages: store.packages, setupSteps: computeSetupSteps() });
});

app.delete('/api/packages/:id', requireAuth, (req, res) => {
  const store = loadStore();
  store.packages = store.packages.filter((p) => p.id !== req.params['id']);
  saveStore();
  res.json({ packages: store.packages, setupSteps: computeSetupSteps() });
});

// ---- MEDIA & PORTFOLIO ----
const mediaSchema = z.object({
  title: z.string().min(1).max(160),
  category: z.enum([
    'performance_video',
    'youtube',
    'drive',
    'instagram',
    'artist_profile',
    'event_photo',
    'promo_video',
    'intro_video',
  ]),
  url: z.string().min(1).max(1000),
  description: z.string().max(1000).default(''),
  keywords: z.array(z.string()).default([]),
  eventTypes: z.array(z.string()).default([]),
  thumbnailUrl: z.string().max(1000).optional(),
  active: z.boolean().default(true),
});

app.post('/api/media', requireAuth, (req, res) => {
  const parsed = mediaSchema.safeParse(req.body);
  if (!parsed.success || !isSafeHttpUrl(parsed.data.url)) {
    res.status(400).json({ error: 'Provide a valid http/https URL and media details.' });
    return;
  }
  const store = loadStore();
  const item: MediaAsset = {
    id: genId('med'),
    ...parsed.data,
    thumbnailUrl:
      parsed.data.thumbnailUrl && isSafeHttpUrl(parsed.data.thumbnailUrl)
        ? parsed.data.thumbnailUrl
        : undefined,
    createdAt: new Date().toISOString(),
  };
  store.media.unshift(item);
  saveStore();
  res.status(201).json({ item, media: store.media, setupSteps: computeSetupSteps() });
});

app.put('/api/media/:id', requireAuth, (req, res) => {
  const store = loadStore();
  const idx = store.media.findIndex((m) => m.id === req.params['id']);
  if (idx === -1) {
    res.status(404).json({ error: 'Media item not found.' });
    return;
  }
  const parsed = mediaSchema.safeParse(req.body);
  if (!parsed.success || !isSafeHttpUrl(parsed.data.url)) {
    res.status(400).json({ error: 'Provide a valid http/https URL and media details.' });
    return;
  }
  store.media[idx] = {
    ...store.media[idx],
    ...parsed.data,
    thumbnailUrl:
      parsed.data.thumbnailUrl && isSafeHttpUrl(parsed.data.thumbnailUrl)
        ? parsed.data.thumbnailUrl
        : undefined,
  };
  saveStore();
  res.json({ item: store.media[idx], media: store.media, setupSteps: computeSetupSteps() });
});

app.delete('/api/media/:id', requireAuth, (req, res) => {
  const store = loadStore();
  store.media = store.media.filter((m) => m.id !== req.params['id']);
  saveStore();
  res.json({ media: store.media, setupSteps: computeSetupSteps() });
});

// ---- AI PERSONALITY ----
app.put('/api/ai-personality', requireAuth, (req, res) => {
  const store = loadStore();
  const body = req.body as Record<string, unknown>;
  store.aiPersonality = {
    assistantName: String(body['assistantName'] ?? store.aiPersonality.assistantName).trim(),
    personality: String(body['personality'] ?? store.aiPersonality.personality).trim(),
    tone: String(body['tone'] ?? store.aiPersonality.tone).trim(),
    languagePolicy: String(body['languagePolicy'] ?? store.aiPersonality.languagePolicy).trim(),
    greeting: String(body['greeting'] ?? store.aiPersonality.greeting).trim(),
    customInstructions: String(
      body['customInstructions'] ?? store.aiPersonality.customInstructions,
    ).trim(),
    updatedAt: new Date().toISOString(),
  };
  saveStore();
  res.json({ aiPersonality: store.aiPersonality, setupSteps: computeSetupSteps() });
});

// ---- FOLLOW-UP AUTOMATION ----
app.put('/api/follow-ups', requireAuth, (req, res) => {
  const store = loadStore();
  const body = req.body as typeof store.followUpConfig;
  store.followUpConfig = {
    enabled: Boolean(body.enabled),
    maxAttempts: Math.max(1, Math.min(10, Number(body.maxAttempts) || 3)),
    respect24HourWindow: Boolean(body.respect24HourWindow),
    stopOnReply: Boolean(body.stopOnReply),
    stopOnOptOut: Boolean(body.stopOnOptOut),
    stopOnHumanTakeover: Boolean(body.stopOnHumanTakeover),
    steps: Array.isArray(body.steps) ? body.steps : store.followUpConfig.steps,
    updatedAt: new Date().toISOString(),
  };
  saveStore();
  res.json({
    followUpConfig: store.followUpConfig,
    stats: computeDashboardStats(),
    setupSteps: computeSetupSteps(),
  });
});

app.post('/api/follow-ups/evaluate', requireAuth, (_req, res) => {
  const store = loadStore();
  const nowMs = Date.now();
  const eligible: Array<{
    leadId: string;
    name: string;
    phone: string;
    stepNumber: number;
    messagePreview: string;
    requiresTemplate: boolean;
    reason: string;
  }> = [];

  for (const lead of store.leads) {
    if (lead.optOut || lead.aiPaused || lead.status === 'booked' || lead.status === 'lost') {
      continue;
    }
    if (lead.followUpCount >= store.followUpConfig.maxAttempts) continue;
    if (!lead.nextFollowUpAt) continue;

    const nextStep = store.followUpConfig.steps.find(
      (s) => s.active && s.stepNumber === lead.followUpCount + 1,
    );
    if (!nextStep) continue;

    const dueMs = new Date(lead.nextFollowUpAt).getTime();
    const lastCustMs = lead.lastCustomerMessageAt
      ? new Date(lead.lastCustomerMessageAt).getTime()
      : 0;
    const outside24h = nowMs - lastCustMs > 24 * 3600_000;
    const rendered = nextStep.message
      .replace(/\{\{name\}\}/g, lead.name || 'there')
      .replace(/\{\{eventType\}\}/g, lead.eventType || 'event')
      .replace(/\{\{eventDate\}\}/g, lead.eventDate || 'your upcoming date');

    eligible.push({
      leadId: lead.id,
      name: lead.name || lead.phone,
      phone: lead.phone,
      stepNumber: nextStep.stepNumber,
      messagePreview: rendered,
      requiresTemplate: store.followUpConfig.respect24HourWindow && outside24h,
      reason: dueMs <= nowMs ? 'Due now' : `Scheduled ${new Date(dueMs).toLocaleString()}`,
    });
  }

  addLog({
    eventType: 'followup_evaluated',
    status: 'ok',
    summary: `Evaluated follow-up queue: ${eligible.length} eligible lead(s)`,
  });

  res.json({ eligible });
});

async function runDueFollowUpsForActiveClient(): Promise<{
  checked: number;
  sent: number;
  skipped: number;
  failed: number;
  details: Array<{ leadId: string; phone: string; status: string; note: string }>;
}> {
  const store = loadStore();
  if (!store.followUpConfig.enabled) {
    return { checked: 0, sent: 0, skipped: 0, failed: 0, details: [] };
  }
  const nowMs = Date.now();
  const details: Array<{ leadId: string; phone: string; status: string; note: string }> = [];
  let checked = 0;
  let sent = 0;
  let skipped = 0;
  let failed = 0;

  for (const lead of store.leads) {
    if (lead.optOut || lead.aiPaused || lead.status === 'booked' || lead.status === 'lost') {
      continue;
    }
    if (lead.followUpCount >= store.followUpConfig.maxAttempts) continue;
    if (!lead.nextFollowUpAt) continue;

    const dueMs = new Date(lead.nextFollowUpAt).getTime();
    if (!Number.isFinite(dueMs) || dueMs > nowMs) continue;

    const step = store.followUpConfig.steps.find(
      (s) => s.active && s.stepNumber === lead.followUpCount + 1,
    );
    if (!step) continue;

    checked += 1;
    const lastCustMs = lead.lastCustomerMessageAt
      ? new Date(lead.lastCustomerMessageAt).getTime()
      : 0;
    const outside24h = nowMs - lastCustMs > 24 * 3600_000;
    const rendered = step.message
      .replace(/\{\{name\}\}/g, lead.name || 'there')
      .replace(/\{\{eventType\}\}/g, lead.eventType || 'event')
      .replace(/\{\{eventDate\}\}/g, lead.eventDate || 'your upcoming date');

    const waResult =
      store.followUpConfig.respect24HourWindow && outside24h
        ? step.templateName
          ? await sendWhatsAppTemplateMessage({
              toPhone: lead.phone,
              templateName: step.templateName,
              bodyParams: [lead.name || 'there'],
            })
          : { ok: false, error: 'Outside 24h window and no approved templateName configured.' }
        : await sendWhatsAppTextMessage(lead.phone, rendered);

    if (!waResult.ok) {
      if (waResult.error?.includes('Outside 24h window')) {
        skipped += 1;
        details.push({
          leadId: lead.id,
          phone: lead.phone,
          status: 'skipped',
          note: waResult.error,
        });
      } else {
        failed += 1;
        details.push({
          leadId: lead.id,
          phone: lead.phone,
          status: 'failed',
          note: waResult.error || 'Meta send failed',
        });
      }
      continue;
    }

    const nowIso = new Date().toISOString();
    store.messages.push({
      id: genId('msg'),
      waMessageId: waResult.waMessageId || genId('fu_out'),
      leadId: lead.id,
      phone: lead.phone,
      direction: 'out',
      sender: 'ai',
      type: 'text',
      text: rendered,
      status: 'sent',
      simulated: false,
      createdAt: nowIso,
    });
    lead.followUpCount += 1;
    lead.lastConversationAt = nowIso;
    lead.lastMessagePreview = rendered.slice(0, 120);
    lead.updatedAt = nowIso;
    const nextStep = store.followUpConfig.steps.find(
      (s) => s.active && s.stepNumber === lead.followUpCount + 1,
    );
    lead.nextFollowUpAt =
      nextStep && lead.followUpCount < store.followUpConfig.maxAttempts
        ? new Date(nowMs + Math.max(1, nextStep.delayHours) * 3600_000).toISOString()
        : null;
    sent += 1;
    details.push({
      leadId: lead.id,
      phone: lead.phone,
      status: 'sent',
      note: outside24h ? `Template: ${step.templateName}` : `Step ${step.stepNumber} text sent`,
    });
  }

  saveStore();
  addLog({
    eventType: 'followup_evaluated',
    status: failed > 0 ? 'warning' : 'ok',
    summary: `Follow-up runner: ${sent} sent, ${skipped} skipped, ${failed} failed`,
  });
  return { checked, sent, skipped, failed, details };
}

app.post('/api/follow-ups/run', requireAuth, requireAdmin, async (_req, res) => {
  const result = await runDueFollowUpsForActiveClient();
  res.json({ ...result, stats: computeDashboardStats() });
});

// Vercel Schedules endpoint — loops through all client workspaces
const handleScheduledFollowUps: express.RequestHandler = async (req, res) => {
  const cronSecret = process.env['CRON_SECRET']?.trim();
  if (!cronSecret) {
    res.status(503).json({ error: 'CRON_SECRET is not configured on the server.' });
    return;
  }
  const authHeader = req.header('authorization');
  const querySecret = typeof req.query['secret'] === 'string' ? req.query['secret'] : '';
  if (authHeader !== `Bearer ${cronSecret}` && querySecret !== cronSecret) {
    res.status(401).json({ error: 'Unauthorized cron call.' });
    return;
  }

  const results: Record<string, Awaited<ReturnType<typeof runDueFollowUpsForActiveClient>>> = {};
  for (const cid of listAllClientIds()) {
    results[cid] = await runWithClient(cid, () => runDueFollowUpsForActiveClient());
  }
  res.json({ ok: true, results });
};
app.get('/api/cron/follow-ups', handleScheduledFollowUps);
app.post('/api/cron/follow-ups', handleScheduledFollowUps);

// ---- GOOGLE CALENDAR (READ-ONLY + ALWAYS-ON SERVER AUTH) ----
app.get('/api/calendar/list', requireAuth, async (req, res) => {
  const token = req.header('x-google-access-token') || (await resolveServerCalendarAccessToken());
  if (!token) {
    res.status(401).json({
      error: 'Google Calendar access token missing. Reconnect with Google or add server credentials.',
    });
    return;
  }
  try {
    const calendars = await listGoogleCalendars(token);
    const store = loadStore();
    store.calendarSettings.verified = true;
    store.calendarSettings.lastVerifiedAt = new Date().toISOString();
    if (!store.calendarSettings.selectedCalendarId && calendars.length > 0) {
      const preferred = calendars.find((c) => c.primary) ?? calendars[0];
      store.calendarSettings.selectedCalendarId = preferred.id;
      store.calendarSettings.selectedCalendarName = preferred.summary || preferred.id;
    }
    saveStore();
    res.json({
      calendars,
      calendarSettings: getPublicCalendarSettings(),
      setupSteps: computeSetupSteps(),
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Unable to load Google Calendars',
    });
  }
});

app.get('/api/calendar/events', requireAuth, async (req, res) => {
  const token = req.header('x-google-access-token') || (await resolveServerCalendarAccessToken());
  const store = loadStore();
  const calendarId =
    String(req.query['calendarId'] ?? store.calendarSettings.selectedCalendarId ?? '').trim();
  if (!token) {
    res.status(401).json({
      error: 'Google Calendar access token missing. Reconnect with Google or add server credentials.',
    });
    return;
  }
  if (!calendarId) {
    res.json({ events: [] });
    return;
  }
  try {
    const now = new Date();
    const later = new Date(now.getTime() + 60 * 24 * 3600_000);
    const events = await fetchCalendarEventsForRange(
      token,
      calendarId,
      now.toISOString(),
      later.toISOString(),
    );
    res.json({ events });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Failed to load calendar events',
    });
  }
});

app.put('/api/calendar/server-credentials', requireAuth, requireAdmin, async (req, res) => {
  const store = loadStore();
  const body = req.body as {
    serviceAccountJson?: string;
    oauthClientId?: string;
    oauthClientSecret?: string;
    oauthRefreshToken?: string;
  };
  const serviceAccountJson = String(body.serviceAccountJson ?? '').trim();
  const oauthClientId = String(body.oauthClientId ?? '').trim();
  const oauthClientSecret = String(body.oauthClientSecret ?? '').trim();
  const oauthRefreshToken = String(body.oauthRefreshToken ?? '').trim();

  if (serviceAccountJson) {
    try {
      const parsed = JSON.parse(serviceAccountJson) as {
        client_email?: string;
        private_key?: string;
      };
      if (!parsed.client_email || !parsed.private_key) {
        res.status(400).json({ error: 'Service account JSON must contain client_email and private_key.' });
        return;
      }
    } catch {
      res.status(400).json({ error: 'Invalid service account JSON format.' });
      return;
    }
    store.calendarAuthEnc = {
      serviceAccountJsonEnc: encryptSecret(serviceAccountJson),
    };
  } else if (oauthClientId && oauthClientSecret && oauthRefreshToken) {
    store.calendarAuthEnc = {
      oauthClientIdEnc: encryptSecret(oauthClientId),
      oauthClientSecretEnc: encryptSecret(oauthClientSecret),
      oauthRefreshTokenEnc: encryptSecret(oauthRefreshToken),
    };
  } else {
    res.status(400).json({
      error: 'Provide either a Google Service Account JSON or all three OAuth refresh token fields.',
    });
    return;
  }

  saveStore();
  clearServerCalendarTokenCache(getCurrentClientId());

  const minted = await resolveServerCalendarAccessToken();
  if (!minted) {
    res.status(400).json({
      error: 'Credentials saved, but Google rejected token exchange. Double-check the key or refresh token.',
      calendarSettings: getPublicCalendarSettings(),
    });
    return;
  }

  store.calendarSettings.verified = true;
  store.calendarSettings.lastVerifiedAt = new Date().toISOString();
  saveStore();
  res.json({
    verified: true,
    calendarSettings: getPublicCalendarSettings(),
    setupSteps: computeSetupSteps(),
  });
});

app.delete('/api/calendar/server-credentials', requireAuth, requireAdmin, (_req, res) => {
  const store = loadStore();
  store.calendarAuthEnc = {};
  saveStore();
  clearServerCalendarTokenCache(getCurrentClientId());
  res.json({
    calendarSettings: getPublicCalendarSettings(),
    setupSteps: computeSetupSteps(),
  });
});

app.put('/api/calendar/settings', requireAuth, (req, res) => {
  const store = loadStore();
  const body = req.body as Partial<typeof store.calendarSettings>;
  store.calendarSettings = {
    ...store.calendarSettings,
    selectedCalendarId: body.selectedCalendarId ?? store.calendarSettings.selectedCalendarId,
    selectedCalendarName: body.selectedCalendarName ?? store.calendarSettings.selectedCalendarName,
    timezone: body.timezone || 'Asia/Kolkata',
    defaultDurationMinutes: Math.max(30, Number(body.defaultDurationMinutes) || 120),
    bufferBeforeMinutes: Math.max(0, Number(body.bufferBeforeMinutes) || 0),
    bufferAfterMinutes: Math.max(0, Number(body.bufferAfterMinutes) || 0),
    travelSetupMinutes: Math.max(0, Number(body.travelSetupMinutes) || 0),
    maxPerformancesPerDay: Math.max(1, Number(body.maxPerformancesPerDay) || 1),
    slotHours: Array.isArray(body.slotHours) && body.slotHours.length > 0
      ? body.slotHours.map((s) => String(s).trim()).filter(Boolean)
      : store.calendarSettings.slotHours,
    blackoutDates: Array.isArray(body.blackoutDates)
      ? body.blackoutDates
      : store.calendarSettings.blackoutDates,
  };
  saveStore();
  res.json({ calendarSettings: getPublicCalendarSettings(), setupSteps: computeSetupSteps() });
});

app.post('/api/calendar/check-availability', requireAuth, async (req, res) => {
  const token = req.header('x-google-access-token') || undefined;
  const store = loadStore();
  const { date, city } = req.body as { date?: string; city?: string };
  if (!date) {
    res.status(400).json({ error: 'Date (YYYY-MM-DD) is required.' });
    return;
  }
  try {
    const result = await checkDateAvailability({
      date,
      city,
      settings: store.calendarSettings,
      googleAccessToken: token,
      brandName: store.businessProfile.bandName,
      baseCity: store.businessProfile.baseCity,
    });
    res.json({ result });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Availability check failed',
    });
  }
});

// ---- WHATSAPP CLOUD API CONFIG (ADMIN) ----
app.put('/api/whatsapp/config', requireAuth, requireAdmin, (req, res) => {
  const store = loadStore();
  const body = req.body as Record<string, unknown>;
  const cfg = store.whatsappConfig;

  if (typeof body['businessPhoneNumber'] === 'string') {
    cfg.businessPhoneNumber = body['businessPhoneNumber'].trim();
  }
  if (typeof body['metaBusinessAccountId'] === 'string') {
    cfg.metaBusinessAccountId = body['metaBusinessAccountId'].trim();
  }
  if (typeof body['whatsappBusinessAccountId'] === 'string') {
    cfg.whatsappBusinessAccountId = body['whatsappBusinessAccountId'].trim();
  }
  if (typeof body['phoneNumberId'] === 'string') {
    if (body['phoneNumberId'].trim() !== cfg.phoneNumberId) {
      cfg.verified = false;
      cfg.verifiedName = null;
      cfg.aiActive = false;
    }
    cfg.phoneNumberId = body['phoneNumberId'].trim();
  }
  if (typeof body['accessToken'] === 'string' && body['accessToken'].trim()) {
    cfg.accessTokenEnc = encryptSecret(body['accessToken'].trim());
    cfg.verified = false;
  }
  if (typeof body['appSecret'] === 'string' && body['appSecret'].trim()) {
    cfg.appSecretEnc = encryptSecret(body['appSecret'].trim());
  }
  if (typeof body['verifyToken'] === 'string' && body['verifyToken'].trim()) {
    cfg.verifyTokenEnc = encryptSecret(body['verifyToken'].trim());
  }
  if (typeof body['coexistenceMode'] === 'boolean') {
    cfg.coexistenceMode = body['coexistenceMode'];
  }
  cfg.lastError = null;
  saveStore();
  res.json({ whatsappConfig: getPublicWhatsAppConfig(), setupSteps: computeSetupSteps() });
});

app.post('/api/whatsapp/verify', requireAuth, requireAdmin, async (_req, res) => {
  const store = loadStore();
  const result = await verifyWhatsAppConnection();
  store.whatsappConfig.verified = result.verified;
  store.whatsappConfig.verifiedName = result.verifiedName;
  store.whatsappConfig.qualityRating = result.qualityRating;
  store.whatsappConfig.lastVerifiedAt = new Date().toISOString();
  store.whatsappConfig.lastError = result.error ?? null;
  if (result.verified && result.displayPhoneNumber) {
    store.whatsappConfig.businessPhoneNumber = result.displayPhoneNumber;
  }
  saveStore();
  addLog({
    eventType: 'webhook_verify',
    status: result.verified ? 'ok' : 'error',
    summary: result.verified
      ? `Meta verified WhatsApp number: ${result.verifiedName || result.displayPhoneNumber}`
      : 'Meta verification failed',
    detail: result.error,
  });
  res.json({
    result,
    whatsappConfig: getPublicWhatsAppConfig(),
    setupSteps: computeSetupSteps(),
  });
});

app.post('/api/whatsapp/test-message', requireAuth, requireAdmin, async (req, res) => {
  const { toPhone, message } = req.body as { toPhone?: string; message?: string };
  if (!toPhone || !message) {
    res.status(400).json({ error: 'Recipient number and message are required.' });
    return;
  }
  const sent = await sendWhatsAppTextMessage(toPhone, message);
  const store = loadStore();
  if (sent.ok) {
    store.whatsappConfig.lastTestSentAt = new Date().toISOString();
    saveStore();
  }
  addLog({
    eventType: 'outgoing_message',
    phone: toPhone,
    status: sent.ok ? 'ok' : 'error',
    summary: sent.ok ? 'Live Meta test message delivered to API' : 'Live Meta test message failed',
    detail: sent.error || sent.waMessageId,
  });
  res.json({
    ...sent,
    whatsappConfig: getPublicWhatsAppConfig(),
    setupSteps: computeSetupSteps(),
  });
});

app.put('/api/whatsapp/toggle-active', requireAuth, requireAdmin, (req, res) => {
  const store = loadStore();
  const active = Boolean((req.body as { aiActive?: boolean }).aiActive);
  if (active && !store.whatsappConfig.verified) {
    res.status(400).json({
      error: 'Verify your WhatsApp Business number with Meta before activating live auto-replies.',
    });
    return;
  }
  store.whatsappConfig.aiActive = active;
  saveStore();
  res.json({ whatsappConfig: getPublicWhatsAppConfig(), setupSteps: computeSetupSteps() });
});

// ---- GOOGLE SHEETS SYNC ----
app.post('/api/sheets/create', requireAuth, async (req, res) => {
  const token = req.header('x-google-access-token');
  if (!token) {
    res.status(401).json({ error: 'Google Sheets permission missing. Please sign in again.' });
    return;
  }
  const defaultSheetTitle = `${loadStore().businessProfile.bandName || 'Client'} AI Sales Assistant CRM`;
  const title = String((req.body as { title?: string }).title ?? defaultSheetTitle);
  try {
    const created = await createSabaliSpreadsheet(token, title);
    const store = loadStore();
    store.sheetSync = {
      ...store.sheetSync,
      spreadsheetId: created.spreadsheetId,
      spreadsheetUrl: created.spreadsheetUrl,
      spreadsheetTitle: created.title,
      lastSyncError: null,
    };
    const pushRes = await pushStoreToSheet(token, created.spreadsheetId, store);
    store.sheetSync.lastSyncedAt = new Date().toISOString();
    store.sheetSync.lastSyncDirection = 'push';
    saveStore();
    addLog({
      eventType: 'sheet_sync',
      status: 'ok',
      summary: `Created & synced Google Sheet "${created.title}" (${pushRes.rowsWritten} rows)`,
    });
    res.json({ sheetSync: store.sheetSync, rowsWritten: pushRes.rowsWritten });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Failed to create Google Sheet';
    const store = loadStore();
    store.sheetSync.lastSyncError = msg;
    saveStore();
    res.status(502).json({ error: msg });
  }
});

app.post('/api/sheets/link', requireAuth, async (req, res) => {
  const raw = String((req.body as { spreadsheetIdOrUrl?: string }).spreadsheetIdOrUrl ?? '').trim();
  const match = raw.match(/\/spreadsheets\/d\/([a-zA-Z0-9-_]+)/);
  const spreadsheetId = match ? match[1] : raw;
  if (!/^[a-zA-Z0-9-_]{20,}$/.test(spreadsheetId)) {
    res.status(400).json({ error: 'Enter a valid Google Sheet URL or spreadsheet ID.' });
    return;
  }
  const store = loadStore();
  store.sheetSync.spreadsheetId = spreadsheetId;
  store.sheetSync.spreadsheetUrl = `https://docs.google.com/spreadsheets/d/${spreadsheetId}`;
  store.sheetSync.lastSyncError = null;
  saveStore();
  res.json({ sheetSync: store.sheetSync });
});

app.post('/api/sheets/sync-push', requireAuth, async (req, res) => {
  const token = req.header('x-google-access-token');
  const store = loadStore();
  if (!token) {
    res.status(401).json({ error: 'Google Sheets permission missing. Please sign in again.' });
    return;
  }
  if (!store.sheetSync.spreadsheetId) {
    res.status(400).json({ error: 'Create or link a Google Sheet first.' });
    return;
  }
  try {
    const pushRes = await pushStoreToSheet(token, store.sheetSync.spreadsheetId, store);
    store.sheetSync.spreadsheetTitle = pushRes.title;
    store.sheetSync.spreadsheetUrl = pushRes.spreadsheetUrl;
    store.sheetSync.lastSyncedAt = new Date().toISOString();
    store.sheetSync.lastSyncDirection = 'push';
    store.sheetSync.lastSyncError = null;
    saveStore();
    addLog({
      eventType: 'sheet_sync',
      status: 'ok',
      summary: `Pushed ${pushRes.rowsWritten} rows to Google Sheet`,
    });
    res.json({ sheetSync: store.sheetSync, rowsWritten: pushRes.rowsWritten });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google Sheet push sync failed';
    store.sheetSync.lastSyncError = msg;
    saveStore();
    res.status(502).json({ error: msg });
  }
});

app.post('/api/sheets/sync-pull', requireAuth, async (req, res) => {
  const token = req.header('x-google-access-token');
  const store = loadStore();
  if (!token) {
    res.status(401).json({ error: 'Google Sheets permission missing. Please sign in again.' });
    return;
  }
  if (!store.sheetSync.spreadsheetId) {
    res.status(400).json({ error: 'Create or link a Google Sheet first.' });
    return;
  }
  try {
    const pullRes = await pullUpdatesFromSheet(token, store.sheetSync.spreadsheetId, store);
    store.sheetSync.lastSyncedAt = new Date().toISOString();
    store.sheetSync.lastSyncDirection = 'pull';
    store.sheetSync.lastSyncError = null;
    saveStore();
    addLog({
      eventType: 'sheet_sync',
      status: 'ok',
      summary: `Pulled edits from Sheet (${pullRes.updatedLeads} leads, ${pullRes.updatedPackages} packages, ${pullRes.updatedMedia} media)`,
    });
    res.json({
      sheetSync: store.sheetSync,
      ...pullRes,
      leads: store.leads,
      packages: store.packages,
      media: store.media,
      stats: computeDashboardStats(),
    });
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Google Sheet pull sync failed';
    store.sheetSync.lastSyncError = msg;
    saveStore();
    res.status(502).json({ error: msg });
  }
});

// ---- SIMULATED WHATSAPP TESTER (USES REAL GEMINI + REAL RULES/CALENDAR) ----
app.post('/api/simulator/send', requireAuth, aiLimiter, async (req, res) => {
  const body = req.body as {
    phone?: string;
    name?: string;
    text?: string;
    waMessageId?: string;
    type?: 'text' | 'audio' | 'image' | 'document';
    audioBase64?: string;
    audioMimeType?: string;
  };
  const phone = normalizePhone(body.phone || '919800000001');
  const text = String(body.text ?? '').trim();
  const type = body.type || 'text';
  if (!text && type === 'text') {
    res.status(400).json({ error: 'Enter a test message first.' });
    return;
  }

  try {
    const googleAccessToken = req.header('x-google-access-token') || undefined;
    const result = await processIncomingMessageWorkflow({
      waMessageId: body.waMessageId?.trim() || genId('sim_in'),
      fromPhone: phone,
      profileName: body.name || 'Test Customer',
      type,
      text,
      audioBase64: body.audioBase64,
      audioMimeType: body.audioMimeType,
      simulated: true,
      googleAccessToken,
    });
    res.json({
      ...result,
      stats: computeDashboardStats(),
      setupSteps: computeSetupSteps(),
    });
  } catch (err) {
    res.status(502).json({
      error: err instanceof Error ? err.message : 'Simulated workflow failed',
    });
  }
});

// ---- TEAM & LOGS ----
app.get('/api/logs', requireAuth, (_req, res) => {
  const store = loadStore();
  res.json({ logs: store.logs.slice(0, 200) });
});

app.post('/api/team', requireAuth, requireAdmin, (req, res) => {
  const { email, name, role } = req.body as {
    email?: string;
    name?: string;
    role?: 'admin' | 'sales';
  };
  const norm = String(email ?? '').toLowerCase().trim();
  if (!norm || !norm.includes('@')) {
    res.status(400).json({ error: 'Enter a valid email address.' });
    return;
  }
  const store = loadStore();
  const existing = store.team.find((m) => m.email.toLowerCase() === norm);
  if (existing) {
    existing.name = String(name || existing.name).trim();
    existing.role = role === 'admin' ? 'admin' : 'sales';
    existing.active = true;
  } else {
    store.team.push({
      id: genId('usr'),
      email: norm,
      name: String(name || norm.split('@')[0]).trim(),
      role: role === 'admin' ? 'admin' : 'sales',
      active: true,
      createdAt: new Date().toISOString(),
    });
  }
  saveStore();
  res.json({ team: store.team });
});

app.delete('/api/team/:id', requireAuth, requireAdmin, (req: AuthRequest, res) => {
  const store = loadStore();
  const target = store.team.find((m) => m.id === req.params['id']);
  if (!target) {
    res.status(404).json({ error: 'Team member not found.' });
    return;
  }
  if (target.email.toLowerCase() === req.user!.email.toLowerCase()) {
    res.status(400).json({ error: 'You cannot remove your own admin access.' });
    return;
  }
  store.team = store.team.filter((m) => m.id !== req.params['id']);
  saveStore();
  res.json({ team: store.team });
});


export default app;
