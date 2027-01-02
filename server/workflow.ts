import type {
  AvailabilityCheckResult,
  ConversationMessage,
  Lead,
  MediaAsset,
  MessageType,
  SimulatorResult,
} from '../src/types/sabali.ts';
import { checkDateAvailability } from './googleCalendar.ts';
import { dispatchLeadAlert } from './alerts.ts';
import { generateSalesResponse, transcribeAudioNote } from './gemini.ts';
import {
  addLog,
  genId,
  loadStore,
  normalizePhone,
  saveStore,
} from './store.ts';
import { markWhatsAppMessageRead, sendWhatsAppTextMessage } from './whatsapp.ts';

export interface IncomingMessageInput {
  waMessageId: string;
  fromPhone: string;
  profileName?: string;
  type: MessageType;
  text: string;
  mediaUrl?: string;
  audioBase64?: string;
  audioMimeType?: string;
  simulated?: boolean;
  googleAccessToken?: string;
}

const LEAD_STATUS_ORDER: Record<Lead['status'], number> = {
  new: 0,
  active: 1,
  interested: 2,
  qualified: 3,
  negotiating: 4,
  booked: 5,
  lost: 5,
};

function computeNextFollowUpIso(delayHours: number): string {
  return new Date(Date.now() + delayHours * 3600_000).toISOString();
}

export function findOrCreateLead(
  phoneRaw: string,
  profileName?: string,
  source: Lead['source'] = 'whatsapp',
): Lead {
  const store = loadStore();
  const phone = normalizePhone(phoneRaw);
  let lead = store.leads.find((l) => normalizePhone(l.phone) === phone);
  const now = new Date().toISOString();

  if (!lead) {
    lead = {
      id: genId('lead'),
      name: profileName?.trim() || '',
      phone,
      eventType: '',
      eventDate: '',
      city: '',
      venue: '',
      audienceSize: '',
      duration: '',
      requiredBandConfig: '',
      budget: '',
      specialRequirements: '',
      requiredPackageId: null,
      status: 'new',
      assignedTo: '',
      internalNotes: '',
      language: 'en',
      aiPaused: false,
      optOut: false,
      escalationFlag: null,
      portfolioSentIds: [],
      followUpCount: 0,
      nextFollowUpAt: null,
      lastCustomerMessageAt: now,
      lastConversationAt: now,
      lastMessagePreview: '',
      source,
      createdAt: now,
      updatedAt: now,
    };
    store.leads.unshift(lead);
    saveStore();
  } else if (profileName && !lead.name) {
    lead.name = profileName.trim();
    lead.updatedAt = now;
    saveStore();
  }
  return lead;
}

function applyLeadUpdates(
  lead: Lead,
  updates: Record<string, string | boolean | null | undefined>,
): Record<string, string | boolean | null> {
  const applied: Record<string, string | boolean | null> = {};
  const fields: Array<keyof Lead> = [
    'name',
    'eventType',
    'eventDate',
    'city',
    'venue',
    'audienceSize',
    'duration',
    'requiredBandConfig',
    'budget',
    'specialRequirements',
  ];

  for (const field of fields) {
    const val = updates[field as string];
    if (typeof val === 'string' && val.trim() && val.trim().toLowerCase() !== 'null') {
      (lead as unknown as Record<string, unknown>)[field] = val.trim();
      applied[field as string] = val.trim();
    }
  }

  if (typeof updates['requiredPackageId'] === 'string' && updates['requiredPackageId'].trim()) {
    const store = loadStore();
    if (store.packages.some((p) => p.id === updates['requiredPackageId'])) {
      lead.requiredPackageId = updates['requiredPackageId'];
      applied['requiredPackageId'] = updates['requiredPackageId'];
    }
  }

  if (updates['optOut'] === true) {
    lead.optOut = true;
    lead.nextFollowUpAt = null;
    applied['optOut'] = true;
  }

  return applied;
}

