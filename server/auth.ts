import crypto from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { ensureTeamMemberForUser } from './store.ts';
import type { UserRole } from '../src/types/sabali.ts';

const FIREBASE_CERTS_URL =
  'https://www.googleapis.com/robot/v1/metadata/x509/securetoken@system.gserviceaccount.com';
const EXPECTED_AUDIENCE = firebaseConfig.projectId;
const EXPECTED_ISSUER = `https://securetoken.google.com/${firebaseConfig.projectId}`;
const MAX_TOKEN_LENGTH = 8192;
const CLOCK_SKEW_SECONDS = 60;
const MIN_REFRESH_INTERVAL_MS = 30_000;
const DEFAULT_CACHE_TTL_MS = 60 * 60 * 1000;
const MAX_CACHE_TTL_MS = 24 * 60 * 60 * 1000;

interface DecodedFirebaseToken {
  uid: string;
  aud?: string;
  iss?: string;
  sub?: string;
  exp?: number;
  iat?: number;
  auth_time?: number;
  email?: string;
  email_verified?: boolean;
  name?: string;
  picture?: string;
  [key: string]: unknown;
}

interface CertCache {
  certs: Record<string, string>;
  expiresAt: number;
  lastFetchedAt: number;
}

let certCache: CertCache | null = null;
let inFlightCertFetch: Promise<Record<string, string>> | null = null;

function parseMaxAgeMs(cacheControl: string | null): number {
  if (!cacheControl) return DEFAULT_CACHE_TTL_MS;
  const match = cacheControl.match(/max-age=(\d+)/i);
  if (!match) return DEFAULT_CACHE_TTL_MS;
  const seconds = Number(match[1]);
  if (!Number.isFinite(seconds) || seconds <= 0) return DEFAULT_CACHE_TTL_MS;
  return Math.min(seconds * 1000, MAX_CACHE_TTL_MS);
}

async function fetchGooglePublicCerts(force = false): Promise<Record<string, string>> {
  const now = Date.now();
  if (certCache) {
    if (!force && now < certCache.expiresAt) {
      return certCache.certs;
    }
    if (force && now - certCache.lastFetchedAt < MIN_REFRESH_INTERVAL_MS) {
      return certCache.certs;
    }
  }

  if (inFlightCertFetch) {
    return inFlightCertFetch;
  }

  inFlightCertFetch = (async () => {
    try {
      const res = await fetch(FIREBASE_CERTS_URL, {
        signal: AbortSignal.timeout(8000),
      });
      if (!res.ok) {
        throw new Error(`Failed to fetch Firebase public keys (${res.status}).`);
      }
      const data = (await res.json()) as unknown;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        throw new Error('Invalid Firebase public key response.');
      }

      const cleanCerts: Record<string, string> = {};
      for (const [kid, pem] of Object.entries(data as Record<string, unknown>)) {
        if (typeof pem === 'string' && pem.includes('BEGIN CERTIFICATE')) {
          cleanCerts[kid] = pem;
        }
      }
      if (Object.keys(cleanCerts).length === 0) {
        throw new Error('No valid Firebase signing certificates found.');
      }

      const fetchedAt = Date.now();
      certCache = {
        certs: cleanCerts,
        expiresAt: fetchedAt + parseMaxAgeMs(res.headers.get('cache-control')),
        lastFetchedAt: fetchedAt,
      };
      return cleanCerts;
    } finally {
      inFlightCertFetch = null;
    }
  })();

  return inFlightCertFetch;
}

function decodeBase64Url(segment: string): Buffer {
  if (!/^[A-Za-z0-9_-]+$/.test(segment)) {
    throw new Error('Invalid base64url segment.');
  }
  return Buffer.from(segment, 'base64url');
}

function parseJsonObject(buf: Buffer): Record<string, unknown> {
  const parsed = JSON.parse(buf.toString('utf8')) as unknown;
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new Error('Invalid JWT JSON object.');
  }
  return parsed as Record<string, unknown>;
}

