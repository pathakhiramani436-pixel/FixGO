import React, { useCallback, useEffect, useState } from 'react';
import {
  LogOut,
  ShieldCheck,
  CheckCircle2,
  Sparkles,
  Upload,
  CreditCard,
  Mail,
  Send,
  ExternalLink,
  AlertCircle,
  Trophy,
  Flame,
  Bell,
  Heart,
  Download,
  Trash2,
} from 'lucide-react';
import { apiFetch, ApiError, getSessionToken, uploadMediaFile } from '../lib/api.ts';
import { formatInr } from '../lib/domain.ts';
import { computeUserLevel } from '../lib/platform.ts';
import {
  getConnectedGoogleEmail,
  getGmailAccessToken,
  sendEmailViaGmailApi,
  signInWithGoogleAndGmailScope,
} from '../lib/firebase.ts';
import type {
  AuthUser,
  BookingItem,
  CommunityPost,
  DailyHubPayload,
  NotificationPrefs,
  SandboxPaymentRecord,
} from '../types/fixgo.ts';
import { SandboxPaymentModal } from './SandboxPaymentModal.tsx';

interface ProfileViewProps {
  user: AuthUser;
  bookings: BookingItem[];
  onRefreshUser: () => void;
  onOpenNotifications?: () => void;
  onNavigateMarketplace?: () => void;
  onLogout: () => void;
}

interface EmailOutboxEntry {
  id: string;
  recipientEmail: string;
  senderEmail: string;
  subject: string;
  transport: string;
  previewUrl: string | null;
  messageId: string | null;
  sentAt: string;
}

