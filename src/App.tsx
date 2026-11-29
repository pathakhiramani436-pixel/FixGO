import React, { useCallback, useEffect, useState } from 'react';
import { AuthScreen } from './components/AuthScreen.tsx';
import { CommunityView } from './components/CommunityView.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import { FixAiView } from './components/FixAiView.tsx';
import { HomeView } from './components/HomeView.tsx';
import { MarketplaceView } from './components/MarketplaceView.tsx';
import { MessagesView } from './components/MessagesView.tsx';
import { MobileBottomNav } from './components/MobileBottomNav.tsx';
import { MyHomeView } from './components/MyHomeView.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';
import { ProfileView } from './components/ProfileView.tsx';
import { RepairRequestModal } from './components/RepairRequestModal.tsx';
import { TopNav } from './components/TopNav.tsx';
import { apiFetch, getSessionToken, setSessionToken } from './lib/api.ts';
import { auth, clearGmailAccessToken, initGoogleWorkspaceAuthListener } from './lib/firebase.ts';
import type {
  AppNotification,
  AppTab,
  AuthUser,
  BookingItem,
  ConversationItem,
  ServiceCategory,
} from './types/fixgo.ts';

function FixGoShell() {
  const [user, setUser] = useState<AuthUser | null>(null);
  const [authChecking, setAuthChecking] = useState(true);
  const [activeTab, setActiveTab] = useState<AppTab>('home');
  const [activeOverlay, setActiveOverlay] = useState<'messages' | 'notifications' | null>(null);
  const [communitySection, setCommunitySection] = useState<
    'feed' | 'daily' | 'academy' | 'champions'
  >('feed');
  const [marketplaceQuery, setMarketplaceQuery] = useState('');
  const [communityQuery, setCommunityQuery] = useState('');

  const [categories, setCategories] = useState<ServiceCategory[]>([]);
  const [selectedCategoryId, setSelectedCategoryId] = useState<number | undefined>(undefined);
  const [bookingsCustomer, setBookingsCustomer] = useState<BookingItem[]>([]);
  const [bookingsFixer, setBookingsFixer] = useState<BookingItem[]>([]);
  const [conversations, setConversations] = useState<ConversationItem[]>([]);
  const [activeConversationId, setActiveConversationId] = useState<number | null>(null);
  const [notifications, setNotifications] = useState<AppNotification[]>([]);

  const [showRequestModal, setShowRequestModal] = useState(false);
  const [bookingTargetFixer, setBookingTargetFixer] = useState<{
    fixerProfileId: number;
    fixerName: string;
    serviceListingId?: number;
    listingTitle?: string;
    defaultCategoryId?: number;
  } | null>(null);

  const [incomingWsEvent, setIncomingWsEvent] = useState<{
    type: string;
    payload: unknown;
    seq: number;
  } | null>(null);
  const [liveToast, setLiveToast] = useState<{ title: string; body: string } | null>(null);

  const loadSession = useCallback(async () => {
    try {
      const res = await apiFetch<{ user: AuthUser | null }>('/api/auth/me');
      setUser(res.user);
    } catch {
      setUser(null);
    } finally {
      setAuthChecking(false);
    }
  }, []);

  useEffect(() => {
    loadSession();
    const unsub = initGoogleWorkspaceAuthListener();
    return () => unsub();
  }, [loadSession]);

  const loadWorkspaceData = useCallback(async () => {
    if (!user) return;
    try {
      const [catRes, bookRes, convRes, notifRes] = await Promise.all([
        apiFetch<{ categories: ServiceCategory[] }>('/api/categories'),
        apiFetch<{ asCustomer: BookingItem[]; asFixer: BookingItem[] }>('/api/bookings'),
        apiFetch<{ conversations: ConversationItem[] }>('/api/conversations'),
        apiFetch<{ notifications: AppNotification[] }>('/api/notifications'),
      ]);
      setCategories(catRes.categories);
      setBookingsCustomer(bookRes.asCustomer);
      setBookingsFixer(bookRes.asFixer);
      setConversations(convRes.conversations);
      setNotifications(notifRes.notifications);
    } catch (err) {
      console.error('Workspace load error:', err);
    }
  }, [user]);

  useEffect(() => {
    loadWorkspaceData();
  }, [loadWorkspaceData]);

  // Real-time WebSocket listener with bearer token query + automatic reconnect
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    let ws: WebSocket | null = null;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    let retryDelay = 1200;

    const connect = () => {
      if (cancelled) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const tok = getSessionToken();
      const wsUrl = tok
        ? `${proto}//${window.location.host}/ws?token=${encodeURIComponent(tok)}`
        : `${proto}//${window.location.host}/ws`;
      ws = new WebSocket(wsUrl);

      ws.onopen = () => {
        retryDelay = 1200;
      };

      ws.onmessage = (event) => {
        try {
          const parsed = JSON.parse(event.data) as {
            type: string;
            payload: Record<string, unknown>;
          };
          setIncomingWsEvent({ ...parsed, seq: Date.now() });
          if (parsed.type === 'booking:updated' || parsed.type === 'fixer:verified') {
            apiFetch<{ asCustomer: BookingItem[]; asFixer: BookingItem[] }>('/api/bookings').then(
              (res) => {
                setBookingsCustomer(res.asCustomer);
                setBookingsFixer(res.asFixer);
              }
            );
            loadSession();
          } else if (parsed.type === 'notification:new') {
            apiFetch<{ notifications: AppNotification[] }>('/api/notifications').then((res) =>
              setNotifications(res.notifications)
            );
            if (typeof parsed.payload?.title === 'string') {
              setLiveToast({
                title: parsed.payload.title,
                body: typeof parsed.payload?.body === 'string' ? parsed.payload.body : '',
              });
            }
          } else if (parsed.type === 'message:new') {
            apiFetch<{ conversations: ConversationItem[] }>('/api/conversations').then((res) =>
              setConversations(res.conversations)
            );
          }
        } catch {
          // Ignore malformed frame
        }
      };

      ws.onclose = () => {
        if (cancelled) return;
        retryTimer = setTimeout(connect, Math.min(retryDelay, 12000));
        retryDelay = Math.min(retryDelay * 2, 12000);
      };
    };

    connect();

    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      ws?.close();
    };
  }, [user?.id, loadSession]);

  useEffect(() => {
    if (!liveToast) return;
    const t = setTimeout(() => setLiveToast(null), 5000);
    return () => clearTimeout(t);
  }, [liveToast]);

  const handleLogout = async () => {
    await apiFetch('/api/auth/logout', { method: 'POST' }).catch(() => {});
    setSessionToken(null);
    clearGmailAccessToken();
    await auth.signOut().catch(() => {});
    setUser(null);
    setActiveOverlay(null);
    setActiveTab('home');
  };

  const handleMessageFixer = async (fixerProfileId: number) => {
    const res = await apiFetch<{ conversation: { id: number } }>('/api/conversations', {
      method: 'POST',
      body: JSON.stringify({ fixerProfileId }),
    });
    const convs = await apiFetch<{ conversations: ConversationItem[] }>('/api/conversations');
    setConversations(convs.conversations);
    setActiveConversationId(res.conversation.id);
    setActiveOverlay('messages');
  };

  const handleSelectTab = (tab: AppTab) => {
    setActiveOverlay(null);
    setActiveTab(tab);
  };

  if (authChecking) {
    return (
      <div className="min-h-screen bg-slate-50 flex items-center justify-center">
        <div className="text-sm font-medium text-slate-600">Loading FixGo...</div>
      </div>
    );
  }

  // Strictly block protected views until authenticated
  if (!user) {
    return <AuthScreen onAuthenticated={(u) => setUser(u)} />;
  }

  const unreadMessages = conversations.reduce((sum, c) => sum + c.unreadCount, 0);
  const unreadNotifications = notifications.filter((n) => !n.isRead).length;

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col pb-16 md:pb-0">
      <TopNav
        activeTab={activeTab}
        onSelectTab={handleSelectTab}
        unreadMessages={unreadMessages}
        unreadNotifications={unreadNotifications}
        onOpenMessages={() => setActiveOverlay('messages')}
        onOpenNotifications={() => setActiveOverlay('notifications')}
        onOpenRequestModal={() => {
          setBookingTargetFixer(null);
          setShowRequestModal(true);
        }}
      />

      {liveToast && (
        <div
          role="status"
          className="fixed bottom-20 md:bottom-6 right-4 z-40 max-w-sm bg-slate-900 text-white px-4 py-3 rounded-2xl shadow-lg border border-slate-700 flex items-start justify-between gap-3"
        >
          <div className="text-xs">
            <p className="font-semibold text-emerald-300">{liveToast.title}</p>
            {liveToast.body && <p className="text-slate-200 mt-0.5">{liveToast.body}</p>}
          </div>
          <button
            type="button"
            onClick={() => setLiveToast(null)}
            className="text-xs text-slate-400 hover:text-white"
          >
            Dismiss
          </button>
        </div>
      )}

      <main className="flex-1">
        {activeOverlay === 'messages' ? (
          <div>
            <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-4 flex items-center justify-between">
              <button
                type="button"
                onClick={() => setActiveOverlay(null)}
                className="min-h-[36px] px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 rounded-xl text-xs font-semibold text-slate-700"
              >
                Back to {activeTab === 'home' ? 'Home' : activeTab}
              </button>
            </div>
            <MessagesView
              user={user}
              conversations={conversations}
              activeConversationId={activeConversationId}
              onSelectConversation={setActiveConversationId}
              onRefreshConversations={() => {
                apiFetch<{ conversations: ConversationItem[] }>('/api/conversations').then((res) =>
                  setConversations(res.conversations)
                );
              }}
              incomingWsEvent={incomingWsEvent}
            />
          </div>
        ) : activeOverlay === 'notifications' ? (
          <NotificationsView
            notifications={notifications}
            onMarkOneRead={async (id) => {
              await apiFetch(`/api/notifications/${id}/read`, { method: 'POST' });
              setNotifications((prev) =>
                prev.map((n) => (n.id === id ? { ...n, isRead: true } : n))
              );
            }}
            onMarkAllRead={async () => {
              await apiFetch('/api/notifications/read-all', { method: 'POST' });
              setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
            }}
            onNavigateLink={(linkTab) => {
              setActiveOverlay(null);
              if (linkTab === 'messages') {
                setActiveOverlay('messages');
              } else if (
                ['home', 'marketplace', 'fixai', 'community', 'myhome', 'profile'].includes(
                  linkTab
                )
              ) {
                setActiveTab(linkTab as AppTab);
              }
            }}
            onOpenPreferences={() => {
              setActiveOverlay(null);
              handleSelectTab('profile');
            }}
            onClose={() => setActiveOverlay(null)}
          />
        ) : (
          <>
            {activeTab === 'home' && (
              <HomeView
                user={user}
                categories={categories}
                bookings={[...bookingsCustomer, ...bookingsFixer]}
                notifications={notifications}
                unreadMessages={unreadMessages}
                onNavigateTab={handleSelectTab}
                onOpenCommunitySection={(sub) => {
                  setCommunitySection(sub);
                  handleSelectTab('community');
                }}
                onOpenMessages={() => setActiveOverlay('messages')}
                onOpenNotifications={() => setActiveOverlay('notifications')}
                onHeroSearch={(query, target) => {
                  if (target === 'marketplace') {
                    setMarketplaceQuery(query);
                    handleSelectTab('marketplace');
                  } else {
                    setCommunityQuery(query);
                    setCommunitySection('feed');
                    handleSelectTab('community');
                  }
                }}
                onSelectCategory={(catId) => {
                  setSelectedCategoryId(catId);
                  handleSelectTab('marketplace');
                }}
                onOpenRequestModal={() => {
                  setBookingTargetFixer(null);
                  setShowRequestModal(true);
                }}
                onMarkNotificationsRead={async () => {
                  await apiFetch('/api/notifications/read-all', { method: 'POST' });
                  setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
                }}
                onRefreshUser={loadSession}
              />
            )}

            {activeTab === 'marketplace' && (
              <MarketplaceView
                user={user}
                categories={categories}
                initialCategoryId={selectedCategoryId}
                initialQuery={marketplaceQuery}
                bookingsAsCustomer={bookingsCustomer}
                bookingsAsFixer={bookingsFixer}
                onRefreshBookings={() => {
                  loadWorkspaceData();
                  loadSession();
                }}
                onRefreshUser={loadSession}
                onBookFixer={(f) => {
                  setBookingTargetFixer(f);
                  setShowRequestModal(true);
                }}
                onMessageFixer={handleMessageFixer}
              />
            )}

            {activeTab === 'fixai' && (
              <FixAiView
                user={user}
                categories={categories}
                onGoToMarketplace={(categoryId) => {
                  if (categoryId) setSelectedCategoryId(categoryId);
                  handleSelectTab('marketplace');
                }}
              />
            )}

            {activeTab === 'community' && (
              <CommunityView
                user={user}
                categories={categories}
                initialSection={communitySection}
                initialQuery={communityQuery}
                onRefreshUser={loadSession}
                onNavigateProfile={() => handleSelectTab('profile')}
                onNavigateMarketplace={() => handleSelectTab('marketplace')}
              />
            )}

            {activeTab === 'myhome' && (
              <MyHomeView
                onRefreshUser={loadSession}
                onOpenRequestModal={() => {
                  setBookingTargetFixer(null);
                  setShowRequestModal(true);
                }}
              />
            )}

            {activeTab === 'profile' && (
              <ProfileView
                user={user}
                bookings={[...bookingsCustomer, ...bookingsFixer]}
                onRefreshUser={loadSession}
                onOpenNotifications={() => setActiveOverlay('notifications')}
                onNavigateMarketplace={() => handleSelectTab('marketplace')}
                onLogout={handleLogout}
              />
            )}
          </>
        )}
      </main>

      <MobileBottomNav activeTab={activeTab} onSelectTab={handleSelectTab} />

      {showRequestModal && (
        <RepairRequestModal
          categories={categories}
          defaultLocation={user.location || ''}
          targetFixer={bookingTargetFixer}
          onClose={() => {
            setShowRequestModal(false);
            setBookingTargetFixer(null);
          }}
          onSuccess={(kind) => {
            loadWorkspaceData();
            if (kind === 'repair_request') {
              handleSelectTab('marketplace');
            }
          }}
        />
      )}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <FixGoShell />
    </ErrorBoundary>
  );
}

