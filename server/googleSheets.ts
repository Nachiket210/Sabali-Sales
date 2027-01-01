import type { SabaliStoreData } from './store.ts';
import type { LeadStatus, MediaCategory } from '../src/types/sabali.ts';

const TAB_NAMES = [
  'Leads',
  'Conversations',
  'BusinessProfile',
  'Packages',
  'Media',
  'AISettings',
  'FollowUps',
  'Logs',
] as const;

type TabName = (typeof TAB_NAMES)[number];

interface SpreadsheetMetadata {
  spreadsheetId: string;
  spreadsheetUrl?: string;
  properties?: { title?: string };
  sheets?: Array<{ properties?: { sheetId?: number; title?: string } }>;
}

async function sheetsFetch(url: string, accessToken: string, init?: RequestInit) {
  const res = await fetch(url, {
    ...init,
    headers: {
      Authorization: `Bearer ${accessToken}`,
      'Content-Type': 'application/json',
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const body = await res.text();
    throw new Error(`Google Sheets API error (${res.status}): ${body.slice(0, 260)}`);
  }
  return res.json();
}

export async function createSabaliSpreadsheet(
  accessToken: string,
  title = 'Sabali AI Sales Assistant CRM',
): Promise<{ spreadsheetId: string; spreadsheetUrl: string; title: string }> {
  const data = (await sheetsFetch('https://sheets.googleapis.com/v4/spreadsheets', accessToken, {
    method: 'POST',
    body: JSON.stringify({
      properties: { title },
      sheets: TAB_NAMES.map((name) => ({
        properties: {
          title: name,
          gridProperties: { frozenRowCount: 1 },
        },
      })),
    }),
  })) as SpreadsheetMetadata;

  const spreadsheetId = data.spreadsheetId;
  return {
    spreadsheetId,
    spreadsheetUrl:
      data.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
    title: data.properties?.title || title,
  };
}

export async function getSpreadsheetMetadata(
  accessToken: string,
  spreadsheetId: string,
): Promise<SpreadsheetMetadata> {
  return (await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}?fields=spreadsheetId,spreadsheetUrl,properties.title,sheets.properties`,
    accessToken,
  )) as SpreadsheetMetadata;
}

async function ensureTabsExist(
  accessToken: string,
  spreadsheetId: string,
): Promise<SpreadsheetMetadata> {
  const meta = await getSpreadsheetMetadata(accessToken, spreadsheetId);
  const existing = new Set(
    (meta.sheets ?? []).map((s) => s.properties?.title).filter((t): t is string => Boolean(t)),
  );
  const missing = TAB_NAMES.filter((tab) => !existing.has(tab));
  if (missing.length > 0) {
    await sheetsFetch(
      `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}:batchUpdate`,
      accessToken,
      {
        method: 'POST',
        body: JSON.stringify({
          requests: missing.map((title) => ({
            addSheet: {
              properties: { title, gridProperties: { frozenRowCount: 1 } },
            },
          })),
        }),
      },
    );
  }
  return meta;
}

function buildSheetRows(store: SabaliStoreData): Record<TabName, (string | number | boolean)[][]> {
  const leadsRows: (string | number | boolean)[][] = [
    [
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
      'Required Package ID',
      'Special Requirements',
      'Assigned To',
      'Language',
      'AI Paused',
      'Opt Out',
      'Escalation Flag',
      'Follow-Up Count',
      'Next Follow-Up At',
      'Internal Notes',
      'Source',
      'Last Conversation At',
      'Updated At',
    ],
    ...store.leads.map((l) => [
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
      l.requiredPackageId ?? '',
      l.specialRequirements,
      l.assignedTo,
      l.language,
      l.aiPaused,
      l.optOut,
      l.escalationFlag ?? '',
      l.followUpCount,
      l.nextFollowUpAt ?? '',
      l.internalNotes,
      l.source,
      l.lastConversationAt,
      l.updatedAt,
    ]),
  ];

  const convRows: (string | number | boolean)[][] = [
    [
      'Message ID',
      'WhatsApp Msg ID',
      'Lead ID',
      'Phone',
      'Direction',
      'Sender',
      'Type',
      'Text',
      'Transcript',
      'Status',
      'Simulated',
      'Escalation Reason',
      'Created At',
    ],
    ...store.messages.map((m) => [
      m.id,
      m.waMessageId,
      m.leadId,
      m.phone,
      m.direction,
      m.sender,
      m.type,
      m.text,
      m.transcript ?? '',
      m.status,
      m.simulated,
      m.escalationReason ?? '',
      m.createdAt,
    ]),
  ];

  const bp = store.businessProfile;
  const businessRows: (string | number | boolean)[][] = [
    ['Field', 'Value'],
    ['bandName', bp.bandName],
    ['about', bp.about],
    ['baseCity', bp.baseCity],
    ['yearsOfExperience', bp.yearsOfExperience],
    ['performancesCompleted', bp.performancesCompleted],
    ['establishedYear', bp.establishedYear],
    ['recognition', bp.recognition],
    ['genres', bp.genres.join(', ')],
    ['eventTypes', bp.eventTypes.join(', ')],
    ['bandSizes', bp.bandSizes.join(', ')],
    ['contactPhone', bp.contactPhone],
    ['contactEmail', bp.contactEmail],
    ['website', bp.website],
    ['instagram', bp.instagram],
    ['youtube', bp.youtube],
    ['otherLinks', bp.otherLinks],
    ['updatedAt', bp.updatedAt],
  ];

  const packageRows: (string | number | boolean)[][] = [
    [
      'ID',
      'Name',
      'Configuration',
      'Price',
      'Currency',
      'Duration (min)',
      'Artists',
      'Inclusions',
      'Exclusions',
      'Technical Requirements',
      'Additional Charges',
      'Available',
      'Approved for AI',
      'Updated At',
    ],
    ...store.packages.map((p) => [
      p.id,
      p.name,
      p.configuration,
      p.price ?? '',
      p.currency,
      p.durationMinutes,
      p.artistCount,
      p.inclusions,
      p.exclusions,
      p.technicalRequirements,
      p.additionalCharges,
      p.available,
      p.approved,
      p.updatedAt,
    ]),
  ];

  const mediaRows: (string | number | boolean)[][] = [
    [
      'ID',
      'Title',
      'Category',
      'URL',
      'Description',
      'Keywords',
      'Event Types',
      'Active',
      'Created At',
    ],
    ...store.media.map((m) => [
      m.id,
      m.title,
      m.category,
      m.url,
      m.description,
      m.keywords.join(', '),
      m.eventTypes.join(', '),
      m.active,
      m.createdAt,
    ]),
  ];

  const ai = store.aiPersonality;
  const aiRows: (string | number | boolean)[][] = [
    ['Field', 'Value'],
    ['assistantName', ai.assistantName],
    ['personality', ai.personality],
    ['tone', ai.tone],
    ['languagePolicy', ai.languagePolicy],
    ['greeting', ai.greeting],
    ['customInstructions', ai.customInstructions],
    ['updatedAt', ai.updatedAt],
  ];

  const fuRows: (string | number | boolean)[][] = [
    ['Step #', 'ID', 'Name', 'Delay (hrs)', 'Condition', 'Meta Template Name', 'Message', 'Active'],
    ...store.followUpConfig.steps.map((s) => [
      s.stepNumber,
      s.id,
      s.name,
      s.delayHours,
      s.condition,
      s.templateName,
      s.message,
      s.active,
    ]),
  ];

  const logRows: (string | number | boolean)[][] = [
    ['ID', 'Event Type', 'Phone', 'Status', 'Summary', 'Detail', 'Created At'],
    ...store.logs.slice(0, 200).map((lg) => [
      lg.id,
      lg.eventType,
      lg.phone ?? '',
      lg.status,
      lg.summary,
      lg.detail ?? '',
      lg.createdAt,
    ]),
  ];

  return {
    Leads: leadsRows,
    Conversations: convRows,
    BusinessProfile: businessRows,
    Packages: packageRows,
    Media: mediaRows,
    AISettings: aiRows,
    FollowUps: fuRows,
    Logs: logRows,
  };
}

export async function pushStoreToSheet(
  accessToken: string,
  spreadsheetId: string,
  store: SabaliStoreData,
): Promise<{ title: string; spreadsheetUrl: string; rowsWritten: number }> {
  const meta = await ensureTabsExist(accessToken, spreadsheetId);
  const rowsByTab = buildSheetRows(store);

  // Clear existing ranges first so deleted records don't linger
  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchClear`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        ranges: TAB_NAMES.map((t) => `${t}!A1:Z5000`),
      }),
    },
  );

  let rowsWritten = 0;
  const data = TAB_NAMES.map((tab) => {
    const values = rowsByTab[tab];
    rowsWritten += values.length;
    return {
      range: `${tab}!A1`,
      values,
    };
  });

  await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchUpdate`,
    accessToken,
    {
      method: 'POST',
      body: JSON.stringify({
        valueInputOption: 'USER_ENTERED',
        data,
      }),
    },
  );

  return {
    title: meta.properties?.title || 'Sabali AI Sales Assistant CRM',
    spreadsheetUrl:
      meta.spreadsheetUrl || `https://docs.google.com/spreadsheets/d/${spreadsheetId}`,
    rowsWritten,
  };
}

