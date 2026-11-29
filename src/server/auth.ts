import crypto from 'node:crypto';
import type { Request, Response, NextFunction } from 'express';
import { eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { adminRoles, profiles, fixerProfiles, subscriptions } from '../db/schema.ts';
import { adminAuth } from '../lib/firebase-admin.ts';

const AUTH_SECRET =
  process.env.AUTH_SECRET ||
  crypto.createHash('sha256').update('fixgo-dev-session-key-' + (process.env.APP_URL || 'local')).digest('hex');

export const SESSION_COOKIE_NAME = 'fixgo_session';

export interface SessionPayload {
  userId: number;
  uid: string;
  email: string;
  exp: number;
}

export function createSessionToken(payload: Omit<SessionPayload, 'exp'>): string {
  const fullPayload: SessionPayload = {
    ...payload,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 7, // 7 days
  };
  const encoded = Buffer.from(JSON.stringify(fullPayload)).toString('base64url');
  const sig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

export function verifySessionToken(token: string): SessionPayload | null {
  try {
    const parts = token.split('.');
    if (parts.length !== 2) return null;
    const [encoded, sig] = parts;
    const expectedSig = crypto.createHmac('sha256', AUTH_SECRET).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expectedSig);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as SessionPayload;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(cookieHeader?: string): Record<string, string> {
  const result: Record<string, string> = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = decodeURIComponent(part.slice(idx + 1).trim());
    result[key] = val;
  }
  return result;
}

export function setSessionCookie(res: Response, token: string) {
  res.cookie(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.NODE_ENV === 'production',
    maxAge: 1000 * 60 * 60 * 24 * 7,
    path: '/',
  });
}

export function clearSessionCookie(res: Response) {
  res.clearCookie(SESSION_COOKIE_NAME, { path: '/' });
}

export interface AuthUserContext {
  id: number;
  uid: string;
  email: string;
  role: string;
  fullName: string;
  emailVerified: boolean;
  status: string;
  avatarUrl: string | null;
  location: string | null;
  phone: string | null;
  bio: string | null;
  fixerProfileId: number | null;
  isPlusActive: boolean;
  isAdmin: boolean;
  xpPoints: number;
  levelName: string;
  currentStreak: number;
  longestStreak: number;
  lastActivityDate: string | null;
  shareNeighbourhoodLocation: boolean;
  preferredLanguage: string;
  notificationPrefs: {
    frequency: 'instant' | 'daily_digest';
    quietHoursEnabled: boolean;
    quietHoursStart: string;
    quietHoursEnd: string;
    emailReminders: boolean;
  };
  optOutPublicRecognition: boolean;
}

export interface AuthRequest extends Request {
  authUser?: AuthUserContext;
}

export async function resolveUserFromToken(token: string): Promise<AuthUserContext | null> {
  // 1. Try FixGo HMAC session token first
  const session = verifySessionToken(token);
  let profileRow: typeof profiles.$inferSelect | undefined;

  if (session) {
    const rows = await db.select().from(profiles).where(eq(profiles.id, session.userId)).limit(1);
    profileRow = rows[0];
  } else {
    // 2. Try Firebase ID token
    try {
      const decoded = await adminAuth.verifyIdToken(token);
      const rows = await db.select().from(profiles).where(eq(profiles.uid, decoded.uid)).limit(1);
      profileRow = rows[0];
    } catch {
      return null;
    }
  }

  if (!profileRow) return null;

  const [fixerRow] = await db
    .select({ id: fixerProfiles.id })
    .from(fixerProfiles)
    .where(eq(fixerProfiles.userId, profileRow.id))
    .limit(1);

  const [subRow] = await db
    .select({ status: subscriptions.status, planCode: subscriptions.planCode })
    .from(subscriptions)
    .where(eq(subscriptions.userId, profileRow.id))
    .limit(1);

  const [adminRow] = await db
    .select({ id: adminRoles.id })
    .from(adminRoles)
    .where(eq(adminRoles.userId, profileRow.id))
    .limit(1);

  return {
    id: profileRow.id,
    uid: profileRow.uid,
    email: profileRow.email,
    role: profileRow.role,
    fullName: profileRow.fullName,
    emailVerified: profileRow.emailVerified,
    status: profileRow.status,
    avatarUrl: profileRow.avatarUrl,
    location: profileRow.location,
    phone: profileRow.phone,
    bio: profileRow.bio,
    fixerProfileId: fixerRow?.id ?? null,
    isPlusActive: subRow?.planCode === 'fixgo_plus' && subRow?.status === 'active',
    isAdmin: Boolean(adminRow),
    xpPoints: profileRow.xpPoints ?? 0,
    levelName: profileRow.levelName ?? 'Beginner',
    currentStreak: profileRow.currentStreak ?? 0,
    longestStreak: profileRow.longestStreak ?? 0,
    lastActivityDate: profileRow.lastActivityDate ?? null,
    shareNeighbourhoodLocation: Boolean(profileRow.shareNeighbourhoodLocation),
    preferredLanguage: profileRow.preferredLanguage || 'English',
    notificationPrefs: profileRow.notificationPrefs || {
      frequency: 'instant',
      quietHoursEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      emailReminders: true,
    },
    optOutPublicRecognition: Boolean(profileRow.optOutPublicRecognition),
  };
}

export async function requireAuth(req: AuthRequest, res: Response, next: NextFunction) {
  try {
    const authHeader = req.headers.authorization;
    const cookies = parseCookies(req.headers.cookie);
    const token =
      authHeader && authHeader.startsWith('Bearer ')
        ? authHeader.slice(7).trim()
        : cookies[SESSION_COOKIE_NAME];

    if (!token) {
      return res.status(401).json({ error: 'Authentication required. Please sign in.' });
    }

    const user = await resolveUserFromToken(token);
    if (!user) {
      return res.status(401).json({ error: 'Invalid or expired session. Please sign in again.' });
    }

    if (user.status === 'suspended') {
      return res.status(403).json({
        error: 'Your account has been suspended by an administrator. Contact support for review.',
      });
    }

    req.authUser = user;
    next();
  } catch (err) {
    console.error('Auth middleware error:', err);
    return res.status(500).json({ error: 'Authentication verification failed.' });
  }
}

export function requireAdmin(req: AuthRequest, res: Response, next: NextFunction) {
  if (!req.authUser?.isAdmin) {
    return res.status(403).json({ error: 'Administrator privileges required.' });
  }
  next();
}

// Sliding-window in-memory rate limiter
const rateBuckets = new Map<string, number[]>();

export function rateLimit(maxRequests: number, windowMs: number) {
  return (req: Request, res: Response, next: NextFunction) => {
    const ip = req.ip || req.socket.remoteAddress || 'unknown';
    const key = `${req.path}:${ip}`;
    const now = Date.now();
    const recent = (rateBuckets.get(key) || []).filter((ts) => now - ts < windowMs);
    if (recent.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many requests. Please wait a moment before trying again.',
      });
    }
    recent.push(now);
    rateBuckets.set(key, recent);
    next();
  };
}