// Pure Node.js RS256 verification per Firebase Auth ID token specification.
// Avoids firebase-admin -> jwks-rsa -> jose ERR_REQUIRE_ESM crashes on Vercel runtimes.
async function verifyFirebaseIdToken(token: string): Promise<DecodedFirebaseToken> {
  if (!token || token.length > MAX_TOKEN_LENGTH) {
    throw new Error('Token missing or too large.');
  }

  const parts = token.split('.');
  if (parts.length !== 3) {
    throw new Error('Malformed JWT.');
  }
  const [headerB64, payloadB64, signatureB64] = parts;

  const header = parseJsonObject(decodeBase64Url(headerB64));
  if (header['alg'] !== 'RS256') {
    throw new Error('Unsupported token algorithm.');
  }
  const kid = header['kid'];
  if (typeof kid !== 'string' || kid.length === 0 || kid.length > 128) {
    throw new Error('Missing token key ID.');
  }

  let certs = await fetchGooglePublicCerts(false);
  let pem = Object.prototype.hasOwnProperty.call(certs, kid) ? certs[kid] : undefined;
  if (!pem) {
    certs = await fetchGooglePublicCerts(true);
    pem = Object.prototype.hasOwnProperty.call(certs, kid) ? certs[kid] : undefined;
  }
  if (!pem) {
    throw new Error('Unknown token signing key.');
  }

  const signature = decodeBase64Url(signatureB64);
  const verifier = crypto.createVerify('RSA-SHA256');
  verifier.update(`${headerB64}.${payloadB64}`, 'utf8');
  verifier.end();
  if (!verifier.verify(pem, signature)) {
    throw new Error('Invalid token signature.');
  }

  const payload = parseJsonObject(decodeBase64Url(payloadB64)) as DecodedFirebaseToken;
  const nowSec = Math.floor(Date.now() / 1000);

  if (payload.aud !== EXPECTED_AUDIENCE) {
    throw new Error('Invalid token audience.');
  }
  if (payload.iss !== EXPECTED_ISSUER) {
    throw new Error('Invalid token issuer.');
  }
  if (typeof payload.sub !== 'string' || payload.sub.length === 0 || payload.sub.length > 128) {
    throw new Error('Invalid token subject.');
  }
  if (typeof payload.exp !== 'number' || payload.exp <= nowSec - CLOCK_SKEW_SECONDS) {
    throw new Error('Token expired.');
  }
  if (typeof payload.iat !== 'number' || payload.iat > nowSec + CLOCK_SKEW_SECONDS) {
    throw new Error('Invalid token issued-at time.');
  }
  if (
    payload.auth_time !== undefined &&
    (typeof payload.auth_time !== 'number' || payload.auth_time > nowSec + CLOCK_SKEW_SECONDS)
  ) {
    throw new Error('Invalid token auth_time.');
  }

  return {
    ...payload,
    uid: payload.sub,
  };
}

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  decoded: DecodedFirebaseToken;
}

export interface AuthRequest extends Request {
  user?: AuthenticatedUser;
}

export async function requireAuth(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): Promise<void> {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    res.status(401).json({ error: 'Sign in required to access Sabali CRM.' });
    return;
  }

  const token = authHeader.slice('Bearer '.length).trim();
  if (!token) {
    res.status(401).json({ error: 'Sign in required: empty token.' });
    return;
  }

  try {
    const decoded = await verifyFirebaseIdToken(token);
    if (decoded.email && decoded.email_verified !== true) {
      res.status(403).json({
        error: 'Please verify your Google email address before accessing Sabali CRM.',
      });
      return;
    }

    const email = (decoded.email ?? '').toLowerCase().trim();
    const name = decoded.name ?? (email ? email.split('@')[0] : 'Team Member');
    const member = ensureTeamMemberForUser(email, name);
    if (!member) {
      res.status(403).json({
        error:
          'Your Google account does not have access to this Sabali workspace. Ask the administrator to add your email in Team settings.',
      });
      return;
    }

    req.user = {
      uid: decoded.uid,
      email,
      name: member.name || name,
      role: member.role,
      decoded,
    };
    next();
  } catch (err) {
    console.error('Firebase ID token verification failed:', err);
    res.status(401).json({ error: 'Session expired or invalid. Please sign in again.' });
  }
}

export function requireAdmin(
  req: AuthRequest,
  res: Response,
  next: NextFunction,
): void {
  if (!req.user || req.user.role !== 'admin') {
    res.status(403).json({ error: 'Administrator permission required for this action.' });
    return;
  }
  next();
}
