import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PGlite } from '@electric-sql/pglite';
import bcrypt from 'bcryptjs';
import dotenv from 'dotenv';
import { count, desc, eq } from 'drizzle-orm';
import { drizzle as drizzlePg } from 'drizzle-orm/node-postgres';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import express, { type NextFunction, type Request, type Response } from 'express';
import { Pool, type PoolConfig } from 'pg';
import { z } from 'zod';
import { ensurePostgresSchema } from '../src/db/bootstrap.ts';
import * as schema from './src/db/schema.ts';

const ADMIN_DIR = path.dirname(fileURLToPath(import.meta.url));
dotenv.config({ path: path.resolve(ADMIN_DIR, '..', '.env') });
dotenv.config({ path: path.resolve(ADMIN_DIR, '.env') });

function resolveHostedPoolConfig(): PoolConfig | null {
  if (
    process.env.USE_EMBEDDED_DB === 'true' ||
    process.env.DISABLE_CLOUD_SQL === 'true'
  ) {
    return null;
  }

  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (databaseUrl) {
    const isLocalHost =
      databaseUrl.includes('localhost') ||
      databaseUrl.includes('127.0.0.1') ||
      databaseUrl.includes('sslmode=disable');
    return {
      connectionString: databaseUrl,
      ssl: isLocalHost ? undefined : { rejectUnauthorized: false },
      max: 10,
      connectionTimeoutMillis: 15000,
    };
  }

  const host = process.env.SQL_HOST?.trim();
  if (!host) return null;
  if (host.startsWith('/') && !fs.existsSync(path.join(host, '.s.PGSQL.5432'))) {
    return null;
  }

  return {
    host,
    user: process.env.SQL_USER,
    password: process.env.SQL_PASSWORD,
    database: process.env.SQL_DB_NAME,
    max: 10,
    connectionTimeoutMillis: 15000,
  };
}

const hostedPoolConfig = resolveHostedPoolConfig();
const usingEmbeddedPostgres = !hostedPoolConfig;
let pgliteClient: PGlite | null = null;
let dbReadyPromise: Promise<void> | null = null;

function createDb() {
  if (hostedPoolConfig) {
    const pool = new Pool(hostedPoolConfig);
    dbReadyPromise = ensurePostgresSchema(pool).catch((err) => {
      console.error('Admin external PostgreSQL schema init failed:', err);
    });
    return drizzlePg(pool, { schema });
  }
  const dataDir = path.resolve(ADMIN_DIR, '..', '.fixgo-pgdata');
  pgliteClient = new PGlite(dataDir);
  dbReadyPromise = ensurePostgresSchema(pgliteClient).catch((err) => {
    console.error('Admin PGlite schema init failed:', err);
  });
  return drizzlePglite(pgliteClient, { schema }) as unknown as ReturnType<
    typeof drizzlePg<typeof schema>
  >;
}

const db = createDb();

const ADMIN_SECRET =
  process.env.ADMIN_AUTH_SECRET ||
  process.env.AUTH_SECRET ||
  'fixgo-admin-secret-change-in-prod';

const COOKIE_NAME = 'fixgo_admin_session';

interface AdminSession {
  userId: number;
  email: string;
  roleLevel: string;
  exp: number;
}

interface AdminRequest extends Request {
  adminUser?: AdminSession;
}

function signAdminToken(payload: Omit<AdminSession, 'exp'>): string {
  const full: AdminSession = { ...payload, exp: Date.now() + 1000 * 60 * 60 * 12 };
  const encoded = Buffer.from(JSON.stringify(full)).toString('base64url');
  const sig = crypto.createHmac('sha256', ADMIN_SECRET).update(encoded).digest('base64url');
  return `${encoded}.${sig}`;
}

function verifyAdminToken(token: string): AdminSession | null {
  try {
    const [encoded, sig] = token.split('.');
    if (!encoded || !sig) return null;
    const expected = crypto.createHmac('sha256', ADMIN_SECRET).update(encoded).digest('base64url');
    const a = Buffer.from(sig);
    const b = Buffer.from(expected);
    if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
    const parsed = JSON.parse(Buffer.from(encoded, 'base64url').toString('utf8')) as AdminSession;
    if (!parsed.exp || parsed.exp < Date.now()) return null;
    return parsed;
  } catch {
    return null;
  }
}

