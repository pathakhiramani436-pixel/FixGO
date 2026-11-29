import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import bcrypt from 'bcryptjs';
import { and, desc, eq, gte, ilike, inArray, or, sql } from 'drizzle-orm';
import type { Express, Response } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  adminRoles,
  blockedUsers,
  bookings,
  communityComments,
  communityLikes,
  communityPosts,
  conversations,
  fixaiConversations,
  fixaiMessages,
  fixaiTemplates,
  fixerProfiles,
  fixerSkills,
  followedTopics,
  homeAppliances,
  homeRepairHistory,
  maintenanceTasks,
  messages,
  notifications,
  payments,
  profiles,
  quotations,
  repairRequests,
  reports,
  reviews,
  savedSolutions,
  serviceCategories,
  serviceListings,
  subscriptions,
  warrantyRecords,
  xpLedger,
} from '../db/schema.ts';
import {
  BOOKING_STATUSES,
  canPayBooking,
  canSubmitReview,
  filterMarketplaceListings,
  hasOverlappingBooking,
  resolveDualCompletionUpdate,
  validateBookingTransition,
  validateSandboxPaymentInput,
  validateUploadFile,
  type BookingStatus,
} from '../lib/domain.ts';
import { getTodayDateKey } from '../lib/platform.ts';
import { adminAuth } from '../lib/firebase-admin.ts';
import {
  clearSessionCookie,
  createSessionToken,
  rateLimit,
  requireAuth,
  resolveUserFromToken,
  setSessionCookie,
  type AuthRequest,
} from './auth.ts';
import { runFixAiDiagnostic } from './fixai.ts';
import { awardUserXp } from './gamification.ts';
import {
  getPlatformEmailConfig,
  getRecentEmailDeliveries,
  recordEmailDelivery,
  sendCustomTestEmail,
  sendPasswordResetEmail,
  sendPaymentReceiptEmail,
  sendVerificationEmail,
} from './mailer.ts';
import { registerPlatformRoutes } from './platformRoutes.ts';
import { pushToUsers } from './ws.ts';

const UPLOADS_DIR = path.resolve(process.cwd(), 'uploads');

async function ensureOwnerAdminRole(userId: number, email: string) {
  const { ownerEmail } = getPlatformEmailConfig();
  if (email.trim().toLowerCase() !== ownerEmail) return;
  await db
    .insert(adminRoles)
    .values({
      userId,
      roleLevel: 'super_admin',
      grantedBy: 'owner_email_config',
    })
    .onConflictDoNothing({ target: adminRoles.userId });
}

function safeProfile(row: typeof profiles.$inferSelect) {
  return {
    id: row.id,
    uid: row.uid,
    email: row.email,
    authProvider: row.authProvider,
    emailVerified: row.emailVerified,
    role: row.role,
    fullName: row.fullName,
    avatarUrl: row.avatarUrl,
    location: row.location,
    phone: row.phone,
    bio: row.bio,
    status: row.status,
    xpPoints: row.xpPoints ?? 0,
    levelName: row.levelName ?? 'Beginner',
    currentStreak: row.currentStreak ?? 0,
    longestStreak: row.longestStreak ?? 0,
    lastActivityDate: row.lastActivityDate ?? null,
    shareNeighbourhoodLocation: Boolean(row.shareNeighbourhoodLocation),
    preferredLanguage: row.preferredLanguage ?? 'English',
    notificationPrefs: row.notificationPrefs ?? {
      frequency: 'instant',
      quietHoursEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      emailReminders: true,
    },
    optOutPublicRecognition: Boolean(row.optOutPublicRecognition),
    createdAt: row.createdAt,
  };
}

async function isUserAdmin(userId: number): Promise<boolean> {
  const [row] = await db
    .select({ id: adminRoles.id })
    .from(adminRoles)
    .where(eq(adminRoles.userId, userId))
    .limit(1);
  return Boolean(row);
}

