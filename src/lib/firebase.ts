import { initializeApp } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  onAuthStateChanged,
  signInWithPopup,
  type User,
} from 'firebase/auth';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const auth = getAuth(app);
export const googleAuthProvider = new GoogleAuthProvider();
googleAuthProvider.addScope('https://www.googleapis.com/auth/gmail.send');

// Cache Gmail OAuth access token strictly in memory (never localStorage/sessionStorage).
let cachedGmailAccessToken: string | null = null;
let cachedGoogleEmail: string | null = null;
let isSigningIn = false;

export function initGoogleWorkspaceAuthListener(onCleared?: () => void) {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (!user && !isSigningIn) {
      cachedGmailAccessToken = null;
      cachedGoogleEmail = null;
      if (onCleared) onCleared();
    }
  });
}

export function getGmailAccessToken(): string | null {
  return cachedGmailAccessToken;
}

export function getConnectedGoogleEmail(): string | null {
  return cachedGoogleEmail;
}

export function clearGmailAccessToken() {
  cachedGmailAccessToken = null;
  cachedGoogleEmail = null;
}

export async function signInWithGoogleAndGmailScope(): Promise<{
  user: User;
  idToken: string;
  accessToken: string | null;
}> {
  isSigningIn = true;
  try {
    const result = await signInWithPopup(auth, googleAuthProvider);
    const idToken = await result.user.getIdToken();
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (credential?.accessToken) {
      cachedGmailAccessToken = credential.accessToken;
      cachedGoogleEmail = result.user.email || null;
    }
    return {
      user: result.user,
      idToken,
      accessToken: cachedGmailAccessToken,
    };
  } finally {
    isSigningIn = false;
  }
}

function encodeBase64UrlUtf8(input: string): string {
  const bytes = new TextEncoder().encode(input);
  let binary = '';
  for (let i = 0; i < bytes.length; i += 1) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/g, '');
}

/**
 * Sends an email via the authenticated user's Gmail API (gmail.send scope).
 * Callers MUST obtain explicit user confirmation before invoking this function.
 */
export async function sendEmailViaGmailApi(params: {
  to: string;
  subject: string;
  bodyText: string;
}): Promise<{ id: string; threadId?: string }> {
  if (!cachedGmailAccessToken) {
    throw new Error('Connect Google with Gmail permission before sending via Gmail.');
  }

  const sanitizedTo = params.to.replace(/[\r\n]+/g, '').trim();
  const sanitizedSubject = params.subject.replace(/[\r\n]+/g, ' ').trim();
  const mime = [
    `To: ${sanitizedTo}`,
    `Subject: =?UTF-8?B?${btoa(unescape(encodeURIComponent(sanitizedSubject)))}?=`,
    'MIME-Version: 1.0',
    'Content-Type: text/plain; charset="UTF-8"',
    'Content-Transfer-Encoding: 8bit',
    '',
    params.bodyText,
  ].join('\r\n');

  const raw = encodeBase64UrlUtf8(mime);

  const resp = await fetch('https://gmail.googleapis.com/gmail/v1/users/me/messages/send', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${cachedGmailAccessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({ raw }),
  });

  const data = (await resp.json().catch(() => ({}))) as {
    id?: string;
    threadId?: string;
    error?: { message?: string; code?: number };
  };

  if (!resp.ok) {
    if (resp.status === 401 || resp.status === 403) {
      cachedGmailAccessToken = null;
    }
    throw new Error(data.error?.message || `Gmail API rejected send (${resp.status}).`);
  }

  return { id: data.id || 'sent', threadId: data.threadId };
}
