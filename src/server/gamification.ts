import { and, count, eq } from 'drizzle-orm';
import { db } from '../db/index.ts';
import { academyProgress, homeAppliances, profiles, userBadges, xpLedger } from '../db/schema.ts';
import { computeUpdatedStreak, computeUserLevel, getTodayDateKey } from '../lib/platform.ts';

export async function grantBadgeIfNotExists(params: {
  userId: number;
  badgeCode: string;
  badgeTitle: string;
  badgeDescription: string;
}): Promise<boolean> {
  const inserted = await db
    .insert(userBadges)
    .values({
      userId: params.userId,
      badgeCode: params.badgeCode,
      badgeTitle: params.badgeTitle,
      badgeDescription: params.badgeDescription,
    })
    .onConflictDoNothing()
    .returning({ id: userBadges.id });
  return inserted.length > 0;
}

export async function awardUserXp(params: {
  userId: number;
  sourceType: string;
  sourceRef: string;
  xpDelta: number;
  description: string;
  touchStreak?: boolean;
}): Promise<{ awarded: boolean; xpAwarded: number; xpPoints: number; levelName: string; newlyEarnedBadges: string[] }> {
  const safeDelta = Math.max(0, Math.min(500, Math.round(params.xpDelta)));
  const [userRow] = await db
    .select()
    .from(profiles)
    .where(eq(profiles.id, params.userId))
    .limit(1);

  if (!userRow) {
    return { awarded: false, xpAwarded: 0, xpPoints: 0, levelName: 'Beginner', newlyEarnedBadges: [] };
  }

  if (safeDelta <= 0) {
    return {
      awarded: false,
      xpAwarded: 0,
      xpPoints: userRow.xpPoints,
      levelName: userRow.levelName,
      newlyEarnedBadges: [],
    };
  }

  const inserted = await db
    .insert(xpLedger)
    .values({
      userId: params.userId,
      sourceType: params.sourceType,
      sourceRef: params.sourceRef,
      xpDelta: safeDelta,
      description: params.description,
    })
    .onConflictDoNothing()
    .returning({ id: xpLedger.id });

  if (inserted.length === 0) {
    return {
      awarded: false,
      xpAwarded: 0,
      xpPoints: userRow.xpPoints,
      levelName: userRow.levelName,
      newlyEarnedBadges: [],
    };
  }

  const nextXp = (userRow.xpPoints || 0) + safeDelta;
  const levelInfo = computeUserLevel(nextXp);

  let streakPatch: {
    currentStreak?: number;
    longestStreak?: number;
    lastActivityDate?: string;
  } = {};

  if (params.touchStreak) {
    const streak = computeUpdatedStreak({
      lastActivityDate: userRow.lastActivityDate,
      todayDate: getTodayDateKey(),
      currentStreak: userRow.currentStreak || 0,
      longestStreak: userRow.longestStreak || 0,
    });
    streakPatch = {
      currentStreak: streak.currentStreak,
      longestStreak: streak.longestStreak,
      lastActivityDate: streak.lastActivityDate,
    };
  }

  await db
    .update(profiles)
    .set({
      xpPoints: nextXp,
      levelName: levelInfo.level,
      ...streakPatch,
      updatedAt: new Date(),
    })
    .where(eq(profiles.id, params.userId));

  const newlyEarnedBadges: string[] = [];

  if (nextXp >= 25) {
    if (
      await grantBadgeIfNotExists({
        userId: params.userId,
        badgeCode: 'first_fix_xp',
        badgeTitle: 'First Spark',
        badgeDescription: 'Earned your first FixPoints on FixGo.',
      })
    ) {
      newlyEarnedBadges.push('First Spark');
    }
  }

  if (nextXp >= 250) {
    if (
      await grantBadgeIfNotExists({
        userId: params.userId,
        badgeCode: 'skilled_tier',
        badgeTitle: 'Skilled Problem-Solver',
        badgeDescription: 'Reached 250 FixPoints and unlocked Skilled rank.',
      })
    ) {
      newlyEarnedBadges.push('Skilled Problem-Solver');
    }
  }

  if (nextXp >= 1000) {
    if (
      await grantBadgeIfNotExists({
        userId: params.userId,
        badgeCode: 'expert_tier',
        badgeTitle: 'FixGo Expert',
        badgeDescription: 'Reached 1,000 FixPoints and achieved Expert rank.',
      })
    ) {
      newlyEarnedBadges.push('FixGo Expert');
    }
  }

  const effectiveStreak = streakPatch.currentStreak ?? userRow.currentStreak ?? 0;
  if (effectiveStreak >= 3) {
    if (
      await grantBadgeIfNotExists({
        userId: params.userId,
        badgeCode: 'streak_3',
        badgeTitle: '3-Day Habit',
        badgeDescription: 'Completed FixGo Daily activities 3 days in a row.',
      })
    ) {
      newlyEarnedBadges.push('3-Day Habit');
    }
  }

  if (params.sourceType === 'community_post') {
    if (
      await grantBadgeIfNotExists({
        userId: params.userId,
        badgeCode: 'community_voice',
        badgeTitle: 'Community Contributor',
        badgeDescription: 'Shared helpful advice or a real repair story with neighbours.',
      })
    ) {
      newlyEarnedBadges.push('Community Contributor');
    }
  }

  if (params.sourceType === 'academy_pass') {
    const [{ total }] = await db
      .select({ total: count() })
      .from(academyProgress)
      .where(and(eq(academyProgress.userId, params.userId), eq(academyProgress.passed, true)));
    if (Number(total) >= 1) {
      if (
        await grantBadgeIfNotExists({
          userId: params.userId,
          badgeCode: 'academy_starter',
          badgeTitle: 'Safety-First Learner',
          badgeDescription: 'Passed a Jugaad Academy maintenance & safety quiz.',
        })
      ) {
        newlyEarnedBadges.push('Safety-First Learner');
      }
    }
  }

  if (params.sourceType === 'my_home_item') {
    const [{ total }] = await db
      .select({ total: count() })
      .from(homeAppliances)
      .where(eq(homeAppliances.userId, params.userId));
    if (Number(total) >= 1) {
      if (
        await grantBadgeIfNotExists({
          userId: params.userId,
          badgeCode: 'home_custodian',
          badgeTitle: 'Home Passport Builder',
          badgeDescription: 'Registered household equipment in My Home Passport.',
        })
      ) {
        newlyEarnedBadges.push('Home Passport Builder');
      }
    }
  }

  return {
    awarded: true,
    xpAwarded: safeDelta,
    xpPoints: nextXp,
    levelName: levelInfo.level,
    newlyEarnedBadges,
  };
}
