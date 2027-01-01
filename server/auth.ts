import type { NextFunction, Request, Response } from 'express';
import { getApp, getApps, initializeApp } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../firebase-applet-config.json' with { type: 'json' };
import { ensureTeamMemberForUser } from './store.ts';
import type { UserRole } from '../src/types/sabali.ts';

const adminApp = getApps().length
  ? getApp()
  : initializeApp({
      projectId: firebaseConfig.projectId,
    });

export const adminAuth = getAuth(adminApp);

export interface AuthenticatedUser {
  uid: string;
  email: string;
  name: string;
  role: UserRole;
  decoded: DecodedIdToken;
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
    const decoded = await adminAuth.verifyIdToken(token);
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
