import React, { useEffect, useState } from 'react';
import { X, Star, ShieldCheck, MapPin, Clock, MessageSquare, Flag, Heart } from 'lucide-react';
import { apiFetch } from '../lib/api.ts';
import { formatInr } from '../lib/domain.ts';
import type { FixerDetailPayload } from '../types/fixgo.ts';

interface FixerDetailModalProps {
  fixerId: number;
  isFavourite?: boolean;
  onToggleFavourite?: (fixerProfileId: number) => void;
  onClose: () => void;
  onBookFixer: (fixer: {
    fixerProfileId: number;
    fixerName: string;
    serviceListingId?: number;
    listingTitle?: string;
    defaultCategoryId?: number;
  }) => void;
  onMessageFixer: (fixerProfileId: number) => void;
}

export function FixerDetailModal({
  fixerId,
  isFavourite,
  onToggleFavourite,
  onClose,
  onBookFixer,
  onMessageFixer,
}: FixerDetailModalProps) {
  const [data, setData] = useState<FixerDetailPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [reportMsg, setReportMsg] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    setLoading(true);
    apiFetch<FixerDetailPayload>(`/api/fixers/${fixerId}`)
      .then((res) => {
        if (active) setData(res);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : 'Unable to load fixer profile.');
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [fixerId]);

  const handleReportFixer = async () => {
    if (!data) return;
    try {
      await apiFetch('/api/reports', {
        method: 'POST',
        body: JSON.stringify({
          targetType: 'user',
          targetId: data.fixer.userId,
          reason: 'Profile review requested by user',
          details: `Reported fixer profile #${data.fixer.id}`,
        }),
      });
      setReportMsg('Report submitted for administrator review.');
    } catch {
      setReportMsg('Unable to submit report right now.');
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Fixer Profile Details"
      className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-sm flex items-end sm:items-center justify-center p-0 sm:p-4"
    >
      <div className="bg-white w-full sm:max-w-2xl rounded-t-3xl sm:rounded-2xl border border-slate-200 max-h-[90vh] overflow-y-auto p-6">
        <div className="flex items-start justify-between gap-4 pb-4 border-b border-slate-100">
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">
              {data ? data.fixer.professionalName : 'Fixer Profile'}
            </h2>
            {data && (
              <p className="text-xs text-slate-600 mt-1">
                {data.fixer.headline || 'Independent Repair Specialist'} ·{' '}
                {data.fixer.experienceYears} yrs experience ·{' '}
                {data.fixer.verificationStatus === 'verified'
                  ? 'Admin Verified'
                  : data.fixer.verificationStatus === 'pending'
                    ? 'Verification Pending'
                    : 'Unverified'}
              </p>
            )}
          </div>
          <div className="flex items-center gap-2">
            {data && onToggleFavourite && (
              <button
                type="button"
                aria-label={isFavourite ? 'Remove from favourites' : 'Add to favourites'}
                onClick={() => onToggleFavourite(data.fixer.id)}
                className={`min-h-[38px] px-3 py-1.5 rounded-xl border text-xs font-semibold inline-flex items-center gap-1.5 ${
                  isFavourite
                    ? 'border-rose-200 bg-rose-50 text-rose-700'
                    : 'border-slate-300 bg-white text-slate-700 hover:bg-slate-50'
                }`}
              >
                <Heart className={`w-4 h-4 ${isFavourite ? 'fill-rose-600 text-rose-600' : ''}`} />
                <span>{isFavourite ? 'Favourited' : 'Save Helper'}</span>
              </button>
            )}
            <button
              type="button"
              aria-label="Close fixer profile"
              onClick={onClose}
              className="min-h-[40px] min-w-[40px] flex items-center justify-center rounded-xl text-slate-500 hover:bg-slate-100"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {loading && (
          <div className="py-12 text-center text-sm text-slate-500">Loading fixer profile...</div>
        )}

        {error && (
          <div className="my-4 p-3 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
            {error}
          </div>
        )}

        {data && (
          <div className="mt-5 space-y-6">
            {/* Key Facts */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-sm">
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500">Rating</span>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5 flex items-center gap-1">
                  <Star className="w-4 h-4 text-amber-500 fill-amber-500" />
                  {Number(data.fixer.ratingAvg) > 0 ? data.fixer.ratingAvg : 'New'} ({data.fixer.reviewCount})
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500">Completed Jobs</span>
                <p className="font-mono font-semibold text-slate-900 tabular-nums mt-0.5">
                  {data.fixer.completedJobsCount}
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500">Availability</span>
                <p className="font-semibold text-slate-900 capitalize mt-0.5">
                  {data.fixer.availabilityStatus}
                </p>
              </div>
              <div className="p-3 bg-slate-50 rounded-xl border border-slate-200">
                <span className="text-xs text-slate-500">Trust Status</span>
                <p className="font-semibold text-slate-900 mt-0.5 flex items-center gap-1">
                  <ShieldCheck
                    className={`w-4 h-4 ${
                      data.fixer.verificationStatus === 'verified'
                        ? 'text-emerald-600'
                        : 'text-slate-400'
                    }`}
                  />
                  <span className="capitalize">{data.fixer.verificationStatus}</span>
                </p>
              </div>
            </div>

            {data.fixer.bio && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900">About</h3>
                <p className="mt-1 text-sm text-slate-600 leading-relaxed">{data.fixer.bio}</p>
              </div>
            )}

            <div className="flex flex-wrap gap-x-6 gap-y-2 text-xs text-slate-600">
              <span className="inline-flex items-center gap-1.5">
                <MapPin className="w-4 h-4 text-slate-400" />
                Areas: {data.fixer.serviceAreas.length > 0 ? data.fixer.serviceAreas.join(', ') : 'Not listed'}
              </span>
              <span className="inline-flex items-center gap-1.5">
                <Clock className="w-4 h-4 text-slate-400" />
                Hours: {data.fixer.availabilityHours}
              </span>
              {data.fixer.languagesSupported && data.fixer.languagesSupported.length > 0 && (
                <span>
                  Languages: {data.fixer.languagesSupported.join(', ')}
                </span>
              )}
            </div>

            {data.skills.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900">Skills & Categories</h3>
                <p className="mt-1 text-sm text-slate-600">
                  {data.skills.map((s) => `${s.skillName} (${s.categoryName})`).join(' · ')}
                </p>
              </div>
            )}

            {data.fixer.portfolioUrls.length > 0 && (
              <div>
                <h3 className="text-sm font-semibold text-slate-900 mb-2">Uploaded Work Portfolio</h3>
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                  {data.fixer.portfolioUrls.map((url, idx) => (
                    <div key={url} className="aspect-[4/3] rounded-xl overflow-hidden border border-slate-200 bg-slate-100">
                      <img
                        src={url}
                        alt={`Fixer work sample ${idx + 1}`}
                        referrerPolicy="no-referrer"
                        className="w-full h-full object-cover"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Published Services */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Published Services ({data.listings.length})
              </h3>
              {data.listings.length === 0 ? (
                <p className="text-xs text-slate-500">No active service listings published yet.</p>
              ) : (
                <div className="space-y-2.5">
                  {data.listings.map((listing) => (
                    <div
                      key={listing.id}
                      className="p-3.5 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">{listing.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {listing.categoryName} · {listing.serviceMode} · {listing.location}
                        </p>
                      </div>
                      <div className="flex items-center gap-3 shrink-0">
                        <span className="font-mono text-sm font-bold text-slate-900 tabular-nums">
                          {formatInr(listing.priceInr)} / {listing.pricingUnit}
                        </span>
                        <button
                          type="button"
                          onClick={() =>
                            onBookFixer({
                              fixerProfileId: data.fixer.id,
                              fixerName: data.fixer.professionalName,
                              serviceListingId: listing.id,
                              listingTitle: listing.title,
                              defaultCategoryId: listing.categoryId,
                            })
                          }
                          className="min-h-[38px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg whitespace-nowrap"
                        >
                          Book / Quote
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Real Reviews */}
            <div>
              <h3 className="text-sm font-semibold text-slate-900 mb-2">
                Customer Reviews ({data.reviews.length})
              </h3>
              {data.reviews.length === 0 ? (
                <p className="text-xs text-slate-500">
                  No verified booking reviews yet. Reviews appear after completed bookings.
                </p>
              ) : (
                <div className="space-y-2.5">
                  {data.reviews.map((rev) => (
                    <div key={rev.id} className="p-3 rounded-xl bg-slate-50 border border-slate-200">
                      <div className="flex items-center justify-between text-xs text-slate-600">
                        <span className="font-semibold text-slate-900">{rev.customerName}</span>
                        <span className="font-mono tabular-nums">{rev.rating}/5 ★</span>
                      </div>
                      <p className="mt-1 text-sm text-slate-700">{rev.comment}</p>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {reportMsg && (
              <p className="text-xs text-slate-600">{reportMsg}</p>
            )}

            <div className="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-3">
              <button
                type="button"
                onClick={handleReportFixer}
                className="text-xs text-slate-500 hover:text-red-600 inline-flex items-center gap-1"
              >
                <Flag className="w-3.5 h-3.5" />
                <span>Report profile</span>
              </button>
              <div className="flex items-center gap-2.5">
                <button
                  type="button"
                  onClick={() => onMessageFixer(data.fixer.id)}
                  className="min-h-[44px] px-4 py-2 border border-slate-300 text-slate-800 hover:bg-slate-50 text-sm font-semibold rounded-xl inline-flex items-center gap-1.5"
                >
                  <MessageSquare className="w-4 h-4" />
                  <span>Message Fixer</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    onBookFixer({
                      fixerProfileId: data.fixer.id,
                      fixerName: data.fixer.professionalName,
                    })
                  }
                  className="min-h-[44px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
                >
                  Request Booking
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