export async function processIncomingMessageWorkflow(
  input: IncomingMessageInput,
): Promise<SimulatorResult> {
  const store = loadStore();
  const phone = normalizePhone(input.fromPhone);
  const simulated = Boolean(input.simulated);

  // Step 1 & 2: Identify customer
  const lead = findOrCreateLead(phone, input.profileName, simulated ? 'simulator' : 'whatsapp');

  // Step 3: Duplicate message protection
  if (input.waMessageId && store.processedWaMessageIds.includes(input.waMessageId)) {
    addLog({
      eventType: 'duplicate_skipped',
      phone,
      status: 'warning',
      summary: `Duplicate webhook skipped (${input.waMessageId})`,
    });
    const existingMsg =
      store.messages.find((m) => m.waMessageId === input.waMessageId) ??
      store.messages.filter((m) => m.leadId === lead.id).slice(-1)[0];
    return {
      lead,
      customerMessage: existingMsg,
      aiMessage: null,
      skippedReason: 'Duplicate message ID already processed',
      duplicateBlocked: true,
      extractedFields: {},
      availabilityCheck: null,
      selectedMedia: [],
      escalationReason: null,
      detectedLanguage: null,
      windowWarning: null,
    };
  }

  if (input.waMessageId) {
    store.processedWaMessageIds.push(input.waMessageId);
  }

  // Optional Voice Note Transcription via Gemini 3.5 Transcribe
  let transcript: string | undefined;
  let effectiveText = input.text.trim();
  let mediaNote = '';

  if (input.type === 'audio' && input.audioBase64) {
    try {
      transcript = await transcribeAudioNote(
        input.audioBase64,
        input.audioMimeType || 'audio/ogg',
      );
      effectiveText = transcript || '[Voice note received — could not transcribe clearly]';
      mediaNote = 'Customer sent a WhatsApp voice note; text below is the transcript.';
    } catch (err) {
      addLog({
        eventType: 'error',
        phone,
        status: 'error',
        summary: 'Voice note transcription failed',
        detail: err instanceof Error ? err.message : 'Transcription error',
      });
      mediaNote = 'Customer sent a voice note that could not be transcribed automatically.';
      if (!effectiveText) effectiveText = '[Voice note received]';
    }
  } else if (input.type === 'image') {
    mediaNote = 'Customer shared an image attachment. Acknowledge warmly and ask how it relates to their event.';
    if (!effectiveText) effectiveText = '[Image attachment received]';
  } else if (input.type === 'document') {
    mediaNote = 'Customer shared a document (possibly event brief/schedule). Acknowledge warmly and let them know the team can review it too.';
    if (!effectiveText) effectiveText = '[Document attachment received]';
  }

  const now = new Date().toISOString();
  const customerMessage: ConversationMessage = {
    id: genId('msg'),
    waMessageId: input.waMessageId || genId('wa'),
    leadId: lead.id,
    phone,
    direction: 'in',
    sender: 'customer',
    type: input.type,
    text: input.text.trim() || effectiveText,
    mediaUrl: input.mediaUrl,
    transcript,
    status: simulated ? 'simulated' : 'received',
    simulated,
    createdAt: now,
  };

  store.messages.push(customerMessage);
  lead.lastCustomerMessageAt = now;
  lead.lastConversationAt = now;
  lead.lastMessagePreview = (transcript || effectiveText).slice(0, 120);
  lead.updatedAt = now;
  // Reset follow-up timer because customer just replied
  if (store.followUpConfig.stopOnReply) {
    lead.nextFollowUpAt = null;
  }
  saveStore();

  addLog({
    eventType: simulated ? 'simulator' : 'incoming_message',
    phone,
    status: 'ok',
    summary: `${simulated ? '[Simulated] ' : ''}Inbound ${input.type} from ${lead.name || phone}`,
    detail: effectiveText.slice(0, 140),
  });

  if (!simulated && input.waMessageId) {
    void markWhatsAppMessageRead(input.waMessageId);
  }

  // Step 4: Check Human Takeover / Opt-Out / Global AI Active status
  if (lead.aiPaused) {
    return {
      lead,
      customerMessage,
      aiMessage: null,
      skippedReason: 'AI is paused for this conversation (Human Takeover active).',
      duplicateBlocked: false,
      extractedFields: {},
      availabilityCheck: null,
      selectedMedia: [],
      escalationReason: null,
      detectedLanguage: null,
      windowWarning: null,
    };
  }

  if (lead.optOut) {
    return {
      lead,
      customerMessage,
      aiMessage: null,
      skippedReason: 'Customer has opted out of automated messages.',
      duplicateBlocked: false,
      extractedFields: {},
      availabilityCheck: null,
      selectedMedia: [],
      escalationReason: null,
      detectedLanguage: null,
      windowWarning: null,
    };
  }

  if (!simulated && !store.whatsappConfig.aiActive) {
    return {
      lead,
      customerMessage,
      aiMessage: null,
      skippedReason: 'Global AI assistant switch is currently paused.',
      duplicateBlocked: false,
      extractedFields: {},
      availabilityCheck: null,
      selectedMedia: [],
      escalationReason: null,
      detectedLanguage: null,
      windowWarning: null,
    };
  }

  // Step 5 & 6: Retrieve history + run Gemini sales intelligence
  const history = store.messages.filter(
    (m) => m.leadId === lead.id && m.id !== customerMessage.id,
  );

  let analysis = await generateSalesResponse({
    store,
    lead,
    history,
    incomingText: effectiveText,
    incomingMediaNote: mediaNote || undefined,
  });

  // Step 7: Check Google Calendar availability if Gemini detected a date query
  let availabilityResult: AvailabilityCheckResult | null = null;
  const dateToCheck =
    analysis.requestedDate ||
    (/^\d{4}-\d{2}-\d{2}$/.test(analysis.extractedLeadUpdates.eventDate ?? '')
      ? analysis.extractedLeadUpdates.eventDate ?? null
      : null);

  if (analysis.needsCalendarCheck && dateToCheck && /^\d{4}-\d{2}-\d{2}$/.test(dateToCheck)) {
    try {
      availabilityResult = await checkDateAvailability({
        date: dateToCheck,
        city: analysis.requestedCity || lead.city || undefined,
        settings: store.calendarSettings,
        googleAccessToken: input.googleAccessToken,
        brandName: store.businessProfile.bandName,
        baseCity: store.businessProfile.baseCity,
      });

      addLog({
        eventType: 'calendar_check',
        phone,
        status: availabilityResult.source === 'unverified' ? 'warning' : 'ok',
        summary: `Availability check for ${dateToCheck}: ${availabilityResult.status}`,
        detail: availabilityResult.message,
      });

      // Second Gemini pass strictly grounded in verified availability
      analysis = await generateSalesResponse({
        store,
        lead,
        history,
        incomingText: effectiveText,
        incomingMediaNote: mediaNote || undefined,
        calendarResult: availabilityResult,
      });
    } catch (err) {
      availabilityResult = {
        date: dateToCheck,
        city: analysis.requestedCity || lead.city || undefined,
        status: 'calendar_not_connected',
        message: 'Could not reach Google Calendar right now — human team will confirm availability.',
        conflictingEvents: [],
        availableSlots: [],
        source: 'unverified',
      };
      addLog({
        eventType: 'error',
        phone,
        status: 'warning',
        summary: 'Google Calendar check failed during workflow',
        detail: err instanceof Error ? err.message : 'Calendar error',
      });
    }
  }

  // Apply extracted lead fields cleanly
  const extractedFields = applyLeadUpdates(
    lead,
    analysis.extractedLeadUpdates as Record<string, string | boolean | null | undefined>,
  );
  lead.language = analysis.detectedLanguage;

  // Never downgrade lead status or auto-mark 'booked'
  if (
    analysis.suggestedStatus &&
    lead.status !== 'booked' &&
    lead.status !== 'lost' &&
    LEAD_STATUS_ORDER[analysis.suggestedStatus] > LEAD_STATUS_ORDER[lead.status]
  ) {
    lead.status = analysis.suggestedStatus;
  }

  const selectedMedia: MediaAsset[] = store.media.filter((m) =>
    analysis.selectedMediaIds.includes(m.id),
  );
  for (const m of selectedMedia) {
    if (!lead.portfolioSentIds.includes(m.id)) {
      lead.portfolioSentIds.push(m.id);
    }
  }

  if (analysis.escalationReason) {
    lead.escalationFlag = analysis.escalationReason;
    addLog({
      eventType: 'escalation',
      phone,
      status: 'warning',
      summary: `Escalation flagged: ${analysis.escalationReason}`,
      detail: `Lead: ${lead.name || phone}`,
    });
    void dispatchLeadAlert({
      leadId: lead.id,
      leadName: lead.name || phone,
      phone,
      reason: analysis.escalationReason,
      summary: effectiveText.slice(0, 220),
      kind: 'escalation',
    });
  } else if (analysis.extractedLeadUpdates.optOut) {
    void dispatchLeadAlert({
      leadId: lead.id,
      leadName: lead.name || phone,
      phone,
      reason: 'opt_out',
      summary: `Customer requested to stop messages: ${effectiveText.slice(0, 180)}`,
      kind: 'opt_out',
    });
  }

  // Schedule next follow-up if applicable
  if (store.followUpConfig.enabled && !lead.optOut && !lead.aiPaused) {
    const nextStep = store.followUpConfig.steps.find(
      (s) => s.active && s.stepNumber === lead.followUpCount + 1,
    );
    if (nextStep) {
      if (
        nextStep.condition !== 'portfolio_sent_no_reply' ||
        lead.portfolioSentIds.length > 0
      ) {
        lead.nextFollowUpAt = computeNextFollowUpIso(nextStep.delayHours);
      }
    }
  }

  // Step 9: Send via Meta WhatsApp Cloud API (only when NOT simulated)
  let outWaId = genId('sim_out');
  let outStatus: ConversationMessage['status'] = 'simulated';

  if (!simulated) {
    const sendRes = await sendWhatsAppTextMessage(phone, analysis.replyText);
    if (sendRes.ok) {
      outWaId = sendRes.waMessageId || genId('wa_out');
      outStatus = 'sent';
    } else {
      outWaId = genId('wa_fail');
      outStatus = 'failed';
      addLog({
        eventType: 'error',
        phone,
        status: 'error',
        summary: 'Failed to send WhatsApp reply via Meta API',
        detail: sendRes.error,
      });
    }
  }

  const outNow = new Date().toISOString();
  const aiMessage: ConversationMessage = {
    id: genId('msg'),
    waMessageId: outWaId,
    leadId: lead.id,
    phone,
    direction: 'out',
    sender: 'ai',
    type: 'text',
    text: analysis.replyText,
    sharedMediaIds: selectedMedia.map((m) => m.id),
    status: outStatus,
    simulated,
    escalationReason: analysis.escalationReason,
    availabilitySnapshot: availabilityResult,
    createdAt: outNow,
  };

  // Step 10: Persist conversation and lead state
  store.messages.push(aiMessage);
  lead.lastConversationAt = outNow;
  lead.lastMessagePreview = analysis.replyText.slice(0, 120);
  lead.updatedAt = outNow;
  saveStore();

  addLog({
    eventType: 'ai_reply',
    phone,
    status: outStatus === 'failed' ? 'error' : 'ok',
    summary: `${simulated ? '[Simulated] ' : ''}AI replied in ${analysis.detectedLanguage}`,
    detail: analysis.replyText.slice(0, 140),
  });

  return {
    lead,
    customerMessage,
    aiMessage,
    skippedReason: null,
    duplicateBlocked: false,
    extractedFields,
    availabilityCheck: availabilityResult,
    selectedMedia,
    escalationReason: analysis.escalationReason,
    detectedLanguage: analysis.detectedLanguage,
    windowWarning: null,
  };
}