export async function pullUpdatesFromSheet(
  accessToken: string,
  spreadsheetId: string,
  store: SabaliStoreData,
): Promise<{ updatedLeads: number; updatedPackages: number; updatedMedia: number }> {
  const ranges = ['Leads!A2:Y2000', 'Packages!A2:N500', 'Media!A2:I500'];
  const params = new URLSearchParams();
  for (const r of ranges) params.append('ranges', r);

  const res = (await sheetsFetch(
    `https://sheets.googleapis.com/v4/spreadsheets/${encodeURIComponent(spreadsheetId)}/values:batchGet?${params.toString()}`,
    accessToken,
  )) as {
    valueRanges?: Array<{ range?: string; values?: string[][] }>;
  };

  let updatedLeads = 0;
  let updatedPackages = 0;
  let updatedMedia = 0;

  const validStatuses = new Set<LeadStatus>([
    'new',
    'active',
    'interested',
    'qualified',
    'negotiating',
    'booked',
    'lost',
  ]);
  const validCategories = new Set<MediaCategory>([
    'performance_video',
    'youtube',
    'drive',
    'instagram',
    'artist_profile',
    'event_photo',
    'promo_video',
    'intro_video',
  ]);

  const toBool = (v: unknown) =>
    String(v ?? '').toLowerCase() === 'true' || String(v ?? '') === '1';

  const leadsValues = res.valueRanges?.[0]?.values ?? [];
  for (const row of leadsValues) {
    const id = (row[0] ?? '').trim();
    if (!id) continue;
    const existing = store.leads.find((l) => l.id === id);
    if (existing) {
      if (row[1] !== undefined) existing.name = row[1];
      const statusCandidate = (row[3] ?? '').trim().toLowerCase() as LeadStatus;
      if (validStatuses.has(statusCandidate)) existing.status = statusCandidate;
      if (row[4] !== undefined) existing.eventType = row[4];
      if (row[5] !== undefined) existing.eventDate = row[5];
      if (row[6] !== undefined) existing.city = row[6];
      if (row[7] !== undefined) existing.venue = row[7];
      if (row[8] !== undefined) existing.audienceSize = row[8];
      if (row[9] !== undefined) existing.duration = row[9];
      if (row[10] !== undefined) existing.requiredBandConfig = row[10];
      if (row[11] !== undefined) existing.budget = row[11];
      if (row[13] !== undefined) existing.specialRequirements = row[13];
      if (row[14] !== undefined) existing.assignedTo = row[14];
      if (row[16] !== undefined) existing.aiPaused = toBool(row[16]);
      if (row[17] !== undefined) existing.optOut = toBool(row[17]);
      if (row[21] !== undefined) existing.internalNotes = row[21];
      updatedLeads += 1;
    }
  }

  const pkgValues = res.valueRanges?.[1]?.values ?? [];
  for (const row of pkgValues) {
    const id = (row[0] ?? '').trim();
    if (!id) continue;
    const existing = store.packages.find((p) => p.id === id);
    if (existing) {
      if (row[1]) existing.name = row[1];
      if (row[2]) existing.configuration = row[2];
      const rawPrice = (row[3] ?? '').replace(/[^\d.]/g, '');
      existing.price = rawPrice ? Number(rawPrice) : null;
      if (row[4]) existing.currency = row[4];
      if (row[5]) existing.durationMinutes = Number(row[5]) || existing.durationMinutes;
      if (row[6]) existing.artistCount = Number(row[6]) || existing.artistCount;
      if (row[7] !== undefined) existing.inclusions = row[7];
      if (row[8] !== undefined) existing.exclusions = row[8];
      if (row[9] !== undefined) existing.technicalRequirements = row[9];
      if (row[10] !== undefined) existing.additionalCharges = row[10];
      if (row[11] !== undefined) existing.available = toBool(row[11]);
      if (row[12] !== undefined) existing.approved = toBool(row[12]);
      updatedPackages += 1;
    }
  }

  const mediaValues = res.valueRanges?.[2]?.values ?? [];
  for (const row of mediaValues) {
    const id = (row[0] ?? '').trim();
    if (!id) continue;
    const existing = store.media.find((m) => m.id === id);
    const cat = (row[2] ?? '').trim() as MediaCategory;
    if (existing) {
      if (row[1]) existing.title = row[1];
      if (validCategories.has(cat)) existing.category = cat;
      if (row[3]) existing.url = row[3];
      if (row[4] !== undefined) existing.description = row[4];
      if (row[5] !== undefined) {
        existing.keywords = row[5]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (row[6] !== undefined) {
        existing.eventTypes = row[6]
          .split(',')
          .map((s) => s.trim())
          .filter(Boolean);
      }
      if (row[7] !== undefined) existing.active = toBool(row[7]);
      updatedMedia += 1;
    }
  }

  return { updatedLeads, updatedPackages, updatedMedia };
}
