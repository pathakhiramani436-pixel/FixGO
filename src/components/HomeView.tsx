import React, { useEffect, useState } from 'react';
import {
  Droplets,
  Zap,
  Wrench,
  Cpu,
  Hammer,
  Wind,
  Paintbrush,
  Settings,
  Bot,
  ArrowRight,
  Bell,
  CalendarClock,
  CreditCard,
  Flame,
  Trophy,
  ShieldCheck,
  MessageSquare,
  GraduationCap,
  Bookmark,
  CheckCircle2,
  Users,
  Activity,
  Briefcase,
  MessageSquarePlus,
  RefreshCw,
  UserPlus,
  Search,
} from 'lucide-react';
import type {
  AppNotification,
  AppTab,
  AuthUser,
  BookingItem,
  CommunityPost,
  DailyHubPayload,
  MyHomePassportPayload,
  PublicActivityEvent,
  ServiceCategory,
} from '../types/fixgo.ts';
import { apiFetch, ApiError } from '../lib/api.ts';
import { canPayBooking, formatInr } from '../lib/domain.ts';
import { computeUserLevel } from '../lib/platform.ts';

function formatActivityTime(isoDate: string): string {
  const ms = Date.parse(isoDate);
  if (Number.isNaN(ms)) return '';
  const diffMin = Math.floor((Date.now() - ms) / 60000);
  if (diffMin < 1) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  const diffDays = Math.floor(diffHr / 24);
  if (diffDays < 7) return `${diffDays}d ago`;
  return isoDate.slice(0, 10);
}

interface HomeViewProps {
  user: AuthUser;
  categories: ServiceCategory[];
  bookings: BookingItem[];
  notifications: AppNotification[];
  unreadMessages: number;
  onNavigateTab: (tab: AppTab) => void;
  onOpenCommunitySection?: (sub: 'feed' | 'daily' | 'academy' | 'champions') => void;
  onOpenMessages: () => void;
  onOpenNotifications: () => void;
  onHeroSearch?: (query: string, target: 'marketplace' | 'community') => void;
  onSelectCategory: (categoryId: number) => void;
  onOpenRequestModal: () => void;
  onMarkNotificationsRead: () => void;
  onRefreshUser: () => void;
}

const ICON_MAP: Record<string, React.ComponentType<{ className?: string }>> = {
  Droplets,
  Zap,
  Wrench,
  Cpu,
  Hammer,
  Wind,
  Paintbrush,
  Settings,
};

