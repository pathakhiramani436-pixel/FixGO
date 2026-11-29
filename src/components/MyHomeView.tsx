import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Search,
  ShieldCheck,
  CalendarClock,
  Wrench,
  FileText,
  Bookmark,
  Plus,
  Trash2,
  Bell,
  CheckCircle2,
  Circle,
  Upload,
  ExternalLink,
  AlertTriangle,
  Loader2,
} from 'lucide-react';
import { apiFetch, ApiError, uploadPrivateHomeFile } from '../lib/api.ts';
import { formatInr } from '../lib/domain.ts';
import type { MyHomePassportPayload } from '../types/fixgo.ts';

interface MyHomeViewProps {
  onRefreshUser?: () => void;
  onOpenRequestModal?: () => void;
}

const EQUIPMENT_CATEGORIES = [
  'Kitchen Appliances',
  'Laundry & Cleaning',
  'Cooling & Heating',
  'Plumbing & Water',
  'Electrical & Backup',
  'Electronics & Tech',
  'Home & Furniture',
];

export function MyHomeView({ onRefreshUser, onOpenRequestModal }: MyHomeViewProps) {
  const [section, setSection] = useState<
    'passport' | 'appliances' | 'warranties' | 'calendar' | 'repairs' | 'saved'
  >('passport');
  const [q, setQ] = useState('');
  const [passport, setPassport] = useState<MyHomePassportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [reminderPreviewUrl, setReminderPreviewUrl] = useState<string | null>(null);

  // Add Appliance form
  const [appName, setAppName] = useState('');
  const [appBrand, setAppBrand] = useState('');
  const [appModel, setAppModel] = useState('');
  const [appCategory, setAppCategory] = useState(EQUIPMENT_CATEGORIES[0]);
  const [appPurchaseDate, setAppPurchaseDate] = useState('');
  const [appPhotoUrl, setAppPhotoUrl] = useState<string | null>(null);
  const [appIntervalDays, setAppIntervalDays] = useState('90');
  const [appNextDate, setAppNextDate] = useState('');
  const [appReminder, setAppReminder] = useState(true);
  const [appNotes, setAppNotes] = useState('');

  // Add Warranty form
  const [warItem, setWarItem] = useState('');
  const [warBrand, setWarBrand] = useState('');
  const [warProvider, setWarProvider] = useState('');
  const [warApplianceId, setWarApplianceId] = useState<string>('');
  const [warPurchaseDate, setWarPurchaseDate] = useState('');
  const [warExpiryDate, setWarExpiryDate] = useState('');
  const [warDocUrl, setWarDocUrl] = useState<string | null>(null);
  const [warNotes, setWarNotes] = useState('');
  const [warReminder, setWarReminder] = useState(true);

  // Add Maintenance Task form
  const [taskTitle, setTaskTitle] = useState('');
  const [taskApplianceId, setTaskApplianceId] = useState<string>('');
  const [taskDueDate, setTaskDueDate] = useState('');
  const [taskNotes, setTaskNotes] = useState('');
  const [taskReminder, setTaskReminder] = useState(true);
  const [reschedulingTaskId, setReschedulingTaskId] = useState<number | null>(null);
  const [rescheduleDate, setRescheduleDate] = useState('');

  // Add Repair Record form
  const [repTitle, setRepTitle] = useState('');
  const [repApplianceId, setRepApplianceId] = useState<string>('');
  const [repDate, setRepDate] = useState('');
  const [repCost, setRepCost] = useState('');
  const [repPerformer, setRepPerformer] = useState('');
  const [repReceiptUrl, setRepReceiptUrl] = useState<string | null>(null);
  const [repNotes, setRepNotes] = useState('');

  const [uploadingFile, setUploadingFile] = useState(false);

  const loadPassport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q.trim()) params.set('q', q.trim());
      const data = await apiFetch<MyHomePassportPayload>(
        `/api/my-home/passport?${params.toString()}`
      );
      setPassport(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load My Home Passport.');
    } finally {
      setLoading(false);
    }
  }, [q]);

  useEffect(() => {
    loadPassport();
  }, [loadPassport]);

  const handlePrivateUpload = async (
    file: File | undefined,
    onDone: (url: string) => void
  ) => {
    if (!file) return;
    setError(null);
    setUploadingFile(true);
    try {
      const res = await uploadPrivateHomeFile(file);
      onDone(res.url);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Private document upload failed.');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleCreateAppliance = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/my-home/appliances', {
        method: 'POST',
        body: JSON.stringify({
          name: appName,
          brand: appBrand,
          modelNumber: appModel,
          category: appCategory,
          purchaseDate: appPurchaseDate,
          photoUrl: appPhotoUrl,
          notes: appNotes,
          maintenanceIntervalDays: appIntervalDays ? Number(appIntervalDays) : null,
          nextMaintenanceDate: appNextDate,
          reminderEnabled: appReminder,
        }),
      });
      setAppName('');
      setAppBrand('');
      setAppModel('');
      setAppPurchaseDate('');
      setAppPhotoUrl(null);
      setAppNextDate('');
      setAppNotes('');
      setNotice('Appliance added to My Home Passport (+20 FixPoints).');
      loadPassport();
      onRefreshUser?.();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save appliance.');
    }
  };

  const handleCreateWarranty = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/my-home/warranties', {
        method: 'POST',
        body: JSON.stringify({
          applianceId: warApplianceId ? Number(warApplianceId) : null,
          itemName: warItem,
          brand: warBrand,
          provider: warProvider,
          purchaseDate: warPurchaseDate,
          expiryDate: warExpiryDate,
          documentUrl: warDocUrl,
          notes: warNotes,
          reminderEnabled: warReminder,
        }),
      });
      setWarItem('');
      setWarBrand('');
      setWarProvider('');
      setWarApplianceId('');
      setWarPurchaseDate('');
      setWarExpiryDate('');
      setWarDocUrl(null);
      setWarNotes('');
      setNotice('Private warranty record saved inside your Vault.');
      loadPassport();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not save warranty record.');
    }
  };

  const handleCreateTask = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/my-home/tasks', {
        method: 'POST',
        body: JSON.stringify({
          applianceId: taskApplianceId ? Number(taskApplianceId) : null,
          title: taskTitle,
          dueDate: taskDueDate,
          notes: taskNotes,
          reminderEnabled: taskReminder,
        }),
      });
      setTaskTitle('');
      setTaskDueDate('');
      setTaskNotes('');
      setNotice('Maintenance task scheduled.');
      loadPassport();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not add maintenance task.');
    }
  };

  const handleCreateRepair = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setNotice(null);
    try {
      await apiFetch('/api/my-home/repairs', {
        method: 'POST',
        body: JSON.stringify({
          applianceId: repApplianceId ? Number(repApplianceId) : null,
          title: repTitle,
          serviceDate: repDate,
          costInr: repCost ? Number(repCost) : null,
          performedBy: repPerformer,
          receiptUrl: repReceiptUrl,
          notes: repNotes,
        }),
      });
      setRepTitle('');
      setRepDate('');
      setRepCost('');
      setRepPerformer('');
      setRepReceiptUrl(null);
      setRepNotes('');
      setNotice('Repair history & private receipt saved to My Home Passport.');
      loadPassport();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not record repair history.');
    }
  };

  const handleToggleTask = async (id: number, currentStatus: string) => {
    const nextStatus = currentStatus === 'completed' ? 'pending' : 'completed';
    await apiFetch(`/api/my-home/tasks/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ status: nextStatus }),
    });
    if (nextStatus === 'completed') {
      setNotice('Maintenance task completed (+25 FixPoints).');
      onRefreshUser?.();
    }
    loadPassport();
  };

  const handleRescheduleTask = async (taskId: number) => {
    if (!rescheduleDate.trim()) return;
    setError(null);
    try {
      await apiFetch(`/api/my-home/tasks/${taskId}`, {
        method: 'PATCH',
        body: JSON.stringify({ dueDate: rescheduleDate.trim() }),
      });
      setReschedulingTaskId(null);
      setRescheduleDate('');
      setNotice('Maintenance task rescheduled.');
      loadPassport();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not reschedule task.');
    }
  };

  const handleRemindTask = async (id: number) => {
    setReminderPreviewUrl(null);
    const res = await apiFetch<{ ok: boolean; emailPreviewUrl: string | null }>(
      `/api/my-home/tasks/${id}/remind`,
      { method: 'POST' }
    );
    setNotice('Maintenance reminder notification & email sent.');
    if (res.emailPreviewUrl) setReminderPreviewUrl(res.emailPreviewUrl);
  };

  const handleRemindWarranty = async (id: number) => {
    setReminderPreviewUrl(null);
    const res = await apiFetch<{ ok: boolean; emailPreviewUrl: string | null }>(
      `/api/my-home/warranties/${id}/remind`,
      { method: 'POST' }
    );
    setNotice('Warranty expiration reminder notification & email sent.');
    if (res.emailPreviewUrl) setReminderPreviewUrl(res.emailPreviewUrl);
  };

  const todayStr = new Date().toISOString().slice(0, 10);

  const groupedAppliances = useMemo(() => {
    const groups = new Map<string, MyHomePassportPayload['appliances']>();
    for (const app of passport?.appliances || []) {
      const cat = app.category || 'Home Equipment';
      groups.set(cat, [...(groups.get(cat) || []), app]);
    }
    return Array.from(groups.entries());
  }, [passport]);

  const expiringWarranties = useMemo(
    () =>
      (passport?.warranties || []).filter(
        (w) => w.expiryInfo.status === 'expiring_soon' || w.expiryInfo.status === 'expired'
      ),
    [passport]
  );

  const overdueTasks = useMemo(
    () =>
      (passport?.tasks || []).filter((t) => t.status !== 'completed' && t.dueDate < todayStr),
    [passport, todayStr]
  );

  const upcomingTasks = useMemo(
    () =>
      (passport?.tasks || []).filter((t) => t.status !== 'completed' && t.dueDate >= todayStr),
    [passport, todayStr]
  );

  const completedTasks = useMemo(
    () => (passport?.tasks || []).filter((t) => t.status === 'completed'),
    [passport]
  );

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Header & Search */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            My Home & Warranty Vault
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Your private household passport: track appliances, repair receipts, warranty expiries,
            maintenance schedules, and saved repair guides.
          </p>
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            aria-label="Search My Home Passport and Warranty Vault"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search appliances, receipts, warranties..."
            className="w-full min-h-[42px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 bg-white text-sm"
          />
        </div>
      </div>

      {/* Section Tabs */}
      <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl overflow-x-auto">
        {[
          { id: 'passport', label: 'Passport Overview' },
          { id: 'appliances', label: `Appliances (${passport?.appliances.length || 0})` },
          { id: 'warranties', label: `Warranty Vault (${passport?.warranties.length || 0})` },
          { id: 'calendar', label: `Maintenance Calendar (${passport?.tasks.length || 0})` },
          { id: 'repairs', label: `Repair History (${passport?.repairs.length || 0})` },
          { id: 'saved', label: `Saved Solutions (${passport?.savedSolutions.length || 0})` },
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

      {error && (
        <div role="alert" className="p-3.5 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
          {error}
        </div>
      )}

      {notice && (
        <div className="p-3.5 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-900 flex flex-wrap items-center justify-between gap-2">
          <span>{notice}</span>
          {reminderPreviewUrl && (
            <a
              href={reminderPreviewUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-semibold text-sky-700 hover:underline"
            >
              <span>View Reminder Email</span>
              <ExternalLink className="w-3.5 h-3.5" />
            </a>
          )}
        </div>
      )}

      {loading && !passport ? (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          {[1, 2, 3].map((n) => (
            <div key={n} className="h-40 bg-white border border-slate-200 rounded-2xl animate-pulse" />
          ))}
        </div>
      ) : (
        <>
          {/* PASSPORT OVERVIEW */}
          {section === 'passport' && passport && (
            <div className="space-y-6">
              <div className="grid grid-cols-2 lg:grid-cols-5 gap-3 sm:gap-4">
                {[
                  { label: 'Registered Equipment', value: passport.appliances.length, target: 'appliances' as const },
                  { label: 'Private Warranties', value: passport.warranties.length, target: 'warranties' as const },
                  { label: 'Expiring / Expired', value: expiringWarranties.length, target: 'warranties' as const },
                  { label: 'Maintenance Tasks', value: passport.tasks.filter((t) => t.status !== 'completed').length, target: 'calendar' as const },
                  { label: 'Saved Guides', value: passport.savedSolutions.length, target: 'saved' as const },
                ].map((stat) => (
                  <button
                    key={stat.label}
                    type="button"
                    onClick={() => setSection(stat.target)}
                    className="text-left p-4 bg-white border border-slate-200 hover:border-emerald-500 rounded-2xl transition-colors"
                  >
                    <p className="text-xs text-slate-500">{stat.label}</p>
                    <p className="mt-1 font-mono text-2xl font-bold text-slate-900 tabular-nums">
                      {stat.value}
                    </p>
                  </button>
                ))}
              </div>

              <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
                {/* Upcoming Expirations & Overdue Care */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                      <AlertTriangle className="w-5 h-5 text-amber-600" />
                      <span>Attention & Upcoming Expiries</span>
                    </h2>
                    <button
                      type="button"
                      onClick={() => setSection('warranties')}
                      className="text-xs font-semibold text-sky-700 hover:underline"
                    >
                      Open Vault
                    </button>
                  </div>

                  {expiringWarranties.length === 0 && overdueTasks.length === 0 && upcomingTasks.length === 0 ? (
                    <div className="py-6 text-center space-y-2">
                      <p className="text-sm text-slate-600">
                        Your home passport has no upcoming expirations or overdue maintenance tasks.
                      </p>
                      <button
                        type="button"
                        onClick={() => setSection('appliances')}
                        className="min-h-[38px] px-4 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-xl"
                      >
                        Add First Appliance
                      </button>
                    </div>
                  ) : (
                    <ul className="divide-y divide-slate-100 text-xs">
                      {expiringWarranties.slice(0, 4).map((w) => (
                        <li key={`w-${w.id}`} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{w.itemName}</p>
                            <p className="text-slate-500">
                              Warranty {w.expiryInfo.status === 'expired' ? 'expired' : `expires in ${w.expiryInfo.daysRemaining} days`} ({w.expiryDate})
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleRemindWarranty(w.id)}
                            className="px-2.5 py-1 border border-slate-200 rounded-lg font-semibold text-slate-700 hover:bg-slate-50 whitespace-nowrap"
                          >
                            Send Alert
                          </button>
                        </li>
                      ))}
                      {[...overdueTasks, ...upcomingTasks].slice(0, 4).map((t) => (
                        <li key={`t-${t.id}`} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{t.title}</p>
                            <p className={t.dueDate < todayStr ? 'text-red-700 font-medium' : 'text-slate-500'}>
                              Due {t.dueDate} {t.dueDate < todayStr ? '· Overdue' : ''}
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => handleToggleTask(t.id, t.status)}
                            className="px-2.5 py-1 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-lg font-semibold whitespace-nowrap"
                          >
                            Mark Done
                          </button>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                {/* Recent Repair Log & Marketplace Bookings */}
                <div className="bg-white border border-slate-200 rounded-2xl p-5 space-y-4">
                  <div className="flex items-center justify-between">
                    <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                      <Wrench className="w-5 h-5 text-emerald-600" />
                      <span>Home Service & Booking Timeline</span>
                    </h2>
                    {onOpenRequestModal && (
                      <button
                        type="button"
                        onClick={onOpenRequestModal}
                        className="text-xs font-semibold text-emerald-700 hover:underline"
                      >
                        Book Maintenance
                      </button>
                    )}
                  </div>

                  {passport.repairs.length === 0 && passport.bookingAppointments.length === 0 ? (
                    <p className="py-6 text-center text-sm text-slate-500">
                      Logged repairs, service receipts, and marketplace appointments appear here.
                    </p>
                  ) : (
                    <ul className="divide-y divide-slate-100 text-xs">
                      {passport.repairs.slice(0, 4).map((r) => (
                        <li key={`r-${r.id}`} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{r.title}</p>
                            <p className="text-slate-500">
                              {r.serviceDate} · {r.performedBy || 'DIY / Technician'}
                            </p>
                          </div>
                          {r.costInr !== null && (
                            <span className="font-mono font-semibold text-slate-900 tabular-nums">
                              {formatInr(r.costInr)}
                            </span>
                          )}
                        </li>
                      ))}
                      {passport.bookingAppointments.slice(0, 4).map((b) => (
                        <li key={`b-${b.id}`} className="py-2.5 flex items-center justify-between gap-2">
                          <div>
                            <p className="font-semibold text-slate-900">{b.problemTitle}</p>
                            <p className="text-slate-500">
                              Fixer: {b.fixerName} · {b.status}
                            </p>
                          </div>
                          <span className="text-slate-600 font-mono text-[11px]">
                            {b.appointmentAt || b.createdAt.slice(0, 10)}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>
            </div>
          )}

          {/* APPLIANCES & EQUIPMENT */}
          {section === 'appliances' && passport && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCreateAppliance}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="font-display text-lg font-bold text-slate-900 flex items-center gap-2">
                  <Plus className="w-5 h-5 text-emerald-600" />
                  <span>Add Home Appliance / Equipment</span>
                </h2>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="app-name" className="block text-xs font-medium text-slate-700 mb-1">
                      Appliance Name
                    </label>
                    <input
                      id="app-name"
                      type="text"
                      required
                      value={appName}
                      onChange={(e) => setAppName(e.target.value)}
                      placeholder="e.g. LG Front-Load Washer"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="app-cat" className="block text-xs font-medium text-slate-700 mb-1">
                      Category
                    </label>
                    <select
                      id="app-cat"
                      value={appCategory}
                      onChange={(e) => setAppCategory(e.target.value)}
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm bg-white"
                    >
                      {EQUIPMENT_CATEGORIES.map((c) => (
                        <option key={c} value={c}>
                          {c}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="app-brand" className="block text-xs font-medium text-slate-700 mb-1">
                      Brand
                    </label>
                    <input
                      id="app-brand"
                      type="text"
                      value={appBrand}
                      onChange={(e) => setAppBrand(e.target.value)}
                      placeholder="LG / Bosch / Kent"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="app-model" className="block text-xs font-medium text-slate-700 mb-1">
                      Model Number
                    </label>
                    <input
                      id="app-model"
                      type="text"
                      value={appModel}
                      onChange={(e) => setAppModel(e.target.value)}
                      placeholder="FHV1207Z2M"
                      className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                    />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
                  <div>
                    <label htmlFor="app-pdate" className="block text-xs font-medium text-slate-700 mb-1">
                      Purchase Date
                    </label>
                    <input
                      id="app-pdate"
                      type="date"
                      value={appPurchaseDate}
                      onChange={(e) => setAppPurchaseDate(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="app-int" className="block text-xs font-medium text-slate-700 mb-1">
                      Service Every (days)
                    </label>
                    <input
                      id="app-int"
                      type="number"
                      min={7}
                      max={730}
                      value={appIntervalDays}
                      onChange={(e) => setAppIntervalDays(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs tabular-nums"
                    />
                  </div>
                  <div>
                    <label htmlFor="app-next" className="block text-xs font-medium text-slate-700 mb-1">
                      Next Service Date
                    </label>
                    <input
                      id="app-next"
                      type="date"
                      value={appNextDate}
                      onChange={(e) => setAppNextDate(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                </div>

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={appReminder}
                    onChange={(e) => setAppReminder(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>Enable maintenance schedule reminder</span>
                </label>

                <textarea
                  rows={2}
                  value={appNotes}
                  onChange={(e) => setAppNotes(e.target.value)}
                  placeholder="Serial number, room location, filter size..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-dashed border-slate-300 rounded-xl text-xs font-medium text-slate-700 cursor-pointer">
                    {uploadingFile ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Upload className="w-3.5 h-3.5" />}
                    <span>{appPhotoUrl ? 'Photo Attached' : 'Upload Appliance Photo'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp"
                      onChange={(e) => handlePrivateUpload(e.target.files?.[0], setAppPhotoUrl)}
                      className="hidden"
                    />
                  </label>

                  <button
                    type="submit"
                    disabled={uploadingFile}
                    className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl"
                  >
                    Save Appliance
                  </button>
                </div>
              </form>

              <div className="lg:col-span-7 space-y-4">
                {groupedAppliances.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-600">
                      No household appliances saved yet. Add your washer, AC, purifier, or inverter
                      to track maintenance intervals.
                    </p>
                  </div>
                ) : (
                  groupedAppliances.map(([category, items]) => (
                    <div key={category} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-3">
                      <h3 className="font-display text-base font-bold text-slate-900">
                        {category} ({items.length})
                      </h3>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                        {items.map((app) => (
                          <div key={app.id} className="p-3.5 rounded-xl border border-slate-200 flex gap-3">
                            {app.photoUrl && (
                              <img
                                src={app.photoUrl}
                                alt={app.name}
                                className="w-16 h-16 rounded-lg object-cover border border-slate-200 shrink-0"
                              />
                            )}
                            <div className="min-w-0 flex-1">
                              <div className="flex items-start justify-between gap-2">
                                <p className="font-semibold text-sm text-slate-900 truncate">{app.name}</p>
                                <button
                                  type="button"
                                  aria-label={`Delete ${app.name}`}
                                  onClick={async () => {
                                    await apiFetch(`/api/my-home/appliances/${app.id}`, {
                                      method: 'DELETE',
                                    });
                                    loadPassport();
                                  }}
                                  className="text-slate-400 hover:text-red-600 shrink-0"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                              <p className="text-xs text-slate-500">
                                {[app.brand, app.modelNumber].filter(Boolean).join(' · ') || 'Details saved'}
                              </p>
                              {app.nextMaintenanceDate && (
                                <p className="text-[11px] text-emerald-700 font-mono mt-1">
                                  Next care: {app.nextMaintenanceDate}
                                </p>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* WARRANTY VAULT */}
          {section === 'warranties' && passport && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCreateWarranty}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <ShieldCheck className="w-5 h-5 text-emerald-600" />
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Add Private Warranty Document
                  </h2>
                </div>
                <p className="text-xs text-slate-500">
                  Uploaded warranty cards and invoices are encrypted in storage and strictly visible
                  only to your authenticated account.
                </p>

                <div>
                  <label htmlFor="war-item" className="block text-xs font-medium text-slate-700 mb-1">
                    Product / Item Name
                  </label>
                  <input
                    id="war-item"
                    type="text"
                    required
                    value={warItem}
                    onChange={(e) => setWarItem(e.target.value)}
                    placeholder="e.g. Daikin Split AC Compressor Warranty"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <input
                    type="text"
                    aria-label="Warranty brand"
                    value={warBrand}
                    onChange={(e) => setWarBrand(e.target.value)}
                    placeholder="Brand"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                  />
                  <input
                    type="text"
                    aria-label="Warranty coverage provider"
                    value={warProvider}
                    onChange={(e) => setWarProvider(e.target.value)}
                    placeholder="Provider / Store"
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                  />
                </div>

                {passport.appliances.length > 0 && (
                  <select
                    aria-label="Link to appliance"
                    value={warApplianceId}
                    onChange={(e) => setWarApplianceId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="">Link to Appliance (optional)</option>
                    {passport.appliances.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="war-pdate" className="block text-xs font-medium text-slate-700 mb-1">
                      Purchase Date
                    </label>
                    <input
                      id="war-pdate"
                      type="date"
                      value={warPurchaseDate}
                      onChange={(e) => setWarPurchaseDate(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="war-edate" className="block text-xs font-medium text-slate-700 mb-1">
                      Warranty Expiry Date
                    </label>
                    <input
                      id="war-edate"
                      type="date"
                      required
                      value={warExpiryDate}
                      onChange={(e) => setWarExpiryDate(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                </div>

                <textarea
                  rows={2}
                  value={warNotes}
                  onChange={(e) => setWarNotes(e.target.value)}
                  placeholder="Coverage terms, toll-free claim number..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={warReminder}
                    onChange={(e) => setWarReminder(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>Enable expiry reminder notifications</span>
                </label>

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-dashed border-slate-300 rounded-xl text-xs font-medium text-slate-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{warDocUrl ? 'Document Uploaded' : 'Upload Receipt / PDF'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => handlePrivateUpload(e.target.files?.[0], setWarDocUrl)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={uploadingFile}
                    className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl"
                  >
                    Save to Vault
                  </button>
                </div>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {passport.warranties.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-600">
                      Your Warranty Vault is empty. Upload purchase receipts and warranty certificates
                      to get expiry reminders before coverage ends.
                    </p>
                  </div>
                ) : (
                  passport.warranties.map((w) => (
                    <div
                      key={w.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div className="space-y-1">
                        <p className="font-display text-base font-bold text-slate-900">{w.itemName}</p>
                        <p className="text-xs text-slate-600">
                          {[w.brand, w.provider].filter(Boolean).join(' · ') || 'Warranty coverage'} ·
                          Expires <span className="font-mono font-semibold">{w.expiryDate}</span>
                        </p>
                        <p
                          className={`text-xs font-semibold ${
                            w.expiryInfo.status === 'expired'
                              ? 'text-red-700'
                              : w.expiryInfo.status === 'expiring_soon'
                                ? 'text-amber-700'
                                : 'text-emerald-700'
                          }`}
                        >
                          {w.expiryInfo.status === 'expired'
                            ? `Expired ${Math.abs(w.expiryInfo.daysRemaining)} days ago`
                            : `${w.expiryInfo.daysRemaining} days remaining`}
                        </p>
                        {w.notes && <p className="text-xs text-slate-500">{w.notes}</p>}
                      </div>

                      <div className="flex flex-wrap items-center gap-2 shrink-0">
                        {w.documentUrl && (
                          <a
                            href={w.documentUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="min-h-[36px] px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>View Document</span>
                          </a>
                        )}
                        <button
                          type="button"
                          onClick={() => handleRemindWarranty(w.id)}
                          className="min-h-[36px] px-3 py-1.5 border border-sky-200 bg-sky-50 text-sky-800 rounded-lg text-xs font-semibold inline-flex items-center gap-1"
                        >
                          <Bell className="w-3.5 h-3.5" />
                          <span>Remind Me</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete warranty ${w.itemName}`}
                          onClick={async () => {
                            await apiFetch(`/api/my-home/warranties/${w.id}`, {
                              method: 'DELETE',
                            });
                            loadPassport();
                          }}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* MAINTENANCE CALENDAR */}
          {section === 'calendar' && passport && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCreateTask}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <div className="flex items-center gap-2">
                  <CalendarClock className="w-5 h-5 text-emerald-600" />
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Schedule Maintenance Task
                  </h2>
                </div>

                <input
                  type="text"
                  required
                  aria-label="Maintenance task title"
                  value={taskTitle}
                  onChange={(e) => setTaskTitle(e.target.value)}
                  placeholder="e.g. Clean AC filters & drain tray"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                />

                {passport.appliances.length > 0 && (
                  <select
                    aria-label="Appliance for maintenance"
                    value={taskApplianceId}
                    onChange={(e) => setTaskApplianceId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="">General Home Care (no appliance linked)</option>
                    {passport.appliances.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}

                <div>
                  <label htmlFor="task-due" className="block text-xs font-medium text-slate-700 mb-1">
                    Due Date
                  </label>
                  <input
                    id="task-due"
                    type="date"
                    required
                    value={taskDueDate}
                    onChange={(e) => setTaskDueDate(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs"
                  />
                </div>

                <textarea
                  rows={2}
                  value={taskNotes}
                  onChange={(e) => setTaskNotes(e.target.value)}
                  placeholder="Checklist items, part size, or safety reminder..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />

                <label className="flex items-center gap-2 text-xs text-slate-700">
                  <input
                    type="checkbox"
                    checked={taskReminder}
                    onChange={(e) => setTaskReminder(e.target.checked)}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <span>Enable reminders</span>
                </label>

                <button
                  type="submit"
                  className="w-full min-h-[42px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl"
                >
                  Add to Maintenance Calendar
                </button>
              </form>

              <div className="lg:col-span-7 space-y-4">
                {[
                  { heading: 'Overdue Care', items: overdueTasks, accent: 'text-red-700' },
                  { heading: 'Upcoming Scheduled Care', items: upcomingTasks, accent: 'text-slate-900' },
                  { heading: 'Completed Maintenance', items: completedTasks, accent: 'text-emerald-700' },
                ].map((group) => (
                  <div key={group.heading} className="bg-white border border-slate-200 rounded-2xl p-5 space-y-2.5">
                    <h3 className={`font-display text-base font-bold ${group.accent}`}>
                      {group.heading} ({group.items.length})
                    </h3>
                    {group.items.length === 0 ? (
                      <p className="text-xs text-slate-500">None in this bucket.</p>
                    ) : (
                      <ul className="divide-y divide-slate-100">
                        {group.items.map((t) => (
                          <li key={t.id} className="py-2.5 space-y-2">
                            <div className="flex items-center justify-between gap-3">
                              <div className="flex items-start gap-2.5">
                                <button
                                  type="button"
                                  aria-label={`Toggle completion for ${t.title}`}
                                  onClick={() => handleToggleTask(t.id, t.status)}
                                  className="mt-0.5 text-emerald-600 hover:text-emerald-700"
                                >
                                  {t.status === 'completed' ? (
                                    <CheckCircle2 className="w-5 h-5" />
                                  ) : (
                                    <Circle className="w-5 h-5 text-slate-400" />
                                  )}
                                </button>
                                <div>
                                  <p
                                    className={`text-sm font-semibold ${
                                      t.status === 'completed' ? 'line-through text-slate-400' : 'text-slate-900'
                                    }`}
                                  >
                                    {t.title}
                                  </p>
                                  <p className="text-xs text-slate-500 font-mono">
                                    Due: {t.dueDate} {t.notes ? `· ${t.notes}` : ''}
                                  </p>
                                </div>
                              </div>
                              <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                                {t.status !== 'completed' && (
                                  <>
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReschedulingTaskId(t.id);
                                        setRescheduleDate(t.dueDate);
                                      }}
                                      className="px-2.5 py-1 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                    >
                                      Reschedule
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleRemindTask(t.id)}
                                      className="px-2.5 py-1 border border-slate-200 rounded-lg text-xs font-semibold text-slate-700 hover:bg-slate-50"
                                    >
                                      Remind
                                    </button>
                                  </>
                                )}
                                <button
                                  type="button"
                                  aria-label={`Delete task ${t.title}`}
                                  onClick={async () => {
                                    await apiFetch(`/api/my-home/tasks/${t.id}`, {
                                      method: 'DELETE',
                                    });
                                    loadPassport();
                                  }}
                                  className="p-1.5 text-slate-400 hover:text-red-600"
                                >
                                  <Trash2 className="w-4 h-4" />
                                </button>
                              </div>
                            </div>
                            {reschedulingTaskId === t.id && (
                              <div className="pl-7 flex flex-wrap items-center gap-2">
                                <input
                                  type="date"
                                  aria-label={`New due date for ${t.title}`}
                                  value={rescheduleDate}
                                  onChange={(e) => setRescheduleDate(e.target.value)}
                                  className="min-h-[34px] px-2.5 py-1 rounded-lg border border-slate-300 text-xs bg-white"
                                />
                                <button
                                  type="button"
                                  onClick={() => handleRescheduleTask(t.id)}
                                  className="min-h-[34px] px-3 py-1 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                                >
                                  Save Date
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setReschedulingTaskId(null);
                                    setRescheduleDate('');
                                  }}
                                  className="min-h-[34px] px-2.5 py-1 border border-slate-200 text-slate-600 text-xs font-medium rounded-lg"
                                >
                                  Cancel
                                </button>
                              </div>
                            )}
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* REPAIR HISTORY & RECEIPTS */}
          {section === 'repairs' && passport && (
            <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
              <form
                onSubmit={handleCreateRepair}
                className="lg:col-span-5 bg-white border border-slate-200 rounded-2xl p-5 space-y-3"
              >
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Log Repair & Save Private Receipt
                </h2>

                <input
                  type="text"
                  required
                  aria-label="Repair title"
                  value={repTitle}
                  onChange={(e) => setRepTitle(e.target.value)}
                  placeholder="e.g. Replaced RO sediment & carbon filters"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                />

                {passport.appliances.length > 0 && (
                  <select
                    aria-label="Appliance repaired"
                    value={repApplianceId}
                    onChange={(e) => setRepApplianceId(e.target.value)}
                    className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="">General Home Repair (no appliance linked)</option>
                    {passport.appliances.map((a) => (
                      <option key={a.id} value={a.id}>
                        {a.name}
                      </option>
                    ))}
                  </select>
                )}

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label htmlFor="rep-date" className="block text-xs font-medium text-slate-700 mb-1">
                      Service Date
                    </label>
                    <input
                      id="rep-date"
                      type="date"
                      required
                      value={repDate}
                      onChange={(e) => setRepDate(e.target.value)}
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs"
                    />
                  </div>
                  <div>
                    <label htmlFor="rep-cost" className="block text-xs font-medium text-slate-700 mb-1">
                      Cost (₹)
                    </label>
                    <input
                      id="rep-cost"
                      type="number"
                      min={0}
                      value={repCost}
                      onChange={(e) => setRepCost(e.target.value)}
                      placeholder="650"
                      className="w-full min-h-[40px] px-2.5 py-1.5 rounded-xl border border-slate-300 text-xs tabular-nums"
                    />
                  </div>
                </div>

                <input
                  type="text"
                  aria-label="Technician or DIY performer"
                  value={repPerformer}
                  onChange={(e) => setRepPerformer(e.target.value)}
                  placeholder="Performed by (e.g. DIY or Technician name)"
                  className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-sm"
                />

                <textarea
                  rows={2}
                  value={repNotes}
                  onChange={(e) => setRepNotes(e.target.value)}
                  placeholder="Parts swapped, warranty on replaced parts..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-xs"
                />

                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex items-center gap-1.5 px-3 py-2 border border-dashed border-slate-300 rounded-xl text-xs font-medium text-slate-700 cursor-pointer">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{repReceiptUrl ? 'Receipt Uploaded' : 'Upload Receipt'}</span>
                    <input
                      type="file"
                      accept="image/jpeg,image/png,image/webp,application/pdf"
                      onChange={(e) => handlePrivateUpload(e.target.files?.[0], setRepReceiptUrl)}
                      className="hidden"
                    />
                  </label>
                  <button
                    type="submit"
                    disabled={uploadingFile}
                    className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-xl"
                  >
                    Save Repair Record
                  </button>
                </div>
              </form>

              <div className="lg:col-span-7 space-y-3">
                {passport.repairs.length === 0 ? (
                  <div className="bg-white border border-slate-200 rounded-2xl p-8 text-center">
                    <p className="text-sm text-slate-600">
                      No service receipts logged yet. Record DIY fixes or technician visits to build
                      your home maintenance logbook.
                    </p>
                  </div>
                ) : (
                  passport.repairs.map((r) => (
                    <div
                      key={r.id}
                      className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="font-semibold text-sm text-slate-900">{r.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {r.serviceDate} · {r.performedBy || 'Recorded service'}
                        </p>
                        {r.notes && <p className="text-xs text-slate-600 mt-1">{r.notes}</p>}
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        {r.costInr !== null && (
                          <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                            {formatInr(r.costInr)}
                          </span>
                        )}
                        {r.receiptUrl && (
                          <a
                            href={r.receiptUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="px-3 py-1.5 border border-slate-300 rounded-lg text-xs font-semibold text-slate-800 hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            <FileText className="w-3.5 h-3.5" />
                            <span>Receipt</span>
                          </a>
                        )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>
          )}

          {/* SAVED SOLUTIONS */}
          {section === 'saved' && passport && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
              <div className="flex items-center gap-2">
                <Bookmark className="w-5 h-5 text-emerald-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Saved Useful Solutions ({passport.savedSolutions.length})
                </h2>
              </div>

              {passport.savedSolutions.length === 0 ? (
                <p className="text-sm text-slate-500 py-6 text-center">
                  Bookmark helpful Community posts or FixAI diagnostics to keep a quick offline-ready
                  reference library for your home.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {passport.savedSolutions.map((sol) => (
                    <div key={sol.id} className="p-4 rounded-xl border border-slate-200 space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-[11px] font-medium text-emerald-700">
                            {sol.categoryName} · {sol.sourceType.replace('_', ' ')}
                          </p>
                          <h3 className="font-display text-base font-bold text-slate-900 mt-0.5">
                            {sol.title}
                          </h3>
                        </div>
                        <button
                          type="button"
                          aria-label={`Remove saved solution ${sol.title}`}
                          onClick={async () => {
                            await apiFetch(`/api/solutions/saved/${sol.id}`, {
                              method: 'DELETE',
                            });
                            loadPassport();
                          }}
                          className="text-slate-400 hover:text-red-600"
                        >
                          <Trash2 className="w-4 h-4" />
                        </button>
                      </div>
                      <p className="text-xs text-slate-600 leading-relaxed whitespace-pre-line">
                        {sol.summary}
                      </p>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </>
      )}
    </div>
  );
}
