import test from 'node:test';
import assert from 'node:assert/strict';
import {
  ACADEMY_LESSONS,
  buildPublicActivityFeed,
  checkWarrantyStatus,
  computeUpdatedStreak,
  computeUserLevel,
  getDailyScheduleForDate,
  getIsoWeekKey,
  gradeAcademyQuiz,
} from './platform';

test('computeUserLevel transitions accurately across all 5 progression tiers', () => {
  assert.equal(computeUserLevel(0).level, 'Beginner');
  assert.equal(computeUserLevel(249).level, 'Beginner');
  assert.equal(computeUserLevel(250).level, 'Skilled');
  assert.equal(computeUserLevel(999).level, 'Skilled');
  assert.equal(computeUserLevel(1000).level, 'Expert');
  assert.equal(computeUserLevel(1250).progressPercent, 17);
  assert.equal(computeUserLevel(2500).level, 'Advanced Contributor');
  assert.equal(computeUserLevel(4999).level, 'Advanced Contributor');
  assert.equal(computeUserLevel(5000).level, 'Community Champion');
  assert.equal(computeUserLevel(6200).progressPercent, 100);
});

test('computeUpdatedStreak increments on consecutive days, preserves same-day, and resets after gap', () => {
  const first = computeUpdatedStreak({
    lastActivityDate: null,
    todayDate: '2026-11-19',
    currentStreak: 0,
    longestStreak: 0,
  });
  assert.equal(first.currentStreak, 1);
  assert.equal(first.streakIncremented, true);

  const sameDay = computeUpdatedStreak({
    lastActivityDate: '2026-11-19',
    todayDate: '2026-11-19',
    currentStreak: 3,
    longestStreak: 5,
  });
  assert.equal(sameDay.currentStreak, 3);
  assert.equal(sameDay.streakIncremented, false);

  const nextDay = computeUpdatedStreak({
    lastActivityDate: '2026-11-18',
    todayDate: '2026-11-19',
    currentStreak: 3,
    longestStreak: 3,
  });
  assert.equal(nextDay.currentStreak, 4);
  assert.equal(nextDay.longestStreak, 4);

  const afterGap = computeUpdatedStreak({
    lastActivityDate: '2026-11-15',
    todayDate: '2026-11-19',
    currentStreak: 4,
    longestStreak: 4,
  });
  assert.equal(afterGap.currentStreak, 1);
  assert.equal(afterGap.longestStreak, 4);
});

test('daily schedule is deterministic per date and computes ISO week key', () => {
  const s1 = getDailyScheduleForDate('2026-11-19');
  const s2 = getDailyScheduleForDate('2026-11-19');
  assert.equal(s1.challenge.key, s2.challenge.key);
  assert.equal(s1.quiz.key, s2.quiz.key);
  assert.match(getIsoWeekKey('2026-11-19'), /^\d{4}-W\d{2}$/);
});

test('academy quiz grading requires all answers correct to pass and earn XP', () => {
  const lesson = ACADEMY_LESSONS[0];
  const perfect = lesson.quiz.map((q) => q.correctIndex);
  const passRes = gradeAcademyQuiz(lesson.slug, perfect);
  assert.equal(passRes.passed, true);
  assert.equal(passRes.xpReward, lesson.xpReward);

  const wrong = lesson.quiz.map((q) => (q.correctIndex + 1) % q.options.length);
  const failRes = gradeAcademyQuiz(lesson.slug, wrong);
  assert.equal(failRes.passed, false);
  assert.equal(failRes.xpReward, 0);
});

test('warranty expiry helper flags expired, expiring_soon, and active states', () => {
  assert.equal(checkWarrantyStatus('2026-11-01', '2026-11-19').status, 'expired');
  assert.equal(checkWarrantyStatus('2026-12-10', '2026-11-19').status, 'expiring_soon');
  assert.equal(checkWarrantyStatus('2027-06-01', '2026-11-19').status, 'active');
});

test('buildPublicActivityFeed sorts newest first, deduplicates ids, and respects limit', () => {
  const feed = buildPublicActivityFeed(
    [
      {
        id: 'fixer_joined:1',
        type: 'fixer_joined',
        title: 'New fixer joined',
        subtitle: 'Rohan Repairs',
        actorName: 'Rohan Repairs',
        location: 'Bengaluru',
        categoryName: null,
        targetTab: 'marketplace',
        createdAt: '2026-11-28T08:00:00.000Z',
      },
      {
        id: 'community_post_shared:5',
        type: 'community_post_shared',
        title: 'New community post shared',
        subtitle: 'Fixed leaking trap',
        actorName: 'Aarav',
        location: null,
        categoryName: 'Plumbing & Pipes',
        targetTab: 'community',
        createdAt: '2026-11-28T10:30:00.000Z',
      },
      {
        id: 'community_post_shared:5',
        type: 'community_post_shared',
        title: 'Duplicate post',
        subtitle: 'Duplicate',
        actorName: 'Aarav',
        location: null,
        categoryName: null,
        targetTab: 'community',
        createdAt: '2026-11-28T10:30:00.000Z',
      },
      {
        id: 'listing_created:9',
        type: 'listing_created',
        title: 'New service listing created',
        subtitle: 'AC Servicing',
        actorName: 'Vikram Studio',
        location: 'Bengaluru',
        categoryName: 'AC & Cooling',
        targetTab: 'marketplace',
        createdAt: '2026-11-28T09:15:00.000Z',
      },
    ],
    2
  );

  assert.equal(feed.length, 2);
  assert.equal(feed[0].id, 'community_post_shared:5');
  assert.equal(feed[1].id, 'listing_created:9');
});
