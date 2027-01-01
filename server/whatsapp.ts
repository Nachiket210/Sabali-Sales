import { getDecryptedWhatsAppSecrets } from './store.ts';

const GRAPH_VERSION = 'v21.0';
const GRAPH_BASE = `https://graph.facebook.com/${GRAPH_VERSION}`;

export interface MetaPhoneVerificationResult {
  verified: boolean;
  displayPhoneNumber: string | null;
  verifiedName: string | null;
  qualityRating: string | null;
  rawStatus?: string | null;
  error?: string;
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  maxAttempts = 3,
): Promise<Response> {
  let lastErr: unknown;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetch(url, init);
      if (res.status !== 429 && res.status < 500) {
        return res;
      }
      if (attempt === maxAttempts) return res;
      const delayMs = 500 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 200);
      await new Promise((r) => setTimeout(r, delayMs));
    } catch (err) {
      lastErr = err;
      if (attempt === maxAttempts) throw err;
      const delayMs = 500 * Math.pow(2, attempt - 1) + Math.floor(Math.random() * 200);
      await new Promise((r) => setTimeout(r, delayMs));
    }
  }
  throw lastErr ?? new Error('Network request failed');
}

export async function verifyWhatsAppConnection(): Promise<MetaPhoneVerificationResult> {
  const secrets = getDecryptedWhatsAppSecrets();
  if (!secrets.phoneNumberId || !secrets.accessToken) {
    return {
      verified: false,
      displayPhoneNumber: null,
      verifiedName: null,
      qualityRating: null,
      error: 'Phone Number ID and Permanent Access Token are required before verifying with Meta.',
    };
  }

  try {
    const url = `${GRAPH_BASE}/${encodeURIComponent(
      secrets.phoneNumberId,
    )}?fields=display_phone_number,verified_name,quality_rating,status`;
    const res = await fetchWithRetry(
      url,
      {
        method: 'GET',
        headers: {
          Authorization: `Bearer ${secrets.accessToken}`,
        },
      },
      2,
    );

    const data = (await res.json()) as {
      display_phone_number?: string;
      verified_name?: string;
      quality_rating?: string;
      status?: string;
      error?: { message?: string; code?: number };
    };

    if (!res.ok) {
      return {
        verified: false,
        displayPhoneNumber: null,
        verifiedName: null,
        qualityRating: null,
        error: data.error?.message || `Meta Graph API returned HTTP ${res.status}`,
      };
    }

    return {
      verified: true,
      displayPhoneNumber: data.display_phone_number ?? null,
      verifiedName: data.verified_name ?? null,
      qualityRating: data.quality_rating ?? null,
      rawStatus: data.status ?? null,
    };
  } catch (err) {
    return {
      verified: false,
      displayPhoneNumber: null,
      verifiedName: null,
      qualityRating: null,
      error: err instanceof Error ? err.message : 'Unable to reach Meta Graph API',
    };
  }
}

export async function sendWhatsAppTextMessage(
  toPhone: string,
  text: string,
): Promise<{ ok: boolean; waMessageId?: string; error?: string }> {
  const secrets = getDecryptedWhatsAppSecrets();
  if (!secrets.phoneNumberId || !secrets.accessToken) {
    return {
      ok: false,
      error: 'WhatsApp Cloud API credentials are not configured yet.',
    };
  }

  const recipient = toPhone.replace(/[^\d]/g, '');
  if (!recipient) {
    return { ok: false, error: 'Invalid recipient WhatsApp number.' };
  }

  try {
    const res = await fetchWithRetry(`${GRAPH_BASE}/${encodeURIComponent(secrets.phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secrets.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        recipient_type: 'individual',
        to: recipient,
        type: 'text',
        text: {
          preview_url: true,
          body: text.slice(0, 4096),
        },
      }),
    });

    const data = (await res.json()) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        ok: false,
        error: data.error?.message || `Meta API HTTP ${res.status}`,
      };
    }

    return {
      ok: true,
      waMessageId: data.messages?.[0]?.id,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to send WhatsApp message',
    };
  }
}

export async function sendWhatsAppTemplateMessage(params: {
  toPhone: string;
  templateName: string;
  languageCode?: string;
  bodyParams?: string[];
}): Promise<{ ok: boolean; waMessageId?: string; error?: string }> {
  const secrets = getDecryptedWhatsAppSecrets();
  if (!secrets.phoneNumberId || !secrets.accessToken) {
    return { ok: false, error: 'WhatsApp Cloud API credentials are not configured.' };
  }
  const recipient = params.toPhone.replace(/[^\d]/g, '');
  const components =
    params.bodyParams && params.bodyParams.length > 0
      ? [
          {
            type: 'body',
            parameters: params.bodyParams.map((p) => ({ type: 'text', text: p })),
          },
        ]
      : undefined;

  try {
    const res = await fetchWithRetry(`${GRAPH_BASE}/${encodeURIComponent(secrets.phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secrets.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        to: recipient,
        type: 'template',
        template: {
          name: params.templateName,
          language: { code: params.languageCode || 'en' },
          ...(components ? { components } : {}),
        },
      }),
    });

    const data = (await res.json()) as {
      messages?: Array<{ id?: string }>;
      error?: { message?: string };
    };

    if (!res.ok) {
      return {
        ok: false,
        error: data.error?.message || `Meta template API HTTP ${res.status}`,
      };
    }
    return { ok: true, waMessageId: data.messages?.[0]?.id };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'Failed to send WhatsApp template',
    };
  }
}

export async function markWhatsAppMessageRead(waMessageId: string): Promise<void> {
  const secrets = getDecryptedWhatsAppSecrets();
  if (!secrets.phoneNumberId || !secrets.accessToken || !waMessageId) return;
  try {
    await fetch(`${GRAPH_BASE}/${encodeURIComponent(secrets.phoneNumberId)}/messages`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${secrets.accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        messaging_product: 'whatsapp',
        status: 'read',
        message_id: waMessageId,
      }),
    });
  } catch {
    // Non-fatal
  }
}

export async function downloadMetaMediaAsBase64(
  mediaId: string,
): Promise<{ base64: string; mimeType: string } | null> {
  const secrets = getDecryptedWhatsAppSecrets();
  if (!secrets.accessToken || !mediaId) return null;
  try {
    const metaRes = await fetch(`${GRAPH_BASE}/${encodeURIComponent(mediaId)}`, {
      headers: { Authorization: `Bearer ${secrets.accessToken}` },
    });
    if (!metaRes.ok) return null;
    const metaJson = (await metaRes.json()) as { url?: string; mime_type?: string };
    if (!metaJson.url) return null;

    // Validate host belongs to Meta/WhatsApp media CDN
    const parsedUrl = new URL(metaJson.url);
    if (
      parsedUrl.protocol !== 'https:' ||
      (!parsedUrl.hostname.endsWith('.facebook.com') &&
        !parsedUrl.hostname.endsWith('.fbcdn.net') &&
        !parsedUrl.hostname.endsWith('.whatsapp.net'))
    ) {
      return null;
    }

    const binRes = await fetch(metaJson.url, {
      headers: { Authorization: `Bearer ${secrets.accessToken}` },
    });
    if (!binRes.ok) return null;
    const buf = Buffer.from(await binRes.arrayBuffer());
    // Cap media download at 8MB
    if (buf.byteLength > 8 * 1024 * 1024) return null;
    return {
      base64: buf.toString('base64'),
      mimeType: metaJson.mime_type || binRes.headers.get('content-type') || 'application/octet-stream',
    };
  } catch {
    return null;
  }
}