export function HomeView({
  user,
  categories,
  bookings,
  notifications,
  unreadMessages,
  onNavigateTab,
  onOpenCommunitySection,
  onOpenMessages,
  onOpenNotifications,
  onHeroSearch,
  onSelectCategory,
  onOpenRequestModal,
  onMarkNotificationsRead,
  onRefreshUser,
}: HomeViewProps) {
  const [heroQuery, setHeroQuery] = useState('');
  const [heroTarget, setHeroTarget] = useState<'marketplace' | 'community'>('marketplace');
  const [daily, setDaily] = useState<DailyHubPayload | null>(null);
  const [passport, setPassport] = useState<MyHomePassportPayload | null>(null);
  const [communityHighlights, setCommunityHighlights] = useState<CommunityPost[]>([]);
  const [activityEvents, setActivityEvents] = useState<PublicActivityEvent[]>([]);
  const [activityFilter, setActivityFilter] = useState<'all' | 'fixers' | 'listings' | 'community'>('all');
  const [activityLoading, setActivityLoading] = useState(true);
  const [dailyNotice, setDailyNotice] = useState<string | null>(null);
  const [claimingDaily, setClaimingDaily] = useState(false);

  const refreshActivityFeed = async () => {
    setActivityLoading(true);
    try {
      const res = await apiFetch<{ events: PublicActivityEvent[] }>('/api/activity-feed?limit=12');
      setActivityEvents(res.events || []);
    } catch {
      // Non-blocking on HomeView
    } finally {
      setActivityLoading(false);
    }
  };

  useEffect(() => {
    let active = true;
    setActivityLoading(true);
    Promise.all([
      apiFetch<DailyHubPayload>('/api/daily').catch(() => null),
      apiFetch<MyHomePassportPayload>('/api/my-home/passport').catch(() => null),
      apiFetch<{ posts: CommunityPost[] }>('/api/community?limit=3').catch(() => null),
      apiFetch<{ events: PublicActivityEvent[] }>('/api/activity-feed?limit=12').catch(() => null),
    ]).then(([d, p, c, a]) => {
      if (!active) return;
      if (d) setDaily(d);
      if (p) setPassport(p);
      if (c) setCommunityHighlights(c.posts || []);
      if (a) setActivityEvents(a.events || []);
      setActivityLoading(false);
    });
    return () => {
      active = false;
    };
  }, [user.xpPoints]);

  const filteredActivityEvents = activityEvents.filter((ev) => {
    if (activityFilter === 'fixers') return ev.type === 'fixer_joined' || ev.type === 'fixer_verified';
    if (activityFilter === 'listings') return ev.type === 'listing_created';
    if (activityFilter === 'community') return ev.type === 'community_post_shared';
    return true;
  });

  const activeBookings = bookings.filter(
    (b) => !['Completed', 'Rejected', 'Cancelled'].includes(b.status)
  );
  const unreadNotifs = notifications.filter((n) => !n.isRead);
  const levelStats = computeUserLevel(daily?.gamification.xpPoints ?? user.xpPoints ?? 0);
  const streakDays = daily?.gamification.currentStreak ?? user.currentStreak ?? 0;

  const challengeDone =
    daily &&
    daily.completedTodayKeys.includes(`daily_jugaad:${daily.schedule.challenge.key}`);

  const handleCompleteTodayChallenge = async () => {
    if (!daily || challengeDone || claimingDaily) return;
    setClaimingDaily(true);
    setDailyNotice(null);
    try {
      await apiFetch('/api/daily/complete', {
        method: 'POST',
        body: JSON.stringify({
          activityType: 'daily_jugaad',
          activityKey: daily.schedule.challenge.key,
        }),
      });
      setDailyNotice(`+${daily.schedule.challenge.xpReward} FixPoints earned!`);
      const updated = await apiFetch<DailyHubPayload>('/api/daily');
      setDaily(updated);
      onRefreshUser();
    } catch (err) {
      setDailyNotice(err instanceof ApiError ? err.message : 'Already completed today.');
    } finally {
      setClaimingDaily(false);
    }
  };

  const upcomingWarranties = (passport?.warranties || []).filter(
    (w) => w.expiryInfo.status === 'expiring_soon' || w.expiryInfo.status === 'expired'
  );
  const pendingTasks = (passport?.tasks || []).filter((t) => t.status !== 'completed');

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-8">
      {/* Hero + Gamification Progress */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-stretch bg-white border border-slate-200 rounded-2xl overflow-hidden">
        <div className="lg:col-span-7 p-6 sm:p-8 flex flex-col justify-between space-y-6">
          <div>
            <p className="text-xs font-medium text-emerald-700 tracking-wide">
              Every Problem Has a Fix · {user.location || 'Local & Remote Services'}
            </p>
            <h1 className="mt-2 font-display text-3xl sm:text-4xl font-bold text-slate-900 leading-tight text-balance">
              Hello {user.fullName.split(' ')[0]}, what needs fixing today?
            </h1>
            <p className="mt-2.5 text-sm sm:text-base text-slate-600 max-w-xl leading-relaxed">
              Find verified fixers, manage your private My Home Passport & Warranty Vault, join
              daily home-care challenges, or ask FixAI with your home history.
            </p>
          </div>

          {/* Unified Hero Search */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              if (onHeroSearch) {
                onHeroSearch(heroQuery.trim(), heroTarget);
              } else {
                onNavigateTab(heroTarget);
              }
            }}
            className="flex flex-col sm:flex-row gap-2 p-2 rounded-2xl bg-slate-50 border border-slate-200"
          >
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                aria-label="Search Marketplace or Community"
                value={heroQuery}
                onChange={(e) => setHeroQuery(e.target.value)}
                placeholder="Search AC service, leaky tap, verified electrician..."
                className="w-full min-h-[40px] pl-9 pr-3 py-1.5 rounded-xl border border-slate-200 bg-white text-sm"
              />
            </div>
            <div className="flex items-center gap-2 shrink-0">
              <select
                aria-label="Search destination"
                value={heroTarget}
                onChange={(e) => setHeroTarget(e.target.value as 'marketplace' | 'community')}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-200 bg-white text-xs font-semibold text-slate-700"
              >
                <option value="marketplace">Marketplace</option>
                <option value="community">Community</option>
              </select>
              <button
                type="submit"
                className="min-h-[40px] px-4 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl whitespace-nowrap"
              >
                Search
              </button>
            </div>
          </form>

          {/* XP, Level & Streak strip */}
          <div className="p-4 rounded-2xl bg-slate-50 border border-slate-200 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1.5 font-display font-bold text-slate-900">
                  <Trophy className="w-4 h-4 text-amber-500" />
                  <span>{levelStats.level} Level</span>
                </span>
                <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                  {levelStats.xp} FixPoints
                </span>
              </div>
              <div className="flex items-center gap-3">
                <span className="inline-flex items-center gap-1 font-mono font-semibold text-amber-700 tabular-nums">
                  <Flame className="w-4 h-4 text-amber-500" />
                  {streakDays}-day streak
                </span>
                {levelStats.nextThreshold && (
                  <span className="text-slate-500 font-mono tabular-nums">
                    Next level: {levelStats.nextThreshold} XP
                  </span>
                )}
              </div>
            </div>
            <div className="h-2 bg-slate-200 rounded-full overflow-hidden">
              <div
                className="h-full bg-emerald-600 transition-all"
                style={{ width: `${Math.max(4, levelStats.progressPercent)}%` }}
              />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => onNavigateTab('marketplace')}
              className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <span>Browse Fixers</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={onOpenRequestModal}
              className="min-h-[42px] px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-sm font-semibold rounded-xl transition-colors whitespace-nowrap"
            >
              Request Repair
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('fixai')}
              className="min-h-[42px] px-4 py-2 text-sky-700 hover:bg-sky-50 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <Bot className="w-4 h-4" />
              <span>Ask FixAI</span>
            </button>
            <button
              type="button"
              onClick={() => onNavigateTab('myhome')}
              className="min-h-[42px] px-4 py-2 border border-slate-200 bg-slate-50 hover:bg-slate-100 text-slate-700 text-sm font-semibold rounded-xl transition-colors inline-flex items-center gap-2 whitespace-nowrap"
            >
              <ShieldCheck className="w-4 h-4 text-emerald-600" />
              <span>My Home Vault</span>
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 relative min-h-[220px] lg:min-h-full bg-slate-100">
          <img
            src="/src/assets/images/fixgo_hero_workshop_1795014840357.jpg"
            alt="Precision repair tools and multimeter on an oak workbench"
            referrerPolicy="no-referrer"
            className="w-full h-full object-cover"
          />
        </div>
      </section>

      {/* Quick Shortcuts */}
      <section className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-3">
        <button
          type="button"
          onClick={() =>
            onOpenCommunitySection ? onOpenCommunitySection('daily') : onNavigateTab('community')
          }
          className="text-left p-3.5 bg-white border border-slate-200 hover:border-emerald-500 rounded-2xl transition-colors"
        >
          <Flame className="w-5 h-5 text-amber-500" />
          <p className="mt-2 text-sm font-semibold text-slate-900">FixGo Daily</p>
          <p className="text-xs text-slate-500">Quiz, tips & XP</p>
        </button>

        <button
          type="button"
          onClick={() =>
            onOpenCommunitySection ? onOpenCommunitySection('academy') : onNavigateTab('community')
          }
          className="text-left p-3.5 bg-white border border-slate-200 hover:border-emerald-500 rounded-2xl transition-colors"
        >
          <GraduationCap className="w-5 h-5 text-sky-600" />
          <p className="mt-2 text-sm font-semibold text-slate-900">Jugaad Academy</p>
          <p className="text-xs text-slate-500">Safety lessons</p>
        </button>

        <button
          type="button"
          onClick={() =>
            onOpenCommunitySection
              ? onOpenCommunitySection('champions')
              : onNavigateTab('community')
          }
          className="text-left p-3.5 bg-white border border-slate-200 hover:border-emerald-500 rounded-2xl transition-colors"
        >
          <Trophy className="w-5 h-5 text-emerald-600" />
          <p className="mt-2 text-sm font-semibold text-slate-900">Champions</p>
          <p className="text-xs text-slate-500">Weekly helpers</p>
        </button>

        <button
          type="button"
          onClick={onOpenMessages}
          className="text-left p-3.5 bg-white border border-slate-200 hover:border-sky-500 rounded-2xl transition-colors"
        >
          <MessageSquare className="w-5 h-5 text-sky-600" />
          <p className="mt-2 text-sm font-semibold text-slate-900">
            Messages {unreadMessages > 0 ? `(${unreadMessages})` : ''}
          </p>
          <p className="text-xs text-slate-500">Direct fixer chat</p>
        </button>

        <button
          type="button"
          onClick={onOpenNotifications}
          className="text-left p-3.5 bg-white border border-slate-200 hover:border-sky-500 rounded-2xl transition-colors"
        >
          <Bell className="w-5 h-5 text-emerald-600" />
          <p className="mt-2 text-sm font-semibold text-slate-900">
            Alerts {unreadNotifs.length > 0 ? `(${unreadNotifs.length})` : ''}
          </p>
          <p className="text-xs text-slate-500">Live updates</p>
        </button>

        <button
          type="button"
          onClick={() => onNavigateTab('profile')}
          className="text-left p-3.5 bg-white border border-slate-200 hover:border-slate-400 rounded-2xl transition-colors"
        >
          <CreditCard className="w-5 h-5 text-slate-700" />
          <p className="mt-2 text-sm font-semibold text-slate-900">Billing & Email</p>
          <p className="text-xs text-slate-500">{user.isPlusActive ? 'Plus Active' : 'Settings'}</p>
        </button>
      </section>

      {/* Today's Jugaad Challenge + Home Vault Preview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        <div className="lg:col-span-7 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 flex flex-col justify-between space-y-4">
          <div className="space-y-2">
            <div className="flex items-center justify-between gap-2">
              <p className="text-xs font-semibold text-amber-700 uppercase tracking-wide">
                Today&apos;s Daily Jugaad Challenge · {daily?.schedule.activityDate || ''}
              </p>
              {daily && (
                <span className="font-mono text-xs font-bold text-emerald-700 tabular-nums">
                  +{daily.schedule.challenge.xpReward} XP
                </span>
              )}
            </div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {daily?.schedule.challenge.title || 'Loading today’s challenge...'}
            </h2>
            {daily && (
              <>
                <p className="text-sm text-slate-600 leading-relaxed">
                  {daily.schedule.challenge.description}
                </p>
                <p className="text-xs text-amber-900 bg-amber-50 border border-amber-200 p-2.5 rounded-xl">
                  Safety: {daily.schedule.challenge.safetyNote}
                </p>
                <div className="p-2.5 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-950">
                  <span className="font-semibold">Today&apos;s Tip ({daily.schedule.tip.title}): </span>
                  <span>{daily.schedule.tip.tip}</span>
                </div>
              </>
            )}
            {dailyNotice && <p className="text-xs font-semibold text-emerald-700">{dailyNotice}</p>}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {daily && (
              <button
                type="button"
                disabled={Boolean(challengeDone) || claimingDaily}
                onClick={handleCompleteTodayChallenge}
                className={`min-h-[40px] px-4 py-2 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 ${
                  challengeDone
                    ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                    : 'bg-emerald-600 hover:bg-emerald-700 text-white'
                }`}
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>{challengeDone ? 'Completed Today' : 'Complete & Claim XP'}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() =>
                onOpenCommunitySection
                  ? onOpenCommunitySection('daily')
                  : onNavigateTab('community')
              }
              className="min-h-[40px] px-4 py-2 border border-slate-300 text-slate-700 hover:bg-slate-50 text-xs font-semibold rounded-xl"
            >
              Open Quiz, Tip & Weekly Missions
            </button>
          </div>
        </div>

        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
              <Bookmark className="w-5 h-5 text-emerald-600" />
              <span>My Home & Saved Guides</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigateTab('myhome')}
              className="text-xs font-semibold text-sky-700 hover:underline"
            >
              Open Vault
            </button>
          </div>

          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="font-mono text-lg font-bold text-slate-900 tabular-nums">
                {passport?.appliances.length ?? 0}
              </p>
              <p className="text-[11px] text-slate-500">Appliances</p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="font-mono text-lg font-bold text-amber-700 tabular-nums">
                {upcomingWarranties.length}
              </p>
              <p className="text-[11px] text-slate-500">Expiries</p>
            </div>
            <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
              <p className="font-mono text-lg font-bold text-sky-700 tabular-nums">
                {pendingTasks.length}
              </p>
              <p className="text-[11px] text-slate-500">Care Tasks</p>
            </div>
          </div>

          {pendingTasks.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Upcoming Maintenance
              </p>
              <ul className="space-y-1 text-xs">
                {pendingTasks.slice(0, 3).map((t) => (
                  <li key={t.id} className="p-2 rounded-lg bg-sky-50/70 border border-sky-200 flex items-center justify-between gap-2">
                    <span className="font-medium text-slate-900 truncate">{t.title}</span>
                    <span className="font-mono text-[11px] text-sky-800 shrink-0 tabular-nums">{t.dueDate}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {upcomingWarranties.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-amber-700">
                Expiring Warranties
              </p>
              <ul className="space-y-1 text-xs">
                {upcomingWarranties.slice(0, 3).map((w) => (
                  <li key={w.id} className="p-2 rounded-lg bg-amber-50 border border-amber-200 flex items-center justify-between gap-2">
                    <span className="font-medium text-amber-950 truncate">{w.itemName}</span>
                    <span className="font-mono text-[11px] text-amber-900 shrink-0 tabular-nums">
                      {w.expiryInfo.status === 'expired' ? 'Expired' : `${w.expiryInfo.daysRemaining}d left`}
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          )}

          {(passport?.savedSolutions.length || 0) === 0 ? (
            <p className="text-xs text-slate-500">
              Save useful Community solutions or FixAI repair guides for quick reference anytime.
            </p>
          ) : (
            <div className="space-y-1.5">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                Recently Saved Guides
              </p>
              <ul className="space-y-1.5 text-xs">
                {passport!.savedSolutions.slice(0, 3).map((s) => (
                  <li key={s.id} className="p-2 rounded-lg bg-slate-50 border border-slate-200 truncate">
                    <span className="font-semibold text-slate-900">{s.title}</span>
                    <span className="text-slate-500"> · {s.categoryName}</span>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      </section>

      {/* Repair Categories */}
      <section>
        <div className="flex items-end justify-between gap-4 mb-4">
          <div>
            <h2 className="font-display text-xl sm:text-2xl font-bold text-slate-900">
              Browse Repair Categories
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Select a trade to explore registered fixers and published service listings.
            </p>
          </div>
          <button
            type="button"
            onClick={() => onNavigateTab('marketplace')}
            className="text-sm font-semibold text-emerald-700 hover:underline whitespace-nowrap shrink-0"
          >
            View Marketplace
          </button>
        </div>

        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 sm:gap-4">
          {categories.length === 0
            ? Array.from({ length: 8 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-32 bg-white border border-slate-200 rounded-2xl animate-pulse p-4"
                />
              ))
            : categories.map((cat) => {
                const Icon = ICON_MAP[cat.iconName] || Wrench;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => onSelectCategory(cat.id)}
                    className="text-left p-4 bg-white border border-slate-200 hover:border-emerald-500 rounded-2xl transition-colors group"
                  >
                    <div className="w-10 h-10 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center group-hover:bg-emerald-600 group-hover:text-white transition-colors">
                      <Icon className="w-5 h-5" />
                    </div>
                    <h3 className="mt-3 font-display text-sm sm:text-base font-semibold text-slate-900">
                      {cat.name}
                    </h3>
                    <p className="mt-1 text-xs text-slate-600 line-clamp-2">{cat.description}</p>
                  </button>
                );
              })}
        </div>
      </section>

      {/* Community Highlights + Bookings + Notifications */}
      <section className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Users className="w-5 h-5 text-emerald-600" />
              <h2 className="font-display text-lg font-bold text-slate-900">Community Highlights</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('community')}
              className="text-xs font-semibold text-sky-700 hover:underline"
            >
              Explore
            </button>
          </div>
          {communityHighlights.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-500">
              No community discussions yet. Share an &quot;I Fixed It!&quot; story or ask the
              community!
            </p>
          ) : (
            <ul className="divide-y divide-slate-100">
              {communityHighlights.map((p) => (
                <li key={p.id} className="py-3">
                  <p className="text-sm font-semibold text-slate-900 truncate">{p.title}</p>
                  <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                    {p.authorName} · {p.likesCount} helpful · {p.commentsCount} replies
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <CalendarClock className="w-5 h-5 text-emerald-600" />
              <h2 className="font-display text-lg font-bold text-slate-900">Active Bookings</h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigateTab('marketplace')}
              className="text-xs font-semibold text-sky-700 hover:underline"
            >
              Manage all
            </button>
          </div>

          {activeBookings.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600">You have no active bookings right now.</p>
              <button
                type="button"
                onClick={onOpenRequestModal}
                className="mt-3 min-h-[40px] px-4 py-2 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl"
              >
                Request a Repair
              </button>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {activeBookings.slice(0, 4).map((b) => {
                const payable =
                  b.customerId === user.id &&
                  canPayBooking({
                    status: b.status,
                    quotedPriceInr: b.quotedPriceInr,
                    alreadyPaid: b.paymentStatus === 'paid',
                  }).allowed;
                return (
                  <li key={b.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-semibold text-slate-900 truncate">{b.problemTitle}</p>
                      <p className="text-xs text-slate-500 mt-0.5">
                        {b.fixerName || b.customerName} · {b.status}
                      </p>
                    </div>
                    <div className="flex items-center gap-2 shrink-0">
                      {b.quotedPriceInr ? (
                        <span className="text-sm font-mono font-semibold text-slate-900 tabular-nums">
                          {formatInr(b.quotedPriceInr)}
                        </span>
                      ) : null}
                      {payable && (
                        <button
                          type="button"
                          onClick={() => onNavigateTab('marketplace')}
                          className="min-h-[32px] px-2.5 py-1 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg"
                        >
                          Pay
                        </button>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
          <div className="flex items-center justify-between gap-4 pb-3 border-b border-slate-100">
            <div className="flex items-center gap-2">
              <Bell className="w-5 h-5 text-sky-600" />
              <h2 className="font-display text-lg font-bold text-slate-900">
                Alerts {unreadNotifs.length > 0 ? `(${unreadNotifs.length})` : ''}
              </h2>
            </div>
            <div className="flex items-center gap-2">
              {unreadNotifs.length > 0 && (
                <button
                  type="button"
                  onClick={onMarkNotificationsRead}
                  className="text-xs font-semibold text-sky-700 hover:underline"
                >
                  Mark read
                </button>
              )}
              <button
                type="button"
                onClick={onOpenNotifications}
                className="text-xs font-semibold text-slate-600 hover:underline"
              >
                All
              </button>
            </div>
          </div>

          {notifications.length === 0 ? (
            <div className="py-8 text-center">
              <p className="text-sm text-slate-600">
                Booking updates, quotations, and reminder alerts will appear here.
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {notifications.slice(0, 4).map((n) => (
                <li key={n.id} className="py-3">
                  <p className={`text-sm ${n.isRead ? 'text-slate-700' : 'font-semibold text-slate-900'}`}>
                    {n.title}
                  </p>
                  <p className="text-xs text-slate-500 mt-0.5">{n.body}</p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </section>

      {/* Public Platform Activity Feed */}
      <section
        aria-labelledby="activity-feed-heading"
        className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
      >
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pb-3 border-b border-slate-100">
          <div className="flex items-start gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <h2 id="activity-feed-heading" className="font-display text-lg font-bold text-slate-900">
                Activity Feed
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Recent public, non-sensitive updates across verified fixers, published services, and community discussions.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 shrink-0">
            {[
              { id: 'all', label: 'All' },
              { id: 'fixers', label: 'Fixers' },
              { id: 'listings', label: 'Listings' },
              { id: 'community', label: 'Community' },
            ].map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setActivityFilter(tab.id as typeof activityFilter)}
                className={`min-h-[32px] px-2.5 py-1 rounded-lg text-xs font-semibold transition-colors whitespace-nowrap ${
                  activityFilter === tab.id
                    ? 'bg-emerald-600 text-white'
                    : 'bg-slate-100 text-slate-700 hover:bg-slate-200'
                }`}
              >
                {tab.label}
              </button>
            ))}
            <button
              type="button"
              onClick={refreshActivityFeed}
              aria-label="Refresh activity feed"
              className="min-h-[32px] min-w-[32px] px-2 border border-slate-200 rounded-lg text-slate-600 hover:bg-slate-50 inline-flex items-center justify-center"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${activityLoading ? 'animate-spin' : ''}`} />
            </button>
          </div>
        </div>

        {activityLoading && activityEvents.length === 0 ? (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {[1, 2, 3, 4].map((n) => (
              <div key={n} className="h-20 rounded-xl bg-slate-50 border border-slate-200 animate-pulse" />
            ))}
          </div>
        ) : filteredActivityEvents.length === 0 ? (
          <div className="py-8 text-center">
            <p className="text-sm text-slate-600">
              No public activity recorded for this filter yet. Events appear automatically as fixers join, publish listings, or share community solutions.
            </p>
          </div>
        ) : (
          <ul className="grid grid-cols-1 md:grid-cols-2 gap-3">
            {filteredActivityEvents.map((ev) => {
              const IconComp =
                ev.type === 'fixer_verified'
                  ? ShieldCheck
                  : ev.type === 'fixer_joined'
                    ? UserPlus
                    : ev.type === 'listing_created'
                      ? Briefcase
                      : MessageSquarePlus;
              const iconTone =
                ev.type === 'fixer_verified' || ev.type === 'fixer_joined'
                  ? 'bg-emerald-50 text-emerald-700'
                  : ev.type === 'listing_created'
                    ? 'bg-sky-50 text-sky-700'
                    : 'bg-amber-50 text-amber-700';

              return (
                <li
                  key={ev.id}
                  className="p-3.5 rounded-xl border border-slate-200 bg-slate-50/50 hover:bg-white transition-colors flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${iconTone}`}>
                      <IconComp className="w-4 h-4" />
                    </div>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-semibold text-slate-900">{ev.title}</span>
                        <span className="text-[11px] font-mono text-slate-500 tabular-nums">
                          {formatActivityTime(ev.createdAt)}
                        </span>
                      </div>
                      <p className="text-xs text-slate-700 mt-0.5 line-clamp-2">{ev.subtitle}</p>
                      {(ev.categoryName || ev.location) && (
                        <p className="text-[11px] text-slate-500 mt-1">
                          {[ev.categoryName, ev.location].filter(Boolean).join(' · ')}
                        </p>
                      )}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onNavigateTab(ev.targetTab)}
                    className="min-h-[32px] px-2.5 py-1 border border-slate-200 bg-white hover:bg-slate-50 text-xs font-semibold text-sky-700 rounded-lg shrink-0 whitespace-nowrap"
                  >
                    View
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </section>
    </div>
  );
}

