import { initializeApp, getApps, getApp } from 'firebase/app';
import {
  browserLocalPersistence,
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  reauthenticateWithPopup,
  setPersistence,
  signInWithPopup,
  signOut,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';
import { classifyAuthError } from './auth-errors.ts';
import { getIntegrationScopes } from './integrations.ts';

// Scope exports sourced from the centralized integration registry
export const BASIC_AUTH_SCOPES = getIntegrationScopes('google_signin');
export const GMAIL_SCOPES = getIntegrationScopes('gmail');
export const SCOPES = [...BASIC_AUTH_SCOPES, ...GMAIL_SCOPES];

const app = getApps().length ? getApp() : initializeApp(firebaseConfig);
export const auth = getAuth(app);

// Persist Firebase identity sessions across reloads and browser restarts
void setPersistence(auth, browserLocalPersistence).catch(() => {
  // Browser may restrict storage in private/sandboxed contexts
});

// Public sign-in provider requests ONLY non-sensitive identity scopes (openid, email, profile)
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.setCustomParameters({
  prompt: 'select_account',
});

// In-memory only state for optional Gmail OAuth access token (never written to localStorage/sessionStorage)
interface GmailSessionState {
  accessToken: string;
  uid: string;
  email: string;
  expiresAt: number;
}

const DEFAULT_OAUTH_TOKEN_TTL_MS = 55 * 60 * 1000; // Conservative 55-minute client expiry window
let gmailSession: GmailSessionState | null = null;

onAuthStateChanged(auth, (user: User | null) => {
  if (!user || (gmailSession && user.uid !== gmailSession.uid)) {
    gmailSession = null;
  }
});

export const signInWithGoogle = async () => {
  const result = await signInWithPopup(auth, googleAuthProvider);
  if (gmailSession && gmailSession.uid !== result.user.uid) {
    gmailSession = null;
  }
  return result;
};

// Opt-in incremental authorization strictly for Smart Inbox read-only Gmail access.
// Uses reauthenticateWithPopup so connecting Gmail never silently replaces auth.currentUser
// with a different Google account (prevents cross-account session mixing).
export const connectGmailWithPopup = async (): Promise<{
  accessToken: string;
  email: string;
  expiresAt: number;
}> => {
  await auth.authStateReady();
  const currentUser = auth.currentUser;
  if (!currentUser) {
    throw new Error('Please sign in to Creator_X before connecting Gmail.');
  }

  const expectedUid = currentUser.uid;
  const provider = new GoogleAuthProvider();
  for (const scope of GMAIL_SCOPES) {
    provider.addScope(scope);
  }
  const params: Record<string, string> = {
    prompt: 'consent',
    include_granted_scopes: 'true',
  };
  if (currentUser.email) {
    params.login_hint = currentUser.email;
  }
  provider.setCustomParameters(params);

  const result = await reauthenticateWithPopup(currentUser, provider);
  if (result.user.uid !== expectedUid) {
    gmailSession = null;
    const mismatchErr = new Error('Selected Google account does not match your Creator_X account.');
    (mismatchErr as Error & { code?: string }).code = 'auth/user-mismatch';
    throw mismatchErr;
  }

  const credential = GoogleAuthProvider.credentialFromResult(result);
  if (!credential?.accessToken) {
    throw new Error('Google did not return a Gmail permission token. Please try again.');
  }

  const expiresAt = Date.now() + DEFAULT_OAUTH_TOKEN_TTL_MS;
  const email = result.user.email ?? '';
  gmailSession = {
    accessToken: credential.accessToken,
    uid: expectedUid,
    email,
    expiresAt,
  };

  return {
    accessToken: credential.accessToken,
    email,
    expiresAt,
  };
};

export interface GmailConnectionInfo {
  connected: boolean;
  email: string;
  expiresAt: number | null;
  isExpired: boolean;
}

export const getGmailConnectionInfo = (): GmailConnectionInfo => {
  if (!auth.currentUser || !gmailSession || gmailSession.uid !== auth.currentUser.uid) {
    return { connected: false, email: '', expiresAt: null, isExpired: false };
  }
  const isExpired = Date.now() >= gmailSession.expiresAt;
  return {
    connected: !isExpired,
    email: gmailSession.email,
    expiresAt: gmailSession.expiresAt,
    isExpired,
  };
};

export const getGmailAccessToken = (): string | null => {
  if (!auth.currentUser || !gmailSession || gmailSession.uid !== auth.currentUser.uid) {
    return null;
  }
  if (Date.now() >= gmailSession.expiresAt) {
    return null;
  }
  return gmailSession.accessToken;
};

export const clearGmailAccessToken = (): void => {
  gmailSession = null;
};

// Explicitly revokes the active Gmail OAuth access token via the server (with browser fallback)
// and clears all in-memory state. Never persists tokens anywhere.
export const disconnectGmail = async (): Promise<void> => {
  const tokenToRevoke = gmailSession?.accessToken ?? null;
  gmailSession = null;
  if (!tokenToRevoke) return;

  try {
    if (auth.currentUser) {
      await authFetch('/api/ai/inbox-revoke', {
        method: 'POST',
        headers: { 'X-Gmail-Access-Token': tokenToRevoke },
      });
      return;
    }
  } catch {
    // Fall back to direct Google revocation endpoint below
  }

  try {
    await fetch('https://oauth2.googleapis.com/revoke', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({ token: tokenToRevoke }).toString(),
    });
  } catch {
    // Even if Google's revoke endpoint is unreachable, local memory state is already cleared
  }
};

export const logOut = async () => {
  gmailSession = null;
  await signOut(auth);
};

export function getAuthErrorMessage(err: unknown): string {
  return classifyAuthError(err, 'signin').message;
}

export async function authFetch(
  input: string,
  init: RequestInit = {},
): Promise<Response> {
  await auth.authStateReady();
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Please sign in to continue.');
  }
  const token = await user.getIdToken();
  const headers = new Headers(init.headers);
  headers.set('Authorization', `Bearer ${token}`);
  if (typeof init.body === 'string' && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  return fetch(input, { ...init, headers });
}
