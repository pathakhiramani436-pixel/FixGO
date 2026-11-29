import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { and, desc, eq, gte, inArray, isNotNull, sql } from 'drizzle-orm';
import type { Express } from 'express';
import { z } from 'zod';
import { db } from '../db/index.ts';
import {
  academyProgress,
  bookings,
  communityComments,
  communityPosts,
  dailyActivities,
  favouriteFixers,
  fixerProfiles,
  followedTopics,
  homeAppliances,
  homeRepairHistory,
  maintenanceTasks,
  notifications,
  profiles,
  savedSolutions,
  serviceCategories,
  serviceListings,
  userBadges,
  warrantyRecords,
  xpLedger,
} from '../db/schema.ts';
import { validateUploadFile } from '../lib/domain.ts';
import {
  ACADEMY_LESSONS,
  buildPublicActivityFeed,
  checkWarrantyStatus,
  computeUserLevel,
  getDailyScheduleForDate,
  getIsoWeekKey,
  getTodayDateKey,
  gradeAcademyQuiz,
  type PublicActivityEvent,
} from '../lib/platform.ts';
import { requireAuth, type AuthRequest } from './auth.ts';
import { awardUserXp } from './gamification.ts';
import { sendCustomTestEmail } from './mailer.ts';
import { pushToUsers } from './ws.ts';

const PRIVATE_UPLOADS_DIR = path.resolve(process.cwd(), 'uploads_private');