export function registerApiRoutes(app: Express) {
  registerPlatformRoutes(app);
  // ---------------- AUTH ROUTES ----------------
  app.post('/api/auth/register', rateLimit(15, 60_000), async (req, res) => {
    try {
      const schema = z.object({
        fullName: z.string().trim().min(2).max(80),
        email: z.string().trim().email().max(160),
        password: z.string().min(8).max(128),
        role: z.enum(['user', 'fixer', 'both']).default('user'),
        location: z.string().trim().max(120).optional().default(''),
        professionalName: z.string().trim().max(100).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid registration input.' });
      }

      const emailLower = parsed.data.email.toLowerCase();
      const existing = await db.select({ id: profiles.id }).from(profiles).where(eq(profiles.email, emailLower)).limit(1);
      if (existing.length > 0) {
        return res.status(409).json({ error: 'An account with this email already exists.' });
      }

      const passwordHash = await bcrypt.hash(parsed.data.password, 10);
      const uid = `local:${crypto.randomUUID()}`;
      const verificationToken = crypto.randomBytes(4).toString('hex').toUpperCase();

      const [created] = await db
        .insert(profiles)
        .values({
          uid,
          email: emailLower,
          passwordHash,
          authProvider: 'email',
          emailVerified: false,
          verificationToken,
          role: parsed.data.role,
          fullName: parsed.data.fullName,
          location: parsed.data.location,
        })
        .returning();

      let fixerProfileId: number | null = null;
      if (parsed.data.role === 'fixer' || parsed.data.role === 'both') {
        const [fp] = await db
          .insert(fixerProfiles)
          .values({
            userId: created.id,
            professionalName: parsed.data.professionalName?.trim() || parsed.data.fullName,
            serviceAreas: parsed.data.location ? [parsed.data.location] : [],
          })
          .returning({ id: fixerProfiles.id });
        fixerProfileId = fp.id;
      }

      const token = createSessionToken({ userId: created.id, uid: created.uid, email: created.email });
      setSessionCookie(res, token);

      await ensureOwnerAdminRole(created.id, created.email);
      const isAdmin = await isUserAdmin(created.id);
      const mailResult = await sendVerificationEmail({
        to: created.email,
        fullName: created.fullName,
        code: verificationToken,
      });

      res.status(201).json({
        user: { ...safeProfile(created), fixerProfileId, isPlusActive: false, isAdmin },
        sessionToken: token,
        emailDeliveryConfigured: mailResult.deliveredViaSmtp,
        emailTransport: mailResult.transport,
        emailPreviewUrl: mailResult.previewUrl,
        senderEmail: mailResult.senderEmail,
        verificationCodePreview:
          mailResult.transport !== 'gmail_smtp' ? verificationToken : undefined,
      });
    } catch (err) {
      console.error('Register error:', err);
      res.status(500).json({ error: 'Unable to create account right now.' });
    }
  });

  app.post('/api/auth/login', rateLimit(20, 60_000), async (req, res) => {
    try {
      const schema = z.object({
        email: z.string().trim().email(),
        password: z.string().min(1),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Please enter a valid email and password.' });
      }

      const emailLower = parsed.data.email.toLowerCase();
      const [user] = await db.select().from(profiles).where(eq(profiles.email, emailLower)).limit(1);

      if (!user || !user.passwordHash) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      const valid = await bcrypt.compare(parsed.data.password, user.passwordHash);
      if (!valid) {
        return res.status(401).json({ error: 'Invalid email or password.' });
      }

      if (user.status === 'suspended') {
        return res.status(403).json({
          error: 'This account has been suspended by an administrator.',
        });
      }

      await ensureOwnerAdminRole(user.id, user.email);

      const [fp] = await db
        .select({ id: fixerProfiles.id })
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, user.id))
        .limit(1);

      const [sub] = await db
        .select({ status: subscriptions.status, planCode: subscriptions.planCode })
        .from(subscriptions)
        .where(eq(subscriptions.userId, user.id))
        .limit(1);

      const isAdmin = await isUserAdmin(user.id);
      const token = createSessionToken({ userId: user.id, uid: user.uid, email: user.email });
      setSessionCookie(res, token);

      res.json({
        user: {
          ...safeProfile(user),
          fixerProfileId: fp?.id ?? null,
          isPlusActive: sub?.planCode === 'fixgo_plus' && sub?.status === 'active',
          isAdmin,
        },
        sessionToken: token,
      });
    } catch (err) {
      console.error('Login error:', err);
      res.status(500).json({ error: 'Unable to sign in right now.' });
    }
  });

  app.post('/api/auth/firebase-sync', rateLimit(20, 60_000), async (req, res) => {
    try {
      const schema = z.object({
        idToken: z.string().min(10),
        role: z.enum(['user', 'fixer', 'both']).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Missing Firebase ID token.' });
      }

      const decoded = await adminAuth.verifyIdToken(parsed.data.idToken);
      const email = (decoded.email || '').toLowerCase();
      if (!email) {
        return res.status(400).json({ error: 'Google account must provide an email address.' });
      }

      const existingByEmail = await db.select().from(profiles).where(eq(profiles.email, email)).limit(1);
      let userRow: typeof profiles.$inferSelect;

      if (existingByEmail.length > 0 && existingByEmail[0].uid !== decoded.uid) {
        // Link existing email account to Google uid
        const [updated] = await db
          .update(profiles)
          .set({
            uid: decoded.uid,
            emailVerified: true,
            avatarUrl: existingByEmail[0].avatarUrl || decoded.picture || null,
            updatedAt: new Date(),
          })
          .where(eq(profiles.id, existingByEmail[0].id))
          .returning();
        userRow = updated;
      } else {
        const [upserted] = await db
          .insert(profiles)
          .values({
            uid: decoded.uid,
            email,
            authProvider: 'google',
            emailVerified: Boolean(decoded.email_verified),
            fullName: decoded.name || email.split('@')[0],
            avatarUrl: decoded.picture || null,
            role: parsed.data.role || 'user',
          })
          .onConflictDoUpdate({
            target: profiles.uid,
            set: {
              email,
              emailVerified: Boolean(decoded.email_verified),
              updatedAt: new Date(),
            },
          })
          .returning();
        userRow = upserted;
      }

      if (userRow.status === 'suspended') {
        return res.status(403).json({ error: 'This account has been suspended by an administrator.' });
      }

      let [fp] = await db
        .select({ id: fixerProfiles.id })
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, userRow.id))
        .limit(1);

      if (!fp && (parsed.data.role === 'fixer' || parsed.data.role === 'both')) {
        const [createdFp] = await db
          .insert(fixerProfiles)
          .values({
            userId: userRow.id,
            professionalName: userRow.fullName,
          })
          .returning({ id: fixerProfiles.id });
        fp = createdFp;
        await db.update(profiles).set({ role: parsed.data.role }).where(eq(profiles.id, userRow.id));
      }

      const [sub] = await db
        .select({ status: subscriptions.status, planCode: subscriptions.planCode })
        .from(subscriptions)
        .where(eq(subscriptions.userId, userRow.id))
        .limit(1);

      await ensureOwnerAdminRole(userRow.id, userRow.email);
      const isAdmin = await isUserAdmin(userRow.id);

      const token = createSessionToken({ userId: userRow.id, uid: userRow.uid, email: userRow.email });
      setSessionCookie(res, token);

      res.json({
        user: {
          ...safeProfile(userRow),
          fixerProfileId: fp?.id ?? null,
          isPlusActive: sub?.planCode === 'fixgo_plus' && sub?.status === 'active',
          isAdmin,
        },
        sessionToken: token,
      });
    } catch (err) {
      console.error('Firebase sync error:', err);
      res.status(401).json({ error: 'Google sign-in verification failed.' });
    }
  });

  app.post('/api/auth/logout', (_req, res) => {
    clearSessionCookie(res);
    res.json({ ok: true });
  });

  app.get('/api/auth/me', async (req: AuthRequest, res) => {
    try {
      const authHeader = req.headers.authorization;
      const cookieHeader = req.headers.cookie || '';
      const cookieToken = cookieHeader
        .split(';')
        .map((s) => s.trim())
        .find((s) => s.startsWith('fixgo_session='))
        ?.split('=')[1];
      const token =
        authHeader && authHeader.startsWith('Bearer ')
          ? authHeader.slice(7).trim()
          : cookieToken
            ? decodeURIComponent(cookieToken)
            : '';

      if (!token) {
        return res.json({ authenticated: false, user: null });
      }
      const user = await resolveUserFromToken(token);
      if (!user) {
        clearSessionCookie(res);
        return res.json({ authenticated: false, user: null });
      }
      if (user.status === 'suspended') {
        clearSessionCookie(res);
        return res.status(403).json({ error: 'Account suspended' });
      }
      res.json({ authenticated: true, user });
    } catch (err) {
      console.error('Auth /me error:', err);
      res.status(500).json({ error: 'Failed to inspect session' });
    }
  });

  app.post('/api/auth/verify-email', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({ code: z.string().trim().min(4).max(32) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter the verification code.' });
      }

      const [user] = await db.select().from(profiles).where(eq(profiles.id, req.authUser!.id)).limit(1);
      if (!user) return res.status(404).json({ error: 'Account not found.' });
      if (user.emailVerified) return res.json({ verified: true });

      if (!user.verificationToken || user.verificationToken !== parsed.data.code.toUpperCase()) {
        return res.status(400).json({ error: 'Invalid verification code.' });
      }

      await db
        .update(profiles)
        .set({ emailVerified: true, verificationToken: null, updatedAt: new Date() })
        .where(eq(profiles.id, user.id));

      res.json({ verified: true });
    } catch (err) {
      console.error('Verify email error:', err);
      res.status(500).json({ error: 'Email verification failed.' });
    }
  });

  app.post('/api/auth/resend-verification', requireAuth, async (req: AuthRequest, res) => {
    try {
      const code = crypto.randomBytes(4).toString('hex').toUpperCase();
      await db
        .update(profiles)
        .set({ verificationToken: code, updatedAt: new Date() })
        .where(eq(profiles.id, req.authUser!.id));

      const mailResult = await sendVerificationEmail({
        to: req.authUser!.email,
        fullName: req.authUser!.fullName,
        code,
      });

      res.json({
        sent: mailResult.deliveredViaSmtp,
        emailDeliveryConfigured: mailResult.deliveredViaSmtp,
        emailTransport: mailResult.transport,
        emailPreviewUrl: mailResult.previewUrl,
        senderEmail: mailResult.senderEmail,
        verificationCodePreview:
          mailResult.transport !== 'gmail_smtp' ? code : undefined,
      });
    } catch (err) {
      console.error('Resend verification error:', err);
      res.status(500).json({ error: 'Failed to generate verification code.' });
    }
  });

  app.post('/api/auth/forgot-password', rateLimit(10, 60_000), async (req, res) => {
    try {
      const schema = z.object({ email: z.string().trim().email() });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email address.' });

      const emailLower = parsed.data.email.toLowerCase();
      const [user] = await db.select().from(profiles).where(eq(profiles.email, emailLower)).limit(1);

      const cfg = getPlatformEmailConfig();
      if (!user) {
        return res.json({
          ok: true,
          emailDeliveryConfigured: cfg.smtpConfigured,
          senderEmail: cfg.smtpUser,
          message: 'If an account matches this email, password reset instructions have been prepared.',
        });
      }

      const resetToken = crypto.randomBytes(4).toString('hex').toUpperCase();
      const expiresAt = new Date(Date.now() + 1000 * 60 * 30);
      await db
        .update(profiles)
        .set({ resetToken, resetExpiresAt: expiresAt, updatedAt: new Date() })
        .where(eq(profiles.id, user.id));

      const mailResult = await sendPasswordResetEmail({
        to: user.email,
        fullName: user.fullName,
        code: resetToken,
      });

      res.json({
        ok: true,
        emailDeliveryConfigured: mailResult.deliveredViaSmtp,
        emailTransport: mailResult.transport,
        emailPreviewUrl: mailResult.previewUrl,
        senderEmail: mailResult.senderEmail,
        resetCodePreview: mailResult.transport !== 'gmail_smtp' ? resetToken : undefined,
        message:
          mailResult.transport === 'gmail_smtp'
            ? `Password reset code sent from ${mailResult.senderEmail} to your email.`
            : mailResult.deliveredViaSmtp
              ? `Password reset email sent via live test SMTP from ${mailResult.senderEmail}.`
              : `Reset code generated via ${mailResult.senderEmail}.`,
      });
    } catch (err) {
      console.error('Forgot password error:', err);
      res.status(500).json({ error: 'Unable to initiate password reset.' });
    }
  });

  app.post('/api/auth/reset-password', rateLimit(10, 60_000), async (req, res) => {
    try {
      const schema = z.object({
        email: z.string().trim().email(),
        code: z.string().trim().min(4),
        newPassword: z.string().min(8).max(128),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid reset input.' });
      }

      const [user] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.email, parsed.data.email.toLowerCase()))
        .limit(1);

      if (
        !user ||
        !user.resetToken ||
        user.resetToken !== parsed.data.code.toUpperCase() ||
        !user.resetExpiresAt ||
        user.resetExpiresAt.getTime() < Date.now()
      ) {
        return res.status(400).json({ error: 'Invalid or expired reset code.' });
      }

      const passwordHash = await bcrypt.hash(parsed.data.newPassword, 10);
      await db
        .update(profiles)
        .set({
          passwordHash,
          resetToken: null,
          resetExpiresAt: null,
          updatedAt: new Date(),
        })
        .where(eq(profiles.id, user.id));

      res.json({ ok: true });
    } catch (err) {
      console.error('Reset password error:', err);
      res.status(500).json({ error: 'Unable to reset password.' });
    }
  });

  // ---------------- FILE UPLOADS ----------------
  app.post('/api/uploads', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        mimeType: z.string().min(3).max(80),
        base64Data: z.string().min(8),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid upload payload.' });
      }

      const rawBase64 = parsed.data.base64Data.includes(',')
        ? parsed.data.base64Data.split(',')[1]
        : parsed.data.base64Data;
      const buf = Buffer.from(rawBase64, 'base64');

      const check = validateUploadFile({ mimeType: parsed.data.mimeType, sizeBytes: buf.byteLength });
      if (!check.valid || !check.extension) {
        return res.status(400).json({ error: check.error || 'Invalid file.' });
      }

      await fs.mkdir(UPLOADS_DIR, { recursive: true });
      const filename = `${crypto.randomUUID()}.${check.extension}`;
      await fs.writeFile(path.join(UPLOADS_DIR, filename), buf);

      res.status(201).json({
        url: `/uploads/${filename}`,
        kind: check.kind,
        mimeType: parsed.data.mimeType,
      });
    } catch (err) {
      console.error('Upload error:', err);
      res.status(500).json({ error: 'File upload failed.' });
    }
  });

  // ---------------- CATEGORIES & MARKETPLACE ----------------
  app.get('/api/categories', requireAuth, async (_req, res) => {
    try {
      const rows = await db.select().from(serviceCategories).orderBy(serviceCategories.sortOrder);
      res.json({ categories: rows });
    } catch (err) {
      console.error('Categories error:', err);
      res.status(500).json({ error: 'Failed to load service categories.' });
    }
  });

  app.get('/api/marketplace', requireAuth, async (req: AuthRequest, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q : '';
      const categoryId = req.query.categoryId ? Number(req.query.categoryId) : undefined;
      const location = typeof req.query.location === 'string' ? req.query.location : '';
      const availability = typeof req.query.availability === 'string' ? req.query.availability : '';
      const maxPrice = req.query.maxPrice ? Number(req.query.maxPrice) : undefined;
      const serviceMode = typeof req.query.serviceMode === 'string' ? req.query.serviceMode : 'all';
      const verifiedOnly = req.query.verifiedOnly === 'true' || req.query.verifiedOnly === '1';
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 12));

      const rawListings = await db
        .select({
          id: serviceListings.id,
          fixerProfileId: serviceListings.fixerProfileId,
          categoryId: serviceListings.categoryId,
          title: serviceListings.title,
          description: serviceListings.description,
          priceInr: serviceListings.priceInr,
          pricingUnit: serviceListings.pricingUnit,
          serviceMode: serviceListings.serviceMode,
          location: serviceListings.location,
          imageUrl: serviceListings.imageUrl,
          isActive: serviceListings.isActive,
          moderationStatus: serviceListings.moderationStatus,
          createdAt: serviceListings.createdAt,
          categoryName: serviceCategories.name,
          fixerName: fixerProfiles.professionalName,
          fixerHeadline: fixerProfiles.headline,
          fixerAvailability: fixerProfiles.availabilityStatus,
          fixerVerification: fixerProfiles.verificationStatus,
          fixerRating: fixerProfiles.ratingAvg,
          fixerReviewCount: fixerProfiles.reviewCount,
          fixerCompletedJobs: fixerProfiles.completedJobsCount,
          fixerAvatar: profiles.avatarUrl,
          ownerStatus: profiles.status,
        })
        .from(serviceListings)
        .innerJoin(fixerProfiles, eq(serviceListings.fixerProfileId, fixerProfiles.id))
        .innerJoin(profiles, eq(fixerProfiles.userId, profiles.id))
        .innerJoin(serviceCategories, eq(serviceListings.categoryId, serviceCategories.id))
        .where(
          and(
            eq(serviceListings.isActive, true),
            eq(serviceListings.moderationStatus, 'approved'),
            eq(profiles.status, 'active')
          )
        )
        .orderBy(desc(serviceListings.createdAt));

      // Aggregate ONLY reviews from jobs marked Complete by BOTH parties
      const visibleReviews = await db
        .select({
          fixerProfileId: reviews.fixerProfileId,
          rating: reviews.rating,
        })
        .from(reviews)
        .innerJoin(bookings, eq(reviews.bookingId, bookings.id))
        .where(
          and(
            eq(bookings.status, 'Completed'),
            eq(bookings.customerCompleted, true),
            eq(bookings.fixerCompleted, true)
          )
        );

      const ratingStats = new Map<number, { sum: number; count: number }>();
      for (const rv of visibleReviews) {
        const cur = ratingStats.get(rv.fixerProfileId) || { sum: 0, count: 0 };
        cur.sum += rv.rating;
        cur.count += 1;
        ratingStats.set(rv.fixerProfileId, cur);
      }

      const fixerIds = [...new Set(rawListings.map((l) => l.fixerProfileId))];
      const skillsRows =
        fixerIds.length > 0
          ? await db
              .select({
                fixerProfileId: fixerSkills.fixerProfileId,
                skillName: fixerSkills.skillName,
              })
              .from(fixerSkills)
              .where(inArray(fixerSkills.fixerProfileId, fixerIds))
          : [];

      const skillsByFixer = new Map<number, string[]>();
      for (const s of skillsRows) {
        const arr = skillsByFixer.get(s.fixerProfileId) || [];
        arr.push(s.skillName);
        skillsByFixer.set(s.fixerProfileId, arr);
      }

      const enriched = rawListings.map((item) => {
        const stat = ratingStats.get(item.fixerProfileId);
        const visibleAvg = stat && stat.count > 0 ? (stat.sum / stat.count).toFixed(2) : '0.00';
        const visibleCount = stat ? stat.count : 0;
        return {
          ...item,
          fixerRating: visibleAvg,
          fixerReviewCount: visibleCount,
          fixerSkills: skillsByFixer.get(item.fixerProfileId) || [],
          fixerRatingNum: Number(visibleAvg),
        };
      });

      const filtered = filterMarketplaceListings(
        enriched.map((e) => ({
          id: e.id,
          title: e.title,
          description: e.description,
          categoryId: e.categoryId,
          categoryName: e.categoryName,
          priceInr: e.priceInr,
          serviceMode: e.serviceMode,
          location: e.location,
          isActive: e.isActive,
          moderationStatus: e.moderationStatus,
          fixerName: e.fixerName,
          fixerAvailability: e.fixerAvailability,
          fixerVerification: e.fixerVerification,
          fixerSkills: e.fixerSkills,
          fixerRating: e.fixerRatingNum,
        })),
        { q, categoryId, location, availability, maxPrice, serviceMode, verifiedOnly }
      );

      const allowedIds = new Set(filtered.map((f) => f.id));
      const matchedItems = enriched.filter((e) => allowedIds.has(e.id));
      const total = matchedItems.length;
      const paged = matchedItems.slice((page - 1) * limit, page * limit);

      // Also return registered active fixers matching query/location/availability/verifiedOnly
      const allFixers = await db
        .select({
          id: fixerProfiles.id,
          userId: fixerProfiles.userId,
          professionalName: fixerProfiles.professionalName,
          headline: fixerProfiles.headline,
          experienceYears: fixerProfiles.experienceYears,
          serviceAreas: fixerProfiles.serviceAreas,
          languagesSupported: fixerProfiles.languagesSupported,
          availabilityStatus: fixerProfiles.availabilityStatus,
          verificationStatus: fixerProfiles.verificationStatus,
          ratingAvg: fixerProfiles.ratingAvg,
          reviewCount: fixerProfiles.reviewCount,
          completedJobsCount: fixerProfiles.completedJobsCount,
          avatarUrl: profiles.avatarUrl,
        })
        .from(fixerProfiles)
        .innerJoin(profiles, eq(fixerProfiles.userId, profiles.id))
        .where(eq(profiles.status, 'active'))
        .orderBy(desc(fixerProfiles.ratingAvg));

      const allFixerIds = allFixers.map((f) => f.id);
      const allSkills =
        allFixerIds.length > 0
          ? await db
              .select({
                fixerProfileId: fixerSkills.fixerProfileId,
                categoryId: fixerSkills.categoryId,
                skillName: fixerSkills.skillName,
              })
              .from(fixerSkills)
              .where(inArray(fixerSkills.fixerProfileId, allFixerIds))
          : [];

      const fixersWithSkills = allFixers
        .map((f) => {
          const stat = ratingStats.get(f.id);
          return {
            ...f,
            ratingAvg: stat && stat.count > 0 ? (stat.sum / stat.count).toFixed(2) : '0.00',
            reviewCount: stat ? stat.count : 0,
            skills: allSkills.filter((s) => s.fixerProfileId === f.id),
          };
        })
        .filter((f) => {
          if (verifiedOnly && f.verificationStatus !== 'verified') return false;
          if (availability && f.availabilityStatus !== availability) return false;
          if (categoryId && !f.skills.some((s) => s.categoryId === categoryId)) return false;
          if (location) {
            const locLower = location.toLowerCase();
            if (!f.serviceAreas.some((a) => a.toLowerCase().includes(locLower))) return false;
          }
          if (q) {
            const qLower = q.toLowerCase();
            const text = [
              f.professionalName,
              f.headline,
              ...f.serviceAreas,
              ...f.skills.map((s) => s.skillName),
            ]
              .join(' ')
              .toLowerCase();
            if (!text.includes(qLower)) return false;
          }
          return true;
        });

      res.json({
        listings: paged,
        fixers: fixersWithSkills,
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch (err) {
      console.error('Marketplace error:', err);
      res.status(500).json({ error: 'Failed to load marketplace records.' });
    }
  });

  app.get('/api/fixers/:id', requireAuth, async (req, res) => {
    try {
      const fixerId = Number(req.params.id);
      if (!Number.isInteger(fixerId) || fixerId <= 0) {
        return res.status(400).json({ error: 'Invalid fixer ID.' });
      }

      const [fixer] = await db
        .select({
          id: fixerProfiles.id,
          userId: fixerProfiles.userId,
          professionalName: fixerProfiles.professionalName,
          headline: fixerProfiles.headline,
          bio: fixerProfiles.bio,
          experienceYears: fixerProfiles.experienceYears,
          serviceAreas: fixerProfiles.serviceAreas,
          languagesSupported: fixerProfiles.languagesSupported,
          availabilityStatus: fixerProfiles.availabilityStatus,
          availabilityHours: fixerProfiles.availabilityHours,
          portfolioUrls: fixerProfiles.portfolioUrls,
          verificationStatus: fixerProfiles.verificationStatus,
          verificationNotes: fixerProfiles.verificationNotes,
          ratingAvg: fixerProfiles.ratingAvg,
          reviewCount: fixerProfiles.reviewCount,
          completedJobsCount: fixerProfiles.completedJobsCount,
          avatarUrl: profiles.avatarUrl,
          accountStatus: profiles.status,
        })
        .from(fixerProfiles)
        .innerJoin(profiles, eq(fixerProfiles.userId, profiles.id))
        .where(eq(fixerProfiles.id, fixerId))
        .limit(1);

      if (!fixer || fixer.accountStatus === 'suspended') {
        return res.status(404).json({ error: 'Fixer profile not found.' });
      }

      const skills = await db
        .select({
          id: fixerSkills.id,
          categoryId: fixerSkills.categoryId,
          skillName: fixerSkills.skillName,
          categoryName: serviceCategories.name,
        })
        .from(fixerSkills)
        .innerJoin(serviceCategories, eq(fixerSkills.categoryId, serviceCategories.id))
        .where(eq(fixerSkills.fixerProfileId, fixerId));

      const listings = await db
        .select({
          id: serviceListings.id,
          title: serviceListings.title,
          description: serviceListings.description,
          categoryId: serviceListings.categoryId,
          categoryName: serviceCategories.name,
          priceInr: serviceListings.priceInr,
          pricingUnit: serviceListings.pricingUnit,
          serviceMode: serviceListings.serviceMode,
          location: serviceListings.location,
          imageUrl: serviceListings.imageUrl,
          isActive: serviceListings.isActive,
        })
        .from(serviceListings)
        .innerJoin(serviceCategories, eq(serviceListings.categoryId, serviceCategories.id))
        .where(
          and(
            eq(serviceListings.fixerProfileId, fixerId),
            eq(serviceListings.isActive, true),
            eq(serviceListings.moderationStatus, 'approved')
          )
        );

      const fixerReviews = await db
        .select({
          id: reviews.id,
          rating: reviews.rating,
          comment: reviews.comment,
          createdAt: reviews.createdAt,
          customerName: profiles.fullName,
        })
        .from(reviews)
        .innerJoin(profiles, eq(reviews.customerId, profiles.id))
        .innerJoin(bookings, eq(reviews.bookingId, bookings.id))
        .where(
          and(
            eq(reviews.fixerProfileId, fixerId),
            eq(bookings.status, 'Completed'),
            eq(bookings.customerCompleted, true),
            eq(bookings.fixerCompleted, true)
          )
        )
        .orderBy(desc(reviews.createdAt));

      const visibleAvg =
        fixerReviews.length > 0
          ? (fixerReviews.reduce((acc, r) => acc + r.rating, 0) / fixerReviews.length).toFixed(2)
          : '0.00';

      res.json({
        fixer: {
          ...fixer,
          ratingAvg: visibleAvg,
          reviewCount: fixerReviews.length,
        },
        skills,
        listings,
        reviews: fixerReviews,
      });
    } catch (err) {
      console.error('Get fixer detail error:', err);
      res.status(500).json({ error: 'Failed to load fixer profile.' });
    }
  });

  // ---------------- FIXER STUDIO (PROFILE & LISTINGS) ----------------
  app.get('/api/fixer/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [fp] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, req.authUser!.id))
        .limit(1);

      if (!fp) return res.json({ fixerProfile: null, skills: [] });

      const skills = await db
        .select({
          id: fixerSkills.id,
          categoryId: fixerSkills.categoryId,
          skillName: fixerSkills.skillName,
        })
        .from(fixerSkills)
        .where(eq(fixerSkills.fixerProfileId, fp.id));

      res.json({ fixerProfile: fp, skills });
    } catch (err) {
      console.error('Get own fixer profile error:', err);
      res.status(500).json({ error: 'Failed to load fixer profile.' });
    }
  });

  app.put('/api/fixer/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        professionalName: z.string().trim().min(2).max(100),
        headline: z.string().trim().max(160).default(''),
        bio: z.string().trim().max(1200).default(''),
        experienceYears: z.number().int().min(0).max(60).default(0),
        serviceAreas: z.array(z.string().trim().min(1).max(80)).max(20).default([]),
        languagesSupported: z.array(z.string().trim().min(1).max(40)).max(15).default(['English']),
        availabilityStatus: z.enum(['available', 'busy', 'offline']).default('available'),
        availabilityHours: z.string().trim().max(120).default('Mon–Sat, 9:00 AM – 7:00 PM'),
        portfolioUrls: z.array(z.string().trim().max(300)).max(12).default([]),
        skills: z
          .array(
            z.object({
              categoryId: z.number().int().positive(),
              skillName: z.string().trim().min(2).max(60),
            })
          )
          .max(20)
          .default([]),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid fixer profile.' });
      }

      const userId = req.authUser!.id;
      const [existing] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, userId))
        .limit(1);

      let savedFixer: typeof fixerProfiles.$inferSelect;
      if (existing) {
        const [updated] = await db
          .update(fixerProfiles)
          .set({
            professionalName: parsed.data.professionalName,
            headline: parsed.data.headline,
            bio: parsed.data.bio,
            experienceYears: parsed.data.experienceYears,
            serviceAreas: parsed.data.serviceAreas,
            languagesSupported: parsed.data.languagesSupported,
            availabilityStatus: parsed.data.availabilityStatus,
            availabilityHours: parsed.data.availabilityHours,
            portfolioUrls: parsed.data.portfolioUrls,
            updatedAt: new Date(),
          })
          .where(eq(fixerProfiles.id, existing.id))
          .returning();
        savedFixer = updated;
      } else {
        const [created] = await db
          .insert(fixerProfiles)
          .values({
            userId,
            professionalName: parsed.data.professionalName,
            headline: parsed.data.headline,
            bio: parsed.data.bio,
            experienceYears: parsed.data.experienceYears,
            serviceAreas: parsed.data.serviceAreas,
            languagesSupported: parsed.data.languagesSupported,
            availabilityStatus: parsed.data.availabilityStatus,
            availabilityHours: parsed.data.availabilityHours,
            portfolioUrls: parsed.data.portfolioUrls,
          })
          .returning();
        savedFixer = created;
      }

      // Upgrade user role to 'both' if they were 'user'
      if (req.authUser!.role === 'user') {
        await db.update(profiles).set({ role: 'both', updatedAt: new Date() }).where(eq(profiles.id, userId));
      }

      await db.delete(fixerSkills).where(eq(fixerSkills.fixerProfileId, savedFixer.id));
      if (parsed.data.skills.length > 0) {
        await db.insert(fixerSkills).values(
          parsed.data.skills.map((s) => ({
            fixerProfileId: savedFixer.id,
            categoryId: s.categoryId,
            skillName: s.skillName,
          }))
        );
      }

      const skills = await db.select().from(fixerSkills).where(eq(fixerSkills.fixerProfileId, savedFixer.id));
      res.json({ fixerProfile: savedFixer, skills });
    } catch (err) {
      console.error('Save fixer profile error:', err);
      res.status(500).json({ error: 'Failed to save fixer profile.' });
    }
  });

  app.post('/api/fixer/request-verification', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        idType: z.string().trim().max(60).optional().default(''),
        idNumberLast4: z.string().trim().max(12).optional().default(''),
        idDocumentUrl: z.string().trim().max(300).optional().nullable(),
        certificateUrls: z.array(z.string().trim().max(300)).max(6).optional().default([]),
        notes: z.string().trim().max(500).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid verification submission.' });

      const [fp] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, req.authUser!.id))
        .limit(1);

      if (!fp) {
        return res.status(400).json({ error: 'Complete your Fixer Profile before requesting verification.' });
      }
      if (fp.verificationStatus === 'verified') {
        return res.json({ fixerProfile: fp });
      }

      const prevDocs = fp.verificationDocs || {};
      const nextDocs = {
        idType: parsed.data.idType || prevDocs.idType || 'Government ID',
        idNumberLast4: parsed.data.idNumberLast4 || prevDocs.idNumberLast4 || '',
        idDocumentUrl:
          parsed.data.idDocumentUrl !== undefined ? parsed.data.idDocumentUrl : prevDocs.idDocumentUrl || null,
        certificateUrls:
          parsed.data.certificateUrls.length > 0
            ? parsed.data.certificateUrls
            : prevDocs.certificateUrls || [],
        submittedAt: new Date().toISOString(),
      };

      if (!nextDocs.idDocumentUrl && (!nextDocs.certificateUrls || nextDocs.certificateUrls.length === 0)) {
        return res.status(400).json({
          error: 'Upload an identity document or trade certification before requesting verification.',
        });
      }

      const [updated] = await db
        .update(fixerProfiles)
        .set({
          verificationStatus: 'pending',
          verificationNotes: parsed.data.notes,
          verificationDocs: nextDocs,
          updatedAt: new Date(),
        })
        .where(eq(fixerProfiles.id, fp.id))
        .returning();

      const adminRows = await db.select({ userId: adminRoles.userId }).from(adminRoles);
      const adminUserIds = adminRows.map((a) => a.userId);
      if (adminUserIds.length > 0) {
        for (const adminId of adminUserIds) {
          const [notif] = await db
            .insert(notifications)
            .values({
              userId: adminId,
              type: 'verification_request',
              title: `Verification Review Needed: ${fp.professionalName}`,
              body: `Submitted ${nextDocs.idType || 'ID'} & ${nextDocs.certificateUrls?.length || 0} certificate(s) for review.`,
              linkTab: 'home',
              referenceId: fp.id,
            })
            .returning();
          pushToUsers([adminId], { type: 'notification:new', payload: notif });
        }
      }

      res.json({ fixerProfile: updated });
    } catch (err) {
      console.error('Request verification error:', err);
      res.status(500).json({ error: 'Failed to submit verification request.' });
    }
  });

  app.get('/api/fixer/listings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [fp] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, req.authUser!.id))
        .limit(1);

      if (!fp) return res.json({ listings: [] });

      const rows = await db
        .select({
          id: serviceListings.id,
          fixerProfileId: serviceListings.fixerProfileId,
          categoryId: serviceListings.categoryId,
          categoryName: serviceCategories.name,
          title: serviceListings.title,
          description: serviceListings.description,
          priceInr: serviceListings.priceInr,
          pricingUnit: serviceListings.pricingUnit,
          serviceMode: serviceListings.serviceMode,
          location: serviceListings.location,
          imageUrl: serviceListings.imageUrl,
          isActive: serviceListings.isActive,
          moderationStatus: serviceListings.moderationStatus,
          createdAt: serviceListings.createdAt,
        })
        .from(serviceListings)
        .innerJoin(serviceCategories, eq(serviceListings.categoryId, serviceCategories.id))
        .where(eq(serviceListings.fixerProfileId, fp.id))
        .orderBy(desc(serviceListings.createdAt));

      res.json({ listings: rows });
    } catch (err) {
      console.error('Get fixer listings error:', err);
      res.status(500).json({ error: 'Failed to load your listings.' });
    }
  });

  app.post('/api/fixer/listings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [fp] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, req.authUser!.id))
        .limit(1);

      if (!fp) {
        return res.status(400).json({ error: 'Please create your Fixer Profile before publishing a service.' });
      }

      const schema = z.object({
        categoryId: z.number().int().positive(),
        title: z.string().trim().min(5).max(120),
        description: z.string().trim().min(15).max(1500),
        priceInr: z.number().int().min(50).max(500000),
        pricingUnit: z.enum(['fixed', 'hourly', 'inspection']).default('fixed'),
        serviceMode: z.enum(['onsite', 'remote', 'both']).default('onsite'),
        location: z.string().trim().min(2).max(120),
        imageUrl: z.string().trim().max(300).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid listing data.' });
      }

      const [created] = await db
        .insert(serviceListings)
        .values({
          fixerProfileId: fp.id,
          categoryId: parsed.data.categoryId,
          title: parsed.data.title,
          description: parsed.data.description,
          priceInr: parsed.data.priceInr,
          pricingUnit: parsed.data.pricingUnit,
          serviceMode: parsed.data.serviceMode,
          location: parsed.data.location,
          imageUrl: parsed.data.imageUrl || null,
        })
        .returning();

      res.status(201).json({ listing: created });
    } catch (err) {
      console.error('Create listing error:', err);
      res.status(500).json({ error: 'Failed to publish service listing.' });
    }
  });

  app.patch('/api/fixer/listings/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const listingId = Number(req.params.id);
      const [fp] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, req.authUser!.id))
        .limit(1);

      if (!fp) return res.status(403).json({ error: 'Fixer profile required.' });

      const [existing] = await db
        .select()
        .from(serviceListings)
        .where(and(eq(serviceListings.id, listingId), eq(serviceListings.fixerProfileId, fp.id)))
        .limit(1);

      if (!existing) return res.status(404).json({ error: 'Listing not found.' });

      const schema = z.object({
        isActive: z.boolean().optional(),
        title: z.string().trim().min(5).max(120).optional(),
        description: z.string().trim().min(15).max(1500).optional(),
        priceInr: z.number().int().min(50).max(500000).optional(),
        location: z.string().trim().min(2).max(120).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid update data.' });

      const [updated] = await db
        .update(serviceListings)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(serviceListings.id, listingId))
        .returning();

      res.json({ listing: updated });
    } catch (err) {
      console.error('Update listing error:', err);
      res.status(500).json({ error: 'Failed to update listing.' });
    }
  });

  app.delete('/api/fixer/listings/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const listingId = Number(req.params.id);
      const [fp] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.userId, req.authUser!.id))
        .limit(1);

      if (!fp) return res.status(403).json({ error: 'Fixer profile required.' });

      await db
        .delete(serviceListings)
        .where(and(eq(serviceListings.id, listingId), eq(serviceListings.fixerProfileId, fp.id)));

      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete listing error:', err);
      res.status(500).json({ error: 'Failed to delete listing.' });
    }
  });

  // ---------------- REPAIR REQUESTS & BOOKINGS ----------------
  app.get('/api/repair-requests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select({
          id: repairRequests.id,
          customerId: repairRequests.customerId,
          categoryId: repairRequests.categoryId,
          categoryName: serviceCategories.name,
          title: repairRequests.title,
          description: repairRequests.description,
          location: repairRequests.location,
          assistanceMode: repairRequests.assistanceMode,
          mediaUrls: repairRequests.mediaUrls,
          budgetInr: repairRequests.budgetInr,
          urgency: repairRequests.urgency,
          preferredDate: repairRequests.preferredDate,
          status: repairRequests.status,
          createdAt: repairRequests.createdAt,
        })
        .from(repairRequests)
        .innerJoin(serviceCategories, eq(repairRequests.categoryId, serviceCategories.id))
        .where(eq(repairRequests.customerId, req.authUser!.id))
        .orderBy(desc(repairRequests.createdAt));

      res.json({ repairRequests: rows });
    } catch (err) {
      console.error('Get repair requests error:', err);
      res.status(500).json({ error: 'Failed to load repair requests.' });
    }
  });

  app.post('/api/repair-requests', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        categoryId: z.number().int().positive(),
        title: z.string().trim().min(4).max(140),
        description: z.string().trim().min(10).max(2000),
        location: z.string().trim().min(2).max(160),
        assistanceMode: z.enum(['physical', 'remote']).default('physical'),
        mediaUrls: z.array(z.string().max(300)).max(6).default([]),
        budgetInr: z.number().int().positive().nullable().optional(),
        urgency: z.enum(['low', 'normal', 'urgent', 'emergency']).default('normal'),
        preferredDate: z.string().trim().max(40).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid repair request.' });
      }

      const [created] = await db
        .insert(repairRequests)
        .values({
          customerId: req.authUser!.id,
          categoryId: parsed.data.categoryId,
          title: parsed.data.title,
          description: parsed.data.description,
          location: parsed.data.location,
          assistanceMode: parsed.data.assistanceMode,
          mediaUrls: parsed.data.mediaUrls,
          budgetInr: parsed.data.budgetInr ?? null,
          urgency: parsed.data.urgency,
          preferredDate: parsed.data.preferredDate,
        })
        .returning();

      res.status(201).json({ repairRequest: created });
    } catch (err) {
      console.error('Create repair request error:', err);
      res.status(500).json({ error: 'Failed to create repair request.' });
    }
  });

  app.patch('/api/repair-requests/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        return res.status(400).json({ error: 'Invalid repair request ID.' });
      }
      const schema = z.object({
        categoryId: z.number().int().positive().optional(),
        title: z.string().trim().min(4).max(140).optional(),
        description: z.string().trim().min(10).max(2000).optional(),
        location: z.string().trim().min(2).max(160).optional(),
        assistanceMode: z.enum(['physical', 'remote']).optional(),
        mediaUrls: z.array(z.string().max(300)).max(6).optional(),
        budgetInr: z.number().int().positive().nullable().optional(),
        urgency: z.enum(['low', 'normal', 'urgent', 'emergency']).optional(),
        preferredDate: z.string().trim().max(40).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid repair request update.' });
      }

      const [existing] = await db
        .select()
        .from(repairRequests)
        .where(and(eq(repairRequests.id, requestId), eq(repairRequests.customerId, req.authUser!.id)))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Repair request not found.' });
      }
      if (existing.status !== 'open') {
        return res.status(400).json({ error: 'Only open repair requests can be edited.' });
      }

      const [updated] = await db
        .update(repairRequests)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(repairRequests.id, requestId))
        .returning();

      res.json({ repairRequest: updated });
    } catch (err) {
      console.error('Update repair request error:', err);
      res.status(500).json({ error: 'Failed to update repair request.' });
    }
  });

  app.post('/api/repair-requests/:id/cancel', requireAuth, async (req: AuthRequest, res) => {
    try {
      const requestId = Number(req.params.id);
      if (!Number.isInteger(requestId) || requestId <= 0) {
        return res.status(400).json({ error: 'Invalid repair request ID.' });
      }
      const [existing] = await db
        .select()
        .from(repairRequests)
        .where(and(eq(repairRequests.id, requestId), eq(repairRequests.customerId, req.authUser!.id)))
        .limit(1);
      if (!existing) {
        return res.status(404).json({ error: 'Repair request not found.' });
      }
      if (existing.status !== 'open') {
        return res.status(400).json({ error: 'This repair request is no longer open.' });
      }

      const [updated] = await db
        .update(repairRequests)
        .set({ status: 'closed', updatedAt: new Date() })
        .where(eq(repairRequests.id, requestId))
        .returning();

      res.json({ repairRequest: updated });
    } catch (err) {
      console.error('Cancel repair request error:', err);
      res.status(500).json({ error: 'Failed to cancel repair request.' });
    }
  });

  app.get('/api/bookings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const fixerProfileId = req.authUser!.fixerProfileId;

      const customerBookingsRaw = await db
        .select({
          id: bookings.id,
          repairRequestId: bookings.repairRequestId,
          customerId: bookings.customerId,
          fixerProfileId: bookings.fixerProfileId,
          serviceListingId: bookings.serviceListingId,
          categoryId: bookings.categoryId,
          categoryName: serviceCategories.name,
          problemTitle: bookings.problemTitle,
          problemDescription: bookings.problemDescription,
          serviceLocation: bookings.serviceLocation,
          assistanceMode: bookings.assistanceMode,
          mediaUrls: bookings.mediaUrls,
          status: bookings.status,
          customerCompleted: bookings.customerCompleted,
          fixerCompleted: bookings.fixerCompleted,
          customerCompletedAt: bookings.customerCompletedAt,
          fixerCompletedAt: bookings.fixerCompletedAt,
          appointmentAt: bookings.appointmentAt,
          proposedAppointmentAt: bookings.proposedAppointmentAt,
          appointmentNotes: bookings.appointmentNotes,
          disputeReason: bookings.disputeReason,
          quotedPriceInr: bookings.quotedPriceInr,
          createdAt: bookings.createdAt,
          updatedAt: bookings.updatedAt,
          fixerName: fixerProfiles.professionalName,
          fixerUserId: fixerProfiles.userId,
        })
        .from(bookings)
        .innerJoin(fixerProfiles, eq(bookings.fixerProfileId, fixerProfiles.id))
        .innerJoin(serviceCategories, eq(bookings.categoryId, serviceCategories.id))
        .where(eq(bookings.customerId, userId))
        .orderBy(desc(bookings.updatedAt));

      const fixerBookingsRaw = fixerProfileId
        ? await db
            .select({
              id: bookings.id,
              repairRequestId: bookings.repairRequestId,
              customerId: bookings.customerId,
              fixerProfileId: bookings.fixerProfileId,
              serviceListingId: bookings.serviceListingId,
              categoryId: bookings.categoryId,
              categoryName: serviceCategories.name,
              problemTitle: bookings.problemTitle,
              problemDescription: bookings.problemDescription,
              serviceLocation: bookings.serviceLocation,
              assistanceMode: bookings.assistanceMode,
              mediaUrls: bookings.mediaUrls,
              status: bookings.status,
              customerCompleted: bookings.customerCompleted,
              fixerCompleted: bookings.fixerCompleted,
              customerCompletedAt: bookings.customerCompletedAt,
              fixerCompletedAt: bookings.fixerCompletedAt,
              appointmentAt: bookings.appointmentAt,
              proposedAppointmentAt: bookings.proposedAppointmentAt,
              appointmentNotes: bookings.appointmentNotes,
              disputeReason: bookings.disputeReason,
              quotedPriceInr: bookings.quotedPriceInr,
              createdAt: bookings.createdAt,
              updatedAt: bookings.updatedAt,
              customerName: profiles.fullName,
            })
            .from(bookings)
            .innerJoin(profiles, eq(bookings.customerId, profiles.id))
            .innerJoin(serviceCategories, eq(bookings.categoryId, serviceCategories.id))
            .where(eq(bookings.fixerProfileId, fixerProfileId))
            .orderBy(desc(bookings.updatedAt))
        : [];

      const allBookingIds = [
        ...customerBookingsRaw.map((b) => b.id),
        ...fixerBookingsRaw.map((b) => b.id),
      ];

      const quoteRows =
        allBookingIds.length > 0
          ? await db
              .select()
              .from(quotations)
              .where(inArray(quotations.bookingId, allBookingIds))
              .orderBy(desc(quotations.createdAt))
          : [];

      const reviewRows =
        allBookingIds.length > 0
          ? await db.select().from(reviews).where(inArray(reviews.bookingId, allBookingIds))
          : [];

      const paidRows =
        allBookingIds.length > 0
          ? await db
              .select()
              .from(payments)
              .where(and(inArray(payments.bookingId, allBookingIds), eq(payments.status, 'paid')))
              .orderBy(desc(payments.createdAt))
          : [];

      const attachMeta = <T extends { id: number }>(rows: T[]) =>
        rows.map((r) => {
          const paid = paidRows.find((p) => p.bookingId === r.id);
          return {
            ...r,
            paymentStatus: paid ? ('paid' as const) : ('unpaid' as const),
            paidAmountInr: paid?.amountInr ?? null,
            paidProvider: paid?.provider ?? null,
            paidOrderId: paid?.providerOrderId ?? null,
            quotations: quoteRows.filter((q) => q.bookingId === r.id),
            review: reviewRows.find((rv) => rv.bookingId === r.id) || null,
          };
        });

      res.json({
        asCustomer: attachMeta(customerBookingsRaw),
        asFixer: attachMeta(fixerBookingsRaw),
      });
    } catch (err) {
      console.error('Get bookings error:', err);
      res.status(500).json({ error: 'Failed to load bookings.' });
    }
  });

  app.post('/api/bookings', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        fixerProfileId: z.number().int().positive(),
        serviceListingId: z.number().int().positive().nullable().optional(),
        repairRequestId: z.number().int().positive().nullable().optional(),
        categoryId: z.number().int().positive(),
        problemTitle: z.string().trim().min(4).max(140),
        problemDescription: z.string().trim().min(10).max(2000),
        serviceLocation: z.string().trim().min(2).max(200),
        assistanceMode: z.enum(['physical', 'remote']).default('physical'),
        mediaUrls: z.array(z.string().max(300)).max(6).default([]),
        appointmentAt: z.string().trim().max(80).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid booking request.' });
      }

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, parsed.data.fixerProfileId))
        .limit(1);

      if (!fixer) return res.status(404).json({ error: 'Selected fixer does not exist.' });
      if (fixer.userId === req.authUser!.id) {
        return res.status(400).json({ error: 'You cannot book your own fixer profile.' });
      }

      if (parsed.data.appointmentAt) {
        const activeFixerBookings = await db
          .select({ status: bookings.status, appointmentAt: bookings.appointmentAt })
          .from(bookings)
          .where(
            and(
              eq(bookings.fixerProfileId, fixer.id),
              inArray(bookings.status, ['Confirmed', 'In Progress'])
            )
          );
        if (hasOverlappingBooking(activeFixerBookings, parsed.data.appointmentAt)) {
          return res.status(409).json({
            error: 'This fixer already has a confirmed booking at that appointment time. Please choose another slot.',
          });
        }
      }

      const [created] = await db
        .insert(bookings)
        .values({
          repairRequestId: parsed.data.repairRequestId ?? null,
          customerId: req.authUser!.id,
          fixerProfileId: fixer.id,
          serviceListingId: parsed.data.serviceListingId ?? null,
          categoryId: parsed.data.categoryId,
          problemTitle: parsed.data.problemTitle,
          problemDescription: parsed.data.problemDescription,
          serviceLocation: parsed.data.serviceLocation,
          assistanceMode: parsed.data.assistanceMode,
          mediaUrls: parsed.data.mediaUrls,
          appointmentAt: parsed.data.appointmentAt || null,
          status: 'Pending',
        })
        .returning();

      if (parsed.data.repairRequestId) {
        await db
          .update(repairRequests)
          .set({ status: 'booked', updatedAt: new Date() })
          .where(
            and(
              eq(repairRequests.id, parsed.data.repairRequestId),
              eq(repairRequests.customerId, req.authUser!.id)
            )
          );
      }

      // Ensure conversation exists
      const [existingConv] = await db
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.customerId, req.authUser!.id),
            eq(conversations.fixerProfileId, fixer.id)
          )
        )
        .limit(1);

      if (!existingConv) {
        await db.insert(conversations).values({
          customerId: req.authUser!.id,
          fixerProfileId: fixer.id,
          bookingId: created.id,
        });
      }

      const [notif] = await db
        .insert(notifications)
        .values({
          userId: fixer.userId,
          type: 'booking_new',
          title: 'New Repair Booking Request',
          body: `${req.authUser!.fullName} requested help with "${created.problemTitle}"`,
          linkTab: 'marketplace',
          referenceId: created.id,
        })
        .returning();

      pushToUsers([fixer.userId], { type: 'booking:updated', payload: created });
      pushToUsers([fixer.userId], { type: 'notification:new', payload: notif });

      res.status(201).json({ booking: created });
    } catch (err) {
      console.error('Create booking error:', err);
      res.status(500).json({ error: 'Failed to create booking.' });
    }
  });

  app.patch('/api/bookings/:id/status', requireAuth, async (req: AuthRequest, res) => {
    try {
      const bookingId = Number(req.params.id);
      const schema = z.object({
        status: z.enum(BOOKING_STATUSES),
        appointmentAt: z.string().trim().max(80).optional(),
        proposedAppointmentAt: z.string().trim().max(80).optional(),
        appointmentNotes: z.string().trim().max(400).optional(),
        disputeReason: z.string().trim().max(500).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid status update.' });

      const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, booking.fixerProfileId))
        .limit(1);

      const isCustomer = booking.customerId === req.authUser!.id;
      const isFixer = fixer?.userId === req.authUser!.id;
      if (!isCustomer && !isFixer) {
        return res.status(403).json({ error: 'You are not authorized to update this booking.' });
      }

      const actor = isFixer ? 'fixer' : 'customer';

      if (parsed.data.status === 'Completed') {
        const dual = resolveDualCompletionUpdate({
          currentStatus: booking.status as BookingStatus,
          customerCompleted: Boolean(booking.customerCompleted),
          fixerCompleted: Boolean(booking.fixerCompleted),
          actor,
        });
        if (!dual.allowed) {
          return res.status(400).json({ error: dual.reason });
        }

        const now = new Date();
        const [updated] = await db
          .update(bookings)
          .set({
            status: dual.nextStatus,
            customerCompleted: dual.customerCompleted,
            fixerCompleted: dual.fixerCompleted,
            customerCompletedAt:
              actor === 'customer' && !booking.customerCompleted ? now : booking.customerCompletedAt,
            fixerCompletedAt:
              actor === 'fixer' && !booking.fixerCompleted ? now : booking.fixerCompletedAt,
            appointmentAt: parsed.data.appointmentAt ?? booking.appointmentAt,
            appointmentNotes: parsed.data.appointmentNotes ?? booking.appointmentNotes,
            updatedAt: now,
          })
          .where(eq(bookings.id, bookingId))
          .returning();

        if (dual.bothCompleted && fixer) {
          await db
            .update(fixerProfiles)
            .set({
              completedJobsCount: fixer.completedJobsCount + 1,
              updatedAt: now,
            })
            .where(eq(fixerProfiles.id, fixer.id));

          await Promise.all([
            awardUserXp({
              userId: fixer.userId,
              sourceType: 'booking_complete_fixer',
              sourceRef: `booking:${booking.id}`,
              xpDelta: 50,
              description: `Completed repair job: ${booking.problemTitle}`,
              touchStreak: true,
            }),
            awardUserXp({
              userId: booking.customerId,
              sourceType: 'booking_complete_customer',
              sourceRef: `booking:${booking.id}`,
              xpDelta: 30,
              description: `Verified completion of "${booking.problemTitle}"`,
              touchStreak: true,
            }),
          ]);
        }

        const notifyUserId = isFixer ? booking.customerId : fixer?.userId;
        if (notifyUserId) {
          const title = dual.bothCompleted
            ? 'Job Completed by Both Parties'
            : `${isFixer ? 'Fixer' : 'Customer'} Marked Job Complete`;
          const body = dual.bothCompleted
            ? `"${booking.problemTitle}" is fully completed. Verified reviews are now unlocked.`
            : `${isFixer ? fixer?.professionalName || 'Your fixer' : 'The customer'} marked "${booking.problemTitle}" complete. Confirm completion on your end to finalize and unlock reviews.`;

          const [notif] = await db
            .insert(notifications)
            .values({
              userId: notifyUserId,
              type: 'booking_status',
              title,
              body,
              linkTab: 'marketplace',
              referenceId: booking.id,
            })
            .returning();
          pushToUsers([booking.customerId, ...(fixer ? [fixer.userId] : [])], {
            type: 'booking:updated',
            payload: updated,
          });
          pushToUsers([notifyUserId], { type: 'notification:new', payload: notif });
        }

        return res.json({ booking: updated, awaitingParty: dual.awaitingParty });
      }

      const check = validateBookingTransition(
        booking.status as BookingStatus,
        parsed.data.status,
        actor
      );
      if (!check.allowed) {
        return res.status(400).json({ error: check.reason });
      }

      let nextAppointmentAt = parsed.data.appointmentAt ?? booking.appointmentAt;
      let nextProposedAppointmentAt = booking.proposedAppointmentAt;
      let nextDisputeReason = booking.disputeReason;

      if (parsed.data.status === 'Changes Proposed') {
        const proposed = parsed.data.proposedAppointmentAt?.trim();
        if (!proposed) {
          return res.status(400).json({ error: 'Provide a proposed appointment date/time.' });
        }
        nextProposedAppointmentAt = proposed;
      }

      if (parsed.data.status === 'Confirmed') {
        const effectiveSlot =
          parsed.data.proposedAppointmentAt?.trim() ||
          parsed.data.appointmentAt?.trim() ||
          booking.proposedAppointmentAt ||
          booking.appointmentAt;
        if (effectiveSlot && fixer) {
          const activeFixerBookings = await db
            .select({ id: bookings.id, status: bookings.status, appointmentAt: bookings.appointmentAt })
            .from(bookings)
            .where(
              and(
                eq(bookings.fixerProfileId, fixer.id),
                inArray(bookings.status, ['Confirmed', 'In Progress'])
              )
            );
          const otherActive = activeFixerBookings.filter((b) => b.id !== bookingId);
          if (hasOverlappingBooking(otherActive, effectiveSlot)) {
            return res.status(409).json({
              error: 'Fixer already has an overlapping Confirmed or In Progress booking at that time.',
            });
          }
          nextAppointmentAt = effectiveSlot;
        }
        nextProposedAppointmentAt = null;
      }

      if (parsed.data.status === 'Disputed') {
        const reason = parsed.data.disputeReason?.trim() || '';
        if (reason.length < 5) {
          return res.status(400).json({ error: 'Please explain the dispute reason (at least 5 characters).' });
        }
        nextDisputeReason = reason;
      }

      const [updated] = await db
        .update(bookings)
        .set({
          status: parsed.data.status,
          appointmentAt: nextAppointmentAt,
          proposedAppointmentAt: nextProposedAppointmentAt,
          appointmentNotes: parsed.data.appointmentNotes ?? booking.appointmentNotes,
          disputeReason: nextDisputeReason,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      if (parsed.data.status === 'Confirmed') {
        await db
          .update(quotations)
          .set({ status: 'accepted' })
          .where(and(eq(quotations.bookingId, bookingId), inArray(quotations.status, ['sent', 'pending'])));
      }

      if (parsed.data.status === 'Disputed') {
        const adminRows = await db.select({ userId: adminRoles.userId }).from(adminRoles);
        for (const adminRow of adminRows) {
          const [adminNotif] = await db
            .insert(notifications)
            .values({
              userId: adminRow.userId,
              type: 'booking_disputed',
              title: `Dispute Raised on Booking #${booking.id}`,
              body: `"${booking.problemTitle}": ${nextDisputeReason}`,
              linkTab: 'marketplace',
              referenceId: booking.id,
            })
            .returning();
          pushToUsers([adminRow.userId], { type: 'notification:new', payload: adminNotif });
        }
      }

      const notifyUserId = isFixer ? booking.customerId : fixer?.userId;
      if (notifyUserId) {
        const [notif] = await db
          .insert(notifications)
          .values({
            userId: notifyUserId,
            type: parsed.data.status === 'Disputed' ? 'booking_disputed' : 'booking_status',
            title: `Booking ${parsed.data.status}`,
            body:
              parsed.data.status === 'Changes Proposed'
                ? `New appointment slot proposed for "${booking.problemTitle}": ${nextProposedAppointmentAt}`
                : parsed.data.status === 'Disputed'
                  ? `Dispute opened for "${booking.problemTitle}": ${nextDisputeReason}`
                  : `"${booking.problemTitle}" is now ${parsed.data.status}.`,
            linkTab: 'marketplace',
            referenceId: booking.id,
          })
          .returning();
        pushToUsers([booking.customerId, ...(fixer ? [fixer.userId] : [])], {
          type: 'booking:updated',
          payload: updated,
        });
        pushToUsers([notifyUserId], { type: 'notification:new', payload: notif });
      }

      res.json({ booking: updated });
    } catch (err) {
      console.error('Update booking status error:', err);
      res.status(500).json({ error: 'Failed to update booking status.' });
    }
  });

  app.post('/api/bookings/:id/quotations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const bookingId = Number(req.params.id);
      const schema = z.object({
        amountInr: z.number().int().min(50).max(500000),
        breakdown: z.string().trim().min(5).max(1000),
        estimatedDuration: z.string().trim().min(2).max(80).default('1–2 hours'),
        appointmentAt: z.string().trim().max(80).optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid quotation.' });
      }

      const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, booking.fixerProfileId))
        .limit(1);

      if (!fixer || fixer.userId !== req.authUser!.id) {
        return res.status(403).json({ error: 'Only the assigned fixer can send a quotation.' });
      }

      const [quotation] = await db
        .insert(quotations)
        .values({
          bookingId,
          fixerProfileId: fixer.id,
          amountInr: parsed.data.amountInr,
          breakdown: parsed.data.breakdown,
          estimatedDuration: parsed.data.estimatedDuration,
        })
        .returning();

      const [updatedBooking] = await db
        .update(bookings)
        .set({
          status: 'Quotation Sent',
          quotedPriceInr: parsed.data.amountInr,
          appointmentAt: parsed.data.appointmentAt ?? booking.appointmentAt,
          updatedAt: new Date(),
        })
        .where(eq(bookings.id, bookingId))
        .returning();

      const [notif] = await db
        .insert(notifications)
        .values({
          userId: booking.customerId,
          type: 'quotation_sent',
          title: 'Quotation Received',
          body: `${fixer.professionalName} sent a quote of ₹${parsed.data.amountInr} for "${booking.problemTitle}".`,
          linkTab: 'profile',
          referenceId: booking.id,
        })
        .returning();

      pushToUsers([booking.customerId, fixer.userId], {
        type: 'booking:updated',
        payload: updatedBooking,
      });
      pushToUsers([booking.customerId], { type: 'notification:new', payload: notif });

      res.status(201).json({ quotation, booking: updatedBooking });
    } catch (err) {
      console.error('Create quotation error:', err);
      res.status(500).json({ error: 'Failed to send quotation.' });
    }
  });

  app.post('/api/bookings/:id/review', requireAuth, async (req: AuthRequest, res) => {
    try {
      const bookingId = Number(req.params.id);
      const schema = z.object({
        rating: z.number().int().min(1).max(5),
        comment: z.string().trim().min(5).max(1000),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid review.' });
      }

      const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (booking.customerId !== req.authUser!.id) {
        return res.status(403).json({ error: 'Only the customer can review this booking.' });
      }

      const [existingReview] = await db
        .select()
        .from(reviews)
        .where(eq(reviews.bookingId, bookingId))
        .limit(1);

      const check = canSubmitReview(booking.status, Boolean(existingReview), {
        customerCompleted: Boolean(booking.customerCompleted),
        fixerCompleted: Boolean(booking.fixerCompleted),
      });
      if (!check.allowed) {
        return res.status(400).json({ error: check.reason });
      }

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, booking.fixerProfileId))
        .limit(1);

      if (!fixer) return res.status(404).json({ error: 'Fixer not found.' });

      const [review] = await db
        .insert(reviews)
        .values({
          bookingId,
          customerId: req.authUser!.id,
          fixerProfileId: fixer.id,
          rating: parsed.data.rating,
          comment: parsed.data.comment,
        })
        .returning();

      const allFixerVisibleReviews = await db
        .select({ rating: reviews.rating })
        .from(reviews)
        .innerJoin(bookings, eq(reviews.bookingId, bookings.id))
        .where(
          and(
            eq(reviews.fixerProfileId, fixer.id),
            eq(bookings.status, 'Completed'),
            eq(bookings.customerCompleted, true),
            eq(bookings.fixerCompleted, true)
          )
        );

      const visibleCount = allFixerVisibleReviews.length;
      const visibleAvg =
        visibleCount > 0
          ? (allFixerVisibleReviews.reduce((acc, r) => acc + r.rating, 0) / visibleCount).toFixed(2)
          : '0.00';

      await db
        .update(fixerProfiles)
        .set({
          ratingAvg: visibleAvg,
          reviewCount: visibleCount,
          updatedAt: new Date(),
        })
        .where(eq(fixerProfiles.id, fixer.id));

      await awardUserXp({
        userId: req.authUser!.id,
        sourceType: 'booking_review',
        sourceRef: `booking:${booking.id}`,
        xpDelta: 20,
        description: `Submitted verified ${parsed.data.rating}-star review`,
      });

      const [notif] = await db
        .insert(notifications)
        .values({
          userId: fixer.userId,
          type: 'review_received',
          title: `New ${parsed.data.rating}-Star Review`,
          body: `${req.authUser!.fullName} rated "${booking.problemTitle}" ${parsed.data.rating}/5.`,
          linkTab: 'marketplace',
          referenceId: booking.id,
        })
        .returning();

      pushToUsers([booking.customerId, fixer.userId], { type: 'booking:updated', payload: booking });
      pushToUsers([fixer.userId], { type: 'notification:new', payload: notif });

      res.status(201).json({ review, ratingAvg: visibleAvg, reviewCount: visibleCount });
    } catch (err) {
      console.error('Review error:', err);
      res.status(500).json({ error: 'Failed to submit review.' });
    }
  });

  // ---------------- MESSAGING ROUTES ----------------
  app.get('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const fixerProfileId = req.authUser!.fixerProfileId;

      const convRows = await db
        .select({
          id: conversations.id,
          customerId: conversations.customerId,
          fixerProfileId: conversations.fixerProfileId,
          bookingId: conversations.bookingId,
          lastMessageAt: conversations.lastMessageAt,
          mutedByCustomer: conversations.mutedByCustomer,
          mutedByFixer: conversations.mutedByFixer,
          customerName: profiles.fullName,
          customerAvatar: profiles.avatarUrl,
          fixerName: fixerProfiles.professionalName,
          fixerUserId: fixerProfiles.userId,
        })
        .from(conversations)
        .innerJoin(profiles, eq(conversations.customerId, profiles.id))
        .innerJoin(fixerProfiles, eq(conversations.fixerProfileId, fixerProfiles.id))
        .where(
          fixerProfileId
            ? or(
                eq(conversations.customerId, userId),
                eq(conversations.fixerProfileId, fixerProfileId)
              )
            : eq(conversations.customerId, userId)
        )
        .orderBy(desc(conversations.lastMessageAt));

      const blockRows = await db
        .select()
        .from(blockedUsers)
        .where(or(eq(blockedUsers.blockerId, userId), eq(blockedUsers.blockedId, userId)));

      const convIds = convRows.map((c) => c.id);
      const allMsgs =
        convIds.length > 0
          ? await db
              .select()
              .from(messages)
              .where(inArray(messages.conversationId, convIds))
              .orderBy(desc(messages.createdAt))
          : [];

      const enriched = convRows.map((c) => {
        const msgs = allMsgs.filter((m) => m.conversationId === c.id);
        const lastMsg = msgs[0] || null;
        const unreadCount = msgs.filter((m) => m.senderId !== userId && !m.isRead).length;
        const isCustomer = c.customerId === userId;
        const counterpartUserId = isCustomer ? c.fixerUserId : c.customerId;
        const counterpartName = isCustomer ? c.fixerName : c.customerName;
        const mutedByMe = isCustomer ? Boolean(c.mutedByCustomer) : Boolean(c.mutedByFixer);
        const counterpartBlocked = blockRows.some(
          (b) =>
            (b.blockerId === userId && b.blockedId === counterpartUserId) ||
            (b.blockerId === counterpartUserId && b.blockedId === userId)
        );
        return {
          ...c,
          counterpartUserId,
          counterpartName,
          mutedByMe,
          counterpartBlocked,
          lastMessage: lastMsg,
          unreadCount,
        };
      });

      res.json({ conversations: enriched });
    } catch (err) {
      console.error('Conversations error:', err);
      res.status(500).json({ error: 'Failed to load conversations.' });
    }
  });

  app.post('/api/conversations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        fixerProfileId: z.number().int().positive(),
        bookingId: z.number().int().positive().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid conversation target.' });

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, parsed.data.fixerProfileId))
        .limit(1);

      if (!fixer) return res.status(404).json({ error: 'Fixer not found.' });
      if (fixer.userId === req.authUser!.id) {
        return res.status(400).json({ error: 'Cannot message your own fixer account.' });
      }

      const [blockRow] = await db
        .select()
        .from(blockedUsers)
        .where(
          or(
            and(eq(blockedUsers.blockerId, req.authUser!.id), eq(blockedUsers.blockedId, fixer.userId)),
            and(eq(blockedUsers.blockerId, fixer.userId), eq(blockedUsers.blockedId, req.authUser!.id))
          )
        )
        .limit(1);
      if (blockRow) {
        return res.status(403).json({ error: 'Messaging is disabled because one participant has blocked the other.' });
      }

      const [existing] = await db
        .select()
        .from(conversations)
        .where(
          and(
            eq(conversations.customerId, req.authUser!.id),
            eq(conversations.fixerProfileId, fixer.id)
          )
        )
        .limit(1);

      if (existing) return res.json({ conversation: existing });

      const [created] = await db
        .insert(conversations)
        .values({
          customerId: req.authUser!.id,
          fixerProfileId: fixer.id,
          bookingId: parsed.data.bookingId ?? null,
        })
        .returning();

      res.status(201).json({ conversation: created });
    } catch (err) {
      console.error('Start conversation error:', err);
      res.status(500).json({ error: 'Failed to start conversation.' });
    }
  });

  app.get('/api/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params.id);
      const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
      if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, conv.fixerProfileId))
        .limit(1);

      if (conv.customerId !== req.authUser!.id && fixer?.userId !== req.authUser!.id) {
        return res.status(403).json({ error: 'Forbidden.' });
      }

      const rows = await db
        .select()
        .from(messages)
        .where(eq(messages.conversationId, convId))
        .orderBy(messages.createdAt);

      res.json({ messages: rows });
    } catch (err) {
      console.error('Get messages error:', err);
      res.status(500).json({ error: 'Failed to load messages.' });
    }
  });

  app.post('/api/conversations/:id/messages', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params.id);
      const schema = z.object({
        body: z.string().trim().max(2000).default(''),
        attachmentUrl: z.string().trim().max(300).optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success || (!parsed.data.body && !parsed.data.attachmentUrl)) {
        return res.status(400).json({ error: 'Enter a message or attach a file.' });
      }

      const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
      if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, conv.fixerProfileId))
        .limit(1);

      if (!fixer || (conv.customerId !== req.authUser!.id && fixer.userId !== req.authUser!.id)) {
        return res.status(403).json({ error: 'Forbidden.' });
      }

      const [blockRow] = await db
        .select()
        .from(blockedUsers)
        .where(
          or(
            and(eq(blockedUsers.blockerId, conv.customerId), eq(blockedUsers.blockedId, fixer.userId)),
            and(eq(blockedUsers.blockerId, fixer.userId), eq(blockedUsers.blockedId, conv.customerId))
          )
        )
        .limit(1);
      if (blockRow) {
        return res.status(403).json({ error: 'Cannot send messages because a user block is active on this thread.' });
      }

      const [created] = await db
        .insert(messages)
        .values({
          conversationId: convId,
          senderId: req.authUser!.id,
          body: parsed.data.body,
          attachmentUrl: parsed.data.attachmentUrl || null,
        })
        .returning();

      await db
        .update(conversations)
        .set({ lastMessageAt: new Date() })
        .where(eq(conversations.id, convId));

      const senderIsCustomer = conv.customerId === req.authUser!.id;
      const recipientUserId = senderIsCustomer ? fixer.userId : conv.customerId;
      const recipientMuted = senderIsCustomer ? conv.mutedByFixer : conv.mutedByCustomer;

      pushToUsers([conv.customerId, fixer.userId], {
        type: 'message:new',
        payload: created,
      });

      if (!recipientMuted) {
        const [notif] = await db
          .insert(notifications)
          .values({
            userId: recipientUserId,
            type: 'message_new',
            title: `Message from ${req.authUser!.fullName}`,
            body: parsed.data.body || 'Sent an attachment',
            linkTab: 'messages',
            referenceId: convId,
          })
          .returning();
        pushToUsers([recipientUserId], { type: 'notification:new', payload: notif });
      }

      res.status(201).json({ message: created });
    } catch (err) {
      console.error('Send message error:', err);
      res.status(500).json({ error: 'Failed to send message.' });
    }
  });

  app.post('/api/conversations/:id/mute', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params.id);
      const schema = z.object({ muted: z.boolean() });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid mute setting.' });

      const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
      if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, conv.fixerProfileId))
        .limit(1);

      const isCustomer = conv.customerId === req.authUser!.id;
      const isFixer = fixer?.userId === req.authUser!.id;
      if (!isCustomer && !isFixer) {
        return res.status(403).json({ error: 'Forbidden.' });
      }

      await db
        .update(conversations)
        .set(
          isCustomer
            ? { mutedByCustomer: parsed.data.muted }
            : { mutedByFixer: parsed.data.muted }
        )
        .where(eq(conversations.id, convId));

      res.json({ muted: parsed.data.muted });
    } catch (err) {
      console.error('Mute conversation error:', err);
      res.status(500).json({ error: 'Failed to update conversation mute setting.' });
    }
  });

  app.post('/api/users/:userId/block', requireAuth, async (req: AuthRequest, res) => {
    try {
      const targetUserId = Number(req.params.userId);
      if (!Number.isInteger(targetUserId) || targetUserId <= 0 || targetUserId === req.authUser!.id) {
        return res.status(400).json({ error: 'Invalid user ID.' });
      }
      const [existing] = await db
        .select()
        .from(blockedUsers)
        .where(and(eq(blockedUsers.blockerId, req.authUser!.id), eq(blockedUsers.blockedId, targetUserId)))
        .limit(1);

      if (existing) {
        await db.delete(blockedUsers).where(eq(blockedUsers.id, existing.id));
        return res.json({ blocked: false });
      }

      await db.insert(blockedUsers).values({
        blockerId: req.authUser!.id,
        blockedId: targetUserId,
      });
      res.json({ blocked: true });
    } catch (err) {
      console.error('Toggle user block error:', err);
      res.status(500).json({ error: 'Failed to update user block setting.' });
    }
  });

  app.post('/api/conversations/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convId = Number(req.params.id);
      const [conv] = await db.select().from(conversations).where(eq(conversations.id, convId)).limit(1);
      if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, conv.fixerProfileId))
        .limit(1);

      if (!fixer || (conv.customerId !== req.authUser!.id && fixer.userId !== req.authUser!.id)) {
        return res.status(403).json({ error: 'Forbidden.' });
      }

      const now = new Date();
      await db
        .update(messages)
        .set({ isRead: true, readAt: now })
        .where(
          and(
            eq(messages.conversationId, convId),
            sql`${messages.senderId} != ${req.authUser!.id}`,
            eq(messages.isRead, false)
          )
        );

      pushToUsers([conv.customerId, fixer.userId], {
        type: 'message:read',
        payload: { conversationId: convId, readerId: req.authUser!.id, readAt: now },
      });

      res.json({ ok: true });
    } catch (err) {
      console.error('Read receipt error:', err);
      res.status(500).json({ error: 'Failed to update read status.' });
    }
  });

  // ---------------- COMMUNITY HUB ROUTES ----------------
  app.get('/api/community', requireAuth, async (req: AuthRequest, res) => {
    try {
      const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
      const categoryId = req.query.categoryId ? Number(req.query.categoryId) : undefined;
      const postType = typeof req.query.postType === 'string' ? req.query.postType : 'all';
      const followedOnly = req.query.followedOnly === 'true' || req.query.followedOnly === '1';
      const page = Math.max(1, Number(req.query.page) || 1);
      const limit = Math.min(30, Math.max(1, Number(req.query.limit) || 15));

      const conditions = [eq(communityPosts.moderationStatus, 'visible')];
      if (categoryId) conditions.push(eq(communityPosts.categoryId, categoryId));
      if (postType !== 'all') conditions.push(eq(communityPosts.postType, postType));
      if (q) {
        conditions.push(
          or(
            ilike(communityPosts.title, `%${q}%`),
            ilike(communityPosts.body, `%${q}%`)
          )!
        );
      }

      if (followedOnly) {
        const myTopics = await db
          .select({ categoryId: followedTopics.categoryId })
          .from(followedTopics)
          .where(eq(followedTopics.userId, req.authUser!.id));
        const catIds = myTopics.map((t) => t.categoryId);
        if (catIds.length === 0) {
          return res.json({
            posts: [],
            pagination: { page: 1, limit, total: 0, totalPages: 1 },
          });
        }
        conditions.push(inArray(communityPosts.categoryId, catIds));
      }

      const blockRows = await db
        .select()
        .from(blockedUsers)
        .where(
          or(
            eq(blockedUsers.blockerId, req.authUser!.id),
            eq(blockedUsers.blockedId, req.authUser!.id)
          )
        );
      const blockedUserIds = new Set<number>(
        blockRows.map((b) =>
          b.blockerId === req.authUser!.id ? b.blockedId : b.blockerId
        )
      );

      const allMatchingRaw = await db
        .select({
          id: communityPosts.id,
          authorId: communityPosts.authorId,
          categoryId: communityPosts.categoryId,
          categoryName: serviceCategories.name,
          postType: communityPosts.postType,
          title: communityPosts.title,
          body: communityPosts.body,
          mediaUrls: communityPosts.mediaUrls,
          beforeMediaUrl: communityPosts.beforeMediaUrl,
          afterMediaUrl: communityPosts.afterMediaUrl,
          likesCount: communityPosts.likesCount,
          commentsCount: communityPosts.commentsCount,
          createdAt: communityPosts.createdAt,
          authorName: profiles.fullName,
          authorAvatar: profiles.avatarUrl,
          authorRole: profiles.role,
        })
        .from(communityPosts)
        .innerJoin(profiles, eq(communityPosts.authorId, profiles.id))
        .leftJoin(serviceCategories, eq(communityPosts.categoryId, serviceCategories.id))
        .where(and(...conditions))
        .orderBy(desc(communityPosts.createdAt));

      const allMatching = allMatchingRaw.filter((p) => !blockedUserIds.has(p.authorId));
      const total = allMatching.length;
      const rows = allMatching.slice((page - 1) * limit, page * limit);

      const postIds = rows.map((r) => r.id);
      const [myLikes, mySaved] = await Promise.all([
        postIds.length > 0
          ? db
              .select({ postId: communityLikes.postId })
              .from(communityLikes)
              .where(
                and(
                  inArray(communityLikes.postId, postIds),
                  eq(communityLikes.userId, req.authUser!.id)
                )
              )
          : Promise.resolve([]),
        postIds.length > 0
          ? db
              .select({ sourceId: savedSolutions.sourceId })
              .from(savedSolutions)
              .where(
                and(
                  eq(savedSolutions.userId, req.authUser!.id),
                  eq(savedSolutions.sourceType, 'community_post'),
                  inArray(savedSolutions.sourceId, postIds)
                )
              )
          : Promise.resolve([]),
      ]);
      const likedSet = new Set(myLikes.map((l) => l.postId));
      const savedSet = new Set(mySaved.map((s) => s.sourceId));

      res.json({
        posts: rows.map((r) => ({
          ...r,
          likedByMe: likedSet.has(r.id),
          savedByMe: savedSet.has(r.id),
        })),
        pagination: { page, limit, total, totalPages: Math.max(1, Math.ceil(total / limit)) },
      });
    } catch (err) {
      console.error('Community feed error:', err);
      res.status(500).json({ error: 'Failed to load community posts.' });
    }
  });

  app.post('/api/community', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        categoryId: z.number().int().positive().nullable().optional(),
        postType: z
          .enum(['question', 'solution', 'showcase', 'before_after', 'video'])
          .default('question'),
        title: z.string().trim().min(5).max(160),
        body: z.string().trim().min(10).max(4000),
        mediaUrls: z.array(z.string().max(300)).max(6).default([]),
        beforeMediaUrl: z.string().trim().max(300).nullable().optional(),
        afterMediaUrl: z.string().trim().max(300).nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Invalid post.' });
      }

      // Spam / rate guard: max 3 community posts within 2 minutes per user
      const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
      const recentPosts = await db
        .select({ id: communityPosts.id })
        .from(communityPosts)
        .where(
          and(
            eq(communityPosts.authorId, req.authUser!.id),
            gte(communityPosts.createdAt, twoMinutesAgo)
          )
        );
      if (recentPosts.length >= 3) {
        return res.status(429).json({
          error: 'Slow down slightly to keep the FixGo Community spam-free. Try again in a minute.',
        });
      }

      const [created] = await db
        .insert(communityPosts)
        .values({
          authorId: req.authUser!.id,
          categoryId: parsed.data.categoryId ?? null,
          postType: parsed.data.postType,
          title: parsed.data.title,
          body: parsed.data.body,
          mediaUrls: parsed.data.mediaUrls,
          beforeMediaUrl: parsed.data.beforeMediaUrl || null,
          afterMediaUrl: parsed.data.afterMediaUrl || null,
        })
        .returning();

      const reward = await awardUserXp({
        userId: req.authUser!.id,
        sourceType: 'community_post',
        sourceRef: `post:${created.id}`,
        xpDelta: 25,
        description: `Published community ${parsed.data.postType.replace('_', ' ')}: ${created.title.slice(0, 48)}`,
        touchStreak: true,
      });

      res.status(201).json({ post: created, reward });
    } catch (err) {
      console.error('Create community post error:', err);
      res.status(500).json({ error: 'Failed to publish post.' });
    }
  });

  app.post('/api/community/:id/like', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params.id);
      const [post] = await db.select().from(communityPosts).where(eq(communityPosts.id, postId)).limit(1);
      if (!post) return res.status(404).json({ error: 'Post not found.' });

      const [existing] = await db
        .select()
        .from(communityLikes)
        .where(and(eq(communityLikes.postId, postId), eq(communityLikes.userId, req.authUser!.id)))
        .limit(1);

      let liked = false;
      let nextCount = post.likesCount;

      if (existing) {
        await db.delete(communityLikes).where(eq(communityLikes.id, existing.id));
        nextCount = Math.max(0, post.likesCount - 1);
      } else {
        await db.insert(communityLikes).values({ postId, userId: req.authUser!.id });
        liked = true;
        nextCount = post.likesCount + 1;
        if (post.authorId !== req.authUser!.id) {
          await awardUserXp({
            userId: post.authorId,
            sourceType: 'helpful_vote',
            sourceRef: `post:${post.id}:from:${req.authUser!.id}`,
            xpDelta: 5,
            description: `Received helpful vote on "${post.title.slice(0, 40)}"`,
          });
        }
      }

      await db
        .update(communityPosts)
        .set({ likesCount: nextCount })
        .where(eq(communityPosts.id, postId));

      res.json({ liked, likesCount: nextCount });
    } catch (err) {
      console.error('Like toggle error:', err);
      res.status(500).json({ error: 'Failed to update like.' });
    }
  });

  app.get('/api/community/:id/comments', requireAuth, async (req, res) => {
    try {
      const postId = Number(req.params.id);
      const rows = await db
        .select({
          id: communityComments.id,
          postId: communityComments.postId,
          authorId: communityComments.authorId,
          parentCommentId: communityComments.parentCommentId,
          body: communityComments.body,
          isAcceptedSolution: communityComments.isAcceptedSolution,
          createdAt: communityComments.createdAt,
          authorName: profiles.fullName,
          authorRole: profiles.role,
        })
        .from(communityComments)
        .innerJoin(profiles, eq(communityComments.authorId, profiles.id))
        .where(eq(communityComments.postId, postId))
        .orderBy(communityComments.createdAt);

      res.json({ comments: rows });
    } catch (err) {
      console.error('Get comments error:', err);
      res.status(500).json({ error: 'Failed to load comments.' });
    }
  });

  app.post('/api/community/:id/comments', requireAuth, async (req: AuthRequest, res) => {
    try {
      const postId = Number(req.params.id);
      const schema = z.object({
        body: z.string().trim().min(2).max(2000),
        parentCommentId: z.number().int().positive().nullable().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Comment cannot be empty.' });

      const [post] = await db.select().from(communityPosts).where(eq(communityPosts.id, postId)).limit(1);
      if (!post) return res.status(404).json({ error: 'Post not found.' });

      if (parsed.data.parentCommentId) {
        const [parentRow] = await db
          .select({ id: communityComments.id })
          .from(communityComments)
          .where(
            and(
              eq(communityComments.id, parsed.data.parentCommentId),
              eq(communityComments.postId, postId)
            )
          )
          .limit(1);
        if (!parentRow) {
          return res.status(404).json({ error: 'Parent comment not found on this post.' });
        }
      }

      const twoMinutesAgo = new Date(Date.now() - 2 * 60 * 1000);
      const recentComments = await db
        .select({ id: communityComments.id })
        .from(communityComments)
        .where(
          and(
            eq(communityComments.authorId, req.authUser!.id),
            gte(communityComments.createdAt, twoMinutesAgo)
          )
        );
      if (recentComments.length >= 5) {
        return res.status(429).json({
          error: 'Comment limit reached briefly for anti-spam protection. Please wait a minute.',
        });
      }

      const [created] = await db
        .insert(communityComments)
        .values({
          postId,
          authorId: req.authUser!.id,
          parentCommentId: parsed.data.parentCommentId ?? null,
          body: parsed.data.body,
        })
        .returning();

      await db
        .update(communityPosts)
        .set({ commentsCount: post.commentsCount + 1 })
        .where(eq(communityPosts.id, postId));

      await awardUserXp({
        userId: req.authUser!.id,
        sourceType: 'community_comment',
        sourceRef: `comment:${created.id}`,
        xpDelta: 10,
        description: `Helped in community discussion on "${post.title.slice(0, 40)}"`,
        touchStreak: true,
      });

      if (post.authorId !== req.authUser!.id) {
        const [notif] = await db
          .insert(notifications)
          .values({
            userId: post.authorId,
            type: 'community_reply',
            title: `New Reply from ${req.authUser!.fullName}`,
            body: parsed.data.body.slice(0, 120),
            linkTab: 'community',
            referenceId: post.id,
          })
          .returning();
        pushToUsers([post.authorId], { type: 'notification:new', payload: notif });
      }

      res.status(201).json({
        comment: {
          ...created,
          authorName: req.authUser!.fullName,
          authorRole: req.authUser!.role,
        },
      });
    } catch (err) {
      console.error('Create comment error:', err);
      res.status(500).json({ error: 'Failed to post comment.' });
    }
  });

  app.post('/api/reports', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        targetType: z.enum(['user', 'listing', 'post', 'comment']),
        targetId: z.number().int().positive(),
        reason: z.string().trim().min(3).max(120),
        details: z.string().trim().max(1000).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid report payload.' });

      const [created] = await db
        .insert(reports)
        .values({
          reporterId: req.authUser!.id,
          targetType: parsed.data.targetType,
          targetId: parsed.data.targetId,
          reason: parsed.data.reason,
          details: parsed.data.details,
        })
        .returning();

      res.status(201).json({ report: created });
    } catch (err) {
      console.error('Create report error:', err);
      res.status(500).json({ error: 'Failed to submit report.' });
    }
  });

  // ---------------- FIXAI ROUTES ----------------
  app.get('/api/fixai/conversations', requireAuth, async (req: AuthRequest, res) => {
    try {
      const convs = await db
        .select()
        .from(fixaiConversations)
        .where(eq(fixaiConversations.userId, req.authUser!.id))
        .orderBy(desc(fixaiConversations.updatedAt))
        .limit(20);

      res.json({ conversations: convs });
    } catch (err) {
      console.error('FixAI conversations error:', err);
      res.status(500).json({ error: 'Failed to load FixAI history.' });
    }
  });

  app.get('/api/fixai/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [conv] = await db
        .select()
        .from(fixaiConversations)
        .where(and(eq(fixaiConversations.id, id), eq(fixaiConversations.userId, req.authUser!.id)))
        .limit(1);

      if (!conv) return res.status(404).json({ error: 'Conversation not found.' });

      const msgs = await db
        .select()
        .from(fixaiMessages)
        .where(eq(fixaiMessages.conversationId, conv.id))
        .orderBy(fixaiMessages.createdAt);

      res.json({ conversation: conv, messages: msgs });
    } catch (err) {
      console.error('FixAI detail error:', err);
      res.status(500).json({ error: 'Failed to load FixAI messages.' });
    }
  });

  app.delete('/api/fixai/conversations/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      if (!Number.isInteger(id) || id <= 0) {
        return res.status(400).json({ error: 'Invalid conversation ID.' });
      }
      const deleted = await db
        .delete(fixaiConversations)
        .where(and(eq(fixaiConversations.id, id), eq(fixaiConversations.userId, req.authUser!.id)))
        .returning({ id: fixaiConversations.id });
      if (deleted.length === 0) {
        return res.status(404).json({ error: 'Conversation not found.' });
      }
      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete FixAI conversation error:', err);
      res.status(500).json({ error: 'Failed to delete FixAI conversation.' });
    }
  });

  app.post('/api/fixai/ask', requireAuth, rateLimit(20, 60_000), async (req: AuthRequest, res: Response) => {
    try {
      const schema = z.object({
        conversationId: z.number().int().positive().nullable().optional(),
        prompt: z.string().trim().min(3).max(2000),
        language: z.string().trim().min(2).max(40).default('English'),
        useMemory: z.boolean().optional().default(true),
        mediaUrl: z.string().trim().max(300).optional().nullable(),
        mediaMimeType: z.string().trim().max(80).optional().nullable(),
        mediaBase64: z.string().optional().nullable(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.issues[0]?.message || 'Describe your repair issue.' });
      }

      let convId = parsed.data.conversationId || null;
      let history: { role: 'user' | 'assistant'; text: string }[] = [];

      if (convId) {
        const [existingConv] = await db
          .select()
          .from(fixaiConversations)
          .where(and(eq(fixaiConversations.id, convId), eq(fixaiConversations.userId, req.authUser!.id)))
          .limit(1);
        if (!existingConv) return res.status(404).json({ error: 'FixAI conversation not found.' });

        const prevMsgs = await db
          .select()
          .from(fixaiMessages)
          .where(eq(fixaiMessages.conversationId, convId))
          .orderBy(fixaiMessages.createdAt);

        history = prevMsgs.map((m) => ({
          role: m.role === 'assistant' ? 'assistant' : 'user',
          text:
            m.role === 'assistant'
              ? m.structuredResponse?.assessment || m.promptText
              : m.promptText,
        }));
      }

      let memoryContext = '';
      if (parsed.data.useMemory) {
        const [pastConvs, mySaved, myAppliances] = await Promise.all([
          db
            .select({ title: fixaiConversations.title, language: fixaiConversations.language })
            .from(fixaiConversations)
            .where(eq(fixaiConversations.userId, req.authUser!.id))
            .orderBy(desc(fixaiConversations.updatedAt))
            .limit(4),
          db
            .select({ title: savedSolutions.title, categoryName: savedSolutions.categoryName })
            .from(savedSolutions)
            .where(eq(savedSolutions.userId, req.authUser!.id))
            .orderBy(desc(savedSolutions.createdAt))
            .limit(5),
          db
            .select({
              name: homeAppliances.name,
              brand: homeAppliances.brand,
              category: homeAppliances.category,
            })
            .from(homeAppliances)
            .where(eq(homeAppliances.userId, req.authUser!.id))
            .orderBy(desc(homeAppliances.createdAt))
            .limit(6),
        ]);

        const partsMem: string[] = [];
        if (myAppliances.length > 0) {
          partsMem.push(
            `Registered home appliances: ${myAppliances
              .map((a) => `${a.name}${a.brand ? ` (${a.brand})` : ''}`)
              .join(', ')}`
          );
        }
        if (mySaved.length > 0) {
          partsMem.push(`Saved solutions: ${mySaved.map((s) => s.title).join('; ')}`);
        }
        if (pastConvs.length > 0) {
          partsMem.push(`Recent FixAI topics: ${pastConvs.map((c) => c.title).join('; ')}`);
        }
        memoryContext = partsMem.join('\n');
      }

      const rawBase64 = parsed.data.mediaBase64?.includes(',')
        ? parsed.data.mediaBase64.split(',')[1]
        : parsed.data.mediaBase64;

      // Call real Gemini AI BEFORE persisting conversation/messages so disconnected AI never saves fake threads
      const aiResult = await runFixAiDiagnostic({
        prompt: parsed.data.prompt,
        language: parsed.data.language,
        isPlusUser: req.authUser!.isPlusActive,
        history,
        memoryContext,
        media:
          rawBase64 && parsed.data.mediaMimeType
            ? { mimeType: parsed.data.mediaMimeType, base64Data: rawBase64 }
            : undefined,
      });

      if (!convId) {
        const [newConv] = await db
          .insert(fixaiConversations)
          .values({
            userId: req.authUser!.id,
            title: parsed.data.prompt.slice(0, 64),
            language: parsed.data.language,
          })
          .returning();
        convId = newConv.id;
      } else {
        await db
          .update(fixaiConversations)
          .set({ language: parsed.data.language, updatedAt: new Date() })
          .where(eq(fixaiConversations.id, convId));
      }

      const [userMsg] = await db
        .insert(fixaiMessages)
        .values({
          conversationId: convId,
          role: 'user',
          promptText: parsed.data.prompt,
          mediaUrl: parsed.data.mediaUrl || null,
          mediaMimeType: parsed.data.mediaMimeType || null,
        })
        .returning();

      const [catRow] = aiResult.suggestedCategorySlug
        ? await db
            .select({ id: serviceCategories.id })
            .from(serviceCategories)
            .where(eq(serviceCategories.slug, aiResult.suggestedCategorySlug))
            .limit(1)
        : [];

      const keywords = parsed.data.prompt
        .toLowerCase()
        .split(/[^a-z0-9]+/)
        .filter((w) => w.length >= 4)
        .slice(0, 3);

      const postFilters = [eq(communityPosts.moderationStatus, 'visible')];
      if (catRow) {
        postFilters.push(eq(communityPosts.categoryId, catRow.id));
      } else if (keywords.length > 0) {
        postFilters.push(
          or(
            ...keywords.map((kw) => ilike(communityPosts.title, `%${kw}%`)),
            ...keywords.map((kw) => ilike(communityPosts.body, `%${kw}%`))
          )!
        );
      }

      const relatedPosts = await db
        .select({
          id: communityPosts.id,
          title: communityPosts.title,
          postType: communityPosts.postType,
        })
        .from(communityPosts)
        .where(and(...postFilters))
        .orderBy(desc(communityPosts.likesCount), desc(communityPosts.createdAt))
        .limit(3);

      const enrichedAiResult = {
        ...aiResult,
        relatedCommunityPosts: relatedPosts,
      };

      const [assistantMsg] = await db
        .insert(fixaiMessages)
        .values({
          conversationId: convId,
          role: 'assistant',
          promptText: enrichedAiResult.assessment,
          structuredResponse: enrichedAiResult,
        })
        .returning();

      await awardUserXp({
        userId: req.authUser!.id,
        sourceType: 'fixai_diagnostic',
        sourceRef: getTodayDateKey(),
        xpDelta: 15,
        description: 'Ran daily FixAI repair diagnostic',
        touchStreak: true,
      });

      res.status(201).json({
        conversationId: convId,
        userMessage: userMsg,
        assistantMessage: assistantMsg,
      });
    } catch (err) {
      console.error('FixAI error:', err);
      const status = (err as Error & { statusCode?: number }).statusCode || 502;
      let cleanMsg =
        err instanceof Error
          ? err.message
          : 'FixAI could not process this diagnostic request.';
      if (cleanMsg.startsWith('{')) {
        try {
          const parsedErr = JSON.parse(cleanMsg) as { error?: { message?: string } };
          if (parsedErr.error?.message) cleanMsg = parsedErr.error.message;
        } catch {
          // keep original message
        }
      }
      res.status(status).json({ error: cleanMsg });
    }
  });

  app.get('/api/fixai/templates', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(fixaiTemplates)
        .where(eq(fixaiTemplates.userId, req.authUser!.id))
        .orderBy(desc(fixaiTemplates.createdAt));

      res.json({ templates: rows });
    } catch (err) {
      console.error('Templates error:', err);
      res.status(500).json({ error: 'Failed to load templates.' });
    }
  });

  app.post('/api/fixai/templates', requireAuth, async (req: AuthRequest, res) => {
    try {
      if (!req.authUser!.isPlusActive) {
        return res.status(403).json({
          error: 'Reusable solution templates require an active FixGo Plus subscription.',
        });
      }
      const schema = z.object({
        title: z.string().trim().min(3).max(120),
        category: z.string().trim().min(2).max(80),
        checklist: z.array(z.string().trim().min(2).max(200)).min(1).max(20),
        notes: z.string().trim().max(1000).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid template data.' });

      const [created] = await db
        .insert(fixaiTemplates)
        .values({
          userId: req.authUser!.id,
          title: parsed.data.title,
          category: parsed.data.category,
          checklist: parsed.data.checklist,
          notes: parsed.data.notes,
        })
        .returning();

      res.status(201).json({ template: created });
    } catch (err) {
      console.error('Create template error:', err);
      res.status(500).json({ error: 'Failed to save template.' });
    }
  });

  // ---------------- PROFILE, NOTIFICATIONS & FIXGO PLUS ----------------
  app.get('/api/notifications', requireAuth, async (req: AuthRequest, res) => {
    try {
      const rows = await db
        .select()
        .from(notifications)
        .where(eq(notifications.userId, req.authUser!.id))
        .orderBy(desc(notifications.createdAt))
        .limit(30);

      res.json({ notifications: rows });
    } catch (err) {
      console.error('Notifications error:', err);
      res.status(500).json({ error: 'Failed to load notifications.' });
    }
  });

  app.post('/api/notifications/read-all', requireAuth, async (req: AuthRequest, res) => {
    try {
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(eq(notifications.userId, req.authUser!.id));
      res.json({ ok: true });
    } catch (err) {
      console.error('Read notifications error:', err);
      res.status(500).json({ error: 'Failed to mark notifications read.' });
    }
  });

  app.post('/api/notifications/:id/read', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      await db
        .update(notifications)
        .set({ isRead: true })
        .where(and(eq(notifications.id, id), eq(notifications.userId, req.authUser!.id)));
      res.json({ ok: true });
    } catch (err) {
      console.error('Read single notification error:', err);
      res.status(500).json({ error: 'Failed to mark notification read.' });
    }
  });

  app.get('/api/profile/overview', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const myPosts = await db
        .select()
        .from(communityPosts)
        .where(eq(communityPosts.authorId, userId))
        .orderBy(desc(communityPosts.createdAt));

      const myRequests = await db
        .select({
          id: repairRequests.id,
          title: repairRequests.title,
          status: repairRequests.status,
          location: repairRequests.location,
          assistanceMode: repairRequests.assistanceMode,
          createdAt: repairRequests.createdAt,
          categoryName: serviceCategories.name,
        })
        .from(repairRequests)
        .innerJoin(serviceCategories, eq(repairRequests.categoryId, serviceCategories.id))
        .where(eq(repairRequests.customerId, userId))
        .orderBy(desc(repairRequests.createdAt));

      const [sub] = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, userId))
        .limit(1);

      res.json({
        posts: myPosts,
        repairRequests: myRequests,
        subscription: sub || { planCode: 'free', priceInr: 0, status: 'inactive' },
      });
    } catch (err) {
      console.error('Profile overview error:', err);
      res.status(500).json({ error: 'Failed to load profile overview.' });
    }
  });

  app.patch('/api/profile', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        fullName: z.string().trim().min(2).max(80).optional(),
        location: z.string().trim().max(120).optional(),
        phone: z.string().trim().max(30).optional(),
        bio: z.string().trim().max(500).optional(),
        avatarUrl: z.string().trim().max(300).nullable().optional(),
        shareNeighbourhoodLocation: z.boolean().optional(),
        preferredLanguage: z.string().trim().min(2).max(40).optional(),
        notificationPrefs: z
          .object({
            frequency: z.enum(['instant', 'daily_digest']),
            quietHoursEnabled: z.boolean(),
            quietHoursStart: z.string().regex(/^\d{2}:\d{2}$/),
            quietHoursEnd: z.string().regex(/^\d{2}:\d{2}$/),
            emailReminders: z.boolean(),
          })
          .optional(),
        optOutPublicRecognition: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid profile fields.' });

      const [updated] = await db
        .update(profiles)
        .set({ ...parsed.data, updatedAt: new Date() })
        .where(eq(profiles.id, req.authUser!.id))
        .returning();

      const isAdmin = await isUserAdmin(updated.id);

      res.json({
        user: {
          ...safeProfile(updated),
          fixerProfileId: req.authUser!.fixerProfileId,
          isPlusActive: req.authUser!.isPlusActive,
          isAdmin,
        },
      });
    } catch (err) {
      console.error('Update profile error:', err);
      res.status(500).json({ error: 'Failed to update profile.' });
    }
  });

  app.get('/api/profile/export', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const [profileRow] = await db.select().from(profiles).where(eq(profiles.id, userId)).limit(1);
      if (!profileRow) return res.status(404).json({ error: 'Profile not found.' });

      const [
        appliances,
        repairs,
        warranties,
        tasks,
        saved,
        userBookings,
        userRequests,
        userPosts,
        aiConvs,
        ledger,
      ] = await Promise.all([
        db.select().from(homeAppliances).where(eq(homeAppliances.userId, userId)),
        db.select().from(homeRepairHistory).where(eq(homeRepairHistory.userId, userId)),
        db.select().from(warrantyRecords).where(eq(warrantyRecords.userId, userId)),
        db.select().from(maintenanceTasks).where(eq(maintenanceTasks.userId, userId)),
        db.select().from(savedSolutions).where(eq(savedSolutions.userId, userId)),
        db.select().from(bookings).where(eq(bookings.customerId, userId)),
        db.select().from(repairRequests).where(eq(repairRequests.customerId, userId)),
        db.select().from(communityPosts).where(eq(communityPosts.authorId, userId)),
        db.select().from(fixaiConversations).where(eq(fixaiConversations.userId, userId)),
        db.select().from(xpLedger).where(eq(xpLedger.userId, userId)),
      ]);

      const convIds = aiConvs.map((c) => c.id);
      const aiMsgs =
        convIds.length > 0
          ? await db
              .select()
              .from(fixaiMessages)
              .where(inArray(fixaiMessages.conversationId, convIds))
              .orderBy(fixaiMessages.createdAt)
          : [];

      const payload = {
        exportedAt: new Date().toISOString(),
        profile: safeProfile(profileRow),
        appliances,
        repairHistory: repairs,
        warranties,
        maintenanceTasks: tasks,
        savedSolutions: saved,
        bookings: userBookings,
        repairRequests: userRequests,
        communityPosts: userPosts,
        fixaiConversations: aiConvs,
        fixaiMessages: aiMsgs,
        xpLedger: ledger,
      };

      res.setHeader('Content-Type', 'application/json; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="fixgo-export.json"');
      res.send(JSON.stringify(payload, null, 2));
    } catch (err) {
      console.error('Profile export error:', err);
      res.status(500).json({ error: 'Failed to export account data.' });
    }
  });

  app.delete('/api/auth/account', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        currentPassword: z.string().optional(),
        confirmText: z.string().optional(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid account deletion confirmation.' });
      }

      const [user] = await db
        .select()
        .from(profiles)
        .where(eq(profiles.id, req.authUser!.id))
        .limit(1);
      if (!user) return res.status(404).json({ error: 'Account not found.' });

      if (user.authProvider === 'email') {
        if (!parsed.data.currentPassword || !user.passwordHash) {
          return res.status(400).json({ error: 'Enter your current password to delete your account.' });
        }
        const ok = await bcrypt.compare(parsed.data.currentPassword, user.passwordHash);
        if (!ok) {
          return res.status(401).json({ error: 'Incorrect password.' });
        }
      } else {
        if ((parsed.data.confirmText || '').trim().toUpperCase() !== 'DELETE') {
          return res.status(400).json({ error: 'Type DELETE to confirm permanent account removal.' });
        }
      }

      await db.delete(profiles).where(eq(profiles.id, user.id));
      clearSessionCookie(res);
      res.json({ deleted: true });
    } catch (err) {
      console.error('Delete account error:', err);
      res.status(500).json({ error: 'Unable to delete account right now.' });
    }
  });

  app.get('/api/subscription', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [sub] = await db
        .select()
        .from(subscriptions)
        .where(eq(subscriptions.userId, req.authUser!.id))
        .limit(1);

      const recentPayments = await db
        .select()
        .from(payments)
        .where(eq(payments.userId, req.authUser!.id))
        .orderBy(desc(payments.createdAt))
        .limit(20);

      const paymentConfigured = Boolean(
        process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET
      );
      const emailCfg = getPlatformEmailConfig();

      res.json({
        subscription: sub || { planCode: 'free', priceInr: 0, status: 'inactive' },
        planPriceInr: 89,
        paymentGatewayConfigured: paymentConfigured,
        paymentGatewayName: paymentConfigured ? 'Razorpay' : 'FixGo Sandbox',
        sandboxAvailable: true,
        supportEmail: emailCfg.ownerEmail,
        smtpConfigured: emailCfg.smtpConfigured,
        liveEmailReady: emailCfg.liveDeliveryReady,
        activeEmailTransport: emailCfg.activeTransport,
        recentPayments,
      });
    } catch (err) {
      console.error('Subscription status error:', err);
      res.status(500).json({ error: 'Failed to load subscription status.' });
    }
  });

  app.post('/api/subscription/sandbox-pay', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        method: z.enum(['card', 'upi', 'netbanking']),
        cardLast4: z.string().max(19).optional(),
        upiId: z.string().max(120).optional(),
        bankCode: z.string().max(40).optional(),
        simulateOutcome: z.enum(['approve', 'decline']).default('approve'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid sandbox payment details.' });
      }

      const check = validateSandboxPaymentInput(parsed.data);
      if (!check.valid) {
        return res.status(400).json({ error: check.error || 'Invalid sandbox payment input.' });
      }

      const orderId = `sbx_plus_${crypto.randomUUID().slice(0, 12)}`;
      if (!check.approved) {
        const [declinedPayment] = await db
          .insert(payments)
          .values({
            userId: req.authUser!.id,
            amountInr: 89,
            currency: 'INR',
            provider: 'fixgo_sandbox',
            providerOrderId: orderId,
            status: 'declined',
          })
          .returning();

        return res.status(402).json({
          error: check.error || 'Sandbox payment declined.',
          payment: declinedPayment,
        });
      }

      const now = new Date();
      const periodEnd = new Date(now.getTime() + 1000 * 60 * 60 * 24 * 30);

      const [sub] = await db
        .insert(subscriptions)
        .values({
          userId: req.authUser!.id,
          planCode: 'fixgo_plus',
          priceInr: 89,
          status: 'active',
          providerName: 'fixgo_sandbox',
          providerSubscriptionId: orderId,
          currentPeriodStart: now,
          currentPeriodEnd: periodEnd,
        })
        .onConflictDoUpdate({
          target: subscriptions.userId,
          set: {
            planCode: 'fixgo_plus',
            priceInr: 89,
            status: 'active',
            providerName: 'fixgo_sandbox',
            providerSubscriptionId: orderId,
            currentPeriodStart: now,
            currentPeriodEnd: periodEnd,
            updatedAt: now,
          },
        })
        .returning();

      const [payment] = await db
        .insert(payments)
        .values({
          userId: req.authUser!.id,
          subscriptionId: sub.id,
          amountInr: 89,
          currency: 'INR',
          provider: 'fixgo_sandbox',
          providerOrderId: orderId,
          status: 'paid',
        })
        .returning();

      const [notif] = await db
        .insert(notifications)
        .values({
          userId: req.authUser!.id,
          type: 'payment_success',
          title: 'FixGo Plus Activated (Sandbox)',
          body: `Sandbox test payment of ₹89 via ${check.instrumentLabel} succeeded. Ref: ${orderId}`,
          linkTab: 'profile',
          referenceId: payment.id,
        })
        .returning();

      pushToUsers([req.authUser!.id], { type: 'notification:new', payload: notif });

      const mailResult = await sendPaymentReceiptEmail({
        to: req.authUser!.email,
        fullName: req.authUser!.fullName,
        amountInr: 89,
        purpose: 'FixGo Plus Monthly Plan',
        referenceId: orderId,
        modeLabel: `Sandbox (${check.instrumentLabel})`,
      });

      res.json({
        subscription: sub,
        payment,
        instrumentLabel: check.instrumentLabel,
        receiptEmailSent: mailResult.deliveredViaSmtp,
        emailTransport: mailResult.transport,
        emailPreviewUrl: mailResult.previewUrl,
      });
    } catch (err) {
      console.error('Sandbox subscription payment error:', err);
      res.status(500).json({ error: 'Unable to process sandbox subscription payment.' });
    }
  });

  app.post('/api/subscription/cancel', requireAuth, async (req: AuthRequest, res) => {
    try {
      const [updated] = await db
        .update(subscriptions)
        .set({ status: 'inactive', updatedAt: new Date() })
        .where(eq(subscriptions.userId, req.authUser!.id))
        .returning();

      res.json({
        subscription: updated || { planCode: 'free', priceInr: 0, status: 'inactive' },
      });
    } catch (err) {
      console.error('Cancel subscription error:', err);
      res.status(500).json({ error: 'Unable to cancel FixGo Plus plan.' });
    }
  });

  app.post('/api/bookings/:id/sandbox-pay', requireAuth, async (req: AuthRequest, res) => {
    try {
      const bookingId = Number(req.params.id);
      if (!Number.isInteger(bookingId) || bookingId <= 0) {
        return res.status(400).json({ error: 'Invalid booking ID.' });
      }

      const schema = z.object({
        method: z.enum(['card', 'upi', 'netbanking']),
        cardLast4: z.string().max(19).optional(),
        upiId: z.string().max(120).optional(),
        bankCode: z.string().max(40).optional(),
        simulateOutcome: z.enum(['approve', 'decline']).default('approve'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid sandbox payment details.' });
      }

      const [booking] = await db.select().from(bookings).where(eq(bookings.id, bookingId)).limit(1);
      if (!booking) return res.status(404).json({ error: 'Booking not found.' });
      if (booking.customerId !== req.authUser!.id) {
        return res.status(403).json({ error: 'Only the booking customer can pay this quotation.' });
      }

      const [existingPaid] = await db
        .select()
        .from(payments)
        .where(and(eq(payments.bookingId, bookingId), eq(payments.status, 'paid')))
        .limit(1);

      const eligibility = canPayBooking({
        status: booking.status,
        quotedPriceInr: booking.quotedPriceInr,
        alreadyPaid: Boolean(existingPaid),
      });
      if (!eligibility.allowed) {
        return res.status(400).json({ error: eligibility.reason });
      }

      const check = validateSandboxPaymentInput(parsed.data);
      if (!check.valid) {
        return res.status(400).json({ error: check.error || 'Invalid sandbox payment input.' });
      }

      const amountInr = booking.quotedPriceInr!;
      const orderId = `sbx_bk_${crypto.randomUUID().slice(0, 12)}`;

      if (!check.approved) {
        const [declinedPayment] = await db
          .insert(payments)
          .values({
            userId: req.authUser!.id,
            bookingId,
            amountInr,
            currency: 'INR',
            provider: 'fixgo_sandbox',
            providerOrderId: orderId,
            status: 'declined',
          })
          .returning();

        return res.status(402).json({
          error: check.error || 'Sandbox payment declined.',
          payment: declinedPayment,
        });
      }

      const [payment] = await db
        .insert(payments)
        .values({
          userId: req.authUser!.id,
          bookingId,
          amountInr,
          currency: 'INR',
          provider: 'fixgo_sandbox',
          providerOrderId: orderId,
          status: 'paid',
        })
        .returning();

      let updatedBooking = booking;
      if (booking.status === 'Quotation Sent') {
        const [confirmedRow] = await db
          .update(bookings)
          .set({ status: 'Confirmed', updatedAt: new Date() })
          .where(eq(bookings.id, bookingId))
          .returning();
        if (confirmedRow) updatedBooking = confirmedRow;

        await db
          .update(quotations)
          .set({ status: 'accepted' })
          .where(and(eq(quotations.bookingId, bookingId), inArray(quotations.status, ['sent', 'pending'])));
      }

      const [fixer] = await db
        .select()
        .from(fixerProfiles)
        .where(eq(fixerProfiles.id, booking.fixerProfileId))
        .limit(1);

      if (fixer) {
        const [notif] = await db
          .insert(notifications)
          .values({
            userId: fixer.userId,
            type: 'payment_received',
            title: 'Sandbox Payment Received',
            body: `${req.authUser!.fullName} completed a ₹${amountInr} sandbox payment for "${booking.problemTitle}". Ref: ${orderId}`,
            linkTab: 'marketplace',
            referenceId: booking.id,
          })
          .returning();

        pushToUsers([booking.customerId, fixer.userId], {
          type: 'booking:updated',
          payload: updatedBooking,
        });
        pushToUsers([fixer.userId], { type: 'notification:new', payload: notif });
      }

      const mailResult = await sendPaymentReceiptEmail({
        to: req.authUser!.email,
        fullName: req.authUser!.fullName,
        amountInr,
        purpose: `Booking #${booking.id}: ${booking.problemTitle}`,
        referenceId: orderId,
        modeLabel: `Sandbox (${check.instrumentLabel})`,
      });

      res.json({
        payment,
        booking: updatedBooking,
        instrumentLabel: check.instrumentLabel,
        receiptEmailSent: mailResult.deliveredViaSmtp,
        emailTransport: mailResult.transport,
        emailPreviewUrl: mailResult.previewUrl,
      });
    } catch (err) {
      console.error('Booking sandbox payment error:', err);
      res.status(500).json({ error: 'Unable to process sandbox booking payment.' });
    }
  });

  // ---------------- EMAIL DELIVERY & OUTBOX ----------------
  app.get('/api/email/outbox', requireAuth, (req: AuthRequest, res) => {
    const cfg = getPlatformEmailConfig();
    res.json({
      supportEmail: cfg.ownerEmail,
      activeTransport: cfg.activeTransport,
      smtpConfigured: cfg.smtpConfigured,
      deliveries: getRecentEmailDeliveries(req.authUser!.email),
    });
  });

  app.post('/api/email/test', requireAuth, rateLimit(15, 60_000), async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        to: z.string().trim().email().max(160).optional(),
        subject: z.string().trim().min(2).max(160).optional(),
        message: z.string().trim().min(2).max(2000).optional(),
      });
      const parsed = schema.safeParse(req.body || {});
      if (!parsed.success) {
        return res.status(400).json({ error: 'Enter a valid recipient email, subject, and message.' });
      }

      const recipient = parsed.data.to || req.authUser!.email;
      const subject = parsed.data.subject || `FixGo Live Email Delivery Check (${new Date().toLocaleDateString('en-IN')})`;
      const message =
        parsed.data.message ||
        `Hello! This is a verified FixGo test email sent on behalf of ${req.authUser!.fullName} (${req.authUser!.email}).`;

      const mailResult = await sendCustomTestEmail({
        to: recipient,
        subject,
        message,
        fullName: req.authUser!.fullName,
      });

      if (!mailResult.deliveredViaSmtp) {
        return res.status(502).json({ error: mailResult.error || 'Email delivery failed.' });
      }

      res.json({
        sent: true,
        transport: mailResult.transport,
        senderEmail: mailResult.senderEmail,
        recipientEmail: mailResult.recipientEmail,
        previewUrl: mailResult.previewUrl,
        messageId: mailResult.messageId,
      });
    } catch (err) {
      console.error('Test email error:', err);
      res.status(500).json({ error: 'Unable to send test email.' });
    }
  });

  app.post('/api/email/log-gmail', requireAuth, (req: AuthRequest, res) => {
    const schema = z.object({
      to: z.string().trim().email().max(160),
      senderEmail: z.string().trim().email().max(160).optional(),
      subject: z.string().trim().min(1).max(200),
      messageId: z.string().trim().max(120).optional(),
    });
    const parsed = schema.safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid email log payload.' });

    const entry = recordEmailDelivery({
      recipientEmail: parsed.data.to,
      senderEmail: parsed.data.senderEmail || req.authUser!.email,
      subject: parsed.data.subject,
      transport: 'gmail_api',
      previewUrl: null,
      messageId: parsed.data.messageId || null,
    });
    res.json({ recorded: entry });
  });

  app.post('/api/subscription/checkout', requireAuth, async (req: AuthRequest, res) => {
    try {
      const keyId = process.env.RAZORPAY_KEY_ID?.trim();
      const keySecret = process.env.RAZORPAY_KEY_SECRET?.trim();

      if (!keyId || !keySecret) {
        await db.insert(payments).values({
          userId: req.authUser!.id,
          amountInr: 89,
          currency: 'INR',
          provider: 'razorpay_unconfigured',
          status: 'configured_required',
        });

        return res.status(501).json({
          error:
            'Razorpay live keys are not set. Use the built-in FixGo Sandbox Checkout in your Profile or Bookings view.',
          missingCredentials: ['RAZORPAY_KEY_ID', 'RAZORPAY_KEY_SECRET'],
          sandboxAvailable: true,
        });
      }

      // Real Razorpay order creation when credentials exist
      const authBasic = Buffer.from(`${keyId}:${keySecret}`).toString('base64');
      const orderResp = await fetch('https://api.razorpay.com/v1/orders', {
        method: 'POST',
        headers: {
          Authorization: `Basic ${authBasic}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          amount: 8900, // ₹89 in paise
          currency: 'INR',
          receipt: `fixgo_plus_${req.authUser!.id}_${Date.now()}`,
        }),
      });

      if (!orderResp.ok) {
        return res.status(502).json({ error: 'Payment gateway rejected checkout order creation.' });
      }
      const order = (await orderResp.json()) as { id: string; amount: number };

      await db.insert(payments).values({
        userId: req.authUser!.id,
        amountInr: 89,
        currency: 'INR',
        provider: 'razorpay',
        providerOrderId: order.id,
        status: 'pending',
      });

      res.json({ orderId: order.id, amount: order.amount, keyId, currency: 'INR' });
    } catch (err) {
      console.error('Subscription checkout error:', err);
      res.status(500).json({ error: 'Unable to initiate FixGo Plus checkout.' });
    }
  });
}
