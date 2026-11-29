import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  ThumbsUp,
  MessageSquare,
  Flag,
  Plus,
  Upload,
  Loader2,
  Award,
  Bookmark,
  CheckCircle2,
  Flame,
  GraduationCap,
  Trophy,
  MapPin,
  ShieldCheck,
  Sparkles,
  Ban,
} from 'lucide-react';
import { apiFetch, ApiError, uploadMediaFile } from '../lib/api.ts';
import type {
  AcademyLessonItem,
  AuthUser,
  ChampionsPayload,
  CommunityComment,
  CommunityPost,
  DailyHubPayload,
  ServiceCategory,
} from '../types/fixgo.ts';

interface CommunityViewProps {
  user: AuthUser;
  categories: ServiceCategory[];
  initialSection?: 'feed' | 'daily' | 'academy' | 'champions';
  initialQuery?: string;
  onRefreshUser?: () => void;
  onNavigateProfile?: () => void;
  onNavigateMarketplace?: () => void;
}

interface NeighbourhoodPayload {
  areaFilter: string;
  shareEnabled: boolean;
  nearbyFixers: {
    id: number;
    professionalName: string;
    headline: string;
    serviceAreas: string[];
    availabilityStatus: string;
    verificationStatus: string;
    ratingAvg: string;
    reviewCount: number;
    completedJobsCount: number;
  }[];
  optInNeighbours: {
    id: number;
    fullName: string;
    location: string | null;
    levelName: string;
    xpPoints: number;
  }[];
}