export function registerPlatformRoutes(app: Express) {
  // ---------------- FIXGO DAILY & GAMIFICATION ----------------
  app.get('/api/daily', requireAuth, async (req: AuthRequest, res) => {
    try {
      const today = getTodayDateKey();
      const weekKey = getIsoWeekKey(today);
      const schedule = getDailyScheduleForDate(today);
      const userId = req.authUser!.id;

      const userActivities = await db
        .select()
        .from(dailyActivities)
        .where(eq(dailyActivities.userId, userId))
        .orderBy(desc(dailyActivities.createdAt))
        .limit(40);

      const completedTodayKeys = userActivities
        .filter((a) => a.activityDate === today)
        .map((a) => `${a.activityType}:${a.activityKey}`);

      const weeklyPosts = await db
        .select({ id: communityPosts.id })
        .from(communityPosts)
        .where(eq(communityPosts.authorId, userId));

      const weeklyAcademy = await db
        .select({ id: academyProgress.id })
        .from(academyProgress)
        .where(and(eq(academyProgress.userId, userId), eq(academyProgress.passed, true)));

      const weeklyHome = await db
        .select({ id: homeAppliances.id })
        .from(homeAppliances)
        .where(eq(homeAppliances.userId, userId));

      const completedThisWeekKeys = userActivities
        .filter((a) => a.weekKey === weekKey && a.activityType === 'weekly_mission')
        .map((a) => a.activityKey);

      const [badges, ledger] = await Promise.all([
        db.select().from(userBadges).where(eq(userBadges.userId, userId)).orderBy(desc(userBadges.earnedAt)),
        db
          .select()
          .from(xpLedger)
          .where(eq(xpLedger.userId, userId))
          .orderBy(desc(xpLedger.createdAt))
          .limit(20),
      ]);

      const levelInfo = computeUserLevel(req.authUser!.xpPoints);

      res.json({
        schedule,
        completedTodayKeys,
        completedThisWeekKeys,
        weeklySignals: {
          weekly_community_helper: weeklyPosts.length > 0,
          weekly_home_passport: weeklyHome.length > 0,
          weekly_academy_learner: weeklyAcademy.length > 0,
        },
        history: userActivities,
        badges,
        xpLedger: ledger,
        gamification: {
          xpPoints: req.authUser!.xpPoints,
          level: levelInfo.level,
          nextThreshold: levelInfo.nextThreshold,
          progressPercent: levelInfo.progressPercent,
          currentStreak: req.authUser!.currentStreak,
          longestStreak: req.authUser!.longestStreak,
        },
      });
    } catch (err) {
      console.error('Get daily hub error:', err);
      res.status(500).json({ error: 'Failed to load FixGo Daily data.' });
    }
  });

  app.post('/api/daily/complete', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        activityType: z.enum([
          'daily_jugaad',
          'daily_tip',
          'daily_quiz',
          'daily_task',
          'weekly_mission',
        ]),
        activityKey: z.string().trim().min(2).max(100),
        selectedOptionIndex: z.number().int().min(0).max(10).optional(),
        notes: z.string().trim().max(400).optional().default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: 'Invalid daily activity submission.' });
      }

      const today = getTodayDateKey();
      const weekKey = getIsoWeekKey(today);
      const schedule = getDailyScheduleForDate(today);
      const userId = req.authUser!.id;

      let xpReward = 0;
      let label = '';
      let dateScope = today;

      if (parsed.data.activityType === 'daily_jugaad') {
        if (parsed.data.activityKey !== schedule.challenge.key) {
          return res.status(400).json({ error: 'This daily challenge is not active for today.' });
        }
        xpReward = schedule.challenge.xpReward;
        label = `Daily Jugaad: ${schedule.challenge.title}`;
      } else if (parsed.data.activityType === 'daily_tip') {
        if (parsed.data.activityKey !== schedule.tip.key) {
          return res.status(400).json({ error: 'This daily tip is not active for today.' });
        }
        xpReward = schedule.tip.xpReward;
        label = `Daily Tip: ${schedule.tip.title}`;
      } else if (parsed.data.activityType === 'daily_task') {
        if (parsed.data.activityKey !== schedule.dailyTask.key) {
          return res.status(400).json({ error: 'This daily task is not active for today.' });
        }
        xpReward = schedule.dailyTask.xpReward;
        label = `Daily Safety Audit`;
      } else if (parsed.data.activityType === 'daily_quiz') {
        if (parsed.data.activityKey !== schedule.quiz.key) {
          return res.status(400).json({ error: 'This quiz is not active for today.' });
        }
        if (parsed.data.selectedOptionIndex !== schedule.quiz.correctIndex) {
          return res.status(400).json({
            error: `Not quite right. ${schedule.quiz.explanation}`,
            correctIndex: schedule.quiz.correctIndex,
            explanation: schedule.quiz.explanation,
          });
        }
        xpReward = schedule.quiz.xpReward;
        label = `Daily Quiz Passed`;
      } else if (parsed.data.activityType === 'weekly_mission') {
        const mission = schedule.weeklyMissions.find((m) => m.key === parsed.data.activityKey);
        if (!mission) {
          return res.status(400).json({ error: 'Unknown weekly mission.' });
        }
        // Verify real prerequisite completion before claiming weekly mission XP
        if (mission.key === 'weekly_community_helper') {
          const rows = await db
            .select({ id: communityPosts.id })
            .from(communityPosts)
            .where(eq(communityPosts.authorId, userId))
            .limit(1);
          if (rows.length === 0) {
            return res.status(400).json({
              error: 'Publish a Community post or solution first to claim this weekly mission.',
            });
          }
        } else if (mission.key === 'weekly_home_passport') {
          const rows = await db
            .select({ id: homeAppliances.id })
            .from(homeAppliances)
            .where(eq(homeAppliances.userId, userId))
            .limit(1);
          if (rows.length === 0) {
            return res.status(400).json({
              error: 'Add an appliance in My Home Passport first to claim this weekly mission.',
            });
          }
        } else if (mission.key === 'weekly_academy_learner') {
          const rows = await db
            .select({ id: academyProgress.id })
            .from(academyProgress)
            .where(and(eq(academyProgress.userId, userId), eq(academyProgress.passed, true)))
            .limit(1);
          if (rows.length === 0) {
            return res.status(400).json({
              error: 'Pass a Jugaad Academy quiz first to claim this weekly mission.',
            });
          }
        }
        dateScope = weekKey;
        xpReward = mission.xpReward;
        label = `Weekly Mission: ${mission.title}`;
      }

      const inserted = await db
        .insert(dailyActivities)
        .values({
          userId,
          activityDate: dateScope,
          weekKey,
          activityType: parsed.data.activityType,
          activityKey: parsed.data.activityKey,
          xpAwarded: xpReward,
          notes: parsed.data.notes,
        })
        .onConflictDoNothing()
        .returning();

      if (inserted.length === 0) {
        return res.status(409).json({
          error: 'Reward already claimed for this activity in the current schedule window.',
        });
      }

      const reward = await awardUserXp({
        userId,
        sourceType: parsed.data.activityType,
        sourceRef: `${dateScope}:${parsed.data.activityKey}`,
        xpDelta: xpReward,
        description: label,
        touchStreak: parsed.data.activityType !== 'weekly_mission',
      });

      res.status(201).json({
        activity: inserted[0],
        reward,
      });
    } catch (err) {
      console.error('Complete daily activity error:', err);
      res.status(500).json({ error: 'Failed to record daily activity.' });
    }
  });

  // Real-data Leaderboard & FixGo Champions (zero fake profiles)
  app.get('/api/champions', requireAuth, async (_req: AuthRequest, res) => {
    try {
      const weekAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);

      const leaderboard = await db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          role: profiles.role,
          location: profiles.location,
          shareNeighbourhoodLocation: profiles.shareNeighbourhoodLocation,
          xpPoints: profiles.xpPoints,
          levelName: profiles.levelName,
          currentStreak: profiles.currentStreak,
        })
        .from(profiles)
        .where(and(eq(profiles.status, 'active'), eq(profiles.optOutPublicRecognition, false)))
        .orderBy(desc(profiles.xpPoints))
        .limit(15);

      const weeklyPosts = await db
        .select({
          authorId: communityPosts.authorId,
          postType: communityPosts.postType,
          likesCount: communityPosts.likesCount,
          fullName: profiles.fullName,
          levelName: profiles.levelName,
        })
        .from(communityPosts)
        .innerJoin(profiles, eq(communityPosts.authorId, profiles.id))
        .where(
          and(
            eq(communityPosts.moderationStatus, 'visible'),
            eq(profiles.optOutPublicRecognition, false),
            gte(communityPosts.createdAt, weekAgo)
          )
        );

      const weeklyComments = await db
        .select({
          authorId: communityComments.authorId,
          isAcceptedSolution: communityComments.isAcceptedSolution,
          fullName: profiles.fullName,
          levelName: profiles.levelName,
        })
        .from(communityComments)
        .innerJoin(profiles, eq(communityComments.authorId, profiles.id))
        .where(and(eq(profiles.optOutPublicRecognition, false), gte(communityComments.createdAt, weekAgo)));

      const scoreMap = new Map<
        number,
        {
          userId: number;
          fullName: string;
          levelName: string;
          postsCount: number;
          solutionsCount: number;
          commentsCount: number;
          helpfulVotes: number;
          contributionScore: number;
        }
      >();

      for (const p of weeklyPosts) {
        const cur = scoreMap.get(p.authorId) || {
          userId: p.authorId,
          fullName: p.fullName,
          levelName: p.levelName,
          postsCount: 0,
          solutionsCount: 0,
          commentsCount: 0,
          helpfulVotes: 0,
          contributionScore: 0,
        };
        cur.postsCount += 1;
        if (p.postType === 'solution' || p.postType === 'showcase' || p.postType === 'before_after') {
          cur.solutionsCount += 1;
        }
        cur.helpfulVotes += p.likesCount;
        cur.contributionScore += 10 + p.likesCount * 3;
        scoreMap.set(p.authorId, cur);
      }

      for (const c of weeklyComments) {
        const cur = scoreMap.get(c.authorId) || {
          userId: c.authorId,
          fullName: c.fullName,
          levelName: c.levelName,
          postsCount: 0,
          solutionsCount: 0,
          commentsCount: 0,
          helpfulVotes: 0,
          contributionScore: 0,
        };
        cur.commentsCount += 1;
        if (c.isAcceptedSolution) cur.solutionsCount += 1;
        cur.contributionScore += c.isAcceptedSolution ? 20 : 5;
        scoreMap.set(c.authorId, cur);
      }

      const weeklyChampions = Array.from(scoreMap.values())
        .sort((a, b) => b.contributionScore - a.contributionScore)
        .slice(0, 8);

      const helperSpotlight = await db
        .select({
          fixerId: fixerProfiles.id,
          professionalName: fixerProfiles.professionalName,
          headline: fixerProfiles.headline,
          verificationStatus: fixerProfiles.verificationStatus,
          ratingAvg: fixerProfiles.ratingAvg,
          reviewCount: fixerProfiles.reviewCount,
          completedJobsCount: fixerProfiles.completedJobsCount,
        })
        .from(fixerProfiles)
        .innerJoin(profiles, eq(fixerProfiles.userId, profiles.id))
        .where(eq(profiles.status, 'active'))
        .orderBy(desc(fixerProfiles.completedJobsCount), desc(fixerProfiles.ratingAvg))
        .limit(5);

      res.json({
        leaderboard: leaderboard.map((u) => ({
          id: u.id,
          fullName: u.fullName,
          role: u.role,
          location: u.shareNeighbourhoodLocation ? u.location : null,
          xpPoints: u.xpPoints,
          levelName: u.levelName,
          currentStreak: u.currentStreak,
        })),
        weeklyChampions,
        helperSpotlight,
      });
    } catch (err) {
      console.error('Champions error:', err);
      res.status(500).json({ error: 'Failed to load FixGo Champions.' });
    }
  });

  // ---------------- JUGAAD ACADEMY ----------------
  app.get('/api/academy', requireAuth, async (req: AuthRequest, res) => {
    try {
      const progress = await db
        .select()
        .from(academyProgress)
        .where(eq(academyProgress.userId, req.authUser!.id));

      const progressMap = new Map(progress.map((p) => [p.lessonSlug, p]));

      res.json({
        lessons: ACADEMY_LESSONS.map((l) => ({
          ...l,
          progress: progressMap.get(l.slug) || null,
        })),
      });
    } catch (err) {
      console.error('Academy load error:', err);
      res.status(500).json({ error: 'Failed to load Jugaad Academy.' });
    }
  });

  app.post('/api/academy/:slug/submit', requireAuth, async (req: AuthRequest, res) => {
    try {
      const slug = req.params.slug;
      const schema = z.object({ answers: z.array(z.number().int().min(0).max(10)) });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Submit answers for every question.' });

      const graded = gradeAcademyQuiz(slug, parsed.data.answers);
      if (!graded.found) return res.status(404).json({ error: 'Lesson not found.' });

      const userId = req.authUser!.id;
      await db
        .insert(academyProgress)
        .values({
          userId,
          lessonSlug: slug,
          quizScore: graded.score,
          quizTotal: graded.total,
          passed: graded.passed,
        })
        .onConflictDoUpdate({
          target: [academyProgress.userId, academyProgress.lessonSlug],
          set: {
            quizScore: graded.score,
            quizTotal: graded.total,
            passed: graded.passed,
            completedAt: new Date(),
          },
        });

      let reward = null;
      if (graded.passed) {
        reward = await awardUserXp({
          userId,
          sourceType: 'academy_pass',
          sourceRef: slug,
          xpDelta: graded.xpReward,
          description: `Completed Jugaad Academy lesson: ${slug}`,
          touchStreak: true,
        });
      }

      res.json({ graded, reward });
    } catch (err) {
      console.error('Academy submit error:', err);
      res.status(500).json({ error: 'Failed to grade Academy quiz.' });
    }
  });

  // ---------------- COMMUNITY UPGRADES (Topics, Saved Solutions, Accepted Answer) ----------------
  app.get('/api/community/topics/followed', requireAuth, async (req: AuthRequest, res) => {
    const rows = await db
      .select({ categoryId: followedTopics.categoryId })
      .from(followedTopics)
      .where(eq(followedTopics.userId, req.authUser!.id));
    res.json({ categoryIds: rows.map((r) => r.categoryId) });
  });

  app.post('/api/community/topics/:categoryId/follow', requireAuth, async (req: AuthRequest, res) => {
    try {
      const categoryId = Number(req.params.categoryId);
      const [existing] = await db
        .select()
        .from(followedTopics)
        .where(
          and(
            eq(followedTopics.userId, req.authUser!.id),
            eq(followedTopics.categoryId, categoryId)
          )
        )
        .limit(1);

      if (existing) {
        await db.delete(followedTopics).where(eq(followedTopics.id, existing.id));
        return res.json({ following: false });
      }
      await db.insert(followedTopics).values({ userId: req.authUser!.id, categoryId });
      res.json({ following: true });
    } catch (err) {
      console.error('Follow topic error:', err);
      res.status(500).json({ error: 'Failed to update followed topic.' });
    }
  });

  app.post('/api/community/comments/:commentId/accept', requireAuth, async (req: AuthRequest, res) => {
    try {
      const commentId = Number(req.params.commentId);
      const [comment] = await db
        .select()
        .from(communityComments)
        .where(eq(communityComments.id, commentId))
        .limit(1);
      if (!comment) return res.status(404).json({ error: 'Comment not found.' });

      const [post] = await db
        .select()
        .from(communityPosts)
        .where(eq(communityPosts.id, comment.postId))
        .limit(1);
      if (!post) return res.status(404).json({ error: 'Post not found.' });

      if (post.authorId !== req.authUser!.id) {
        return res.status(403).json({ error: 'Only the post author can mark an accepted solution.' });
      }

      const [updated] = await db
        .update(communityComments)
        .set({ isAcceptedSolution: true })
        .where(eq(communityComments.id, commentId))
        .returning();

      if (comment.authorId !== req.authUser!.id) {
        await awardUserXp({
          userId: comment.authorId,
          sourceType: 'accepted_solution',
          sourceRef: `comment:${comment.id}`,
          xpDelta: 40,
          description: 'Reply marked as accepted community solution',
        });
      }

      res.json({ comment: updated });
    } catch (err) {
      console.error('Accept comment error:', err);
      res.status(500).json({ error: 'Failed to accept solution.' });
    }
  });

  app.get('/api/solutions/saved', requireAuth, async (req: AuthRequest, res) => {
    const rows = await db
      .select()
      .from(savedSolutions)
      .where(eq(savedSolutions.userId, req.authUser!.id))
      .orderBy(desc(savedSolutions.createdAt));
    res.json({ solutions: rows });
  });

  app.post('/api/solutions/save', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        sourceType: z.enum(['community_post', 'fixai_message', 'academy_lesson']),
        sourceId: z.number().int().positive(),
        title: z.string().trim().min(2).max(180),
        summary: z.string().trim().min(2).max(2000),
        categoryName: z.string().trim().max(80).default('General'),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid solution payload.' });

      const [saved] = await db
        .insert(savedSolutions)
        .values({
          userId: req.authUser!.id,
          ...parsed.data,
        })
        .onConflictDoUpdate({
          target: [savedSolutions.userId, savedSolutions.sourceType, savedSolutions.sourceId],
          set: { title: parsed.data.title, summary: parsed.data.summary },
        })
        .returning();

      res.status(201).json({ solution: saved });
    } catch (err) {
      console.error('Save solution error:', err);
      res.status(500).json({ error: 'Failed to save solution.' });
    }
  });

  app.delete('/api/solutions/saved/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    await db
      .delete(savedSolutions)
      .where(and(eq(savedSolutions.id, id), eq(savedSolutions.userId, req.authUser!.id)));
    res.json({ ok: true });
  });

  // ---------------- FAVOURITE FIXERS & NEIGHBOURHOOD HELP ----------------
  app.get('/api/marketplace/favourites', requireAuth, async (req: AuthRequest, res) => {
    const rows = await db
      .select({
        fixerProfileId: favouriteFixers.fixerProfileId,
        id: fixerProfiles.id,
        professionalName: fixerProfiles.professionalName,
        headline: fixerProfiles.headline,
        ratingAvg: fixerProfiles.ratingAvg,
        verificationStatus: fixerProfiles.verificationStatus,
        serviceAreas: fixerProfiles.serviceAreas,
      })
      .from(favouriteFixers)
      .innerJoin(fixerProfiles, eq(favouriteFixers.fixerProfileId, fixerProfiles.id))
      .where(eq(favouriteFixers.userId, req.authUser!.id));
    res.json({
      fixerIds: rows.map((r) => r.fixerProfileId),
      favouritesDetails: rows,
    });
  });

  app.post('/api/marketplace/favourites/:fixerProfileId', requireAuth, async (req: AuthRequest, res) => {
    try {
      const fixerProfileId = Number(req.params.fixerProfileId);
      const [existing] = await db
        .select()
        .from(favouriteFixers)
        .where(
          and(
            eq(favouriteFixers.userId, req.authUser!.id),
            eq(favouriteFixers.fixerProfileId, fixerProfileId)
          )
        )
        .limit(1);

      if (existing) {
        await db.delete(favouriteFixers).where(eq(favouriteFixers.id, existing.id));
        return res.json({ favourited: false });
      }
      await db.insert(favouriteFixers).values({ userId: req.authUser!.id, fixerProfileId });
      res.json({ favourited: true });
    } catch (err) {
      console.error('Toggle favourite fixer error:', err);
      res.status(500).json({ error: 'Failed to update favourite helper.' });
    }
  });

  app.get('/api/neighbourhood', requireAuth, async (req: AuthRequest, res) => {
    try {
      const queryArea =
        typeof req.query.area === 'string' && req.query.area.trim()
          ? req.query.area.trim().toLowerCase()
          : (req.authUser!.location || '').trim().toLowerCase();

      const allFixers = await db
        .select({
          id: fixerProfiles.id,
          professionalName: fixerProfiles.professionalName,
          headline: fixerProfiles.headline,
          serviceAreas: fixerProfiles.serviceAreas,
          availabilityStatus: fixerProfiles.availabilityStatus,
          verificationStatus: fixerProfiles.verificationStatus,
          ratingAvg: fixerProfiles.ratingAvg,
          reviewCount: fixerProfiles.reviewCount,
          completedJobsCount: fixerProfiles.completedJobsCount,
        })
        .from(fixerProfiles)
        .innerJoin(profiles, eq(fixerProfiles.userId, profiles.id))
        .where(eq(profiles.status, 'active'))
        .orderBy(desc(fixerProfiles.ratingAvg));

      const nearbyFixers = queryArea
        ? allFixers.filter((f) =>
            f.serviceAreas.some((area) => area.toLowerCase().includes(queryArea))
          )
        : allFixers.slice(0, 8);

      // Only show community neighbours who explicitly opted in to sharing neighbourhood location
      const optInNeighbours = await db
        .select({
          id: profiles.id,
          fullName: profiles.fullName,
          location: profiles.location,
          levelName: profiles.levelName,
          xpPoints: profiles.xpPoints,
        })
        .from(profiles)
        .where(and(eq(profiles.status, 'active'), eq(profiles.shareNeighbourhoodLocation, true)))
        .orderBy(desc(profiles.xpPoints))
        .limit(12);

      const recentDiscussions = await db
        .select({
          id: communityPosts.id,
          title: communityPosts.title,
          postType: communityPosts.postType,
          likesCount: communityPosts.likesCount,
          commentsCount: communityPosts.commentsCount,
          categoryName: serviceCategories.name,
          authorName: profiles.fullName,
          createdAt: communityPosts.createdAt,
        })
        .from(communityPosts)
        .innerJoin(profiles, eq(communityPosts.authorId, profiles.id))
        .leftJoin(serviceCategories, eq(communityPosts.categoryId, serviceCategories.id))
        .where(eq(communityPosts.moderationStatus, 'visible'))
        .orderBy(desc(communityPosts.createdAt))
        .limit(8);

      res.json({
        areaFilter: queryArea,
        shareEnabled: req.authUser!.shareNeighbourhoodLocation,
        nearbyFixers,
        optInNeighbours: req.authUser!.shareNeighbourhoodLocation ? optInNeighbours : [],
        recentDiscussions,
      });
    } catch (err) {
      console.error('Neighbourhood help error:', err);
      res.status(500).json({ error: 'Failed to load neighbourhood assistance.' });
    }
  });

  // ---------------- MY HOME PASSPORT, WARRANTY VAULT & MAINTENANCE CALENDAR ----------------
  app.post('/api/my-home/private-upload', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        mimeType: z.string().min(3).max(80),
        base64Data: z.string().min(8),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid document payload.' });

      const rawBase64 = parsed.data.base64Data.includes(',')
        ? parsed.data.base64Data.split(',')[1]
        : parsed.data.base64Data;
      const buf = Buffer.from(rawBase64, 'base64');

      const check = validateUploadFile({ mimeType: parsed.data.mimeType, sizeBytes: buf.byteLength });
      if (!check.valid || !check.extension) {
        return res.status(400).json({ error: check.error || 'Unsupported private document.' });
      }

      await fs.mkdir(PRIVATE_UPLOADS_DIR, { recursive: true });
      const filename = `priv_${req.authUser!.id}_${crypto.randomUUID()}.${check.extension}`;
      await fs.writeFile(path.join(PRIVATE_UPLOADS_DIR, filename), buf);

      res.status(201).json({
        url: `/api/my-home/files/${filename}`,
        kind: check.kind,
      });
    } catch (err) {
      console.error('Private upload error:', err);
      res.status(500).json({ error: 'Private document upload failed.' });
    }
  });

  app.get('/api/my-home/files/:filename', requireAuth, async (req: AuthRequest, res) => {
    try {
      const filename = path.basename(req.params.filename);
      const urlPath = `/api/my-home/files/${filename}`;
      const userId = req.authUser!.id;

      // Enforce strict ownership check against user's warranties, repair receipts, or appliances
      const [ownedWarranty] = await db
        .select({ id: warrantyRecords.id })
        .from(warrantyRecords)
        .where(and(eq(warrantyRecords.userId, userId), eq(warrantyRecords.documentUrl, urlPath)))
        .limit(1);

      const [ownedRepair] = ownedWarranty
        ? [ownedWarranty]
        : await db
            .select({ id: homeRepairHistory.id })
            .from(homeRepairHistory)
            .where(and(eq(homeRepairHistory.userId, userId), eq(homeRepairHistory.receiptUrl, urlPath)))
            .limit(1);

      const [ownedAppliance] =
        ownedWarranty || ownedRepair
          ? [ownedWarranty || ownedRepair]
          : await db
              .select({ id: homeAppliances.id })
              .from(homeAppliances)
              .where(and(eq(homeAppliances.userId, userId), eq(homeAppliances.photoUrl, urlPath)))
              .limit(1);

      if (!ownedWarranty && !ownedRepair && !ownedAppliance) {
        // Also allow uploader before saving if filename prefix matches priv_<userId>_
        if (!filename.startsWith(`priv_${userId}_`)) {
          return res.status(403).json({ error: 'Access denied to this private document.' });
        }
      }

      const fullPath = path.join(PRIVATE_UPLOADS_DIR, filename);
      await fs.access(fullPath);
      res.sendFile(fullPath);
    } catch {
      res.status(404).json({ error: 'Document not found.' });
    }
  });

  app.get('/api/my-home/passport', requireAuth, async (req: AuthRequest, res) => {
    try {
      const userId = req.authUser!.id;
      const q = typeof req.query.q === 'string' ? req.query.q.trim().toLowerCase() : '';
      const today = getTodayDateKey();

      const [appliances, repairs, warranties, tasks, solutions, userBookings] = await Promise.all([
        db
          .select()
          .from(homeAppliances)
          .where(eq(homeAppliances.userId, userId))
          .orderBy(desc(homeAppliances.createdAt)),
        db
          .select()
          .from(homeRepairHistory)
          .where(eq(homeRepairHistory.userId, userId))
          .orderBy(desc(homeRepairHistory.serviceDate)),
        db
          .select()
          .from(warrantyRecords)
          .where(eq(warrantyRecords.userId, userId))
          .orderBy(warrantyRecords.expiryDate),
        db
          .select()
          .from(maintenanceTasks)
          .where(eq(maintenanceTasks.userId, userId))
          .orderBy(maintenanceTasks.dueDate),
        db
          .select()
          .from(savedSolutions)
          .where(eq(savedSolutions.userId, userId))
          .orderBy(desc(savedSolutions.createdAt)),
        db
          .select({
            id: bookings.id,
            problemTitle: bookings.problemTitle,
            status: bookings.status,
            appointmentAt: bookings.appointmentAt,
            createdAt: bookings.createdAt,
            fixerName: fixerProfiles.professionalName,
          })
          .from(bookings)
          .innerJoin(fixerProfiles, eq(bookings.fixerProfileId, fixerProfiles.id))
          .where(eq(bookings.customerId, userId))
          .orderBy(desc(bookings.createdAt)),
      ]);

      const enrichedWarranties = warranties.map((w) => ({
        ...w,
        expiryInfo: checkWarrantyStatus(w.expiryDate, today),
      }));

      const matchQ = (txt: string) => !q || txt.toLowerCase().includes(q);

      res.json({
        appliances: appliances.filter((a) =>
          matchQ(`${a.name} ${a.brand} ${a.modelNumber} ${a.category}`)
        ),
        repairs: repairs.filter((r) => matchQ(`${r.title} ${r.performedBy} ${r.notes}`)),
        warranties: enrichedWarranties.filter((w) =>
          matchQ(`${w.itemName} ${w.brand} ${w.provider} ${w.notes}`)
        ),
        tasks: tasks.filter((t) => matchQ(`${t.title} ${t.notes}`)),
        savedSolutions: solutions.filter((s) => matchQ(`${s.title} ${s.summary} ${s.categoryName}`)),
        bookingAppointments: userBookings,
      });
    } catch (err) {
      console.error('My Home passport error:', err);
      res.status(500).json({ error: 'Failed to load My Home Passport.' });
    }
  });

  app.post('/api/my-home/appliances', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        name: z.string().trim().min(2).max(120),
        brand: z.string().trim().max(80).default(''),
        modelNumber: z.string().trim().max(80).default(''),
        category: z.string().trim().min(2).max(80).default('Home Appliances'),
        purchaseDate: z.string().trim().max(20).default(''),
        photoUrl: z.string().trim().max(300).nullable().optional(),
        notes: z.string().trim().max(600).default(''),
        maintenanceIntervalDays: z.number().int().min(7).max(730).nullable().optional(),
        nextMaintenanceDate: z.string().trim().max(20).default(''),
        reminderEnabled: z.boolean().default(false),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Enter valid appliance details.' });

      const userId = req.authUser!.id;
      const [created] = await db
        .insert(homeAppliances)
        .values({
          userId,
          ...parsed.data,
          photoUrl: parsed.data.photoUrl || null,
          maintenanceIntervalDays: parsed.data.maintenanceIntervalDays ?? null,
        })
        .returning();

      if (parsed.data.nextMaintenanceDate) {
        await db.insert(maintenanceTasks).values({
          userId,
          applianceId: created.id,
          title: `Routine maintenance: ${created.name}`,
          dueDate: parsed.data.nextMaintenanceDate,
          notes: parsed.data.notes || 'Scheduled from appliance maintenance interval.',
          reminderEnabled: parsed.data.reminderEnabled,
        });
      }

      await awardUserXp({
        userId,
        sourceType: 'my_home_item',
        sourceRef: `appliance:${created.id}`,
        xpDelta: 20,
        description: `Added ${created.name} to My Home Passport`,
      });

      res.status(201).json({ appliance: created });
    } catch (err) {
      console.error('Create appliance error:', err);
      res.status(500).json({ error: 'Failed to save appliance.' });
    }
  });

  app.delete('/api/my-home/appliances/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    await db
      .delete(homeAppliances)
      .where(and(eq(homeAppliances.id, id), eq(homeAppliances.userId, req.authUser!.id)));
    res.json({ ok: true });
  });

  app.post('/api/my-home/repairs', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        applianceId: z.number().int().positive().nullable().optional(),
        title: z.string().trim().min(2).max(140),
        serviceDate: z.string().trim().min(4).max(20),
        costInr: z.number().int().min(0).max(500000).nullable().optional(),
        performedBy: z.string().trim().max(120).default(''),
        receiptUrl: z.string().trim().max(300).nullable().optional(),
        notes: z.string().trim().max(600).default(''),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Enter valid repair record details.' });

      if (parsed.data.applianceId) {
        const [owned] = await db
          .select({ id: homeAppliances.id })
          .from(homeAppliances)
          .where(
            and(
              eq(homeAppliances.id, parsed.data.applianceId),
              eq(homeAppliances.userId, req.authUser!.id)
            )
          )
          .limit(1);
        if (!owned) return res.status(403).json({ error: 'Appliance not owned by your account.' });
      }

      const [created] = await db
        .insert(homeRepairHistory)
        .values({
          userId: req.authUser!.id,
          applianceId: parsed.data.applianceId ?? null,
          title: parsed.data.title,
          serviceDate: parsed.data.serviceDate,
          costInr: parsed.data.costInr ?? null,
          performedBy: parsed.data.performedBy,
          receiptUrl: parsed.data.receiptUrl || null,
          notes: parsed.data.notes,
        })
        .returning();

      res.status(201).json({ repair: created });
    } catch (err) {
      console.error('Create home repair history error:', err);
      res.status(500).json({ error: 'Failed to save repair record.' });
    }
  });

  app.post('/api/my-home/warranties', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        applianceId: z.number().int().positive().nullable().optional(),
        itemName: z.string().trim().min(2).max(120),
        brand: z.string().trim().max(80).default(''),
        provider: z.string().trim().max(100).default(''),
        purchaseDate: z.string().trim().max(20).default(''),
        expiryDate: z.string().trim().min(4).max(20),
        documentUrl: z.string().trim().max(300).nullable().optional(),
        notes: z.string().trim().max(600).default(''),
        reminderEnabled: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Enter valid warranty details.' });

      const userId = req.authUser!.id;
      const [created] = await db
        .insert(warrantyRecords)
        .values({
          userId,
          applianceId: parsed.data.applianceId ?? null,
          itemName: parsed.data.itemName,
          brand: parsed.data.brand,
          provider: parsed.data.provider,
          purchaseDate: parsed.data.purchaseDate,
          expiryDate: parsed.data.expiryDate,
          documentUrl: parsed.data.documentUrl || null,
          notes: parsed.data.notes,
          reminderEnabled: parsed.data.reminderEnabled,
        })
        .returning();

      res.status(201).json({
        warranty: { ...created, expiryInfo: checkWarrantyStatus(created.expiryDate) },
      });
    } catch (err) {
      console.error('Create warranty error:', err);
      res.status(500).json({ error: 'Failed to save warranty record.' });
    }
  });

  app.delete('/api/my-home/warranties/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    await db
      .delete(warrantyRecords)
      .where(and(eq(warrantyRecords.id, id), eq(warrantyRecords.userId, req.authUser!.id)));
    res.json({ ok: true });
  });

  app.post('/api/my-home/warranties/:id/remind', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [w] = await db
        .select()
        .from(warrantyRecords)
        .where(and(eq(warrantyRecords.id, id), eq(warrantyRecords.userId, req.authUser!.id)))
        .limit(1);
      if (!w) return res.status(404).json({ error: 'Warranty record not found.' });

      const [notif] = await db
        .insert(notifications)
        .values({
          userId: req.authUser!.id,
          type: 'warranty_reminder',
          title: `Warranty Reminder: ${w.itemName}`,
          body: `Coverage expires on ${w.expiryDate}${w.provider ? ` (${w.provider})` : ''}.`,
          linkTab: 'myhome',
          referenceId: w.id,
        })
        .returning();
      pushToUsers([req.authUser!.id], { type: 'notification:new', payload: notif });

      const mail = await sendCustomTestEmail({
        to: req.authUser!.email,
        fullName: req.authUser!.fullName,
        subject: `FixGo Warranty Reminder: ${w.itemName}`,
        message: `Reminder: Your warranty for ${w.itemName} (${w.brand || 'Home Equipment'}) expires on ${w.expiryDate}. Keep your receipt handy inside FixGo My Home Vault.`,
      }).catch(() => null);

      res.json({ ok: true, emailPreviewUrl: mail?.previewUrl || null });
    } catch (err) {
      console.error('Warranty reminder error:', err);
      res.status(500).json({ error: 'Failed to send warranty reminder.' });
    }
  });

  app.post('/api/my-home/tasks', requireAuth, async (req: AuthRequest, res) => {
    try {
      const schema = z.object({
        applianceId: z.number().int().positive().nullable().optional(),
        title: z.string().trim().min(2).max(140),
        dueDate: z.string().trim().min(4).max(20),
        notes: z.string().trim().max(500).default(''),
        reminderEnabled: z.boolean().default(true),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Enter valid task title and due date.' });

      const [created] = await db
        .insert(maintenanceTasks)
        .values({
          userId: req.authUser!.id,
          applianceId: parsed.data.applianceId ?? null,
          title: parsed.data.title,
          dueDate: parsed.data.dueDate,
          notes: parsed.data.notes,
          reminderEnabled: parsed.data.reminderEnabled,
        })
        .returning();

      res.status(201).json({ task: created });
    } catch (err) {
      console.error('Create maintenance task error:', err);
      res.status(500).json({ error: 'Failed to add maintenance task.' });
    }
  });

  app.patch('/api/my-home/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const schema = z.object({
        status: z.enum(['pending', 'completed']).optional(),
        dueDate: z.string().trim().min(4).max(20).optional(),
        notes: z.string().trim().max(500).optional(),
        reminderEnabled: z.boolean().optional(),
      });
      const parsed = schema.safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ error: 'Invalid maintenance task update.' });

      const [existing] = await db
        .select()
        .from(maintenanceTasks)
        .where(and(eq(maintenanceTasks.id, id), eq(maintenanceTasks.userId, req.authUser!.id)))
        .limit(1);

      if (!existing) return res.status(404).json({ error: 'Maintenance task not found.' });

      const nextStatus = parsed.data.status ?? existing.status;
      const [updated] = await db
        .update(maintenanceTasks)
        .set({
          status: nextStatus,
          dueDate: parsed.data.dueDate ?? existing.dueDate,
          notes: parsed.data.notes !== undefined ? parsed.data.notes : existing.notes,
          reminderEnabled:
            parsed.data.reminderEnabled !== undefined
              ? parsed.data.reminderEnabled
              : existing.reminderEnabled,
          completedAt:
            parsed.data.status !== undefined
              ? parsed.data.status === 'completed'
                ? new Date()
                : null
              : existing.completedAt,
        })
        .where(and(eq(maintenanceTasks.id, id), eq(maintenanceTasks.userId, req.authUser!.id)))
        .returning();

      if (parsed.data.status === 'completed' && existing.status !== 'completed') {
        await awardUserXp({
          userId: req.authUser!.id,
          sourceType: 'maintenance_complete',
          sourceRef: `task:${updated.id}`,
          xpDelta: 25,
          description: `Completed maintenance: ${updated.title}`,
          touchStreak: true,
        });
      }

      res.json({ task: updated });
    } catch (err) {
      console.error('Update maintenance task error:', err);
      res.status(500).json({ error: 'Failed to update maintenance task.' });
    }
  });

  app.delete('/api/my-home/tasks/:id', requireAuth, async (req: AuthRequest, res) => {
    const id = Number(req.params.id);
    await db
      .delete(maintenanceTasks)
      .where(and(eq(maintenanceTasks.id, id), eq(maintenanceTasks.userId, req.authUser!.id)));
    res.json({ ok: true });
  });

  app.post('/api/my-home/tasks/:id/remind', requireAuth, async (req: AuthRequest, res) => {
    try {
      const id = Number(req.params.id);
      const [task] = await db
        .select()
        .from(maintenanceTasks)
        .where(and(eq(maintenanceTasks.id, id), eq(maintenanceTasks.userId, req.authUser!.id)))
        .limit(1);
      if (!task) return res.status(404).json({ error: 'Maintenance task not found.' });

      const [notif] = await db
        .insert(notifications)
        .values({
          userId: req.authUser!.id,
          type: 'maintenance_reminder',
          title: `Maintenance Due: ${task.title}`,
          body: `Scheduled for ${task.dueDate}. ${task.notes || ''}`.trim(),
          linkTab: 'myhome',
          referenceId: task.id,
        })
        .returning();
      pushToUsers([req.authUser!.id], { type: 'notification:new', payload: notif });

      const mail = await sendCustomTestEmail({
        to: req.authUser!.email,
        fullName: req.authUser!.fullName,
        subject: `FixGo Maintenance Reminder: ${task.title}`,
        message: `Reminder: "${task.title}" is scheduled for ${task.dueDate}. ${task.notes || ''}`,
      }).catch(() => null);

      res.json({ ok: true, emailPreviewUrl: mail?.previewUrl || null });
    } catch (err) {
      console.error('Task reminder error:', err);
      res.status(500).json({ error: 'Failed to send maintenance reminder.' });
    }
  });

  // ---------------- PUBLIC NON-SENSITIVE ACTIVITY FEED ----------------
  app.get('/api/activity-feed', requireAuth, async (req: AuthRequest, res) => {
    try {
      const limit = Math.min(20, Math.max(4, Number(req.query.limit) || 12));

      const [recentFixers, recentVerifiedFixers, recentListings, recentPosts] = await Promise.all([
        db
          .select({
            id: fixerProfiles.id,
            professionalName: fixerProfiles.professionalName,
            headline: fixerProfiles.headline,
            serviceAreas: fixerProfiles.serviceAreas,
            location: profiles.location,
            createdAt: fixerProfiles.createdAt,
          })
          .from(fixerProfiles)
          .innerJoin(profiles, eq(fixerProfiles.userId, profiles.id))
          .where(eq(profiles.status, 'active'))
          .orderBy(desc(fixerProfiles.createdAt))
          .limit(6),

        db
          .select({
            id: fixerProfiles.id,
            professionalName: fixerProfiles.professionalName,
            serviceAreas: fixerProfiles.serviceAreas,
            location: profiles.location,
            verifiedAt: fixerProfiles.verifiedAt,
          })
          .from(fixerProfiles)
          .innerJoin(profiles, eq(fixerProfiles.userId, profiles.id))
          .where(
            and(
              eq(profiles.status, 'active'),
              eq(fixerProfiles.verificationStatus, 'verified'),
              isNotNull(fixerProfiles.verifiedAt)
            )
          )
          .orderBy(desc(fixerProfiles.verifiedAt))
          .limit(6),

        db
          .select({
            id: serviceListings.id,
            title: serviceListings.title,
            priceInr: serviceListings.priceInr,
            pricingUnit: serviceListings.pricingUnit,
            location: serviceListings.location,
            createdAt: serviceListings.createdAt,
            professionalName: fixerProfiles.professionalName,
            categoryName: serviceCategories.name,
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
          .orderBy(desc(serviceListings.createdAt))
          .limit(6),

        db
          .select({
            id: communityPosts.id,
            title: communityPosts.title,
            postType: communityPosts.postType,
            createdAt: communityPosts.createdAt,
            authorName: profiles.fullName,
            categoryName: serviceCategories.name,
          })
          .from(communityPosts)
          .innerJoin(profiles, eq(communityPosts.authorId, profiles.id))
          .leftJoin(serviceCategories, eq(communityPosts.categoryId, serviceCategories.id))
          .where(and(eq(communityPosts.moderationStatus, 'visible'), eq(profiles.status, 'active')))
          .orderBy(desc(communityPosts.createdAt))
          .limit(6),
      ]);

      const rawEvents: PublicActivityEvent[] = [
        ...recentFixers.map((f) => ({
          id: `fixer_joined:${f.id}`,
          type: 'fixer_joined' as const,
          title: 'New fixer joined',
          subtitle: f.headline
            ? `${f.professionalName} — ${f.headline}`
            : `${f.professionalName} opened a service profile`,
          actorName: f.professionalName,
          location: (f.serviceAreas && f.serviceAreas[0]) || f.location || null,
          categoryName: null,
          targetTab: 'marketplace' as const,
          createdAt: f.createdAt.toISOString(),
        })),
        ...recentVerifiedFixers.map((f) => ({
          id: `fixer_verified:${f.id}`,
          type: 'fixer_verified' as const,
          title: 'Fixer verified',
          subtitle: `${f.professionalName} passed FixGo credential verification`,
          actorName: f.professionalName,
          location: (f.serviceAreas && f.serviceAreas[0]) || f.location || null,
          categoryName: null,
          targetTab: 'marketplace' as const,
          createdAt: (f.verifiedAt || new Date()).toISOString(),
        })),
        ...recentListings.map((l) => ({
          id: `listing_created:${l.id}`,
          type: 'listing_created' as const,
          title: 'New service listing created',
          subtitle: `${l.title} by ${l.professionalName} (₹${l.priceInr} / ${l.pricingUnit})`,
          actorName: l.professionalName,
          location: l.location || null,
          categoryName: l.categoryName,
          targetTab: 'marketplace' as const,
          createdAt: l.createdAt.toISOString(),
        })),
        ...recentPosts.map((p) => {
          const postKind =
            p.postType === 'before_after'
              ? 'Before & After story'
              : p.postType === 'showcase'
                ? 'I Fixed It! story'
                : p.postType === 'solution'
                  ? 'solution guide'
                  : 'community question';
          return {
            id: `community_post_shared:${p.id}`,
            type: 'community_post_shared' as const,
            title: 'New community post shared',
            subtitle: `${p.title} · ${postKind} by ${p.authorName}`,
            actorName: p.authorName,
            location: null,
            categoryName: p.categoryName || 'Community',
            targetTab: 'community' as const,
            createdAt: p.createdAt.toISOString(),
          };
        }),
      ];

      res.json({ events: buildPublicActivityFeed(rawEvents, limit) });
    } catch (err) {
      console.error('Activity feed error:', err);
      res.status(500).json({ error: 'Failed to load public activity feed.' });
    }
  });
}