export function ProfileView({
  user,
  bookings,
  onRefreshUser,
  onOpenNotifications,
  onNavigateMarketplace,
  onLogout,
}: ProfileViewProps) {
  const [fullName, setFullName] = useState(user.fullName);
  const [location, setLocation] = useState(user.location || '');
  const [phone, setPhone] = useState(user.phone || '');
  const [bio, setBio] = useState(user.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl || '');
  const [shareNeighbourhood, setShareNeighbourhood] = useState(
    Boolean(user.shareNeighbourhoodLocation)
  );
  const [preferredLanguage, setPreferredLanguage] = useState(user.preferredLanguage || 'English');
  const [optOutPublicRecognition, setOptOutPublicRecognition] = useState(
    Boolean(user.optOutPublicRecognition)
  );
  const [notifPrefs, setNotifPrefs] = useState<NotificationPrefs>(
    user.notificationPrefs || {
      frequency: 'instant',
      quietHoursEnabled: false,
      quietHoursStart: '22:00',
      quietHoursEnd: '07:00',
      emailReminders: true,
    }
  );
  const [savedHelpers, setSavedHelpers] = useState<
    {
      fixerProfileId: number;
      professionalName: string;
      headline: string;
      ratingAvg: string;
      verificationStatus: string;
      serviceAreas: string[];
    }[]
  >([]);
  const [badges, setBadges] = useState<DailyHubPayload['badges']>([]);
  const [saving, setSaving] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [exporting, setExporting] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [verifyCode, setVerifyCode] = useState('');
  const [verifyPreview, setVerifyPreview] = useState<string | null>(null);
  const [verifyEmailUrl, setVerifyEmailUrl] = useState<string | null>(null);
  const [verifySender, setVerifySender] = useState<string>('pathakhiramani436@gmail.com');

  const [myPosts, setMyPosts] = useState<CommunityPost[]>([]);
  const [myRequests, setMyRequests] = useState<
    { id: number; title: string; status: string; categoryName: string; location: string }[]
  >([]);
  const [plusStatus, setPlusStatus] = useState<{
    paymentGatewayConfigured: boolean;
    paymentGatewayName?: string;
    sandboxAvailable?: boolean;
    supportEmail?: string;
    smtpConfigured?: boolean;
    activeEmailTransport?: string;
    planPriceInr: number;
    recentPayments?: SandboxPaymentRecord[];
  } | null>(null);
  const [checkoutMessage, setCheckoutMessage] = useState<string | null>(null);
  const [checkoutReceiptUrl, setCheckoutReceiptUrl] = useState<string | null>(null);
  const [showSandboxModal, setShowSandboxModal] = useState(false);

  // Email delivery & Gmail state
  const [outbox, setOutbox] = useState<EmailOutboxEntry[]>([]);
  const [activeTransport, setActiveTransport] = useState<string>('ethereal_smtp');
  const [testTo, setTestTo] = useState(user.email);
  const [testSubject, setTestSubject] = useState('FixGo Email Delivery Verification');
  const [testBody, setTestBody] = useState(
    `Hello! This is a verified FixGo test message from ${user.fullName}.`
  );
  const [emailSending, setEmailSending] = useState(false);
  const [emailStatusMsg, setEmailStatusMsg] = useState<string | null>(null);
  const [emailStatusUrl, setEmailStatusUrl] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [gmailConnectedEmail, setGmailConnectedEmail] = useState<string | null>(() =>
    getGmailAccessToken() ? getConnectedGoogleEmail() || user.email : null
  );
  const [pendingGmailConfirm, setPendingGmailConfirm] = useState<{
    to: string;
    subject: string;
    bodyText: string;
  } | null>(null);

  const loadOverviewAndSub = useCallback(() => {
    Promise.all([
      apiFetch<{
        posts: CommunityPost[];
        repairRequests: {
          id: number;
          title: string;
          status: string;
          categoryName: string;
          location: string;
        }[];
      }>('/api/profile/overview'),
      apiFetch<{
        paymentGatewayConfigured: boolean;
        paymentGatewayName?: string;
        sandboxAvailable?: boolean;
        supportEmail?: string;
        smtpConfigured?: boolean;
        activeEmailTransport?: string;
        planPriceInr: number;
        recentPayments?: SandboxPaymentRecord[];
      }>('/api/subscription'),
      apiFetch<{
        activeTransport: string;
        deliveries: EmailOutboxEntry[];
      }>('/api/email/outbox'),
      apiFetch<DailyHubPayload>('/api/daily').catch(() => null),
      apiFetch<{
        favouritesDetails: {
          fixerProfileId: number;
          professionalName: string;
          headline: string;
          ratingAvg: string;
          verificationStatus: string;
          serviceAreas: string[];
        }[];
      }>('/api/marketplace/favourites').catch(() => ({ favouritesDetails: [] })),
    ])
      .then(([ov, sub, mailBox, dailyRes, favRes]) => {
        setMyPosts(ov.posts);
        setMyRequests(ov.repairRequests);
        setPlusStatus(sub);
        setOutbox(mailBox.deliveries || []);
        if (mailBox.activeTransport) setActiveTransport(mailBox.activeTransport);
        if (dailyRes?.badges) setBadges(dailyRes.badges);
        setSavedHelpers(favRes.favouritesDetails || []);
      })
      .catch(() => {});
  }, []);

  useEffect(() => {
    loadOverviewAndSub();
  }, [loadOverviewAndSub]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      await apiFetch('/api/profile', {
        method: 'PATCH',
        body: JSON.stringify({
          fullName,
          location,
          phone,
          bio,
          avatarUrl: avatarUrl || null,
          shareNeighbourhoodLocation: shareNeighbourhood,
          preferredLanguage,
          optOutPublicRecognition,
          notificationPrefs: notifPrefs,
        }),
      });
      setNotice('Profile and preferences saved.');
      onRefreshUser();
    } finally {
      setSaving(false);
    }
  };

  const handleRemoveSavedHelper = async (fixerProfileId: number) => {
    await apiFetch(`/api/marketplace/favourites/${fixerProfileId}`, { method: 'POST' });
    setSavedHelpers((prev) => prev.filter((h) => h.fixerProfileId !== fixerProfileId));
  };

  const handleExportData = async () => {
    setExporting(true);
    setNotice(null);
    try {
      const headers = new Headers();
      const tok = getSessionToken();
      if (tok) headers.set('Authorization', `Bearer ${tok}`);
      const res = await fetch('/api/profile/export', { headers, credentials: 'include' });
      if (!res.ok) throw new Error('Unable to export data.');
      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'fixgo-export.json';
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setNotice('Account data exported to fixgo-export.json.');
    } catch (err) {
      setNotice(err instanceof Error ? err.message : 'Export failed.');
    } finally {
      setExporting(false);
    }
  };

  const handleDeleteAccount = async (e: React.FormEvent) => {
    e.preventDefault();
    setDeleteError(null);
    setDeleting(true);
    try {
      const bodyPayload =
        user.authProvider === 'email'
          ? { currentPassword: deleteConfirm }
          : { confirmText: deleteConfirm };
      await apiFetch('/api/auth/account', {
        method: 'DELETE',
        body: JSON.stringify(bodyPayload),
      });
      await onLogout();
    } catch (err) {
      setDeleteError(err instanceof ApiError ? err.message : 'Unable to delete account.');
    } finally {
      setDeleting(false);
    }
  };

  const handleResendVerification = async () => {
    const res = await apiFetch<{
      senderEmail?: string;
      emailDeliveryConfigured: boolean;
      emailPreviewUrl?: string;
      verificationCodePreview?: string;
    }>('/api/auth/resend-verification', { method: 'POST' });
    if (res.senderEmail) setVerifySender(res.senderEmail);
    if (res.emailPreviewUrl) setVerifyEmailUrl(res.emailPreviewUrl);
    if (res.verificationCodePreview) {
      setVerifyPreview(res.verificationCodePreview);
      setVerifyCode(res.verificationCodePreview);
    } else {
      setNotice(`Verification code emailed from ${res.senderEmail || verifySender}.`);
    }
    loadOverviewAndSub();
  };

  const handleVerifyEmail = async (e: React.FormEvent) => {
    e.preventDefault();
    await apiFetch('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ code: verifyCode }),
    });
    onRefreshUser();
  };

  const handleCancelPlus = async () => {
    setCheckoutMessage(null);
    setCheckoutReceiptUrl(null);
    await apiFetch('/api/subscription/cancel', { method: 'POST' });
    setCheckoutMessage('FixGo Plus plan cancelled.');
    onRefreshUser();
    loadOverviewAndSub();
  };

  const handleConnectGmail = async () => {
    setEmailError(null);
    setEmailStatusMsg(null);
    try {
      const { user: gUser, accessToken } = await signInWithGoogleAndGmailScope();
      if (accessToken) {
        setGmailConnectedEmail(gUser.email || user.email);
        setEmailStatusMsg(
          `Gmail send permission connected in-session for ${gUser.email || user.email}.`
        );
      } else {
        setEmailError('Google sign-in completed, but Gmail send permission was not granted.');
      }
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Unable to connect Google Gmail.');
    }
  };

  const handleSendViaLiveSmtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setEmailError(null);
    setEmailStatusMsg(null);
    setEmailStatusUrl(null);
    setEmailSending(true);
    try {
      const res = await apiFetch<{
        sent: boolean;
        transport: string;
        senderEmail: string;
        recipientEmail: string;
        previewUrl?: string;
      }>('/api/email/test', {
        method: 'POST',
        body: JSON.stringify({
          to: testTo.trim(),
          subject: testSubject.trim(),
          message: testBody.trim(),
        }),
      });
      setEmailStatusMsg(
        `Email sent to ${res.recipientEmail} via ${
          res.transport === 'gmail_smtp' ? 'Gmail SMTP' : 'Live Test SMTP (Ethereal)'
        }.`
      );
      setEmailStatusUrl(res.previewUrl || null);
      loadOverviewAndSub();
    } catch (err) {
      setEmailError(err instanceof ApiError ? err.message : 'Unable to send email.');
    } finally {
      setEmailSending(false);
    }
  };

  const handleConfirmSendViaGmail = async () => {
    if (!pendingGmailConfirm) return;
    setEmailError(null);
    setEmailStatusMsg(null);
    setEmailStatusUrl(null);
    setEmailSending(true);
    try {
      const result = await sendEmailViaGmailApi(pendingGmailConfirm);
      await apiFetch('/api/email/log-gmail', {
        method: 'POST',
        body: JSON.stringify({
          to: pendingGmailConfirm.to,
          senderEmail: gmailConnectedEmail || user.email,
          subject: pendingGmailConfirm.subject,
          messageId: result.id,
        }),
      }).catch(() => {});
      setEmailStatusMsg(
        `Sent directly via your Gmail (${gmailConnectedEmail || user.email}) to ${pendingGmailConfirm.to}. Message ID: ${result.id}`
      );
      setPendingGmailConfirm(null);
      loadOverviewAndSub();
    } catch (err) {
      setEmailError(err instanceof Error ? err.message : 'Gmail API send failed.');
      if (!getGmailAccessToken()) {
        setGmailConnectedEmail(null);
      }
      setPendingGmailConfirm(null);
    } finally {
      setEmailSending(false);
    }
  };

  const supportEmail = plusStatus?.supportEmail || 'pathakhiramani436@gmail.com';
  const recentPayments = plusStatus?.recentPayments || [];
  const levelInfo = computeUserLevel(user.xpPoints ?? 0);

  return (
    <div className="max-w-5xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Account & Profile
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            {user.email} · Account Role: {user.role} · {levelInfo.level} ({levelInfo.xp} FixPoints)
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 self-start">
          {onOpenNotifications && (
            <button
              type="button"
              onClick={onOpenNotifications}
              className="min-h-[40px] px-3.5 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
            >
              <Bell className="w-4 h-4 text-sky-600" />
              <span>Notifications</span>
            </button>
          )}
          <button
            type="button"
            onClick={onLogout}
            className="min-h-[40px] px-4 py-2 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-2"
          >
            <LogOut className="w-4 h-4" />
            <span>Sign Out</span>
          </button>
        </div>
      </div>

      {/* Gamification & Badges Showcase */}
      <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-3">
            <Trophy className="w-5 h-5 text-amber-500" />
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                {levelInfo.level} Tier · {levelInfo.xp} FixPoints
              </h2>
              <p className="text-xs text-slate-500">
                Earned through Daily Challenges, Jugaad Academy, Maintenance Tasks &amp; Helpful Solutions
              </p>
            </div>
          </div>
          <span className="inline-flex items-center gap-1 text-xs font-mono font-semibold text-amber-700 tabular-nums">
            <Flame className="w-4 h-4 text-amber-500" />
            {user.currentStreak || 0} day streak (best {user.longestStreak || 0})
          </span>
        </div>

        {badges.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-2 border-t border-slate-100">
            {badges.map((b) => (
              <div key={b.id} className="p-2.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs">
                <p className="font-semibold text-emerald-950">{b.badgeTitle}</p>
                <p className="text-emerald-800 mt-0.5">{b.badgeDescription}</p>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Email Verification Alert */}
      {!user.emailVerified && (
        <div className="bg-white border border-amber-200 rounded-2xl p-5 space-y-3">
          <div className="flex items-center justify-between gap-3">
            <div>
              <h2 className="font-display text-base font-bold text-slate-900">
                Verify your email address
              </h2>
              <p className="text-xs text-slate-600 mt-0.5">
                Confirm ownership of {user.email} (Sender: {verifySender}).
              </p>
            </div>
            <button
              type="button"
              onClick={handleResendVerification}
              className="min-h-[36px] px-3 py-1.5 bg-amber-100 text-amber-900 text-xs font-semibold rounded-lg whitespace-nowrap"
            >
              Send Verification Email
            </button>
          </div>
          {(verifyPreview || verifyEmailUrl) && (
            <div className="text-xs text-sky-900 bg-sky-50 border border-sky-200 p-2.5 rounded-lg space-y-1">
              {verifyEmailUrl && (
                <p>
                  <a
                    href={verifyEmailUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                  >
                    <span>Open Sent Verification Email</span>
                    <ExternalLink className="w-3.5 h-3.5" />
                  </a>
                </p>
              )}
              {verifyPreview && (
                <p>
                  Verification code (sender {verifySender}):{' '}
                  <span className="font-mono font-bold">{verifyPreview}</span>
                </p>
              )}
            </div>
          )}
          <form onSubmit={handleVerifyEmail} className="flex gap-2">
            <input
              type="text"
              required
              value={verifyCode}
              onChange={(e) => setVerifyCode(e.target.value)}
              placeholder="Enter verification code"
              className="flex-1 min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 font-mono text-xs"
            />
            <button
              type="submit"
              className="min-h-[40px] px-4 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-xl"
            >
              Verify Email
            </button>
          </form>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Profile Form + Email Delivery */}
        <div className="lg:col-span-7 space-y-6">
          <form
            onSubmit={handleSaveProfile}
            className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
          >
            <div className="flex items-center justify-between">
              <h2 className="font-display text-lg font-bold text-slate-900">Personal Details</h2>
              {user.emailVerified && (
                <span className="text-xs font-semibold text-emerald-700 inline-flex items-center gap-1">
                  <CheckCircle2 className="w-4 h-4" /> Email Verified
                </span>
              )}
            </div>

            {notice && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                {notice}
              </div>
            )}

            <div className="flex items-center gap-4">
              <div className="w-16 h-16 rounded-2xl bg-slate-100 border border-slate-200 overflow-hidden flex items-center justify-center text-slate-500 font-display font-bold text-xl">
                {avatarUrl ? (
                  <img src={avatarUrl} alt={fullName} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                ) : (
                  fullName.charAt(0).toUpperCase()
                )}
              </div>
              <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer">
                <Upload className="w-3.5 h-3.5" />
                <span>Upload Photo</span>
                <input
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const up = await uploadMediaFile(file);
                    setAvatarUrl(up.url);
                  }}
                  className="hidden"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label htmlFor="prof-name" className="block text-xs font-medium text-slate-700 mb-1">
                  Full Name
                </label>
                <input
                  id="prof-name"
                  type="text"
                  required
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="prof-loc" className="block text-xs font-medium text-slate-700 mb-1">
                  City / Neighborhood
                </label>
                <input
                  id="prof-loc"
                  type="text"
                  value={location}
                  onChange={(e) => setLocation(e.target.value)}
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
            </div>

            <div>
              <label htmlFor="prof-phone" className="block text-xs font-medium text-slate-700 mb-1">
                Contact Phone (private — shared only on accepted bookings)
              </label>
              <input
                id="prof-phone"
                type="text"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <label htmlFor="prof-bio" className="block text-xs font-medium text-slate-700 mb-1">
                Bio
              </label>
              <textarea
                id="prof-bio"
                rows={2}
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2 border-t border-slate-100">
              <div>
                <label htmlFor="prof-lang" className="block text-xs font-medium text-slate-700 mb-1">
                  Preferred Language (FixAI &amp; Guides)
                </label>
                <select
                  id="prof-lang"
                  value={preferredLanguage}
                  onChange={(e) => setPreferredLanguage(e.target.value)}
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  {[
                    'English',
                    'Hindi',
                    'Tamil',
                    'Telugu',
                    'Kannada',
                    'Malayalam',
                    'Marathi',
                    'Bengali',
                    'Gujarati',
                    'Spanish',
                    'French',
                  ].map((lang) => (
                    <option key={lang} value={lang}>
                      {lang}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="prof-freq" className="block text-xs font-medium text-slate-700 mb-1">
                  Alert Delivery Frequency
                </label>
                <select
                  id="prof-freq"
                  value={notifPrefs.frequency}
                  onChange={(e) =>
                    setNotifPrefs((prev) => ({
                      ...prev,
                      frequency: e.target.value as 'instant' | 'daily_digest',
                    }))
                  }
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="instant">Instant Real-Time Alerts</option>
                  <option value="daily_digest">Daily Summary Digest</option>
                </select>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5 text-xs">
              <p className="font-semibold text-slate-900">Notification &amp; Privacy Controls</p>
              <label className="flex items-center gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={notifPrefs.emailReminders}
                  onChange={(e) =>
                    setNotifPrefs((prev) => ({ ...prev, emailReminders: e.target.checked }))
                  }
                  className="rounded border-slate-300 text-emerald-600"
                />
                <span>Receive maintenance, warranty, and booking email reminders</span>
              </label>

              <div className="flex flex-wrap items-center gap-3">
                <label className="flex items-center gap-2 text-slate-700">
                  <input
                    type="checkbox"
                    checked={notifPrefs.quietHoursEnabled}
                    onChange={(e) =>
                      setNotifPrefs((prev) => ({ ...prev, quietHoursEnabled: e.target.checked }))
                    }
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>Quiet hours</span>
                </label>
                {notifPrefs.quietHoursEnabled && (
                  <div className="flex items-center gap-1.5">
                    <input
                      type="time"
                      aria-label="Quiet hours start"
                      value={notifPrefs.quietHoursStart}
                      onChange={(e) =>
                        setNotifPrefs((prev) => ({ ...prev, quietHoursStart: e.target.value }))
                      }
                      className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                    />
                    <span className="text-slate-500">to</span>
                    <input
                      type="time"
                      aria-label="Quiet hours end"
                      value={notifPrefs.quietHoursEnd}
                      onChange={(e) =>
                        setNotifPrefs((prev) => ({ ...prev, quietHoursEnd: e.target.value }))
                      }
                      className="px-2 py-1 rounded-lg border border-slate-300 bg-white font-mono text-xs"
                    />
                  </div>
                )}
              </div>

              <label className="flex items-start gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={optOutPublicRecognition}
                  onChange={(e) => setOptOutPublicRecognition(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-600"
                />
                <span>Opt out of public leaderboards and FixGo Champions recognition lists</span>
              </label>

              <label className="flex items-start gap-2 text-slate-700">
                <input
                  type="checkbox"
                  checked={shareNeighbourhood}
                  onChange={(e) => setShareNeighbourhood(e.target.checked)}
                  className="mt-0.5 rounded border-slate-300 text-emerald-600"
                />
                <span>
                  Share my city/neighbourhood with opt-in Neighbourhood Help so nearby members can
                  discover local DIY advice (off by default for privacy)
                </span>
              </label>
            </div>

            <button
              type="submit"
              disabled={saving}
              className="min-h-[42px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
            >
              {saving ? 'Saving...' : 'Save Changes'}
            </button>
          </form>

          {/* Email Delivery, Gmail Connect & Outbox */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Mail className="w-5 h-5 text-emerald-600" />
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Email Delivery & Gmail Sender
                  </h2>
                  <p className="text-xs text-slate-500">
                    Active relay:{' '}
                    <span className="font-semibold text-slate-700">
                      {activeTransport === 'gmail_smtp'
                        ? `Gmail SMTP (${supportEmail})`
                        : `Live Test SMTP (${supportEmail})`}
                    </span>
                  </p>
                </div>
              </div>

              {gmailConnectedEmail ? (
                <span className="text-xs font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2.5 py-1 rounded-lg">
                  Gmail Connected ({gmailConnectedEmail})
                </span>
              ) : (
                <button
                  type="button"
                  onClick={handleConnectGmail}
                  className="min-h-[38px] px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-2"
                >
                  <span>Connect Gmail (Google Sign-In)</span>
                </button>
              )}
            </div>

            {emailError && (
              <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {emailError}
              </div>
            )}

            {emailStatusMsg && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1.5">
                <p>{emailStatusMsg}</p>
                {emailStatusUrl && (
                  <p>
                    <a
                      href={emailStatusUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                    >
                      <span>Open Sent Email Preview</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </p>
                )}
              </div>
            )}

            <form onSubmit={handleSendViaLiveSmtp} className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="mail-to" className="block text-xs font-medium text-slate-700 mb-1">
                    Recipient Email
                  </label>
                  <input
                    id="mail-to"
                    type="email"
                    required
                    value={testTo}
                    onChange={(e) => setTestTo(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="mail-subj" className="block text-xs font-medium text-slate-700 mb-1">
                    Subject
                  </label>
                  <input
                    id="mail-subj"
                    type="text"
                    required
                    value={testSubject}
                    onChange={(e) => setTestSubject(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="mail-msg" className="block text-xs font-medium text-slate-700 mb-1">
                  Message
                </label>
                <textarea
                  id="mail-msg"
                  rows={2}
                  required
                  value={testBody}
                  onChange={(e) => setTestBody(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="flex flex-wrap items-center gap-2.5">
                <button
                  type="submit"
                  disabled={emailSending}
                  className="min-h-[40px] px-4 py-2 bg-slate-900 hover:bg-slate-800 disabled:opacity-60 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{emailSending ? 'Sending...' : 'Send Test Email (Live SMTP)'}</span>
                </button>

                {gmailConnectedEmail && (
                  <button
                    type="button"
                    disabled={emailSending}
                    onClick={() => {
                      if (!testTo.trim() || !testSubject.trim() || !testBody.trim()) {
                        setEmailError('Enter recipient email, subject, and message first.');
                        return;
                      }
                      setPendingGmailConfirm({
                        to: testTo.trim(),
                        subject: testSubject.trim(),
                        bodyText: testBody.trim(),
                      });
                    }}
                    className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 text-white text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
                  >
                    <Mail className="w-3.5 h-3.5" />
                    <span>Send via My Gmail</span>
                  </button>
                )}
              </div>
            </form>

            <div className="pt-3 border-t border-slate-100 space-y-2">
              <h3 className="text-xs font-semibold uppercase tracking-wide text-slate-500">
                Recent Sent Emails ({outbox.length})
              </h3>
              {outbox.length === 0 ? (
                <p className="text-xs text-slate-500">
                  Sent verification codes, payment receipts, and test emails will appear here.
                </p>
              ) : (
                <ul className="space-y-2 text-xs">
                  {outbox.slice(0, 5).map((item) => (
                    <li
                      key={item.id}
                      className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-slate-900 truncate">{item.subject}</p>
                        <p className="text-slate-500 truncate">
                          To: {item.recipientEmail} · {item.transport}
                        </p>
                      </div>
                      {item.previewUrl ? (
                        <a
                          href={item.previewUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 text-sky-700 font-semibold hover:underline inline-flex items-center gap-1"
                        >
                          <span>View Email</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ) : (
                        <span className="shrink-0 font-mono text-emerald-700 font-semibold">
                          Delivered
                        </span>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        </div>

        {/* FixGo Plus Subscription Card + Sandbox Payments */}
        <div className="lg:col-span-5 space-y-4">
          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Sparkles className="w-5 h-5 text-sky-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">FixGo Plus</h2>
              </div>
              <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                ₹{plusStatus?.planPriceInr ?? 89}/mo
              </span>
            </div>

            <p className="text-xs text-slate-600 leading-relaxed">
              Marketplace browsing, booking requests, community Q&A, messaging, and core FixAI
              guidance are always free. Upgrade to FixGo Plus using our built-in Sandbox Checkout:
            </p>

            <ul className="space-y-1.5 text-xs text-slate-700">
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Detailed FixAI torque, part spec, and multi-stage repair planning</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Reusable FixAI solution checklist templates</span>
              </li>
              <li className="flex items-center gap-2">
                <ShieldCheck className="w-4 h-4 text-emerald-600 shrink-0" />
                <span>Additional conceptual repair diagrams & organization tools</span>
              </li>
            </ul>

            {user.isPlusActive ? (
              <div className="space-y-2.5">
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs font-semibold text-emerald-800 flex items-center justify-between gap-2">
                  <span>FixGo Plus Active (Sandbox)</span>
                  <button
                    type="button"
                    onClick={handleCancelPlus}
                    className="px-2.5 py-1 rounded-lg border border-emerald-300 bg-white text-emerald-800 hover:bg-emerald-50 font-semibold"
                  >
                    Cancel Plan
                  </button>
                </div>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => {
                  setCheckoutMessage(null);
                  setCheckoutReceiptUrl(null);
                  setShowSandboxModal(true);
                }}
                className="w-full min-h-[42px] px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-sm font-semibold rounded-xl inline-flex items-center justify-center gap-2"
              >
                <CreditCard className="w-4 h-4" />
                <span>Upgrade with Sandbox Pay (₹89/mo)</span>
              </button>
            )}

            {checkoutMessage && (
              <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 space-y-1">
                <p>{checkoutMessage}</p>
                {checkoutReceiptUrl && (
                  <p>
                    <a
                      href={checkoutReceiptUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
                    >
                      <span>View Sent Receipt Email</span>
                      <ExternalLink className="w-3.5 h-3.5" />
                    </a>
                  </p>
                )}
              </div>
            )}

            <div className="pt-3 border-t border-slate-100 flex items-center gap-2 text-xs text-slate-600">
              <Mail className="w-4 h-4 text-slate-400 shrink-0" />
              <span>
                Email & Support Sender: <span className="font-semibold text-slate-800">{supportEmail}</span>
              </span>
            </div>
          </div>

          {/* Saved Helpers */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-display text-base font-bold text-slate-900 flex items-center gap-2">
                <Heart className="w-4 h-4 text-rose-600 fill-rose-600" />
                <span>Saved Helpers ({savedHelpers.length})</span>
              </h3>
              {onNavigateMarketplace && (
                <button
                  type="button"
                  onClick={onNavigateMarketplace}
                  className="text-xs font-semibold text-sky-700 hover:underline"
                >
                  Browse Fixers
                </button>
              )}
            </div>
            {savedHelpers.length === 0 ? (
              <p className="text-xs text-slate-500">
                Save trusted fixers in Marketplace to keep them handy for future repairs.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {savedHelpers.map((h) => (
                  <li
                    key={h.fixerProfileId}
                    className="p-2.5 rounded-xl bg-slate-50 border border-slate-200 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {h.professionalName}{' '}
                        {h.verificationStatus === 'verified' && (
                          <span className="text-emerald-700">· Verified</span>
                        )}
                      </p>
                      <p className="text-slate-500 truncate">
                        {h.serviceAreas.join(', ') || h.headline || 'Registered specialist'} ·{' '}
                        {Number(h.ratingAvg) > 0 ? `${h.ratingAvg}★` : 'New'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleRemoveSavedHelper(h.fixerProfileId)}
                      className="px-2.5 py-1 border border-slate-300 bg-white rounded-lg text-slate-700 hover:text-red-600 font-semibold shrink-0"
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Payment Receipts */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
            <h3 className="font-display text-base font-bold text-slate-900">
              Sandbox Payment Receipts ({recentPayments.length})
            </h3>
            {recentPayments.length === 0 ? (
              <p className="text-xs text-slate-500">
                Completed or declined sandbox transactions will appear here.
              </p>
            ) : (
              <ul className="space-y-2 text-xs">
                {recentPayments.slice(0, 6).map((p) => (
                  <li
                    key={p.id}
                    className="pb-2 border-b border-slate-100 last:border-0 flex items-center justify-between gap-2"
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-slate-900 truncate">
                        {p.bookingId ? `Booking #${p.bookingId}` : 'FixGo Plus Plan'}
                      </p>
                      <p className="text-slate-500 font-mono truncate">
                        {p.providerOrderId || p.provider}
                      </p>
                    </div>
                    <span
                      className={`font-mono font-semibold tabular-nums shrink-0 ${
                        p.status === 'paid' ? 'text-emerald-700' : 'text-red-700'
                      }`}
                    >
                      {formatInr(p.amountInr)} · {p.status}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>

          {/* Data Export & Account Removal */}
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <div className="space-y-2">
              <h3 className="font-display text-base font-bold text-slate-900">
                Account Data &amp; Privacy
              </h3>
              <p className="text-xs text-slate-600">
                Download a complete JSON backup of your profile, appliances, warranties, maintenance
                tasks, bookings, and FixAI history.
              </p>
              <button
                type="button"
                disabled={exporting}
                onClick={handleExportData}
                className="min-h-[38px] px-3.5 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-slate-800 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>{exporting ? 'Preparing JSON...' : 'Download Account Data (JSON)'}</span>
              </button>
            </div>

            <form
              onSubmit={handleDeleteAccount}
              className="pt-3 border-t border-slate-100 space-y-2.5"
            >
              <h4 className="text-xs font-bold text-red-700 flex items-center gap-1.5">
                <Trash2 className="w-3.5 h-3.5" />
                <span>Delete Account Permanently</span>
              </h4>
              <p className="text-xs text-slate-600">
                {user.authProvider === 'email'
                  ? 'Enter your current password to permanently delete your FixGo account and associated records.'
                  : 'Type DELETE to permanently remove your FixGo account and associated records.'}
              </p>
              {deleteError && (
                <p role="alert" className="text-xs text-red-700 font-medium">
                  {deleteError}
                </p>
              )}
              <div className="flex gap-2">
                <input
                  type={user.authProvider === 'email' ? 'password' : 'text'}
                  required
                  value={deleteConfirm}
                  onChange={(e) => setDeleteConfirm(e.target.value)}
                  placeholder={user.authProvider === 'email' ? 'Current password' : 'Type DELETE'}
                  className="flex-1 min-h-[38px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                />
                <button
                  type="submit"
                  disabled={deleting}
                  className="min-h-[38px] px-3.5 py-1.5 bg-red-600 hover:bg-red-700 disabled:opacity-60 text-white text-xs font-semibold rounded-xl shrink-0"
                >
                  {deleting ? 'Deleting...' : 'Delete Account'}
                </button>
              </div>
            </form>
          </div>
        </div>
      </div>

      {showSandboxModal && (
        <SandboxPaymentModal
          title="Upgrade to FixGo Plus"
          description="Monthly subscription (Sandbox Test Mode)"
          amountInr={plusStatus?.planPriceInr ?? 89}
          endpoint="/api/subscription/sandbox-pay"
          userEmail={user.email}
          onClose={() => setShowSandboxModal(false)}
          onSuccess={(res) => {
            setShowSandboxModal(false);
            setCheckoutMessage(
              `FixGo Plus activated via ${res.instrumentLabel}. Receipt: ${res.payment.providerOrderId}`
            );
            setCheckoutReceiptUrl(res.emailPreviewUrl || null);
            onRefreshUser();
            loadOverviewAndSub();
          }}
        />
      )}

      {/* Explicit Gmail Send Confirmation Dialog */}
      {pendingGmailConfirm && (
        <div
          className="fixed inset-0 z-50 bg-slate-950/60 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="gmail-confirm-title"
        >
          <div className="w-full max-w-md bg-white border border-slate-200 rounded-2xl shadow-xl p-5 space-y-4">
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <h3 id="gmail-confirm-title" className="font-display text-base font-bold text-slate-900">
                  Confirm Sending Email via Gmail
                </h3>
                <p className="text-xs text-slate-600 mt-0.5">
                  This will send a real email from your connected Gmail account (
                  {gmailConnectedEmail || user.email}).
                </p>
              </div>
            </div>

            <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1.5">
              <p>
                <span className="font-semibold text-slate-700">To:</span> {pendingGmailConfirm.to}
              </p>
              <p>
                <span className="font-semibold text-slate-700">Subject:</span>{' '}
                {pendingGmailConfirm.subject}
              </p>
              <p className="text-slate-600 whitespace-pre-line border-t border-slate-200 pt-1.5 mt-1.5">
                {pendingGmailConfirm.bodyText}
              </p>
            </div>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setPendingGmailConfirm(null)}
                className="min-h-[40px] px-4 py-2 border border-slate-300 text-slate-700 text-xs font-semibold rounded-xl hover:bg-slate-50"
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={emailSending}
                onClick={handleConfirmSendViaGmail}
                className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl"
              >
                {emailSending ? 'Sending...' : 'Confirm & Send via Gmail'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* History Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="font-display text-base font-bold text-slate-900">
            Repair Requests ({myRequests.length})
          </h3>
          {myRequests.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No standalone repair requests yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs">
              {myRequests.slice(0, 5).map((r) => (
                <li key={r.id} className="pb-2 border-b border-slate-100 last:border-0">
                  <p className="font-semibold text-slate-900">{r.title}</p>
                  <p className="text-slate-500">
                    {r.categoryName} · {r.status}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="font-display text-base font-bold text-slate-900">
            Booking History ({bookings.length})
          </h3>
          {bookings.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No bookings recorded yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs">
              {bookings.slice(0, 5).map((b) => (
                <li key={b.id} className="pb-2 border-b border-slate-100 last:border-0">
                  <p className="font-semibold text-slate-900">{b.problemTitle}</p>
                  <p className="text-slate-500">
                    {b.fixerName || b.customerName} · {b.status}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="bg-white border border-slate-200 rounded-2xl p-5">
          <h3 className="font-display text-base font-bold text-slate-900">
            Community Posts ({myPosts.length})
          </h3>
          {myPosts.length === 0 ? (
            <p className="mt-2 text-xs text-slate-500">No community posts yet.</p>
          ) : (
            <ul className="mt-3 space-y-2 text-xs">
              {myPosts.slice(0, 5).map((p) => (
                <li key={p.id} className="pb-2 border-b border-slate-100 last:border-0">
                  <p className="font-semibold text-slate-900">{p.title}</p>
                  <p className="text-slate-500 tabular-nums">
                    {p.likesCount} likes · {p.commentsCount} comments
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}