export function CommunityView({
  user,
  categories,
  initialSection = 'feed',
  initialQuery = '',
  onRefreshUser,
  onNavigateProfile,
  onNavigateMarketplace,
}: CommunityViewProps) {
  const [section, setSection] = useState<'feed' | 'daily' | 'academy' | 'champions'>(
    initialSection
  );

  useEffect(() => {
    setSection(initialSection);
  }, [initialSection]);

  // ---------------- FEED STATE ----------------
  const [posts, setPosts] = useState<CommunityPost[]>([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState(initialQuery);
  const [categoryId, setCategoryId] = useState<number | ''>('');
  const [postType, setPostType] = useState<
    'all' | 'question' | 'solution' | 'showcase' | 'before_after' | 'video'
  >('all');
  const [followedCategoryIds, setFollowedCategoryIds] = useState<number[]>([]);
  const [followedOnly, setFollowedOnly] = useState(false);
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);

  useEffect(() => {
    if (initialQuery) {
      setQ(initialQuery);
      setPage(1);
    }
  }, [initialQuery]);

  const [showComposer, setShowComposer] = useState(false);
  const [newType, setNewType] = useState<
    'question' | 'solution' | 'showcase' | 'before_after' | 'video'
  >('question');
  const [newCategoryId, setNewCategoryId] = useState<number | ''>(categories[0]?.id || '');
  const [newTitle, setNewTitle] = useState('');
  const [newBody, setNewBody] = useState('');
  const [newMedia, setNewMedia] = useState<string[]>([]);
  const [beforeMediaUrl, setBeforeMediaUrl] = useState<string | null>(null);
  const [afterMediaUrl, setAfterMediaUrl] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  const [openCommentsPostId, setOpenCommentsPostId] = useState<number | null>(null);
  const [commentsByPost, setCommentsByPost] = useState<Record<number, CommunityComment[]>>({});
  const [commentInput, setCommentInput] = useState('');
  const [replyingToCommentId, setReplyingToCommentId] = useState<number | null>(null);
  const [reportNotice, setReportNotice] = useState<string | null>(null);

  // ---------------- DAILY / GAMIFICATION STATE ----------------
  const [daily, setDaily] = useState<DailyHubPayload | null>(null);
  const [quizChoice, setQuizChoice] = useState<number>(0);
  const [dailyFeedback, setDailyFeedback] = useState<string | null>(null);
  const [dailyError, setDailyError] = useState<string | null>(null);

  // ---------------- ACADEMY STATE ----------------
  const [lessons, setLessons] = useState<AcademyLessonItem[]>([]);
  const [openLessonSlug, setOpenLessonSlug] = useState<string | null>(null);
  const [lessonAnswers, setLessonAnswers] = useState<Record<string, number[]>>({});
  const [lessonResults, setLessonResults] = useState<
    Record<string, { score: number; total: number; passed: boolean; message: string }>
  >({});

  // ---------------- CHAMPIONS & NEIGHBOURHOOD ----------------
  const [champions, setChampions] = useState<ChampionsPayload | null>(null);
  const [neighbourhood, setNeighbourhood] = useState<NeighbourhoodPayload | null>(null);
  const [areaSearch, setAreaSearch] = useState(user.location || '');

  const loadPosts = useCallback(async () => {
    setLoading(true);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (categoryId) params.set('categoryId', String(categoryId));
      if (postType !== 'all') params.set('postType', postType);
      if (followedOnly) params.set('followedOnly', 'true');
      params.set('page', String(page));
      const [res, folRes] = await Promise.all([
        apiFetch<{
          posts: CommunityPost[];
          pagination?: { totalPages: number };
        }>(`/api/community?${params.toString()}`),
        apiFetch<{ categoryIds: number[] }>('/api/community/topics/followed').catch(() => ({
          categoryIds: [],
        })),
      ]);
      setPosts(res.posts);
      setTotalPages(res.pagination?.totalPages || 1);
      setFollowedCategoryIds(folRes.categoryIds || []);
    } catch (err) {
      console.error('Load community posts error:', err);
    } finally {
      setLoading(false);
    }
  }, [q, categoryId, postType, followedOnly, page]);

  const loadDaily = useCallback(async () => {
    try {
      const data = await apiFetch<DailyHubPayload>('/api/daily');
      setDaily(data);
    } catch {
      // Ignore transient
    }
  }, []);

  const loadAcademy = useCallback(async () => {
    try {
      const data = await apiFetch<{ lessons: AcademyLessonItem[] }>('/api/academy');
      setLessons(data.lessons);
    } catch {
      // Ignore transient
    }
  }, []);

  const loadChampionsAndNeighbourhood = useCallback(async () => {
    try {
      const params = new URLSearchParams();
      if (areaSearch.trim()) params.set('area', areaSearch.trim());
      const [champ, neigh] = await Promise.all([
        apiFetch<ChampionsPayload>('/api/champions'),
        apiFetch<NeighbourhoodPayload>(`/api/neighbourhood?${params.toString()}`),
      ]);
      setChampions(champ);
      setNeighbourhood(neigh);
    } catch {
      // Ignore transient
    }
  }, [areaSearch]);

  useEffect(() => {
    if (section === 'feed') loadPosts();
    if (section === 'daily') loadDaily();
    if (section === 'academy') loadAcademy();
    if (section === 'champions') loadChampionsAndNeighbourhood();
  }, [section, loadPosts, loadDaily, loadAcademy, loadChampionsAndNeighbourhood]);

  const handlePublish = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    try {
      await apiFetch('/api/community', {
        method: 'POST',
        body: JSON.stringify({
          postType: newType,
          categoryId: newCategoryId || null,
          title: newTitle,
          body: newBody,
          mediaUrls: newMedia,
          beforeMediaUrl: newType === 'before_after' ? beforeMediaUrl : null,
          afterMediaUrl: newType === 'before_after' ? afterMediaUrl : null,
        }),
      });
      setNewTitle('');
      setNewBody('');
      setNewMedia([]);
      setBeforeMediaUrl(null);
      setAfterMediaUrl(null);
      setShowComposer(false);
      setPage(1);
      loadPosts();
      onRefreshUser?.();
    } catch (err) {
      setFormError(err instanceof ApiError ? err.message : 'Unable to publish post.');
    }
  };

  const handleToggleFollowTopic = async (catId: number) => {
    const res = await apiFetch<{ following: boolean }>(
      `/api/community/topics/${catId}/follow`,
      { method: 'POST' }
    );
    setFollowedCategoryIds((prev) =>
      res.following ? Array.from(new Set([...prev, catId])) : prev.filter((id) => id !== catId)
    );
    if (followedOnly) loadPosts();
  };

  const handleToggleLike = async (postId: number) => {
    const res = await apiFetch<{ liked: boolean; likesCount: number }>(
      `/api/community/${postId}/like`,
      { method: 'POST' }
    );
    setPosts((prev) =>
      prev.map((p) =>
        p.id === postId ? { ...p, likedByMe: res.liked, likesCount: res.likesCount } : p
      )
    );
  };

  const handleSaveSolution = async (post: CommunityPost) => {
    await apiFetch('/api/solutions/save', {
      method: 'POST',
      body: JSON.stringify({
        sourceType: 'community_post',
        sourceId: post.id,
        title: post.title,
        summary: post.body,
        categoryName: post.categoryName || 'General',
      }),
    });
    setPosts((prev) => prev.map((p) => (p.id === post.id ? { ...p, savedByMe: true } : p)));
    setReportNotice('Solution saved to My Home -> Saved Solutions.');
  };

  const handleToggleComments = async (postId: number) => {
    if (openCommentsPostId === postId) {
      setOpenCommentsPostId(null);
      return;
    }
    setOpenCommentsPostId(postId);
    const res = await apiFetch<{ comments: CommunityComment[] }>(
      `/api/community/${postId}/comments`
    );
    setCommentsByPost((prev) => ({ ...prev, [postId]: res.comments }));
  };

  const handlePostComment = async (e: React.FormEvent, postId: number) => {
    e.preventDefault();
    if (!commentInput.trim()) return;
    const res = await apiFetch<{ comment: CommunityComment }>(
      `/api/community/${postId}/comments`,
      {
        method: 'POST',
        body: JSON.stringify({
          body: commentInput.trim(),
          parentCommentId: replyingToCommentId,
        }),
      }
    );
    setCommentsByPost((prev) => ({
      ...prev,
      [postId]: [...(prev[postId] || []), res.comment],
    }));
    setPosts((prev) =>
      prev.map((p) => (p.id === postId ? { ...p, commentsCount: p.commentsCount + 1 } : p))
    );
    setCommentInput('');
    setReplyingToCommentId(null);
    onRefreshUser?.();
  };

  const handleAcceptComment = async (postId: number, commentId: number) => {
    const res = await apiFetch<{ comment: CommunityComment }>(
      `/api/community/comments/${commentId}/accept`,
      { method: 'POST' }
    );
    setCommentsByPost((prev) => ({
      ...prev,
      [postId]: (prev[postId] || []).map((c) => (c.id === commentId ? res.comment : c)),
    }));
    setReportNotice('Reply marked as accepted solution (+40 XP awarded to contributor).');
  };

  const handleReportPost = async (postId: number) => {
    await apiFetch('/api/reports', {
      method: 'POST',
      body: JSON.stringify({
        targetType: 'post',
        targetId: postId,
        reason: 'Community post flagged for moderation review',
      }),
    });
    setReportNotice('Post reported for moderator review.');
  };

  const handleBlockAuthor = async (authorId: number, authorName: string) => {
    await apiFetch(`/api/users/${authorId}/block`, { method: 'POST' });
    setReportNotice(`Blocked ${authorName}. Their posts and messages are now hidden.`);
    loadPosts();
  };

  const handleCompleteDaily = async (
    activityType: 'daily_jugaad' | 'daily_tip' | 'daily_quiz' | 'daily_task' | 'weekly_mission',
    activityKey: string,
    selectedOptionIndex?: number
  ) => {
    setDailyError(null);
    setDailyFeedback(null);
    try {
      const res = await apiFetch<{
        activity: { xpAwarded: number };
        reward: { xpPoints: number; levelName: string; currentStreak: number };
      }>('/api/daily/complete', {
        method: 'POST',
        body: JSON.stringify({
          activityType,
          activityKey,
          selectedOptionIndex,
        }),
      });
      setDailyFeedback(
        `+${res.activity.xpAwarded} FixPoints awarded! Total: ${res.reward.xpPoints} XP (${res.reward.levelName}).`
      );
      loadDaily();
      onRefreshUser?.();
    } catch (err) {
      setDailyError(err instanceof ApiError ? err.message : 'Unable to complete activity.');
    }
  };

  const handleSubmitAcademyQuiz = async (lesson: AcademyLessonItem) => {
    const answers = lessonAnswers[lesson.slug] || lesson.quiz.map(() => 0);
    const res = await apiFetch<{
      graded: { score: number; total: number; passed: boolean; xpReward: number };
    }>(`/api/academy/${lesson.slug}/submit`, {
      method: 'POST',
      body: JSON.stringify({ answers }),
    });
    setLessonResults((prev) => ({
      ...prev,
      [lesson.slug]: {
        score: res.graded.score,
        total: res.graded.total,
        passed: res.graded.passed,
        message: res.graded.passed
          ? `Passed ${res.graded.score}/${res.graded.total}! +${res.graded.xpReward} FixPoints earned.`
          : `Scored ${res.graded.score}/${res.graded.total}. Review the safe steps and try again!`,
      },
    }));
    loadAcademy();
    onRefreshUser?.();
  };

  return (
    <div className="max-w-6xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div className="min-w-0">
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            FixGo Community & Daily Hub
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Community solutions, Before &amp; After transformations, FixGo Daily XP, Jugaad Academy,
            and Weekly Champions.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto self-start shrink-0 max-w-full">
          {[
            { id: 'feed', label: 'Discussions' },
            { id: 'daily', label: 'FixGo Daily' },
            { id: 'academy', label: 'Jugaad Academy' },
            { id: 'champions', label: 'Champions & Local' },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSection(tab.id as typeof section)}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap shrink-0 transition-colors ${
                section === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* ---------------- SECTION 1: DISCUSSIONS ---------------- */}
      {section === 'feed' && (
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            {/* Follow Topics bar */}
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-xs font-semibold text-slate-500">Topics:</span>
              {categories.slice(0, 6).map((c) => {
                const isFollowed = followedCategoryIds.includes(c.id);
                return (
                  <button
                    key={c.id}
                    type="button"
                    onClick={() => handleToggleFollowTopic(c.id)}
                    className={`min-h-[32px] px-2.5 py-1 rounded-lg border text-xs font-medium transition-colors ${
                      isFollowed
                        ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
                        : 'bg-white border-slate-200 text-slate-600 hover:border-slate-300'
                    }`}
                  >
                    {isFollowed ? `Following ${c.name}` : `+ ${c.name}`}
                  </button>
                );
              })}
            </div>

            <button
              type="button"
              onClick={() => setShowComposer((v) => !v)}
              className="min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs sm:text-sm font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap shrink-0"
            >
              <Plus className="w-4 h-4" />
              <span>{showComposer ? 'Close Composer' : 'New Post'}</span>
            </button>
          </div>

          {reportNotice && (
            <div className="p-3 rounded-xl bg-sky-50 border border-sky-200 text-xs text-sky-900">
              {reportNotice}
            </div>
          )}

          {showComposer && (
            <form
              onSubmit={handlePublish}
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <h2 className="font-display text-lg font-bold text-slate-900">
                Create Community Post
              </h2>
              {formError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {formError}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <span className="block text-xs font-medium text-slate-700 mb-1">Post Type</span>
                  <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                    {[
                      { id: 'question', label: 'Ask' },
                      { id: 'solution', label: 'Solution' },
                      { id: 'showcase', label: 'I Fixed It!' },
                      { id: 'before_after', label: 'Before/After' },
                      { id: 'video', label: 'How-To Video' },
                    ].map((opt) => (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() =>
                          setNewType(
                            opt.id as
                              | 'question'
                              | 'solution'
                              | 'showcase'
                              | 'before_after'
                              | 'video'
                          )
                        }
                        className={`min-h-[38px] px-2 py-1.5 rounded-xl border text-xs font-semibold ${
                          newType === opt.id
                            ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                            : 'border-slate-200 text-slate-700'
                        }`}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <label htmlFor="comm-cat" className="block text-xs font-medium text-slate-700 mb-1">
                    Topic Category
                  </label>
                  <select
                    id="comm-cat"
                    value={newCategoryId}
                    onChange={(e) => setNewCategoryId(e.target.value ? Number(e.target.value) : '')}
                    className="w-full min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="">General</option>
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div>
                <label htmlFor="comm-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Title
                </label>
                <input
                  id="comm-title"
                  type="text"
                  required
                  value={newTitle}
                  onChange={(e) => setNewTitle(e.target.value)}
                  placeholder="e.g. Descaled kitchen faucet aerator and restored pressure"
                  className="w-full min-h-[42px] px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label htmlFor="comm-body" className="block text-xs font-medium text-slate-700 mb-1">
                  Details / Steps
                </label>
                <textarea
                  id="comm-body"
                  required
                  rows={3}
                  value={newBody}
                  onChange={(e) => setNewBody(e.target.value)}
                  placeholder="Share symptoms, parts replaced, or what worked..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              {newType === 'before_after' && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 p-3.5 rounded-xl bg-slate-50 border border-slate-200">
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-white text-xs font-medium text-slate-700 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{beforeMediaUrl ? 'Before Photo Attached' : 'Upload BEFORE Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setUploading(true);
                        try {
                          const up = await uploadMediaFile(file);
                          setBeforeMediaUrl(up.url);
                        } finally {
                          setUploading(false);
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                  <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 bg-white text-xs font-medium text-slate-700 cursor-pointer">
                    <Upload className="w-4 h-4" />
                    <span>{afterMediaUrl ? 'After Photo Attached' : 'Upload AFTER Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        setUploading(true);
                        try {
                          const up = await uploadMediaFile(file);
                          setAfterMediaUrl(up.url);
                        } finally {
                          setUploading(false);
                        }
                      }}
                      className="hidden"
                    />
                  </label>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-3">
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-700 cursor-pointer">
                  {uploading ? (
                    <Loader2 className="w-4 h-4 animate-spin" />
                  ) : (
                    <Upload className="w-4 h-4" />
                  )}
                  <span>{uploading ? 'Uploading...' : 'Add photo or video'}</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp,video/mp4,video/webm"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      setUploading(true);
                      try {
                        const up = await uploadMediaFile(file);
                        setNewMedia((prev) => [...prev, up.url]);
                      } finally {
                        setUploading(false);
                      }
                    }}
                    className="hidden"
                  />
                </label>

                <button
                  type="submit"
                  disabled={uploading}
                  className="min-h-[42px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
                >
                  Publish Post
                </button>
              </div>
            </form>
          )}

          {/* Search & Filter bar */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center justify-between">
              <div className="flex-1 flex flex-col sm:flex-row gap-3">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                  <input
                    type="search"
                    aria-label="Search community discussions"
                    value={q}
                    onChange={(e) => {
                      setQ(e.target.value);
                      setPage(1);
                    }}
                    placeholder="Search community discussions..."
                    className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <select
                  aria-label="Filter community category"
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value ? Number(e.target.value) : '');
                    setPage(1);
                  }}
                  className="min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">All Topics</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
                {[
                  { id: 'all', label: 'All' },
                  { id: 'question', label: 'Ask' },
                  { id: 'solution', label: 'Solutions' },
                  { id: 'showcase', label: 'I Fixed It!' },
                  { id: 'before_after', label: 'Before/After' },
                  { id: 'video', label: 'How-To Videos' },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => {
                      setPostType(t.id as typeof postType);
                      setPage(1);
                    }}
                    className={`px-3 py-1.5 text-xs font-semibold rounded-lg whitespace-nowrap ${
                      postType === t.id ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            {followedCategoryIds.length > 0 && (
              <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={followedOnly}
                  onChange={(e) => {
                    setFollowedOnly(e.target.checked);
                    setPage(1);
                  }}
                  className="rounded border-slate-300 text-emerald-600"
                />
                <span>Show only posts from my followed topics ({followedCategoryIds.length})</span>
              </label>
            )}
          </div>

          {loading ? (
            <div className="space-y-4">
              {[1, 2].map((n) => (
                <div key={n} className="h-40 bg-white border border-slate-200 rounded-2xl animate-pulse" />
              ))}
            </div>
          ) : posts.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <h3 className="font-display text-lg font-bold text-slate-900">
                No community posts yet
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Be the first to ask a repair question, share a guide, or post a Before &amp; After
                transformation.
              </p>
              <button
                type="button"
                onClick={() => setShowComposer(true)}
                className="mt-4 min-h-[40px] px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-xl"
              >
                Create First Post
              </button>
            </div>
          ) : (
            <div className="space-y-4">
              {posts.map((post) => (
                <article
                  key={post.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-3"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-slate-500 flex items-center gap-1.5">
                        {(post.postType === 'showcase' || post.postType === 'before_after') && (
                          <Award className="w-3.5 h-3.5 text-emerald-600" />
                        )}
                        <span className="font-semibold text-slate-700">{post.authorName}</span>
                        <span aria-hidden="true">·</span>
                        <span>{post.categoryName || 'General'}</span>
                        <span aria-hidden="true">·</span>
                        <span className="capitalize">
                          {post.postType === 'showcase'
                            ? 'I Fixed It!'
                            : post.postType === 'before_after'
                              ? 'Before & After'
                              : post.postType === 'video'
                                ? 'How-To Video'
                                : post.postType}
                        </span>
                      </p>
                      <h2 className="mt-1 font-display text-lg font-bold text-slate-900">
                        {post.title}
                      </h2>
                    </div>
                    <div className="flex items-center gap-1 shrink-0">
                      {post.authorId !== user.id && (
                        <button
                          type="button"
                          aria-label={`Block ${post.authorName}`}
                          title={`Block ${post.authorName}`}
                          onClick={() => handleBlockAuthor(post.authorId, post.authorName)}
                          className="p-2 text-slate-400 hover:text-amber-700 rounded-lg"
                        >
                          <Ban className="w-4 h-4" />
                        </button>
                      )}
                      <button
                        type="button"
                        aria-label={`Report post ${post.title}`}
                        onClick={() => handleReportPost(post.id)}
                        className="p-2 text-slate-400 hover:text-red-600 rounded-lg"
                      >
                        <Flag className="w-4 h-4" />
                      </button>
                    </div>
                  </div>

                  <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-line">
                    {post.body}
                  </p>

                  {(post.beforeMediaUrl || post.afterMediaUrl) && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {post.beforeMediaUrl && (
                        <div className="space-y-1">
                          <span className="text-xs font-semibold text-slate-600">Before</span>
                          <img
                            src={post.beforeMediaUrl}
                            alt={`Before: ${post.title}`}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-64 rounded-xl object-cover border border-slate-200"
                          />
                        </div>
                      )}
                      {post.afterMediaUrl && (
                        <div className="space-y-1">
                          <span className="text-xs font-semibold text-emerald-700">After</span>
                          <img
                            src={post.afterMediaUrl}
                            alt={`After: ${post.title}`}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-64 rounded-xl object-cover border border-emerald-200"
                          />
                        </div>
                      )}
                    </div>
                  )}

                  {post.mediaUrls.length > 0 && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                      {post.mediaUrls.map((url) =>
                        url.endsWith('.mp4') || url.endsWith('.webm') || url.endsWith('.mov') ? (
                          <video
                            key={url}
                            src={url}
                            controls
                            className="w-full max-h-64 rounded-xl bg-black"
                          />
                        ) : (
                          <img
                            key={url}
                            src={url}
                            alt={post.title}
                            referrerPolicy="no-referrer"
                            className="w-full max-h-64 rounded-xl object-cover border border-slate-200"
                          />
                        )
                      )}
                    </div>
                  )}

                  <div className="pt-2 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
                    <button
                      type="button"
                      onClick={() => handleToggleLike(post.id)}
                      className={`min-h-[36px] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold transition-colors ${
                        post.likedByMe
                          ? 'bg-emerald-50 text-emerald-700'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <ThumbsUp className="w-3.5 h-3.5" />
                      <span className="tabular-nums">{post.likesCount} Helpful</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleToggleComments(post.id)}
                      className="min-h-[36px] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold text-slate-600 hover:bg-slate-100"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span className="tabular-nums">{post.commentsCount} Comments</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => handleSaveSolution(post)}
                      className={`ml-auto min-h-[36px] px-3 py-1.5 rounded-lg inline-flex items-center gap-1.5 font-semibold ${
                        post.savedByMe
                          ? 'bg-sky-50 text-sky-800'
                          : 'text-slate-600 hover:bg-slate-100'
                      }`}
                    >
                      <Bookmark className="w-3.5 h-3.5" />
                      <span>{post.savedByMe ? 'Saved to My Home' : 'Save Solution'}</span>
                    </button>
                  </div>

                  {openCommentsPostId === post.id && (
                    <div className="pt-3 border-t border-slate-100 space-y-3">
                      {(() => {
                        const allComments = commentsByPost[post.id] || [];
                        const topLevel = allComments.filter((c) => !c.parentCommentId);
                        const childrenByParent = new Map<number, CommunityComment[]>();
                        allComments
                          .filter((c) => c.parentCommentId)
                          .forEach((child) => {
                            const list = childrenByParent.get(child.parentCommentId!) || [];
                            list.push(child);
                            childrenByParent.set(child.parentCommentId!, list);
                          });

                        return topLevel.map((c) => (
                          <div key={c.id} className="space-y-2">
                            <div
                              className={`p-3 rounded-xl border text-xs ${
                                c.isAcceptedSolution
                                  ? 'bg-emerald-50 border-emerald-200'
                                  : 'bg-slate-50 border-slate-200'
                              }`}
                            >
                              <div className="flex items-center justify-between gap-2">
                                <p className="font-semibold text-slate-900">
                                  {c.authorName}{' '}
                                  {c.isAcceptedSolution && (
                                    <span className="text-emerald-700 font-semibold">
                                      · Accepted Solution
                                    </span>
                                  )}
                                </p>
                                <div className="flex items-center gap-3">
                                  <button
                                    type="button"
                                    onClick={() => setReplyingToCommentId(c.id)}
                                    className="text-sky-700 font-semibold hover:underline"
                                  >
                                    Reply
                                  </button>
                                  {post.authorId === user.id && !c.isAcceptedSolution && (
                                    <button
                                      type="button"
                                      onClick={() => handleAcceptComment(post.id, c.id)}
                                      className="text-emerald-700 font-semibold hover:underline"
                                    >
                                      Accept Solution
                                    </button>
                                  )}
                                </div>
                              </div>
                              <p className="mt-0.5 text-slate-700 text-sm">{c.body}</p>
                            </div>
                            {(childrenByParent.get(c.id) || []).map((reply) => (
                              <div
                                key={reply.id}
                                className="ml-6 p-2.5 rounded-xl border border-slate-200 bg-white text-xs"
                              >
                                <p className="font-semibold text-slate-800">{reply.authorName}</p>
                                <p className="mt-0.5 text-slate-700">{reply.body}</p>
                              </div>
                            ))}
                          </div>
                        ));
                      })()}
                      <form onSubmit={(e) => handlePostComment(e, post.id)} className="space-y-2">
                        {replyingToCommentId && (
                          <div className="flex items-center justify-between text-xs text-sky-800 bg-sky-50 px-3 py-1.5 rounded-lg">
                            <span>Replying to comment #{replyingToCommentId}</span>
                            <button
                              type="button"
                              onClick={() => setReplyingToCommentId(null)}
                              className="font-semibold text-slate-600 hover:text-slate-900"
                            >
                              Cancel
                            </button>
                          </div>
                        )}
                        <div className="flex gap-2">
                          <input
                            type="text"
                            value={commentInput}
                            onChange={(e) => setCommentInput(e.target.value)}
                            placeholder={
                              replyingToCommentId ? 'Write a nested reply...' : 'Write a helpful reply...'
                            }
                            className="flex-1 min-h-[40px] px-3 py-2 rounded-xl border border-slate-300 text-xs"
                          />
                          <button
                            type="submit"
                            className="min-h-[40px] px-4 py-2 bg-slate-900 text-white text-xs font-semibold rounded-xl"
                          >
                            Reply
                          </button>
                        </div>
                      </form>
                    </div>
                  )}
                </article>
              ))}

              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="min-h-[38px] px-3.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    Previous
                  </button>
                  <span className="text-xs font-mono text-slate-600 tabular-nums">
                    Page {page} of {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={page >= totalPages}
                    onClick={() => setPage((p) => p + 1)}
                    className="min-h-[38px] px-3.5 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold disabled:opacity-50"
                  >
                    Next
                  </button>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      {/* ---------------- SECTION 2: FIXGO DAILY ---------------- */}
      {section === 'daily' && (
        <div className="space-y-6">
          {dailyError && (
            <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {dailyError}
            </div>
          )}
          {dailyFeedback && (
            <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-900">
              {dailyFeedback}
            </div>
          )}

          {!daily ? (
            <div className="h-48 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ) : (
            <>
              <div className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <Flame className="w-6 h-6 text-amber-500" />
                  <div>
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      {daily.gamification.level} · {daily.gamification.xpPoints} FixPoints
                    </h2>
                    <p className="text-xs text-slate-500">
                      Schedule Date: {daily.schedule.activityDate} · Week {daily.schedule.weekKey} ·{' '}
                      {daily.gamification.currentStreak}-day streak
                    </p>
                  </div>
                </div>
                <span className="text-xs font-mono text-slate-600 tabular-nums">
                  {daily.badges.length} Badges Earned
                </span>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {/* Daily Jugaad Challenge */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-amber-700 uppercase">Daily Jugaad Challenge</span>
                      <span className="font-mono text-emerald-700">
                        +{daily.schedule.challenge.xpReward} XP
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {daily.schedule.challenge.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {daily.schedule.challenge.description}
                    </p>
                    <p className="text-xs text-amber-900 bg-amber-50 p-2 rounded-lg">
                      Safety: {daily.schedule.challenge.safetyNote}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={daily.completedTodayKeys.includes(
                      `daily_jugaad:${daily.schedule.challenge.key}`
                    )}
                    onClick={() =>
                      handleCompleteDaily('daily_jugaad', daily.schedule.challenge.key)
                    }
                    className="min-h-[40px] px-4 py-2 bg-emerald-600 disabled:bg-emerald-50 disabled:text-emerald-800 text-white text-xs font-semibold rounded-xl"
                  >
                    {daily.completedTodayKeys.includes(
                      `daily_jugaad:${daily.schedule.challenge.key}`
                    )
                      ? 'Completed Today ✓'
                      : 'Complete Challenge'}
                  </button>
                </div>

                {/* Daily Home Tip */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3 flex flex-col justify-between">
                  <div className="space-y-2">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-sky-700 uppercase">Daily Home-Care Tip</span>
                      <span className="font-mono text-emerald-700">
                        +{daily.schedule.tip.xpReward} XP
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {daily.schedule.tip.title}
                    </h3>
                    <p className="text-xs text-slate-600 leading-relaxed">
                      {daily.schedule.tip.tip}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={daily.completedTodayKeys.includes(
                      `daily_tip:${daily.schedule.tip.key}`
                    )}
                    onClick={() => handleCompleteDaily('daily_tip', daily.schedule.tip.key)}
                    className="min-h-[40px] px-4 py-2 bg-sky-600 disabled:bg-sky-50 disabled:text-sky-800 text-white text-xs font-semibold rounded-xl"
                  >
                    {daily.completedTodayKeys.includes(`daily_tip:${daily.schedule.tip.key}`)
                      ? 'Tip Read Today ✓'
                      : 'Mark Tip Applied'}
                  </button>
                </div>

                {/* Daily Household Quiz */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                  <div className="flex items-center justify-between text-xs font-semibold">
                    <span className="text-emerald-700 uppercase">Daily Knowledge Quiz</span>
                    <span className="font-mono text-emerald-700">
                      +{daily.schedule.quiz.xpReward} XP
                    </span>
                  </div>
                  <h3 className="font-display text-base font-bold text-slate-900">
                    {daily.schedule.quiz.question}
                  </h3>
                  <div className="space-y-2">
                    {daily.schedule.quiz.options.map((opt, idx) => (
                      <label
                        key={idx}
                        className="flex items-start gap-2 p-2.5 rounded-xl border border-slate-200 text-xs text-slate-700 cursor-pointer hover:bg-slate-50"
                      >
                        <input
                          type="radio"
                          name="daily-quiz"
                          checked={quizChoice === idx}
                          onChange={() => setQuizChoice(idx)}
                          className="mt-0.5 text-emerald-600"
                        />
                        <span>{opt}</span>
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    disabled={daily.completedTodayKeys.includes(
                      `daily_quiz:${daily.schedule.quiz.key}`
                    )}
                    onClick={() =>
                      handleCompleteDaily('daily_quiz', daily.schedule.quiz.key, quizChoice)
                    }
                    className="w-full min-h-[40px] px-4 py-2 bg-slate-900 disabled:bg-emerald-50 disabled:text-emerald-800 text-white text-xs font-semibold rounded-xl"
                  >
                    {daily.completedTodayKeys.includes(`daily_quiz:${daily.schedule.quiz.key}`)
                      ? 'Quiz Passed Today ✓'
                      : 'Submit Quiz Answer'}
                  </button>
                </div>

                {/* Daily Safety Task + Weekly Missions */}
                <div className="space-y-4">
                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span className="text-slate-700 uppercase">Daily Safety Activity</span>
                      <span className="font-mono text-emerald-700">
                        +{daily.schedule.dailyTask.xpReward} XP
                      </span>
                    </div>
                    <h3 className="font-display text-base font-bold text-slate-900">
                      {daily.schedule.dailyTask.title}
                    </h3>
                    <p className="text-xs text-slate-600">{daily.schedule.dailyTask.description}</p>
                    <button
                      type="button"
                      disabled={daily.completedTodayKeys.includes(
                        `daily_task:${daily.schedule.dailyTask.key}`
                      )}
                      onClick={() =>
                        handleCompleteDaily('daily_task', daily.schedule.dailyTask.key)
                      }
                      className="min-h-[38px] px-4 py-1.5 bg-emerald-600 disabled:bg-emerald-50 disabled:text-emerald-800 text-white text-xs font-semibold rounded-xl"
                    >
                      {daily.completedTodayKeys.includes(
                        `daily_task:${daily.schedule.dailyTask.key}`
                      )
                        ? 'Audit Done Today ✓'
                        : 'Confirm 5-Min Audit'}
                    </button>
                  </div>

                  <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                    <h3 className="font-display text-base font-bold text-slate-900">
                      Weekly Missions ({daily.schedule.weekKey})
                    </h3>
                    <ul className="space-y-2.5 text-xs">
                      {daily.schedule.weeklyMissions.map((m) => {
                        const claimed = daily.completedThisWeekKeys.includes(m.key);
                        const ready = Boolean(daily.weeklySignals[m.key]);
                        return (
                          <li
                            key={m.key}
                            className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                          >
                            <div>
                              <p className="font-semibold text-slate-900">
                                {m.title} (+{m.xpReward} XP)
                              </p>
                              <p className="text-slate-600 mt-0.5">{m.description}</p>
                            </div>
                            <button
                              type="button"
                              disabled={claimed}
                              onClick={() => handleCompleteDaily('weekly_mission', m.key)}
                              className={`min-h-[34px] px-3 py-1 rounded-lg font-semibold whitespace-nowrap ${
                                claimed
                                  ? 'bg-emerald-100 text-emerald-800'
                                  : ready
                                    ? 'bg-emerald-600 text-white'
                                    : 'bg-white border border-slate-300 text-slate-700'
                              }`}
                            >
                              {claimed ? 'Claimed ✓' : 'Claim'}
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                </div>
              </div>

              {/* Badges & XP History */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Earned Achievement Badges ({daily.badges.length})
                  </h3>
                  {daily.badges.length === 0 ? (
                    <p className="text-xs text-slate-500">
                      Complete daily challenges, academy lessons, and helpful replies to unlock
                      badges.
                    </p>
                  ) : (
                    <ul className="space-y-2 text-xs">
                      {daily.badges.map((b) => (
                        <li key={b.id} className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200">
                          <p className="font-semibold text-emerald-950">{b.badgeTitle}</p>
                          <p className="text-emerald-800">{b.badgeDescription}</p>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                  <h3 className="font-display text-base font-bold text-slate-900">
                    Personal Activity &amp; XP Ledger ({daily.xpLedger.length})
                  </h3>
                  {daily.xpLedger.length === 0 ? (
                    <p className="text-xs text-slate-500">No XP events recorded yet.</p>
                  ) : (
                    <ul className="divide-y divide-slate-100 text-xs">
                      {daily.xpLedger.slice(0, 6).map((x) => (
                        <li key={x.id} className="py-2 flex items-center justify-between gap-2">
                          <span className="text-slate-700 truncate">{x.description}</span>
                          <span className="font-mono font-bold text-emerald-700 tabular-nums shrink-0">
                            +{x.xpDelta} XP
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </>
          )}
        </div>
      )}

      {/* ---------------- SECTION 3: JUGAAD ACADEMY ---------------- */}
      {section === 'academy' && (
        <div className="space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 flex items-center gap-3">
            <GraduationCap className="w-6 h-6 text-sky-600 shrink-0" />
            <div>
              <h2 className="font-display text-lg font-bold text-slate-900">
                Jugaad Academy · Safe DIY &amp; Home Maintenance
              </h2>
              <p className="text-xs text-slate-600">
                Practical safety-first modules teaching what is safe to troubleshoot yourself and
                when to call a verified Fixer. Pass quizzes to earn FixPoints!
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            {lessons.map((lesson) => {
              const isOpen = openLessonSlug === lesson.slug;
              const currentAns = lessonAnswers[lesson.slug] || lesson.quiz.map(() => 0);
              const resFeedback = lessonResults[lesson.slug];
              return (
                <div
                  key={lesson.slug}
                  className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="text-xs text-slate-500">
                        {lesson.category} · {lesson.durationMinutes} min · {lesson.difficulty}
                      </p>
                      <h3 className="font-display text-lg font-bold text-slate-900 mt-0.5">
                        {lesson.title}
                      </h3>
                    </div>
                    {lesson.progress?.passed ? (
                      <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg shrink-0">
                        <CheckCircle2 className="w-3.5 h-3.5" /> Passed
                      </span>
                    ) : (
                      <span className="font-mono text-xs font-bold text-sky-700 shrink-0">
                        +{lesson.xpReward} XP
                      </span>
                    )}
                  </div>

                  <p className="text-xs text-slate-600 leading-relaxed">{lesson.summary}</p>

                  <button
                    type="button"
                    onClick={() => setOpenLessonSlug(isOpen ? null : lesson.slug)}
                    className="min-h-[38px] px-3.5 py-1.5 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 hover:bg-slate-50"
                  >
                    {isOpen ? 'Hide Lesson & Quiz' : 'Start Lesson & Quiz'}
                  </button>

                  {isOpen && (
                    <div className="pt-3 border-t border-slate-100 space-y-4 text-xs">
                      <div>
                        <p className="font-semibold text-emerald-800 mb-1">Safe DIY Scope</p>
                        <ul className="list-disc pl-5 space-y-0.5 text-slate-700">
                          {lesson.safeDiyScope.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="font-semibold text-amber-900 mb-1">When to Call a Fixer</p>
                        <ul className="list-disc pl-5 space-y-0.5 text-slate-700">
                          {lesson.callProBoundary.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ul>
                      </div>
                      <div>
                        <p className="font-semibold text-slate-900 mb-1">Core Steps</p>
                        <ol className="list-decimal pl-5 space-y-0.5 text-slate-700">
                          {lesson.steps.map((s, i) => (
                            <li key={i}>{s}</li>
                          ))}
                        </ol>
                      </div>

                      <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-3">
                        <p className="font-semibold text-slate-900">Lesson Verification Quiz</p>
                        {lesson.quiz.map((qItem, qIdx) => (
                          <div key={qIdx} className="space-y-1.5">
                            <p className="font-medium text-slate-800">
                              {qIdx + 1}. {qItem.question}
                            </p>
                            {qItem.options.map((opt, optIdx) => (
                              <label key={optIdx} className="flex items-start gap-2 text-slate-700">
                                <input
                                  type="radio"
                                  name={`${lesson.slug}-q-${qIdx}`}
                                  checked={currentAns[qIdx] === optIdx}
                                  onChange={() => {
                                    const next = [...currentAns];
                                    next[qIdx] = optIdx;
                                    setLessonAnswers((prev) => ({
                                      ...prev,
                                      [lesson.slug]: next,
                                    }));
                                  }}
                                />
                                <span>{opt}</span>
                              </label>
                            ))}
                          </div>
                        ))}
                        {resFeedback && (
                          <p
                            className={`font-semibold ${
                              resFeedback.passed ? 'text-emerald-700' : 'text-amber-700'
                            }`}
                          >
                            {resFeedback.message}
                          </p>
                        )}
                        <button
                          type="button"
                          onClick={() => handleSubmitAcademyQuiz(lesson)}
                          className="min-h-[38px] px-4 py-1.5 bg-emerald-600 text-white font-semibold rounded-xl"
                        >
                          Grade &amp; Claim XP
                        </button>
                      </div>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* ---------------- SECTION 4: CHAMPIONS & NEIGHBOURHOOD ---------------- */}
      {section === 'champions' && (
        <div className="space-y-6">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
            {/* FixGo Champions */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Trophy className="w-5 h-5 text-amber-500" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  FixGo Champions (This Week)
                </h2>
              </div>
              {!champions || champions.weeklyChampions.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Publish helpful solutions or accepted answers this week to earn Weekly Champion
                  recognition!
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {champions.weeklyChampions.map((c, idx) => (
                    <li key={c.userId} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          #{idx + 1} {c.fullName}
                        </p>
                        <p className="text-slate-500">
                          {c.solutionsCount} solutions · {c.helpfulVotes} votes
                        </p>
                      </div>
                      <span className="font-mono font-bold text-emerald-700 tabular-nums">
                        {c.contributionScore} pts
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* XP Leaderboard */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-emerald-600" />
                <h2 className="font-display text-base font-bold text-slate-900">
                  Community Leaderboard
                </h2>
              </div>
              {!champions || champions.leaderboard.length === 0 ? (
                <p className="text-xs text-slate-500">No active FixPoints scores yet.</p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {champions.leaderboard.slice(0, 6).map((u, idx) => (
                    <li key={u.id} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900">
                          #{idx + 1} {u.fullName}
                        </p>
                        <p className="text-slate-500">
                          {u.levelName} · {u.currentStreak}d streak
                          {u.location ? ` · ${u.location}` : ''}
                        </p>
                      </div>
                      <span className="font-mono font-bold text-sky-700 tabular-nums">
                        {u.xpPoints} XP
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Weekly Helper Spotlight */}
            <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  <h2 className="font-display text-base font-bold text-slate-900">
                    Weekly Helper Spotlight
                  </h2>
                </div>
                {onNavigateMarketplace && (
                  <button
                    type="button"
                    onClick={onNavigateMarketplace}
                    className="text-xs font-semibold text-sky-700 hover:underline"
                  >
                    Marketplace
                  </button>
                )}
              </div>
              {!champions || champions.helperSpotlight.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Registered helpers with completed jobs and verified reviews appear here.
                </p>
              ) : (
                <ul className="divide-y divide-slate-100 text-xs">
                  {champions.helperSpotlight.map((h) => (
                    <li key={h.fixerId} className="py-2.5 flex items-center justify-between gap-2">
                      <div>
                        <p className="font-semibold text-slate-900 flex items-center gap-1">
                          <span>{h.professionalName}</span>
                          {h.verificationStatus === 'verified' && (
                            <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                          )}
                        </p>
                        <p className="text-slate-500 truncate max-w-[190px]">
                          {h.headline || 'Skilled Specialist'}
                        </p>
                      </div>
                      <span className="font-mono font-semibold text-slate-800 tabular-nums">
                        {h.completedJobsCount} jobs · {Number(h.ratingAvg) > 0 ? `${h.ratingAvg}★` : 'New'}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>

          {/* Neighbourhood Help (Privacy Opt-In) */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                  <MapPin className="w-5 h-5 text-emerald-600" />
                  <span>Neighbourhood Help</span>
                </h2>
                <p className="text-xs text-slate-500">
                  Discover skilled fixers serving your area and neighbours who explicitly opted in
                  to share their city/neighbourhood.
                </p>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="text"
                  aria-label="Filter neighbourhood area"
                  value={areaSearch}
                  onChange={(e) => setAreaSearch(e.target.value)}
                  placeholder="Enter city / area..."
                  className="min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                />
                {!neighbourhood?.shareEnabled && onNavigateProfile && (
                  <button
                    type="button"
                    onClick={onNavigateProfile}
                    className="min-h-[38px] px-3 py-1.5 border border-sky-300 bg-sky-50 text-sky-800 rounded-xl text-xs font-semibold whitespace-nowrap"
                  >
                    Enable Location Sharing
                  </button>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">
                  Fixers Serving {areaSearch || 'Your Area'} (
                  {neighbourhood?.nearbyFixers.length || 0})
                </h3>
                {!neighbourhood || neighbourhood.nearbyFixers.length === 0 ? (
                  <p className="text-xs text-slate-500">No fixers matched that area filter yet.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {neighbourhood.nearbyFixers.slice(0, 5).map((f) => (
                      <li
                        key={f.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{f.professionalName}</p>
                          <p className="text-slate-500">{f.serviceAreas.join(', ')}</p>
                        </div>
                        <span className="font-mono text-emerald-700 font-semibold">
                          {f.availabilityStatus}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div>
                <h3 className="text-xs font-semibold uppercase text-slate-500 mb-2">
                  Opt-In Community Neighbours
                </h3>
                {!neighbourhood?.shareEnabled ? (
                  <p className="text-xs text-slate-500 p-3 rounded-xl bg-slate-50 border border-slate-200">
                    Neighbourhood visibility is disabled on your account by default for privacy.
                    Enable &quot;Share my city/neighbourhood&quot; in Profile to connect with opt-in
                    neighbours.
                  </p>
                ) : neighbourhood.optInNeighbours.length === 0 ? (
                  <p className="text-xs text-slate-500">No other opt-in neighbours listed yet.</p>
                ) : (
                  <ul className="space-y-2 text-xs">
                    {neighbourhood.optInNeighbours.map((n) => (
                      <li
                        key={n.id}
                        className="p-3 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                      >
                        <div>
                          <p className="font-semibold text-slate-900">{n.fullName}</p>
                          <p className="text-slate-500">
                            {n.location || 'Local member'} · {n.levelName}
                          </p>
                        </div>
                        <span className="font-mono text-sky-700 font-semibold">{n.xpPoints} XP</span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

