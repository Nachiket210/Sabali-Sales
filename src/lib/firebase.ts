import { getApp, getApps, initializeApp } from 'firebase/app';
import {
  GoogleAuthProvider,
  getAuth,
  getRedirectResult,
  onAuthStateChanged,
  signInWithPopup,
  signInWithRedirect,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

export const GOOGLE_SCOPES = [
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/calendar.readonly',
];

const provider = new GoogleAuthProvider();
for (const scope of GOOGLE_SCOPES) {
  provider.addScope(scope);
}
provider.setCustomParameters({ prompt: 'consent' });

// Keep Google Workspace OAuth access token strictly in memory (never localStorage/sessionStorage)
let isSigningIn = false;
let cachedGoogleAccessToken: string | null = null;

export const DEFAULT_CLIENT_ID = 'sabali';
const ACTIVE_CLIENT_KEY = 'sales-active-client-id';

let activeClientId: string = (() => {
  try {
    const saved = window.localStorage.getItem(ACTIVE_CLIENT_KEY)?.trim().toLowerCase();
    if (saved && /^[a-z0-9][a-z0-9-]{0,47}$/.test(saved)) return saved;
  } catch {
    // ignore storage errors
  }
  return DEFAULT_CLIENT_ID;
})();

export function getActiveClientId(): string {
  return activeClientId;
}

export function setActiveClientId(clientId: string): void {
  const next = clientId.trim().toLowerCase();
  if (!/^[a-z0-9][a-z0-9-]{0,47}$/.test(next)) return;
  activeClientId = next;
  try {
    window.localStorage.setItem(ACTIVE_CLIENT_KEY, next);
  } catch {
    // ignore storage errors
  }
}

export function getGoogleAccessToken(): string | null {
  return cachedGoogleAccessToken;
}

export async function completeRedirectSignIn(): Promise<{
  user: User;
  googleAccessToken: string | null;
} | null> {
  const result = await getRedirectResult(auth);
  if (!result) return null;
  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (credential?.accessToken) {
    cachedGoogleAccessToken = credential.accessToken;
  }
  return {
    user: result.user,
    googleAccessToken: cachedGoogleAccessToken,
  };
}

export function initAuth(
  onReady: (user: User, hasWorkspaceToken: boolean) => void,
  onSignedOut: () => void,
) {
  return onAuthStateChanged(auth, (user) => {
    if (user) {
      if (isSigningIn) return;
      onReady(user, Boolean(cachedGoogleAccessToken));
    } else {
      cachedGoogleAccessToken = null;
      onSignedOut();
    }
  });
}

export async function googleSignIn(): Promise<{
  user: User;
  googleAccessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    cachedGoogleAccessToken = credential?.accessToken ?? null;
    return {
      user: result.user,
      googleAccessToken: cachedGoogleAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

export async function googleSignInRedirect(): Promise<void> {
  await signInWithRedirect(auth, provider);
}

export async function logout(): Promise<void> {
  cachedGoogleAccessToken = null;
  await signOut(auth);
}

export async function apiFetch<T = unknown>(
  input: string,
  init: RequestInit = {},
  options: { includeGoogleToken?: boolean; clientId?: string } = {},
): Promise<T> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }

  const idToken = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${idToken}`);
  headers.set('x-client-id', options.clientId ?? activeClientId);
  if (options.includeGoogleToken && cachedGoogleAccessToken) {
    headers.set('x-google-access-token', cachedGoogleAccessToken);
  }
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const res = await fetch(input, { ...init, headers });
  const contentType = res.headers.get('content-type') ?? '';
  if (!contentType.includes('application/json')) {
    const text = await res.text();
    if (!res.ok) {
      const compact = text.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim();
      const hint = compact && compact.length <= 160 ? `: ${compact}` : '';
      throw new Error(`Request failed (${res.status})${hint}`);
    }
    return text as unknown as T;
  }

  const json = (await res.json()) as { error?: string } & T;
  if (!res.ok) {
    throw new Error(json.error || `Request failed (${res.status})`);
  }
  return json;
}
