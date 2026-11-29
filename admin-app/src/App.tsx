import React, { useCallback, useEffect, useState } from 'react';
import {
  Shield,
  Users,
  Wrench,
  FileCheck,
  CalendarCheck,
  MessageSquareWarning,
  CreditCard,
  Activity,
  LogOut,
  CheckCircle2,
  XCircle,
  Tags,
  Bell,
  UserCog,
  Flame,
} from 'lucide-react';

interface AdminSession {
  userId: number;
  email: string;
  fullName: string;
  roleLevel: string;
}

type AdminSection =
  | 'overview'
  | 'users'
  | 'fixers'
  | 'listings'
  | 'bookings'
  | 'categories'
  | 'community'
  | 'reports'
  | 'payments'
  | 'notifications'
  | 'engagement'
  | 'roles'
  | 'audit';

async function adminFetch<T>(url: string, options: RequestInit = {}): Promise<T> {
  const headers = new Headers(options.headers || {});
  if (options.body && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...options, headers, credentials: 'include' });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `Request failed (${res.status})`);
  return data as T;
}

export default function App() {
  const [admin, setAdmin] = useState<AdminSession | null>(null);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [loginError, setLoginError] = useState<string | null>(null);

  const [section, setSection] = useState<AdminSection>('overview');
  const [stats, setStats] = useState<Record<string, number>>({});
  const [users, setUsers] = useState<any[]>([]);
  const [fixers, setFixers] = useState<any[]>([]);
  const [listings, setListings] = useState<any[]>([]);
  const [bookings, setBookings] = useState<any[]>([]);
  const [posts, setPosts] = useState<any[]>([]);
  const [reports, setReports] = useState<any[]>([]);
  const [payments, setPayments] = useState<any[]>([]);
  const [auditLogs, setAuditLogs] = useState<any[]>([]);
  const [categories, setCategories] = useState<any[]>([]);
  const [rolesList, setRolesList] = useState<any[]>([]);
  const [engagement, setEngagement] = useState<{
    totals: { dailyCompletions: number; academyLessonsPassed: number };
    recentDaily: any[];
  } | null>(null);
  const [fixerNotes, setFixerNotes] = useState<Record<number, string>>({});
  const [adminNotice, setAdminNotice] = useState<string | null>(null);
  const [adminError, setAdminError] = useState<string | null>(null);

  // Booking Dispute Resolution inline state
  const [resolvingBookingId, setResolvingBookingId] = useState<number | null>(null);
  const [resolveStatus, setResolveStatus] = useState<'Confirmed' | 'Completed' | 'Cancelled'>('Completed');
  const [resolveNote, setResolveNote] = useState('');

  // Category create & inline edit
  const [catSlug, setCatSlug] = useState('');
  const [catName, setCatName] = useState('');
  const [catDesc, setCatDesc] = useState('');
  const [catIcon, setCatIcon] = useState('Wrench');
  const [catOrder, setCatOrder] = useState('50');
  const [editingCatId, setEditingCatId] = useState<number | null>(null);
  const [editCatName, setEditCatName] = useState('');
  const [editCatDesc, setEditCatDesc] = useState('');
  const [editCatOrder, setEditCatOrder] = useState('50');

  // Admin roles form
  const [roleEmail, setRoleEmail] = useState('');
  const [roleLevel, setRoleLevel] = useState<'super_admin' | 'moderator' | 'verifier'>('moderator');

  // Admin broadcast notification form
  const [notifTarget, setNotifTarget] = useState<'all' | 'user'>('all');
  const [notifUserId, setNotifUserId] = useState('');
  const [notifTitle, setNotifTitle] = useState('');
  const [notifBody, setNotifBody] = useState('');
  const [notifLinkTab, setNotifLinkTab] = useState<
    'home' | 'marketplace' | 'fixai' | 'community' | 'myhome' | 'profile'
  >('home');

  const loadMe = useCallback(async () => {
    try {
      const res = await adminFetch<{ admin: AdminSession }>('/api/admin/me');
      setAdmin(res.admin);
    } catch {
      setAdmin(null);
    } finally {
      setChecking(false);
    }
  }, []);

  useEffect(() => {
    loadMe();
  }, [loadMe]);

  const loadSectionData = useCallback(async () => {
    if (!admin) return;
    const [st, us, fx, ls, bk, cm, rp, py, al, ct, rl, eng] = await Promise.all([
      adminFetch<{ stats: Record<string, number> }>('/api/admin/stats'),
      adminFetch<{ users: any[] }>('/api/admin/users'),
      adminFetch<{ fixers: any[] }>('/api/admin/fixers'),
      adminFetch<{ listings: any[] }>('/api/admin/listings'),
      adminFetch<{ bookings: any[] }>('/api/admin/bookings'),
      adminFetch<{ posts: any[] }>('/api/admin/community'),
      adminFetch<{ reports: any[] }>('/api/admin/reports'),
      adminFetch<{ payments: any[] }>('/api/admin/payments'),
      adminFetch<{ auditLogs: any[] }>('/api/admin/audit-logs'),
      adminFetch<{ categories: any[] }>('/api/admin/categories'),
      adminFetch<{ roles: any[] }>('/api/admin/roles'),
      adminFetch<{ totals: { dailyCompletions: number; academyLessonsPassed: number }; recentDaily: any[] }>(
        '/api/admin/engagement'
      ),
    ]);
    setStats(st.stats);
    setUsers(us.users);
    setFixers(fx.fixers);
    setListings(ls.listings);
    setBookings(bk.bookings);
    setPosts(cm.posts);
    setReports(rp.reports);
    setPayments(py.payments);
    setAuditLogs(al.auditLogs);
    setCategories(ct.categories);
    setRolesList(rl.roles);
    setEngagement(eng);
  }, [admin]);

  useEffect(() => {
    loadSectionData();
  }, [loadSectionData]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoginError(null);
    try {
      const res = await adminFetch<{ admin: AdminSession }>('/api/admin/login', {
        method: 'POST',
        body: JSON.stringify({ email, password }),
      });
      setAdmin(res.admin);
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Login failed.');
    }
  };

  if (checking) {
    return (
      <div className="min-h-screen flex items-center justify-center text-sm text-slate-600">
        Verifying administrator session...
      </div>
    );
  }

  if (!admin) {
    return (
      <div className="min-h-screen bg-slate-100 flex items-center justify-center p-6">
        <form
          onSubmit={handleLogin}
          className="w-full max-w-md bg-white border border-slate-200 rounded-2xl p-8 space-y-4 shadow-sm"
        >
          <div className="flex items-center gap-2.5">
            <div className="w-9 h-9 rounded-xl bg-slate-900 text-white flex items-center justify-center">
              <Shield className="w-5 h-5" />
            </div>
            <div>
              <h1 className="font-display text-xl font-bold text-slate-900">FixGo Admin Console</h1>
              <p className="text-xs text-slate-500">Database-authorized administrators only</p>
            </div>
          </div>

          {loginError && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
              {loginError}
            </div>
          )}

          <div>
            <label htmlFor="adm-email" className="block text-xs font-medium text-slate-700 mb-1">
              Administrator Email
            </label>
            <input
              id="adm-email"
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label htmlFor="adm-pw" className="block text-xs font-medium text-slate-700 mb-1">
              Password
            </label>
            <input
              id="adm-pw"
              type="password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <button
            type="submit"
            className="w-full min-h-[42px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl"
          >
            Sign In to Admin Console
          </button>
        </form>
      </div>
    );
  }

  const NAV: { id: AdminSection; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'overview', label: 'Platform Stats', icon: Activity },
    { id: 'users', label: 'Users', icon: Users },
    { id: 'fixers', label: 'Fixer Verification', icon: Wrench },
    { id: 'listings', label: 'Service Listings', icon: FileCheck },
    { id: 'bookings', label: 'Bookings & Disputes', icon: CalendarCheck },
    { id: 'categories', label: 'Categories', icon: Tags },
    { id: 'community', label: 'Community', icon: MessageSquareWarning },
    { id: 'reports', label: 'Reports', icon: Shield },
    { id: 'payments', label: 'Payments', icon: CreditCard },
    { id: 'notifications', label: 'Announcements', icon: Bell },
    { id: 'engagement', label: 'Engagement', icon: Flame },
    ...(admin.roleLevel === 'super_admin'
      ? [{ id: 'roles' as AdminSection, label: 'Admin Roles', icon: UserCog }]
      : []),
    { id: 'audit', label: 'Audit Logs', icon: Activity },
  ];

  return (
    <div className="min-h-screen bg-slate-50 flex flex-col lg:flex-row">
      <aside className="lg:w-64 bg-white border-b lg:border-b-0 lg:border-r border-slate-200 p-4 flex flex-col justify-between">
        <div>
          <div className="px-2 py-2 mb-4 flex items-center gap-2">
            <Shield className="w-5 h-5 text-emerald-600" />
            <span className="font-display text-lg font-bold text-slate-900">FixGo Admin</span>
          </div>
          <nav className="flex lg:flex-col gap-1 overflow-x-auto">
            {NAV.map((item) => {
              const Icon = item.icon;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSection(item.id)}
                  className={`flex items-center gap-2.5 px-3 py-2 rounded-xl text-xs font-semibold whitespace-nowrap ${
                    section === item.id
                      ? 'bg-slate-900 text-white'
                      : 'text-slate-600 hover:bg-slate-100'
                  }`}
                >
                  <Icon className="w-4 h-4" />
                  <span>{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        <div className="hidden lg:block pt-4 border-t border-slate-200 space-y-2">
          <p className="text-xs text-slate-500 px-2 truncate">
            {admin.email} ({admin.roleLevel})
          </p>
          <button
            type="button"
            onClick={async () => {
              await adminFetch('/api/admin/logout', { method: 'POST' });
              setAdmin(null);
            }}
            className="w-full flex items-center gap-2 px-3 py-2 text-xs font-semibold text-red-700 hover:bg-red-50 rounded-xl"
          >
            <LogOut className="w-4 h-4" /> Sign Out
          </button>
        </div>
      </aside>

      <main className="flex-1 p-6 lg:p-8 space-y-6">
        {adminError && (
          <div className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
            {adminError}
          </div>
        )}
        {adminNotice && (
          <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
            {adminNotice}
          </div>
        )}

        {section === 'overview' && (
          <div className="space-y-6">
            <h1 className="font-display text-2xl font-bold text-slate-900">Platform Overview</h1>
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-4">
              {[
                { label: 'Users', val: stats.users ?? 0 },
                { label: 'Fixers', val: stats.fixers ?? 0 },
                { label: 'Pending Verif.', val: stats.pendingVerifications ?? 0 },
                { label: 'Listings', val: stats.listings ?? 0 },
                { label: 'Bookings', val: stats.bookings ?? 0 },
                { label: 'Open Reports', val: stats.openReports ?? 0 },
              ].map((s) => (
                <div key={s.label} className="bg-white border border-slate-200 rounded-2xl p-4">
                  <p className="text-xs text-slate-500">{s.label}</p>
                  <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                    {s.val}
                  </p>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'users' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-display font-bold">
              User Accounts ({users.length})
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="bg-slate-50 border-b border-slate-200 text-slate-600">
                  <tr>
                    <th className="p-3">Name</th>
                    <th className="p-3">Email</th>
                    <th className="p-3">Role</th>
                    <th className="p-3">Status</th>
                    <th className="p-3 text-right">Action</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {users.map((u) => (
                    <tr key={u.id}>
                      <td className="p-3 font-semibold text-slate-900">{u.fullName}</td>
                      <td className="p-3 text-slate-600">{u.email}</td>
                      <td className="p-3">{u.role}</td>
                      <td className="p-3 font-semibold">{u.status}</td>
                      <td className="p-3 text-right">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/users/${u.id}/status`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: u.status === 'active' ? 'suspended' : 'active',
                              }),
                            });
                            loadSectionData();
                          }}
                          className="px-3 py-1.5 rounded-lg border border-slate-300 font-semibold hover:bg-slate-50"
                        >
                          {u.status === 'active' ? 'Suspend' : 'Restore'}
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {section === 'fixers' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-display font-bold">
              Fixer Verification & Management ({fixers.length})
            </div>
            <div className="divide-y divide-slate-100">
              {fixers.map((f) => {
                const docs = f.verificationDocs || {};
                const noteVal = fixerNotes[f.id] ?? f.verificationNotes ?? '';
                return (
                  <div key={f.id} className="p-4 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                      <div>
                        <p className="text-sm font-bold text-slate-900">
                          {f.professionalName} · <span className="capitalize">{f.verificationStatus}</span>
                        </p>
                        <p className="text-xs text-slate-500">
                          {f.email} · {f.experienceYears} yrs · Rating {f.ratingAvg} ({f.reviewCount})
                        </p>
                      </div>
                      <div className="flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/fixers/${f.id}/verification`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                verificationStatus: 'verified',
                                notes: noteVal.trim() || 'Approved by FixGo Admin',
                              }),
                            });
                            loadSectionData();
                          }}
                          className="px-3 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" /> Verify
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/fixers/${f.id}/verification`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                verificationStatus: 'unverified',
                                notes: noteVal.trim() || 'Please re-upload clearer ID and certification.',
                              }),
                            });
                            loadSectionData();
                          }}
                          className="px-3 py-1.5 border border-amber-300 text-amber-800 text-xs font-semibold rounded-lg"
                        >
                          Mark Unverified
                        </button>
                        <button
                          type="button"
                          onClick={async () => {
                            await adminFetch(`/api/admin/fixers/${f.id}/verification`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                verificationStatus: 'rejected',
                                notes: noteVal.trim() || 'Insufficient profile evidence',
                              }),
                            });
                            loadSectionData();
                          }}
                          className="px-3 py-1.5 border border-red-200 text-red-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                        >
                          <XCircle className="w-3.5 h-3.5" /> Reject
                        </button>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-3 text-xs text-slate-600">
                      <span>ID: {docs.idType || 'Not uploaded'}{docs.idNumberLast4 ? ` (••${docs.idNumberLast4})` : ''}</span>
                      {docs.idDocumentUrl && (
                        <a
                          href={docs.idDocumentUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="text-emerald-700 font-semibold underline"
                        >
                          Inspect ID Document
                        </a>
                      )}
                      {Array.isArray(docs.certificateUrls) &&
                        docs.certificateUrls.map((url: string, idx: number) => (
                          <a
                            key={url}
                            href={url}
                            target="_blank"
                            rel="noreferrer"
                            className="text-emerald-700 font-semibold underline"
                          >
                            Certificate {idx + 1}
                          </a>
                        ))}
                    </div>

                    <input
                      type="text"
                      value={noteVal}
                      onChange={(e) => setFixerNotes((prev) => ({ ...prev, [f.id]: e.target.value }))}
                      placeholder="Reviewer feedback shown to the fixer..."
                      className="w-full px-3 py-2 rounded-lg border border-slate-200 text-xs text-slate-800"
                    />
                  </div>
                );
              })}
            </div>
          </div>
        )}

        {section === 'listings' && (
          <div className="bg-white border border-slate-200 rounded-2xl overflow-hidden">
            <div className="p-4 border-b border-slate-200 font-display font-bold">
              Service Listing Moderation ({listings.length})
            </div>
            <div className="divide-y divide-slate-100">
              {listings.map((l) => (
                <div key={l.id} className="p-4 flex items-center justify-between gap-3 text-xs">
                  <div>
                    <p className="font-bold text-sm text-slate-900">{l.title}</p>
                    <p className="text-slate-500">
                      {l.fixerName} · {l.categoryName} · ₹{l.priceInr} · Status: {l.moderationStatus}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    {(['approved', 'flagged', 'removed'] as const).map((status) => (
                      <button
                        key={status}
                        type="button"
                        onClick={async () => {
                          await adminFetch(`/api/admin/listings/${l.id}/moderation`, {
                            method: 'PATCH',
                            body: JSON.stringify({ moderationStatus: status }),
                          });
                          loadSectionData();
                        }}
                        className="px-2.5 py-1 border border-slate-300 rounded-lg capitalize font-semibold"
                      >
                        {status}
                      </button>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'bookings' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
            <h2 className="font-display font-bold">Booking Oversight & Disputes ({bookings.length})</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {bookings.map((b) => (
                <div key={b.id} className="py-3.5 space-y-2">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                    <div>
                      <p className="font-semibold text-sm text-slate-900">{b.problemTitle}</p>
                      <p className="text-slate-500">
                        Customer: {b.customerName} → Fixer: {b.fixerName}
                        {b.appointmentAt ? ` · Slot: ${b.appointmentAt}` : ''}
                        {b.proposedAppointmentAt ? ` · Proposed: ${b.proposedAppointmentAt}` : ''}
                      </p>
                    </div>
                    <div className="flex items-center gap-2.5">
                      <span
                        className={`font-mono font-semibold tabular-nums ${
                          b.status === 'Disputed' ? 'text-red-700' : 'text-slate-800'
                        }`}
                      >
                        {b.status} {b.quotedPriceInr ? `· ₹${b.quotedPriceInr}` : ''}
                      </span>
                      {b.status === 'Disputed' && (
                        <button
                          type="button"
                          onClick={() => {
                            setResolvingBookingId(b.id);
                            setResolveStatus('Completed');
                            setResolveNote('');
                          }}
                          className="px-3 py-1 bg-slate-900 text-white rounded-lg font-semibold"
                        >
                          Resolve Dispute
                        </button>
                      )}
                    </div>
                  </div>
                  {b.disputeReason && (
                    <p className="p-2.5 rounded-lg bg-red-50 border border-red-200 text-red-800">
                      <span className="font-semibold">Dispute Reason:</span> {b.disputeReason}
                    </p>
                  )}
                  {resolvingBookingId === b.id && (
                    <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2">
                      <select
                        value={resolveStatus}
                        onChange={(e) =>
                          setResolveStatus(e.target.value as 'Confirmed' | 'Completed' | 'Cancelled')
                        }
                        className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                      >
                        <option value="Confirmed">Set Confirmed</option>
                        <option value="Completed">Set Completed</option>
                        <option value="Cancelled">Set Cancelled</option>
                      </select>
                      <input
                        type="text"
                        placeholder="Admin resolution note (min 3 chars)..."
                        value={resolveNote}
                        onChange={(e) => setResolveNote(e.target.value)}
                        className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 bg-white"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          setAdminError(null);
                          setAdminNotice(null);
                          try {
                            await adminFetch(`/api/admin/bookings/${b.id}/resolve`, {
                              method: 'PATCH',
                              body: JSON.stringify({
                                status: resolveStatus,
                                resolutionNote: resolveNote,
                              }),
                            });
                            setResolvingBookingId(null);
                            setResolveNote('');
                            setAdminNotice(`Booking #${b.id} resolved as ${resolveStatus}.`);
                            loadSectionData();
                          } catch (err) {
                            setAdminError(err instanceof Error ? err.message : 'Failed to resolve booking.');
                          }
                        }}
                        className="px-3 py-1.5 bg-emerald-600 text-white rounded-lg font-semibold"
                      >
                        Apply Resolution
                      </button>
                      <button
                        type="button"
                        onClick={() => setResolvingBookingId(null)}
                        className="px-2.5 py-1.5 text-slate-600"
                      >
                        Cancel
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'categories' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAdminError(null);
                setAdminNotice(null);
                try {
                  await adminFetch('/api/admin/categories', {
                    method: 'POST',
                    body: JSON.stringify({
                      slug: catSlug.trim().toLowerCase(),
                      name: catName.trim(),
                      description: catDesc.trim(),
                      iconName: catIcon.trim() || 'Wrench',
                      sortOrder: Number(catOrder) || 50,
                    }),
                  });
                  setCatSlug('');
                  setCatName('');
                  setCatDesc('');
                  setAdminNotice('Service category created.');
                  loadSectionData();
                } catch (err) {
                  setAdminError(err instanceof Error ? err.message : 'Could not create category.');
                }
              }}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
            >
              <h2 className="font-display font-bold text-slate-900">Create Service Category</h2>
              <input
                type="text"
                required
                placeholder="slug (e.g. smart-locks)"
                value={catSlug}
                onChange={(e) => setCatSlug(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs font-mono"
              />
              <input
                type="text"
                required
                placeholder="Display Name"
                value={catName}
                onChange={(e) => setCatName(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <textarea
                required
                rows={2}
                placeholder="Description"
                value={catDesc}
                onChange={(e) => setCatDesc(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
              />
              <div className="grid grid-cols-2 gap-2">
                <input
                  type="text"
                  placeholder="Icon (Wrench)"
                  value={catIcon}
                  onChange={(e) => setCatIcon(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />
                <input
                  type="number"
                  min={0}
                  max={200}
                  placeholder="Order"
                  value={catOrder}
                  onChange={(e) => setCatOrder(e.target.value)}
                  className="px-3 py-2 rounded-xl border border-slate-300 text-xs tabular-nums"
                />
              </div>
              <button
                type="submit"
                className="w-full py-2 bg-slate-900 text-white text-xs font-semibold rounded-xl"
              >
                Add Category
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5">
              <h2 className="font-display font-bold text-slate-900 mb-3">
                Active Service Categories ({categories.length})
              </h2>
              <div className="divide-y divide-slate-100 text-xs">
                {categories.map((c) => (
                  <div key={c.id} className="py-3 space-y-2">
                    <div className="flex items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-sm text-slate-900">
                          {c.name} <span className="font-mono text-xs text-slate-400">({c.slug})</span>
                        </p>
                        <p className="text-slate-500">
                          Order: {c.sortOrder} · {c.description}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setEditingCatId(c.id);
                          setEditCatName(c.name);
                          setEditCatDesc(c.description);
                          setEditCatOrder(String(c.sortOrder));
                        }}
                        className="px-3 py-1 border border-slate-300 rounded-lg font-semibold"
                      >
                        Edit
                      </button>
                    </div>
                    {editingCatId === c.id && (
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                        <div className="grid grid-cols-3 gap-2">
                          <input
                            type="text"
                            value={editCatName}
                            onChange={(e) => setEditCatName(e.target.value)}
                            className="col-span-2 px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                          />
                          <input
                            type="number"
                            value={editCatOrder}
                            onChange={(e) => setEditCatOrder(e.target.value)}
                            className="px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white tabular-nums"
                          />
                        </div>
                        <input
                          type="text"
                          value={editCatDesc}
                          onChange={(e) => setEditCatDesc(e.target.value)}
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-300 bg-white"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingCatId(null)}
                            className="px-2.5 py-1 text-slate-600"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={async () => {
                              setAdminError(null);
                              setAdminNotice(null);
                              try {
                                await adminFetch(`/api/admin/categories/${c.id}`, {
                                  method: 'PATCH',
                                  body: JSON.stringify({
                                    name: editCatName.trim(),
                                    description: editCatDesc.trim(),
                                    sortOrder: Number(editCatOrder) || 0,
                                  }),
                                });
                                setEditingCatId(null);
                                setAdminNotice('Category updated.');
                                loadSectionData();
                              } catch (err) {
                                setAdminError(err instanceof Error ? err.message : 'Update failed.');
                              }
                            }}
                            className="px-3 py-1 bg-emerald-600 text-white rounded-lg font-semibold"
                          >
                            Save
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {section === 'community' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h2 className="font-display font-bold mb-3">Community Moderation ({posts.length})</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {posts.map((p) => (
                <div key={p.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">{p.title}</p>
                    <p className="text-slate-500">
                      {p.authorName} · {p.postType} · {p.moderationStatus}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={async () => {
                      await adminFetch(`/api/admin/community/${p.id}/moderation`, {
                        method: 'PATCH',
                        body: JSON.stringify({
                          moderationStatus: p.moderationStatus === 'visible' ? 'hidden' : 'visible',
                        }),
                      });
                      loadSectionData();
                    }}
                    className="px-3 py-1.5 border border-slate-300 rounded-lg font-semibold"
                  >
                    {p.moderationStatus === 'visible' ? 'Hide Post' : 'Restore Post'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'reports' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h2 className="font-display font-bold mb-3">Reports Queue ({reports.length})</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {reports.map((r) => (
                <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-semibold text-sm text-slate-900">
                      [{r.targetType} #{r.targetId}] {r.reason}
                    </p>
                    <p className="text-slate-500">
                      Reporter: {r.reporterName} · Status: {r.status}
                    </p>
                  </div>
                  <div className="flex gap-2">
                    <button
                      type="button"
                      onClick={async () => {
                        await adminFetch(`/api/admin/reports/${r.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'resolved', resolutionNotes: 'Reviewed' }),
                        });
                        loadSectionData();
                      }}
                      className="px-3 py-1 bg-emerald-600 text-white rounded-lg font-semibold"
                    >
                      Resolve
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        await adminFetch(`/api/admin/reports/${r.id}`, {
                          method: 'PATCH',
                          body: JSON.stringify({ status: 'dismissed' }),
                        });
                        loadSectionData();
                      }}
                      className="px-3 py-1 border border-slate-300 rounded-lg font-semibold"
                    >
                      Dismiss
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'payments' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h2 className="font-display font-bold mb-3">Payment Oversight ({payments.length})</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {payments.map((p) => (
                <div key={p.id} className="py-3 flex justify-between">
                  <span>
                    {p.userEmail} · {p.provider}
                  </span>
                  <span className="font-mono font-semibold tabular-nums">
                    ₹{p.amountInr} · {p.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        {section === 'notifications' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-6 max-w-2xl space-y-4">
            <h2 className="font-display font-bold text-slate-900">
              Broadcast Platform Announcement
            </h2>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAdminError(null);
                setAdminNotice(null);
                try {
                  const res = await adminFetch<{ sentCount: number }>('/api/admin/notifications', {
                    method: 'POST',
                    body: JSON.stringify({
                      target: notifTarget,
                      userId: notifTarget === 'user' && notifUserId ? Number(notifUserId) : undefined,
                      title: notifTitle,
                      body: notifBody,
                      linkTab: notifLinkTab,
                    }),
                  });
                  setNotifTitle('');
                  setNotifBody('');
                  setAdminNotice(`Announcement sent to ${res.sentCount} user(s).`);
                } catch (err) {
                  setAdminError(err instanceof Error ? err.message : 'Failed to send announcement.');
                }
              }}
              className="space-y-3 text-xs"
            >
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Audience</label>
                  <select
                    value={notifTarget}
                    onChange={(e) => setNotifTarget(e.target.value as 'all' | 'user')}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="all">All Active Users</option>
                    <option value="user">Specific User ID</option>
                  </select>
                </div>
                <div>
                  <label className="block font-medium text-slate-700 mb-1">Destination Tab</label>
                  <select
                    value={notifLinkTab}
                    onChange={(e) => setNotifLinkTab(e.target.value as typeof notifLinkTab)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
                  >
                    <option value="home">Home</option>
                    <option value="marketplace">Marketplace</option>
                    <option value="fixai">FixAI</option>
                    <option value="community">Community</option>
                    <option value="myhome">My Home</option>
                    <option value="profile">Profile</option>
                  </select>
                </div>
              </div>
              {notifTarget === 'user' && (
                <input
                  type="number"
                  required
                  min={1}
                  placeholder="Recipient User ID"
                  value={notifUserId}
                  onChange={(e) => setNotifUserId(e.target.value)}
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 tabular-nums"
                />
              )}
              <input
                type="text"
                required
                minLength={3}
                placeholder="Notification Title"
                value={notifTitle}
                onChange={(e) => setNotifTitle(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
              <textarea
                required
                minLength={4}
                rows={3}
                placeholder="Announcement message..."
                value={notifBody}
                onChange={(e) => setNotifBody(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
              <button
                type="submit"
                className="px-4 py-2 bg-slate-900 text-white font-semibold rounded-xl"
              >
                Send Notification
              </button>
            </form>
          </div>
        )}

        {section === 'engagement' && (
          <div className="space-y-6">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <p className="text-xs text-slate-500">Total Daily Activity Completions</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {engagement?.totals.dailyCompletions ?? 0}
                </p>
              </div>
              <div className="bg-white border border-slate-200 rounded-2xl p-5">
                <p className="text-xs text-slate-500">Jugaad Academy Lessons Passed</p>
                <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                  {engagement?.totals.academyLessonsPassed ?? 0}
                </p>
              </div>
            </div>
            <div className="bg-white border border-slate-200 rounded-2xl p-5">
              <h2 className="font-display font-bold text-slate-900 mb-3">Recent Daily Engagement</h2>
              <div className="divide-y divide-slate-100 text-xs">
                {(engagement?.recentDaily || []).map((d) => (
                  <div key={d.id} className="py-2.5 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-slate-900">
                        {d.userName} · {d.activityType}
                      </p>
                      <p className="text-slate-500 font-mono">
                        {d.activityKey} ({d.activityDate})
                      </p>
                    </div>
                    <span className="font-mono font-semibold text-emerald-700 tabular-nums">
                      +{d.xpAwarded} XP
                    </span>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {section === 'roles' && admin.roleLevel === 'super_admin' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setAdminError(null);
                setAdminNotice(null);
                try {
                  await adminFetch('/api/admin/roles', {
                    method: 'POST',
                    body: JSON.stringify({ email: roleEmail.trim(), roleLevel }),
                  });
                  setRoleEmail('');
                  setAdminNotice('Administrator role granted.');
                  loadSectionData();
                } catch (err) {
                  setAdminError(err instanceof Error ? err.message : 'Failed to assign role.');
                }
              }}
              className="lg:col-span-4 bg-white border border-slate-200 rounded-2xl p-5 space-y-3 text-xs"
            >
              <h2 className="font-display text-sm font-bold text-slate-900">Grant Admin Role</h2>
              <input
                type="email"
                required
                placeholder="Existing user email"
                value={roleEmail}
                onChange={(e) => setRoleEmail(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-slate-300"
              />
              <select
                value={roleLevel}
                onChange={(e) =>
                  setRoleLevel(e.target.value as 'super_admin' | 'moderator' | 'verifier')
                }
                className="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white"
              >
                <option value="verifier">verifier</option>
                <option value="moderator">moderator</option>
                <option value="super_admin">super_admin</option>
              </select>
              <button
                type="submit"
                className="w-full py-2 bg-slate-900 text-white font-semibold rounded-xl"
              >
                Assign Role
              </button>
            </form>

            <div className="lg:col-span-8 bg-white border border-slate-200 rounded-2xl p-5">
              <h2 className="font-display font-bold text-slate-900 mb-3">
                Authorized Admins ({rolesList.length})
              </h2>
              <div className="divide-y divide-slate-100 text-xs">
                {rolesList.map((r) => (
                  <div key={r.id} className="py-3 flex items-center justify-between gap-3">
                    <div>
                      <p className="font-semibold text-sm text-slate-900">
                        {r.fullName} ({r.email})
                      </p>
                      <p className="text-slate-500 font-mono">
                        Role: {r.roleLevel} · Granted by: {r.grantedBy || 'system'}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={async () => {
                        setAdminError(null);
                        setAdminNotice(null);
                        try {
                          await adminFetch(`/api/admin/roles/${r.userId}`, { method: 'DELETE' });
                          setAdminNotice(`Revoked admin role for ${r.email}.`);
                          loadSectionData();
                        } catch (err) {
                          setAdminError(err instanceof Error ? err.message : 'Cannot revoke role.');
                        }
                      }}
                      className="px-3 py-1 border border-red-200 text-red-700 rounded-lg font-semibold"
                    >
                      Revoke
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {section === 'audit' && (
          <div className="bg-white border border-slate-200 rounded-2xl p-5">
            <h2 className="font-display font-bold mb-3">Audit Logs ({auditLogs.length})</h2>
            <div className="divide-y divide-slate-100 text-xs">
              {auditLogs.map((a) => (
                <div key={a.id} className="py-2.5 flex justify-between gap-4">
                  <span className="font-mono font-semibold text-slate-800">{a.action}</span>
                  <span className="text-slate-600">
                    {a.targetType} #{a.targetId} · by {a.adminEmail || 'system'}
                  </span>
                  <span className="font-mono text-slate-400 tabular-nums">
                    {new Date(a.createdAt).toLocaleString()}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
