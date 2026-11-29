import React, { useState } from 'react';
import { X, Upload, Loader2, AlertTriangle } from 'lucide-react';
import { apiFetch, ApiError, uploadMediaFile } from '../lib/api.ts';
import type { RepairRequestItem, ServiceCategory } from '../types/fixgo.ts';

interface RepairRequestModalProps {
  categories: ServiceCategory[];
  defaultLocation: string;
  targetFixer?: {
    fixerProfileId: number;
    fixerName: string;
    serviceListingId?: number;
    listingTitle?: string;
    defaultCategoryId?: number;
  } | null;
  initialRequest?: RepairRequestItem | null;
  onClose: () => void;
  onSuccess: (createdType: 'booking' | 'repair_request') => void;
}

export function RepairRequestModal({
  categories,
  defaultLocation,
  targetFixer,
  initialRequest,
  onClose,
  onSuccess,
}: RepairRequestModalProps) {
  const [categoryId, setCategoryId] = useState<number>(
    initialRequest?.categoryId || targetFixer?.defaultCategoryId || categories[0]?.id || 1
  );
  const [title, setTitle] = useState(
    initialRequest?.title || (targetFixer?.listingTitle ? `Request: ${targetFixer.listingTitle}` : '')
  );
  const [description, setDescription] = useState(initialRequest?.description || '');
  const [location, setLocation] = useState(initialRequest?.location || defaultLocation || '');
  const [assistanceMode, setAssistanceMode] = useState<'physical' | 'remote'>(
    initialRequest?.assistanceMode === 'remote' ? 'remote' : 'physical'
  );
  const [appointmentAt, setAppointmentAt] = useState('');
  const [budgetInr, setBudgetInr] = useState(
    initialRequest?.budgetInr ? String(initialRequest.budgetInr) : ''
  );
  const [urgency, setUrgency] = useState<'low' | 'normal' | 'urgent' | 'emergency'>(
    (initialRequest?.urgency as 'low' | 'normal' | 'urgent' | 'emergency') || 'normal'
  );
  const [preferredDate, setPreferredDate] = useState(initialRequest?.preferredDate || '');
  const [mediaUrls, setMediaUrls] = useState<string[]>(initialRequest?.mediaUrls || []);
  const [uploading, setUploading] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const selectedCategory = categories.find((c) => c.id === categoryId);
  const safetyTradeMatch =
    selectedCategory &&
    /electric|plumb|ac|cooling|gas|hvac/i.test(`${selectedCategory.slug} ${selectedCategory.name}`);

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    setUploading(true);
    try {
      const uploaded = await uploadMediaFile(file);
      setMediaUrls((prev) => [...prev, uploaded.url]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'File upload failed.');
    } finally {
      setUploading(false);
      e.target.value = '';
    }
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      if (targetFixer) {
        await apiFetch('/api/bookings', {
          method: 'POST',
          body: JSON.stringify({
            fixerProfileId: targetFixer.fixerProfileId,
            serviceListingId: targetFixer.serviceListingId || null,
            categoryId,
            problemTitle: title,
            problemDescription: description,
            serviceLocation: location,
            assistanceMode,
            mediaUrls,
            appointmentAt: appointmentAt || null,
          }),
        });
        onSuccess('booking');
      } else if (initialRequest) {
        await apiFetch(`/api/repair-requests/${initialRequest.id}`, {
          method: 'PATCH',
          body: JSON.stringify({
            categoryId,
            title,
            description,
            location,
            assistanceMode,
            mediaUrls,
            budgetInr: budgetInr ? Number(budgetInr) : null,
            urgency,
            preferredDate,
          }),
        });
        onSuccess('repair_request');
      } else {
        await apiFetch('/api/repair-requests', {
          method: 'POST',
          body: JSON.stringify({
            categoryId,
            title,
            description,
            location,
            assistanceMode,
            mediaUrls,
            budgetInr: budgetInr ? Number(budgetInr) : null,
            urgency,
            preferredDate,
          }),
        });
        onSuccess('repair_request');
      }
      onClose();
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Could not submit repair request.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="repair-modal-title"
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full sm:max-w-lg rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-center justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 id="repair-modal-title" className="font-display text-xl font-bold text-slate-900">
              {targetFixer
                ? `Book ${targetFixer.fixerName}`
                : initialRequest
                  ? 'Edit Repair Request'
                  : 'Submit a Repair Request'}
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              {targetFixer
                ? 'Send your problem details to receive confirmation or a custom quotation.'
                : 'Describe what needs fixing and pick physical or remote assistance.'}
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          {error && (
            <div role="alert" className="p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          <div>
            <label htmlFor="req-category" className="block text-sm font-medium text-slate-700 mb-1">
              Repair Category
            </label>
            <select
              id="req-category"
              value={categoryId}
              onChange={(e) => setCategoryId(Number(e.target.value))}
              className="w-full min-h-[44px] px-3 py-2.5 rounded-xl border border-slate-300 text-sm bg-white"
            >
              {categories.map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name}
                </option>
              ))}
            </select>
          </div>

          {safetyTradeMatch && (
            <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950 flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
              <span>
                Safety Notice: For {selectedCategory.name} issues, switch off main power, gas, or
                water isolation valves if you notice sparks, burning smells, or active leaks before
                the Fixer arrives.
              </span>
            </div>
          )}

          <div>
            <label htmlFor="req-title" className="block text-sm font-medium text-slate-700 mb-1">
              Problem summary
            </label>
            <input
              id="req-title"
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Kitchen sink tap leaking under the counter"
              className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label htmlFor="req-desc" className="block text-sm font-medium text-slate-700 mb-1">
              Detailed description
            </label>
            <textarea
              id="req-desc"
              required
              rows={3}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Explain symptoms, brand/model if applicable, and when it started..."
              className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label htmlFor="req-location" className="block text-sm font-medium text-slate-700 mb-1">
                Service Location
              </label>
              <input
                id="req-location"
                type="text"
                required
                value={location}
                onChange={(e) => setLocation(e.target.value)}
                placeholder="Neighborhood, City"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>

            <div>
              <span className="block text-sm font-medium text-slate-700 mb-1">Assistance Mode</span>
              <div className="grid grid-cols-2 gap-2">
                {(['physical', 'remote'] as const).map((mode) => (
                  <button
                    key={mode}
                    type="button"
                    onClick={() => setAssistanceMode(mode)}
                    className={`min-h-[44px] px-3 py-2 rounded-xl border text-xs font-semibold capitalize ${
                      assistanceMode === mode
                        ? 'border-emerald-600 bg-emerald-50 text-emerald-800'
                        : 'border-slate-200 text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {mode === 'physical' ? 'On-site Visit' : 'Remote Help'}
                  </button>
                ))}
              </div>
            </div>
          </div>

          {targetFixer ? (
            <div>
              <label htmlFor="req-appt" className="block text-sm font-medium text-slate-700 mb-1">
                Preferred date / time (optional)
              </label>
              <input
                id="req-appt"
                type="text"
                value={appointmentAt}
                onChange={(e) => setAppointmentAt(e.target.value)}
                placeholder="e.g. Tomorrow morning 10 AM – 12 PM"
                className="w-full min-h-[44px] px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm"
              />
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label htmlFor="req-urgency" className="block text-sm font-medium text-slate-700 mb-1">
                  Urgency
                </label>
                <select
                  id="req-urgency"
                  value={urgency}
                  onChange={(e) =>
                    setUrgency(e.target.value as 'low' | 'normal' | 'urgent' | 'emergency')
                  }
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="low">Low</option>
                  <option value="normal">Normal</option>
                  <option value="urgent">Urgent</option>
                  <option value="emergency">Emergency</option>
                </select>
              </div>
              <div>
                <label htmlFor="req-pref-date" className="block text-sm font-medium text-slate-700 mb-1">
                  Preferred Date
                </label>
                <input
                  id="req-pref-date"
                  type="date"
                  value={preferredDate}
                  onChange={(e) => setPreferredDate(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label htmlFor="req-budget" className="block text-sm font-medium text-slate-700 mb-1">
                  Budget ₹ (opt.)
                </label>
                <input
                  id="req-budget"
                  type="number"
                  min={50}
                  value={budgetInr}
                  onChange={(e) => setBudgetInr(e.target.value)}
                  placeholder="600"
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm tabular-nums"
                />
              </div>
            </div>
          )}

          <div>
            <span className="block text-sm font-medium text-slate-700 mb-1">
              Photos or short video (optional)
            </span>
            <label className="inline-flex items-center gap-2 px-3.5 py-2.5 rounded-xl border border-dashed border-slate-300 hover:border-emerald-600 text-xs font-medium text-slate-700 cursor-pointer">
              {uploading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Upload className="w-4 h-4" />}
              <span>{uploading ? 'Uploading...' : 'Attach photo or video'}</span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,image/gif,video/mp4,video/webm"
                onChange={handleFileChange}
                className="hidden"
              />
            </label>
            {mediaUrls.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {mediaUrls.map((url, idx) => (
                  <div key={url} className="relative w-16 h-16 rounded-lg overflow-hidden border border-slate-200 bg-slate-100">
                    {url.endsWith('.mp4') || url.endsWith('.webm') || url.endsWith('.mov') ? (
                      <video src={url} className="w-full h-full object-cover" />
                    ) : (
                      <img src={url} alt={`Attachment ${idx + 1}`} referrerPolicy="no-referrer" className="w-full h-full object-cover" />
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="pt-2 flex items-center justify-end gap-3">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-xl hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting || uploading}
              className="min-h-[44px] px-5 py-2 text-sm font-semibold text-white bg-emerald-600 hover:bg-emerald-700 disabled:opacity-60 rounded-xl"
            >
              {submitting
                ? 'Submitting...'
                : targetFixer
                  ? 'Send Booking Request'
                  : 'Save & Browse Fixers'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