async function requireAdmin(req: AdminRequest, res: Response, next: NextFunction) {
  const cookieHeader = req.headers.cookie || '';
  const cookieToken = cookieHeader
    .split(';')
    .map((s) => s.trim())
    .find((s) => s.startsWith(`${COOKIE_NAME}=`))
    ?.split('=')[1];

  const token = cookieToken ? decodeURIComponent(cookieToken) : '';
  const session = verifyAdminToken(token);
  if (!session) {
    return res.status(401).json({ error: 'Administrator authentication required.' });
  }

  // Re-verify active database admin_roles row on every request
  const [adminRole] = await db
    .select()
    .from(schema.adminRoles)
    .where(eq(schema.adminRoles.userId, session.userId))
    .limit(1);

  if (!adminRole) {
    return res.status(403).json({ error: 'Administrator privileges revoked or missing.' });
  }

  req.adminUser = { ...session, roleLevel: adminRole.roleLevel };
  next();
}

async function writeAuditLog(
  adminUserId: number,
  action: string,
  targetType: string,
  targetId: number | null,
  metadata: Record<string, unknown> = {}
) {
  await db.insert(schema.auditLogs).values({
    adminUserId,
    action,
    targetType,
    targetId,
    metadata,
  });
}

async function startAdminServer() {
  if (dbReadyPromise) {
    await dbReadyPromise;
  }
  const app = express();
  app.use(express.json());

  app.get('/api/admin/health', (_req, res) => {
    res.json({ ok: true, service: 'fixgo-admin' });
  });

  app.post('/api/admin/login', async (req, res) => {
    try {
      const parsed = z
        .object({ email: z.string().email(), password: z.string().min(1) })
        .safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Enter valid credentials.' });

      const [user] = await db
        .select()
        .from(schema.profiles)
        .where(eq(schema.profiles.email, parsed.data.email.toLowerCase()))
        .limit(1);

      if (!user || !user.passwordHash) {
        return res.status(401).json({ error: 'Invalid credentials.' });
      }
      const ok = await bcrypt.compare(parsed.data.password, user.passwordHash);
      if (!ok) return res.status(401).json({ error: 'Invalid credentials.' });

      const ownerEmail = (process.env.ADMIN_OWNER_EMAIL || 'pathakhiramani436@gmail.com')
        .trim()
        .toLowerCase();
      if (user.email.toLowerCase() === ownerEmail) {
        await db
          .insert(schema.adminRoles)
          .values({
            userId: user.id,
            roleLevel: 'super_admin',
            grantedBy: 'owner_email_config',
          })
          .onConflictDoNothing({ target: schema.adminRoles.userId });
      }

      const [adminRole] = await db
        .select()
        .from(schema.adminRoles)
        .where(eq(schema.adminRoles.userId, user.id))
        .limit(1);

      if (!adminRole) {
        return res.status(403).json({
          error: 'Access denied. This account does not hold an authorized record in admin_roles.',
        });
      }

      const token = signAdminToken({
        userId: user.id,
        email: user.email,
        roleLevel: adminRole.roleLevel,
      });

      res.cookie(COOKIE_NAME, token, {
        httpOnly: true,
        sameSite: 'lax',
        secure: process.env.NODE_ENV === 'production',
        maxAge: 1000 * 60 * 60 * 12,
        path: '/',
      });

      await writeAuditLog(user.id, 'admin.login', 'profile', user.id);

      res.json({
        admin: {
          userId: user.id,
          email: user.email,
          fullName: user.fullName,
          roleLevel: adminRole.roleLevel,
        },
      });
    } catch (err) {
      console.error('Admin login error:', err);
      res.status(500).json({ error: 'Login failed.' });
    }
  });

  app.post('/api/admin/logout', (_req, res) => {
    res.clearCookie(COOKIE_NAME, { path: '/' });
    res.json({ ok: true });
  });

  app.get('/api/admin/me', requireAdmin, async (req: AdminRequest, res) => {
    const [user] = await db
      .select({ id: schema.profiles.id, email: schema.profiles.email, fullName: schema.profiles.fullName })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, req.adminUser!.userId))
      .limit(1);

    res.json({ admin: { ...user, roleLevel: req.adminUser!.roleLevel } });
  });

  app.get('/api/admin/stats', requireAdmin, async (_req, res) => {
    const [usersCount] = await db.select({ value: count() }).from(schema.profiles);
    const [fixersCount] = await db.select({ value: count() }).from(schema.fixerProfiles);
    const [pendingVerifications] = await db
      .select({ value: count() })
      .from(schema.fixerProfiles)
      .where(eq(schema.fixerProfiles.verificationStatus, 'pending'));
    const [listingsCount] = await db.select({ value: count() }).from(schema.serviceListings);
    const [bookingsCount] = await db.select({ value: count() }).from(schema.bookings);
    const [openReports] = await db
      .select({ value: count() })
      .from(schema.reports)
      .where(eq(schema.reports.status, 'open'));

    res.json({
      stats: {
        users: Number(usersCount.value),
        fixers: Number(fixersCount.value),
        pendingVerifications: Number(pendingVerifications.value),
        listings: Number(listingsCount.value),
        bookings: Number(bookingsCount.value),
        openReports: Number(openReports.value),
      },
    });
  });

  app.get('/api/admin/users', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.profiles.id,
        fullName: schema.profiles.fullName,
        email: schema.profiles.email,
        role: schema.profiles.role,
        location: schema.profiles.location,
        emailVerified: schema.profiles.emailVerified,
        status: schema.profiles.status,
        createdAt: schema.profiles.createdAt,
      })
      .from(schema.profiles)
      .orderBy(desc(schema.profiles.createdAt));

    res.json({ users: rows });
  });

  app.patch('/api/admin/users/:id/status', requireAdmin, async (req: AdminRequest, res) => {
    const userId = Number(req.params.id);
    const parsed = z.object({ status: z.enum(['active', 'suspended']) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });

    const [updated] = await db
      .update(schema.profiles)
      .set({ status: parsed.data.status, updatedAt: new Date() })
      .where(eq(schema.profiles.id, userId))
      .returning({ id: schema.profiles.id, status: schema.profiles.status });

    await writeAuditLog(req.adminUser!.userId, `user.${parsed.data.status}`, 'profile', userId);
    res.json({ user: updated });
  });

  app.get('/api/admin/fixers', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.fixerProfiles.id,
        userId: schema.fixerProfiles.userId,
        professionalName: schema.fixerProfiles.professionalName,
        headline: schema.fixerProfiles.headline,
        experienceYears: schema.fixerProfiles.experienceYears,
        verificationStatus: schema.fixerProfiles.verificationStatus,
        verificationNotes: schema.fixerProfiles.verificationNotes,
        verificationDocs: schema.fixerProfiles.verificationDocs,
        ratingAvg: schema.fixerProfiles.ratingAvg,
        reviewCount: schema.fixerProfiles.reviewCount,
        completedJobsCount: schema.fixerProfiles.completedJobsCount,
        email: schema.profiles.email,
        accountStatus: schema.profiles.status,
      })
      .from(schema.fixerProfiles)
      .innerJoin(schema.profiles, eq(schema.fixerProfiles.userId, schema.profiles.id))
      .orderBy(desc(schema.fixerProfiles.createdAt));

    res.json({ fixers: rows });
  });

  app.patch('/api/admin/fixers/:id/verification', requireAdmin, async (req: AdminRequest, res) => {
    const fixerId = Number(req.params.id);
    const parsed = z
      .object({
        verificationStatus: z.enum(['verified', 'rejected', 'unverified']),
        notes: z.string().trim().max(400).optional().default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid verification decision.' });

    if (
      (parsed.data.verificationStatus === 'unverified' || parsed.data.verificationStatus === 'rejected') &&
      parsed.data.notes.length < 3
    ) {
      return res.status(400).json({ error: 'Please provide feedback notes for the fixer.' });
    }

    const [updated] = await db
      .update(schema.fixerProfiles)
      .set({
        verificationStatus: parsed.data.verificationStatus,
        verificationNotes: parsed.data.notes,
        verifiedAt: parsed.data.verificationStatus === 'verified' ? new Date() : null,
        verifiedByAdminId: req.adminUser!.userId,
        updatedAt: new Date(),
      })
      .where(eq(schema.fixerProfiles.id, fixerId))
      .returning();

    if (updated) {
      await db.insert(schema.notifications).values({
        userId: updated.userId,
        type: 'verification_update',
        title: `Fixer Verification ${parsed.data.verificationStatus}`,
        body: parsed.data.notes || `Your fixer verification status is now ${parsed.data.verificationStatus}.`,
        linkTab: 'marketplace',
      });
    }

    await writeAuditLog(
      req.adminUser!.userId,
      `fixer.verification.${parsed.data.verificationStatus}`,
      'fixer_profile',
      fixerId,
      { notes: parsed.data.notes }
    );

    res.json({ fixer: updated });
  });

  app.get('/api/admin/listings', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.serviceListings.id,
        title: schema.serviceListings.title,
        priceInr: schema.serviceListings.priceInr,
        location: schema.serviceListings.location,
        isActive: schema.serviceListings.isActive,
        moderationStatus: schema.serviceListings.moderationStatus,
        fixerName: schema.fixerProfiles.professionalName,
        categoryName: schema.serviceCategories.name,
      })
      .from(schema.serviceListings)
      .innerJoin(schema.fixerProfiles, eq(schema.serviceListings.fixerProfileId, schema.fixerProfiles.id))
      .innerJoin(schema.serviceCategories, eq(schema.serviceListings.categoryId, schema.serviceCategories.id))
      .orderBy(desc(schema.serviceListings.createdAt));

    res.json({ listings: rows });
  });

  app.patch('/api/admin/listings/:id/moderation', requireAdmin, async (req: AdminRequest, res) => {
    const listingId = Number(req.params.id);
    const parsed = z
      .object({ moderationStatus: z.enum(['approved', 'flagged', 'removed']) })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid moderation status.' });

    const [updated] = await db
      .update(schema.serviceListings)
      .set({ moderationStatus: parsed.data.moderationStatus, updatedAt: new Date() })
      .where(eq(schema.serviceListings.id, listingId))
      .returning();

    await writeAuditLog(
      req.adminUser!.userId,
      `listing.${parsed.data.moderationStatus}`,
      'service_listing',
      listingId
    );
    res.json({ listing: updated });
  });

  app.get('/api/admin/bookings', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.bookings.id,
        problemTitle: schema.bookings.problemTitle,
        status: schema.bookings.status,
        quotedPriceInr: schema.bookings.quotedPriceInr,
        assistanceMode: schema.bookings.assistanceMode,
        appointmentAt: schema.bookings.appointmentAt,
        proposedAppointmentAt: schema.bookings.proposedAppointmentAt,
        disputeReason: schema.bookings.disputeReason,
        createdAt: schema.bookings.createdAt,
        customerName: schema.profiles.fullName,
        fixerName: schema.fixerProfiles.professionalName,
      })
      .from(schema.bookings)
      .innerJoin(schema.profiles, eq(schema.bookings.customerId, schema.profiles.id))
      .innerJoin(schema.fixerProfiles, eq(schema.bookings.fixerProfileId, schema.fixerProfiles.id))
      .orderBy(desc(schema.bookings.createdAt));

    res.json({ bookings: rows });
  });

  app.patch('/api/admin/bookings/:id/resolve', requireAdmin, async (req: AdminRequest, res) => {
    const bookingId = Number(req.params.id);
    const parsed = z
      .object({
        status: z.enum(['Confirmed', 'Completed', 'Cancelled']),
        resolutionNote: z.string().trim().min(3).max(400),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid booking resolution payload.' });

    const [booking] = await db
      .select()
      .from(schema.bookings)
      .where(eq(schema.bookings.id, bookingId))
      .limit(1);
    if (!booking) return res.status(404).json({ error: 'Booking not found.' });

    const [fixer] = await db
      .select({ userId: schema.fixerProfiles.userId })
      .from(schema.fixerProfiles)
      .where(eq(schema.fixerProfiles.id, booking.fixerProfileId))
      .limit(1);

    const [updated] = await db
      .update(schema.bookings)
      .set({
        status: parsed.data.status,
        appointmentNotes: parsed.data.resolutionNote,
        customerCompleted: parsed.data.status === 'Completed' ? true : booking.customerCompleted,
        fixerCompleted: parsed.data.status === 'Completed' ? true : booking.fixerCompleted,
        updatedAt: new Date(),
      })
      .where(eq(schema.bookings.id, bookingId))
      .returning();

    const notifyTargets = [booking.customerId, ...(fixer ? [fixer.userId] : [])];
    for (const uid of notifyTargets) {
      await db.insert(schema.notifications).values({
        userId: uid,
        type: 'booking_dispute_resolved',
        title: `Dispute Resolved: Booking #${booking.id}`,
        body: `Admin set status to ${parsed.data.status}. Note: ${parsed.data.resolutionNote}`,
        linkTab: 'marketplace',
        referenceId: booking.id,
      });
    }

    await writeAuditLog(req.adminUser!.userId, `booking.resolve.${parsed.data.status}`, 'booking', bookingId, {
      resolutionNote: parsed.data.resolutionNote,
    });

    res.json({ booking: updated });
  });

  app.get('/api/admin/categories', requireAdmin, async (_req, res) => {
    const rows = await db
      .select()
      .from(schema.serviceCategories)
      .orderBy(schema.serviceCategories.sortOrder);
    res.json({ categories: rows });
  });

  app.post('/api/admin/categories', requireAdmin, async (req: AdminRequest, res) => {
    const parsed = z
      .object({
        slug: z.string().trim().min(2).max(50).regex(/^[a-z0-9-]+$/),
        name: z.string().trim().min(2).max(80),
        description: z.string().trim().min(4).max(240),
        iconName: z.string().trim().min(2).max(40).default('Wrench'),
        sortOrder: z.number().int().min(0).max(200).default(50),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid category payload.' });

    const [created] = await db
      .insert(schema.serviceCategories)
      .values(parsed.data)
      .returning();

    await writeAuditLog(req.adminUser!.userId, 'category.created', 'service_category', created.id, {
      slug: created.slug,
    });
    res.status(201).json({ category: created });
  });

  app.patch('/api/admin/categories/:id', requireAdmin, async (req: AdminRequest, res) => {
    const id = Number(req.params.id);
    const parsed = z
      .object({
        name: z.string().trim().min(2).max(80).optional(),
        description: z.string().trim().min(4).max(240).optional(),
        iconName: z.string().trim().min(2).max(40).optional(),
        sortOrder: z.number().int().min(0).max(200).optional(),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid category update.' });

    const [updated] = await db
      .update(schema.serviceCategories)
      .set(parsed.data)
      .where(eq(schema.serviceCategories.id, id))
      .returning();
    if (!updated) return res.status(404).json({ error: 'Category not found.' });

    await writeAuditLog(req.adminUser!.userId, 'category.updated', 'service_category', id);
    res.json({ category: updated });
  });

  app.get('/api/admin/community', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.communityPosts.id,
        title: schema.communityPosts.title,
        postType: schema.communityPosts.postType,
        moderationStatus: schema.communityPosts.moderationStatus,
        likesCount: schema.communityPosts.likesCount,
        commentsCount: schema.communityPosts.commentsCount,
        authorName: schema.profiles.fullName,
      })
      .from(schema.communityPosts)
      .innerJoin(schema.profiles, eq(schema.communityPosts.authorId, schema.profiles.id))
      .orderBy(desc(schema.communityPosts.createdAt));

    res.json({ posts: rows });
  });

  app.patch('/api/admin/community/:id/moderation', requireAdmin, async (req: AdminRequest, res) => {
    const postId = Number(req.params.id);
    const parsed = z.object({ moderationStatus: z.enum(['visible', 'hidden']) }).safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid status.' });

    const [updated] = await db
      .update(schema.communityPosts)
      .set({ moderationStatus: parsed.data.moderationStatus, updatedAt: new Date() })
      .where(eq(schema.communityPosts.id, postId))
      .returning();

    await writeAuditLog(
      req.adminUser!.userId,
      `community_post.${parsed.data.moderationStatus}`,
      'community_post',
      postId
    );
    res.json({ post: updated });
  });

  app.get('/api/admin/reports', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.reports.id,
        targetType: schema.reports.targetType,
        targetId: schema.reports.targetId,
        reason: schema.reports.reason,
        details: schema.reports.details,
        status: schema.reports.status,
        resolutionNotes: schema.reports.resolutionNotes,
        createdAt: schema.reports.createdAt,
        reporterName: schema.profiles.fullName,
      })
      .from(schema.reports)
      .innerJoin(schema.profiles, eq(schema.reports.reporterId, schema.profiles.id))
      .orderBy(desc(schema.reports.createdAt));

    res.json({ reports: rows });
  });

  app.patch('/api/admin/reports/:id', requireAdmin, async (req: AdminRequest, res) => {
    const reportId = Number(req.params.id);
    const parsed = z
      .object({
        status: z.enum(['open', 'reviewing', 'resolved', 'dismissed']),
        resolutionNotes: z.string().max(500).optional().default(''),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid report update.' });

    const [updated] = await db
      .update(schema.reports)
      .set({
        status: parsed.data.status,
        resolutionNotes: parsed.data.resolutionNotes,
        reviewedByAdminId: req.adminUser!.userId,
        updatedAt: new Date(),
      })
      .where(eq(schema.reports.id, reportId))
      .returning();

    await writeAuditLog(
      req.adminUser!.userId,
      `report.${parsed.data.status}`,
      'report',
      reportId,
      { resolutionNotes: parsed.data.resolutionNotes }
    );
    res.json({ report: updated });
  });

  app.get('/api/admin/payments', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.payments.id,
        amountInr: schema.payments.amountInr,
        currency: schema.payments.currency,
        provider: schema.payments.provider,
        status: schema.payments.status,
        createdAt: schema.payments.createdAt,
        userEmail: schema.profiles.email,
      })
      .from(schema.payments)
      .innerJoin(schema.profiles, eq(schema.payments.userId, schema.profiles.id))
      .orderBy(desc(schema.payments.createdAt));

    res.json({ payments: rows });
  });

  app.get('/api/admin/audit-logs', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.auditLogs.id,
        action: schema.auditLogs.action,
        targetType: schema.auditLogs.targetType,
        targetId: schema.auditLogs.targetId,
        metadata: schema.auditLogs.metadata,
        createdAt: schema.auditLogs.createdAt,
        adminEmail: schema.profiles.email,
      })
      .from(schema.auditLogs)
      .leftJoin(schema.profiles, eq(schema.auditLogs.adminUserId, schema.profiles.id))
      .orderBy(desc(schema.auditLogs.createdAt))
      .limit(100);

    res.json({ auditLogs: rows });
  });

  app.get('/api/admin/roles', requireAdmin, async (_req, res) => {
    const rows = await db
      .select({
        id: schema.adminRoles.id,
        userId: schema.adminRoles.userId,
        roleLevel: schema.adminRoles.roleLevel,
        grantedAt: schema.adminRoles.grantedAt,
        grantedBy: schema.adminRoles.grantedBy,
        email: schema.profiles.email,
        fullName: schema.profiles.fullName,
      })
      .from(schema.adminRoles)
      .innerJoin(schema.profiles, eq(schema.adminRoles.userId, schema.profiles.id))
      .orderBy(schema.adminRoles.id);

    res.json({ roles: rows });
  });

  app.post('/api/admin/roles', requireAdmin, async (req: AdminRequest, res) => {
    if (req.adminUser!.roleLevel !== 'super_admin') {
      return res.status(403).json({ error: 'Only a super_admin can assign admin roles.' });
    }
    const parsed = z
      .object({
        email: z.string().trim().email(),
        roleLevel: z.enum(['super_admin', 'moderator', 'verifier']),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Enter a valid email and role level.' });

    const [target] = await db
      .select()
      .from(schema.profiles)
      .where(eq(schema.profiles.email, parsed.data.email.toLowerCase()))
      .limit(1);
    if (!target) return res.status(404).json({ error: 'No FixGo user found with that email.' });

    const [roleRow] = await db
      .insert(schema.adminRoles)
      .values({
        userId: target.id,
        roleLevel: parsed.data.roleLevel,
        grantedBy: req.adminUser!.email,
      })
      .onConflictDoUpdate({
        target: schema.adminRoles.userId,
        set: { roleLevel: parsed.data.roleLevel, grantedBy: req.adminUser!.email },
      })
      .returning();

    await writeAuditLog(req.adminUser!.userId, 'admin_role.granted', 'profile', target.id, {
      email: target.email,
      roleLevel: parsed.data.roleLevel,
    });
    res.status(201).json({ role: roleRow });
  });

  app.delete('/api/admin/roles/:userId', requireAdmin, async (req: AdminRequest, res) => {
    if (req.adminUser!.roleLevel !== 'super_admin') {
      return res.status(403).json({ error: 'Only a super_admin can revoke admin roles.' });
    }
    const targetUserId = Number(req.params.userId);
    const ownerEmail = (process.env.ADMIN_OWNER_EMAIL || 'pathakhiramani436@gmail.com')
      .trim()
      .toLowerCase();

    const [targetUser] = await db
      .select({ id: schema.profiles.id, email: schema.profiles.email })
      .from(schema.profiles)
      .where(eq(schema.profiles.id, targetUserId))
      .limit(1);
    if (targetUser && targetUser.email.toLowerCase() === ownerEmail) {
      return res.status(400).json({ error: 'Primary platform owner super_admin cannot be removed.' });
    }

    const superAdmins = await db
      .select({ userId: schema.adminRoles.userId })
      .from(schema.adminRoles)
      .where(eq(schema.adminRoles.roleLevel, 'super_admin'));

    if (superAdmins.length <= 1 && superAdmins.some((s) => s.userId === targetUserId)) {
      return res.status(400).json({ error: 'Cannot remove the last remaining super_admin.' });
    }

    await db.delete(schema.adminRoles).where(eq(schema.adminRoles.userId, targetUserId));
    await writeAuditLog(req.adminUser!.userId, 'admin_role.revoked', 'profile', targetUserId);
    res.json({ ok: true });
  });

  app.post('/api/admin/notifications', requireAdmin, async (req: AdminRequest, res) => {
    const parsed = z
      .object({
        target: z.enum(['all', 'user']),
        userId: z.number().int().positive().optional(),
        title: z.string().trim().min(3).max(120),
        body: z.string().trim().min(4).max(500),
        linkTab: z.enum(['home', 'marketplace', 'fixai', 'community', 'myhome', 'profile']).default('home'),
      })
      .safeParse(req.body);
    if (!parsed.success) return res.status(400).json({ error: 'Invalid notification payload.' });

    let recipientIds: number[] = [];
    if (parsed.data.target === 'user') {
      if (!parsed.data.userId) return res.status(400).json({ error: 'Provide a userId.' });
      recipientIds = [parsed.data.userId];
    } else {
      const activeUsers = await db
        .select({ id: schema.profiles.id })
        .from(schema.profiles)
        .where(eq(schema.profiles.status, 'active'));
      recipientIds = activeUsers.map((u) => u.id);
    }

    if (recipientIds.length > 0) {
      await db.insert(schema.notifications).values(
        recipientIds.map((uid) => ({
          userId: uid,
          type: 'admin_announcement',
          title: parsed.data.title,
          body: parsed.data.body,
          linkTab: parsed.data.linkTab,
        }))
      );
    }

    await writeAuditLog(req.adminUser!.userId, 'notification.broadcast', 'notification', null, {
      target: parsed.data.target,
      recipientCount: recipientIds.length,
      title: parsed.data.title,
    });

    res.status(201).json({ sentCount: recipientIds.length });
  });

  app.get('/api/admin/engagement', requireAdmin, async (_req, res) => {
    const [dailyCount] = await db.select({ value: count() }).from(schema.dailyActivities);
    const [academyPassed] = await db
      .select({ value: count() })
      .from(schema.academyProgress)
      .where(eq(schema.academyProgress.passed, true));
    const recentDaily = await db
      .select({
        id: schema.dailyActivities.id,
        activityType: schema.dailyActivities.activityType,
        activityKey: schema.dailyActivities.activityKey,
        activityDate: schema.dailyActivities.activityDate,
        xpAwarded: schema.dailyActivities.xpAwarded,
        userName: schema.profiles.fullName,
      })
      .from(schema.dailyActivities)
      .innerJoin(schema.profiles, eq(schema.dailyActivities.userId, schema.profiles.id))
      .orderBy(desc(schema.dailyActivities.createdAt))
      .limit(20);

    res.json({
      totals: {
        dailyCompletions: Number(dailyCount.value),
        academyLessonsPassed: Number(academyPassed.value),
      },
      recentDaily,
    });
  });

  app.all('/api/*', (_req, res) => {
    res.status(404).json({ error: 'Admin API endpoint not found.' });
  });

  const PORT = Number(process.env.PORT) || 3001;
  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      root: ADMIN_DIR,
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(ADMIN_DIR, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`FixGo Admin Console running on http://0.0.0.0:${PORT}`);
  });
}

startAdminServer().catch((err) => {
  console.error('Admin server startup failed:', err);
  process.exit(1);
});
