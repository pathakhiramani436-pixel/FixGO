import React, { useCallback, useEffect, useState } from 'react';
import {
  Search,
  Star,
  MapPin,
  ShieldCheck,
  Plus,
  Pause,
  Play,
  Trash2,
  Upload,
  MessageSquare,
  Check,
  X,
  Send,
  CreditCard,
  CheckCircle2,
  ExternalLink,
  Heart,
  RotateCcw,
  FileText,
  CalendarClock,
  AlertTriangle,
  Edit3,
} from 'lucide-react';
import { apiFetch, ApiError, uploadMediaFile } from '../lib/api.ts';
import { canPayBooking, formatInr } from '../lib/domain.ts';
import type {
  AuthUser,
  BookingItem,
  MarketplaceFixer,
  MarketplaceListing,
  OwnFixerProfile,
  RepairRequestItem,
  ServiceCategory,
} from '../types/fixgo.ts';
import { FixerDetailModal } from './FixerDetailModal.tsx';
import { RepairRequestModal } from './RepairRequestModal.tsx';
import { SandboxPaymentModal } from './SandboxPaymentModal.tsx';

interface MarketplaceViewProps {
  user: AuthUser;
  categories: ServiceCategory[];
  initialCategoryId?: number;
  initialQuery?: string;
  bookingsAsCustomer: BookingItem[];
  bookingsAsFixer: BookingItem[];
  onRefreshBookings: () => void;
  onRefreshUser: () => void;
  onBookFixer: (fixer: {
    fixerProfileId: number;
    fixerName: string;
    serviceListingId?: number;
    listingTitle?: string;
    defaultCategoryId?: number;
  }) => void;
  onMessageFixer: (fixerProfileId: number) => void;
}

export function MarketplaceView({
  user,
  categories,
  initialCategoryId,
  initialQuery,
  bookingsAsCustomer,
  bookingsAsFixer,
  onRefreshBookings,
  onRefreshUser,
  onBookFixer,
  onMessageFixer,
}: MarketplaceViewProps) {
  const [subTab, setSubTab] = useState<'discover' | 'studio' | 'bookings'>('discover');
  const [discoverMode, setDiscoverMode] = useState<'listings' | 'fixers' | 'map'>('listings');

  // Search & filters
  const [q, setQ] = useState(initialQuery || '');
  const [categoryId, setCategoryId] = useState<number | ''>(initialCategoryId || '');
  const [locationFilter, setLocationFilter] = useState('');
  const [availabilityFilter, setAvailabilityFilter] = useState('');
  const [serviceModeFilter, setServiceModeFilter] = useState('all');
  const [verifiedOnly, setVerifiedOnly] = useState(false);
  const [favouritesOnly, setFavouritesOnly] = useState(false);
  const [favouriteFixerIds, setFavouriteFixerIds] = useState<number[]>([]);
  const [maxPrice, setMaxPrice] = useState('');
  const [page, setPage] = useState(1);

  const [listings, setListings] = useState<MarketplaceListing[]>([]);
  const [fixers, setFixers] = useState<MarketplaceFixer[]>([]);
  const [totalPages, setTotalPages] = useState(1);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [selectedFixerId, setSelectedFixerId] = useState<number | null>(null);

  // Fixer Studio state
  const [ownFixer, setOwnFixer] = useState<OwnFixerProfile | null>(null);
  const [ownListings, setOwnListings] = useState<MarketplaceListing[]>([]);
  const [proName, setProName] = useState(user.fullName);
  const [headline, setHeadline] = useState('');
  const [bio, setBio] = useState('');
  const [expYears, setExpYears] = useState(1);
  const [areasText, setAreasText] = useState(user.location || '');
  const [languagesText, setLanguagesText] = useState(user.preferredLanguage || 'English');
  const [availStatus, setAvailStatus] = useState<'available' | 'busy' | 'offline'>('available');
  const [availHours, setAvailHours] = useState('Mon–Sat, 9:00 AM – 7:00 PM');
  const [portfolioUrls, setPortfolioUrls] = useState<string[]>([]);
  const [selectedSkills, setSelectedSkills] = useState<{ categoryId: number; skillName: string }[]>([]);
  const [newSkillName, setNewSkillName] = useState('');
  const [newSkillCategoryId, setNewSkillCategoryId] = useState<number>(categories[0]?.id || 1);
  const [idType, setIdType] = useState('Government ID / Aadhaar');
  const [idLast4, setIdLast4] = useState('');
  const [idDocUrl, setIdDocUrl] = useState('');
  const [certUrls, setCertUrls] = useState<string[]>([]);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [studioNotice, setStudioNotice] = useState<string | null>(null);
  const [studioError, setStudioError] = useState<string | null>(null);

  // Publish new listing form
  const [listingTitle, setListingTitle] = useState('');
  const [listingCategory, setListingCategory] = useState<number>(categories[0]?.id || 1);
  const [listingDesc, setListingDesc] = useState('');
  const [listingPrice, setListingPrice] = useState('499');
  const [listingUnit, setListingUnit] = useState<'fixed' | 'hourly' | 'inspection'>('fixed');
  const [listingMode, setListingMode] = useState<'onsite' | 'remote' | 'both'>('onsite');
  const [listingLocation, setListingLocation] = useState(user.location || '');
  const [listingImageUrl, setListingImageUrl] = useState<string | null>(null);

  // Standalone repair requests & Booking reschedule/dispute controls
  const [repairRequests, setRepairRequests] = useState<RepairRequestItem[]>([]);
  const [editingRequest, setEditingRequest] = useState<RepairRequestItem | null>(null);
  const [rescheduleBookingId, setRescheduleBookingId] = useState<number | null>(null);
  const [proposedSlotInput, setProposedSlotInput] = useState('');
  const [disputeBookingId, setDisputeBookingId] = useState<number | null>(null);
  const [disputeReasonInput, setDisputeReasonInput] = useState('');
  const [bookingActionError, setBookingActionError] = useState<string | null>(null);

  // Quotation & Review inline inputs
  const [quoteBookingId, setQuoteBookingId] = useState<number | null>(null);
  const [quoteAmount, setQuoteAmount] = useState('');
  const [quoteBreakdown, setQuoteBreakdown] = useState('');
  const [quoteDuration, setQuoteDuration] = useState('1–2 hours');
  const [quoteAppointment, setQuoteAppointment] = useState('');

  const [reviewBookingId, setReviewBookingId] = useState<number | null>(null);
  const [reviewRating, setReviewRating] = useState(5);
  const [reviewComment, setReviewComment] = useState('');
  const [payingBooking, setPayingBooking] = useState<BookingItem | null>(null);
  const [bookingPayNotice, setBookingPayNotice] = useState<string | null>(null);
  const [bookingReceiptUrl, setBookingReceiptUrl] = useState<string | null>(null);

  useEffect(() => {
    if (initialCategoryId) {
      setCategoryId(initialCategoryId);
      setSubTab('discover');
    }
  }, [initialCategoryId]);

  useEffect(() => {
    if (initialQuery !== undefined) {
      setQ(initialQuery);
      if (initialQuery) setSubTab('discover');
      setPage(1);
    }
  }, [initialQuery]);

  const loadMarketplace = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (q) params.set('q', q);
      if (categoryId) params.set('categoryId', String(categoryId));
      if (locationFilter) params.set('location', locationFilter);
      if (availabilityFilter) params.set('availability', availabilityFilter);
      if (serviceModeFilter && serviceModeFilter !== 'all') params.set('serviceMode', serviceModeFilter);
      if (verifiedOnly) params.set('verifiedOnly', 'true');
      if (maxPrice) params.set('maxPrice', maxPrice);
      params.set('page', String(page));

      const [data, favData] = await Promise.all([
        apiFetch<{
          listings: MarketplaceListing[];
          fixers: MarketplaceFixer[];
          pagination: { totalPages: number };
        }>(`/api/marketplace?${params.toString()}`),
        apiFetch<{ fixerIds: number[] }>('/api/marketplace/favourites').catch(() => ({
          fixerIds: [],
        })),
      ]);

      setListings(data.listings);
      setFixers(data.fixers);
      setFavouriteFixerIds(favData.fixerIds || []);
      setTotalPages(data.pagination.totalPages);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load marketplace.');
    } finally {
      setLoading(false);
    }
  }, [
    q,
    categoryId,
    locationFilter,
    availabilityFilter,
    serviceModeFilter,
    verifiedOnly,
    maxPrice,
    page,
  ]);

  const loadStudio = useCallback(async () => {
    try {
      const [profRes, listRes] = await Promise.all([
        apiFetch<{
          fixerProfile: OwnFixerProfile | null;
          skills: { categoryId: number; skillName: string }[];
        }>('/api/fixer/profile'),
        apiFetch<{ listings: MarketplaceListing[] }>('/api/fixer/listings'),
      ]);
      if (profRes.fixerProfile) {
        const fp = profRes.fixerProfile;
        setOwnFixer(fp);
        setProName(fp.professionalName);
        setHeadline(fp.headline);
        setBio(fp.bio);
        setExpYears(fp.experienceYears);
        setAreasText(fp.serviceAreas.join(', '));
        setLanguagesText((fp.languagesSupported || ['English']).join(', '));
        setAvailStatus(fp.availabilityStatus);
        setAvailHours(fp.availabilityHours);
        setPortfolioUrls(fp.portfolioUrls || []);
        setSelectedSkills(profRes.skills);
        if (fp.verificationDocs) {
          setIdType(fp.verificationDocs.idType || 'Government ID / Aadhaar');
          setIdLast4(fp.verificationDocs.idNumberLast4 || '');
          setIdDocUrl(fp.verificationDocs.idDocumentUrl || '');
          setCertUrls(fp.verificationDocs.certificateUrls || []);
        }
      }
      setOwnListings(listRes.listings);
    } catch (err) {
      console.error('Studio load error:', err);
    }
  }, []);

  const loadRepairRequests = useCallback(async () => {
    try {
      const res = await apiFetch<{ repairRequests: RepairRequestItem[] }>('/api/repair-requests');
      setRepairRequests(res.repairRequests || []);
    } catch {
      // ignore background refresh failures
    }
  }, []);

  useEffect(() => {
    loadMarketplace();
    loadRepairRequests();
  }, [loadMarketplace, loadRepairRequests]);

  useEffect(() => {
    if (subTab === 'studio') loadStudio();
    if (subTab === 'bookings') loadRepairRequests();
  }, [subTab, loadStudio, loadRepairRequests]);

  const handleSaveFixerProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setStudioError(null);
    setStudioNotice(null);
    try {
      const serviceAreas = areasText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);
      const languagesSupported = languagesText
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean);

      const res = await apiFetch<{ fixerProfile: OwnFixerProfile }>('/api/fixer/profile', {
        method: 'PUT',
        body: JSON.stringify({
          professionalName: proName,
          headline,
          bio,
          experienceYears: Number(expYears) || 0,
          serviceAreas,
          languagesSupported,
          availabilityStatus: availStatus,
          availabilityHours: availHours,
          portfolioUrls,
          skills: selectedSkills,
        }),
      });
      setOwnFixer(res.fixerProfile);
      setStudioNotice('Fixer profile saved to database.');
      onRefreshUser();
      loadMarketplace();
    } catch (err) {
      setStudioError(err instanceof ApiError ? err.message : 'Failed to save fixer profile.');
    }
  };

  const handleToggleFavourite = async (fixerProfileId: number) => {
    const res = await apiFetch<{ favourited: boolean }>(
      `/api/marketplace/favourites/${fixerProfileId}`,
      { method: 'POST' }
    );
    setFavouriteFixerIds((prev) =>
      res.favourited
        ? Array.from(new Set([...prev, fixerProfileId]))
        : prev.filter((id) => id !== fixerProfileId)
    );
  };

  const handleRequestVerification = async () => {
    setStudioError(null);
    setStudioNotice(null);
    if (!idDocUrl) {
      setStudioError('Please upload your Government ID image or PDF before submitting.');
      return;
    }
    try {
      const res = await apiFetch<{ fixerProfile: OwnFixerProfile }>('/api/fixer/request-verification', {
        method: 'POST',
        body: JSON.stringify({
          idType,
          idNumberLast4: idLast4.trim(),
          idDocumentUrl: idDocUrl,
          certificateUrls: certUrls,
        }),
      });
      setOwnFixer(res.fixerProfile);
      setStudioNotice('Verification credentials submitted for administrator review.');
    } catch (err) {
      setStudioError(err instanceof ApiError ? err.message : 'Could not request verification.');
    }
  };

  const handlePublishListing = async (e: React.FormEvent) => {
    e.preventDefault();
    setStudioError(null);
    setStudioNotice(null);
    try {
      await apiFetch('/api/fixer/listings', {
        method: 'POST',
        body: JSON.stringify({
          categoryId: listingCategory,
          title: listingTitle,
          description: listingDesc,
          priceInr: Number(listingPrice),
          pricingUnit: listingUnit,
          serviceMode: listingMode,
          location: listingLocation,
          imageUrl: listingImageUrl,
        }),
      });
      setListingTitle('');
      setListingDesc('');
      setListingImageUrl(null);
      setStudioNotice('Service listing published to the live marketplace.');
      loadStudio();
      loadMarketplace();
    } catch (err) {
      setStudioError(err instanceof ApiError ? err.message : 'Could not publish service.');
    }
  };

  const handleToggleListing = async (listing: MarketplaceListing) => {
    await apiFetch(`/api/fixer/listings/${listing.id}`, {
      method: 'PATCH',
      body: JSON.stringify({ isActive: !listing.isActive }),
    });
    loadStudio();
    loadMarketplace();
  };

  const handleDeleteListing = async (id: number) => {
    await apiFetch(`/api/fixer/listings/${id}`, { method: 'DELETE' });
    loadStudio();
    loadMarketplace();
  };

  const handleBookingStatus = async (
    bookingId: number,
    status: string,
    extra?: { proposedAppointmentAt?: string; disputeReason?: string }
  ) => {
    setBookingActionError(null);
    try {
      await apiFetch(`/api/bookings/${bookingId}/status`, {
        method: 'PATCH',
        body: JSON.stringify({ status, ...extra }),
      });
      setRescheduleBookingId(null);
      setProposedSlotInput('');
      setDisputeBookingId(null);
      setDisputeReasonInput('');
      onRefreshBookings();
    } catch (err) {
      setBookingActionError(
        err instanceof ApiError ? err.message : 'Could not update booking status.'
      );
    }
  };

  const handleCancelRepairRequest = async (id: number) => {
    setBookingActionError(null);
    try {
      await apiFetch(`/api/repair-requests/${id}/cancel`, { method: 'POST' });
      loadRepairRequests();
    } catch (err) {
      setBookingActionError(
        err instanceof ApiError ? err.message : 'Could not cancel repair request.'
      );
    }
  };

  const handleSendQuotation = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!quoteBookingId) return;
    await apiFetch(`/api/bookings/${quoteBookingId}/quotations`, {
      method: 'POST',
      body: JSON.stringify({
        amountInr: Number(quoteAmount),
        breakdown: quoteBreakdown,
        estimatedDuration: quoteDuration,
        appointmentAt: quoteAppointment || undefined,
      }),
    });
    setQuoteBookingId(null);
    setQuoteAmount('');
    setQuoteBreakdown('');
    onRefreshBookings();
  };

  const handleSubmitReview = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!reviewBookingId) return;
    await apiFetch(`/api/bookings/${reviewBookingId}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating: reviewRating, comment: reviewComment }),
    });
    setReviewBookingId(null);
    setReviewComment('');
    onRefreshBookings();
    loadMarketplace();
  };

  const displayedListings = favouritesOnly
    ? listings.filter((l) => favouriteFixerIds.includes(l.fixerProfileId))
    : listings;
  const displayedFixers = favouritesOnly
    ? fixers.filter((f) => favouriteFixerIds.includes(f.id))
    : fixers;

  const areaBuckets = React.useMemo(() => {
    const map = new Map<
      string,
      {
        area: string;
        listingsCount: number;
        fixerIds: Set<number>;
        verifiedFixerIds: Set<number>;
        minPrice: number | null;
        maxPrice: number | null;
        categories: Set<string>;
      }
    >();
    const touch = (rawArea: string) => {
      const label = rawArea.trim() || 'Unspecified Area';
      const key = label.toLowerCase();
      if (!map.has(key)) {
        map.set(key, {
          area: label,
          listingsCount: 0,
          fixerIds: new Set(),
          verifiedFixerIds: new Set(),
          minPrice: null,
          maxPrice: null,
          categories: new Set(),
        });
      }
      return map.get(key)!;
    };
    for (const l of displayedListings) {
      const b = touch(l.location);
      b.listingsCount += 1;
      b.fixerIds.add(l.fixerProfileId);
      if (l.fixerVerification === 'verified') b.verifiedFixerIds.add(l.fixerProfileId);
      if (l.categoryName) b.categories.add(l.categoryName);
      b.minPrice = b.minPrice === null ? l.priceInr : Math.min(b.minPrice, l.priceInr);
      b.maxPrice = b.maxPrice === null ? l.priceInr : Math.max(b.maxPrice, l.priceInr);
    }
    for (const f of displayedFixers) {
      const areas = f.serviceAreas.length > 0 ? f.serviceAreas : ['General Service Area'];
      for (const a of areas) {
        const b = touch(a);
        b.fixerIds.add(f.id);
        if (f.verificationStatus === 'verified') b.verifiedFixerIds.add(f.id);
      }
    }
    return Array.from(map.values()).sort(
      (a, b) => b.fixerIds.size + b.listingsCount - (a.fixerIds.size + a.listingsCount)
    );
  }, [displayedListings, displayedFixers]);

  return (
    <div className="max-w-7xl mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6">
      {/* Sub-navigation */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-bold text-slate-900">
            Fixer Marketplace
          </h1>
          <p className="text-sm text-slate-600 mt-0.5">
            Discover registered repair specialists, publish your services, and manage bookings.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-xl self-start">
          {[
            { id: 'discover', label: 'Discover' },
            { id: 'studio', label: 'Fixer Studio' },
            { id: 'bookings', label: `My Bookings (${bookingsAsCustomer.length})` },
          ].map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setSubTab(tab.id as 'discover' | 'studio' | 'bookings')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs sm:text-sm font-semibold rounded-lg transition-colors whitespace-nowrap shrink-0 ${
                subTab === tab.id
                  ? 'bg-white text-slate-900 shadow-sm'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* DISCOVER TAB */}
      {subTab === 'discover' && (
        <div className="space-y-6">
          {/* Search & Filters */}
          <div className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-5 relative">
                <Search className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2" />
                <input
                  type="search"
                  aria-label="Search fixers, skills, or services"
                  value={q}
                  onChange={(e) => {
                    setQ(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Search fixers, skills, or services..."
                  className="w-full min-h-[44px] pl-10 pr-3.5 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="md:col-span-3">
                <select
                  aria-label="Filter by category"
                  value={categoryId}
                  onChange={(e) => {
                    setCategoryId(e.target.value ? Number(e.target.value) : '');
                    setPage(1);
                  }}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">All Categories</option>
                  {categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="md:col-span-2">
                <input
                  type="text"
                  aria-label="Filter by location"
                  value={locationFilter}
                  onChange={(e) => {
                    setLocationFilter(e.target.value);
                    setPage(1);
                  }}
                  placeholder="Location..."
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="md:col-span-2">
                <select
                  aria-label="Filter by availability"
                  value={availabilityFilter}
                  onChange={(e) => setAvailabilityFilter(e.target.value)}
                  className="w-full min-h-[44px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                >
                  <option value="">Any Availability</option>
                  <option value="available">Available Now</option>
                  <option value="busy">Busy</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-3">
                <select
                  aria-label="Service mode"
                  value={serviceModeFilter}
                  onChange={(e) => setServiceModeFilter(e.target.value)}
                  className="min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs font-medium bg-white"
                >
                  <option value="all">On-site & Remote</option>
                  <option value="onsite">On-site Only</option>
                  <option value="remote">Remote Only</option>
                </select>

                <input
                  type="number"
                  aria-label="Max price in INR"
                  value={maxPrice}
                  onChange={(e) => setMaxPrice(e.target.value)}
                  placeholder="Max price ₹"
                  className="w-32 min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-200 text-xs tabular-nums"
                />

                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={verifiedOnly}
                    onChange={(e) => {
                      setVerifiedOnly(e.target.checked);
                      setPage(1);
                    }}
                    className="rounded border-slate-300 text-emerald-600"
                  />
                  <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                  <span>Verified Fixers Only</span>
                </label>

                <label className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-700 cursor-pointer">
                  <input
                    type="checkbox"
                    checked={favouritesOnly}
                    onChange={(e) => setFavouritesOnly(e.target.checked)}
                    className="rounded border-slate-300 text-rose-600"
                  />
                  <Heart className="w-3.5 h-3.5 text-rose-600" />
                  <span>Favourites ({favouriteFixerIds.length})</span>
                </label>
              </div>

              <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-lg">
                <button
                  type="button"
                  onClick={() => setDiscoverMode('listings')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    discoverMode === 'listings' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Service Listings ({displayedListings.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDiscoverMode('fixers')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md ${
                    discoverMode === 'fixers' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  Fixer Profiles ({displayedFixers.length})
                </button>
                <button
                  type="button"
                  onClick={() => setDiscoverMode('map')}
                  className={`px-3 py-1.5 text-xs font-semibold rounded-md inline-flex items-center gap-1 ${
                    discoverMode === 'map' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                  }`}
                >
                  <MapPin className="w-3.5 h-3.5" />
                  <span>Area Map ({areaBuckets.length})</span>
                </button>
              </div>
            </div>
          </div>

          {error && (
            <div className="p-4 rounded-xl bg-red-50 border border-red-200 text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {[1, 2, 3].map((n) => (
                <div key={n} className="h-56 bg-white border border-slate-200 rounded-2xl animate-pulse p-5" />
              ))}
            </div>
          ) : discoverMode === 'listings' ? (
            displayedListings.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                <h3 className="font-display text-lg font-bold text-slate-900">
                  No matching service listings yet
                </h3>
                <p className="mt-1 text-sm text-slate-600 max-w-md mx-auto">
                  FixGo only displays real services published by registered fixers. Try clearing your
                  filters or publish your own service in Fixer Studio.
                </p>
                <div className="mt-4 flex flex-wrap justify-center gap-3">
                  <button
                    type="button"
                    onClick={() => {
                      setQ('');
                      setCategoryId('');
                      setLocationFilter('');
                      setAvailabilityFilter('');
                      setVerifiedOnly(false);
                      setFavouritesOnly(false);
                      setMaxPrice('');
                    }}
                    className="min-h-[40px] px-4 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-700 hover:bg-slate-50"
                  >
                    Clear Filters
                  </button>
                  <button
                    type="button"
                    onClick={() => setSubTab('studio')}
                    className="min-h-[40px] px-4 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold"
                  >
                    Publish a Service
                  </button>
                </div>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
                  {displayedListings.map((item) => {
                    const isFav = favouriteFixerIds.includes(item.fixerProfileId);
                    return (
                    <article
                      key={item.id}
                      className="bg-white border border-slate-200 rounded-2xl overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        {item.imageUrl && (
                          <div className="aspect-[16/9] bg-slate-100 overflow-hidden">
                            <img
                              src={item.imageUrl}
                              alt={item.title}
                              referrerPolicy="no-referrer"
                              className="w-full h-full object-cover"
                            />
                          </div>
                        )}
                        <div className="p-5">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-xs text-slate-500">
                              {item.categoryName} · {item.serviceMode} · {item.location}
                            </p>
                            <button
                              type="button"
                              aria-label={isFav ? `Unfavourite ${item.fixerName}` : `Favourite ${item.fixerName}`}
                              onClick={() => handleToggleFavourite(item.fixerProfileId)}
                              className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                            >
                              <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-600 text-rose-600' : ''}`} />
                            </button>
                          </div>
                          <h3 className="mt-1 font-display text-lg font-bold text-slate-900">
                            {item.title}
                          </h3>
                          <p className="mt-1.5 text-sm text-slate-600 line-clamp-2">
                            {item.description}
                          </p>

                          <div className="mt-4 pt-3 border-t border-slate-100 flex items-center justify-between gap-2 text-xs">
                            <button
                              type="button"
                              onClick={() => setSelectedFixerId(item.fixerProfileId)}
                              className="text-left hover:underline font-semibold text-slate-900 flex items-center gap-1"
                            >
                              <span>{item.fixerName}</span>
                              {item.fixerVerification === 'verified' && (
                                <ShieldCheck className="w-3.5 h-3.5 text-emerald-600" />
                              )}
                            </button>
                            <span className="font-mono text-slate-600 tabular-nums flex items-center gap-1">
                              <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                              {Number(item.fixerRating) > 0 ? item.fixerRating : 'New'} ({item.fixerReviewCount})
                            </span>
                          </div>
                        </div>
                      </div>

                      <div className="px-5 py-3.5 bg-slate-50 border-t border-slate-200 flex items-center justify-between gap-3">
                        <span className="font-mono text-base font-bold text-slate-900 tabular-nums">
                          {formatInr(item.priceInr)}
                          <span className="text-xs font-normal text-slate-500">
                            {' '}
                            / {item.pricingUnit}
                          </span>
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedFixerId(item.fixerProfileId)}
                            className="min-h-[38px] px-3 py-1.5 border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700 rounded-lg"
                          >
                            Profile
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              onBookFixer({
                                fixerProfileId: item.fixerProfileId,
                                fixerName: item.fixerName,
                                serviceListingId: item.id,
                                listingTitle: item.title,
                                defaultCategoryId: item.categoryId,
                              })
                            }
                            className="min-h-[38px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                          >
                            Book
                          </button>
                        </div>
                      </div>
                    </article>
                    );
                  })}
                </div>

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
              </>
            )
          ) : discoverMode === 'map' ? (
            areaBuckets.length === 0 ? (
              <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
                <h3 className="font-display text-lg font-bold text-slate-900">
                  No service coverage zones match your filters
                </h3>
                <p className="mt-1 text-sm text-slate-600">
                  Coverage zones appear automatically from real fixer service areas and active listings.
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
                {areaBuckets.map((bucket) => (
                  <div
                    key={bucket.area}
                    className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <div className="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center shrink-0">
                            <MapPin className="w-4 h-4" />
                          </div>
                          <div>
                            <h3 className="font-display text-base font-bold text-slate-900">
                              {bucket.area}
                            </h3>
                            <p className="text-xs text-slate-500 tabular-nums">
                              {bucket.fixerIds.size} fixer{bucket.fixerIds.size === 1 ? '' : 's'} ·{' '}
                              {bucket.listingsCount} active service{bucket.listingsCount === 1 ? '' : 's'}
                            </p>
                          </div>
                        </div>
                        {bucket.verifiedFixerIds.size > 0 && (
                          <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700">
                            <ShieldCheck className="w-3.5 h-3.5" />
                            {bucket.verifiedFixerIds.size} verified
                          </span>
                        )}
                      </div>

                      {bucket.minPrice !== null && bucket.maxPrice !== null && (
                        <p className="mt-3 text-xs font-mono text-slate-700 tabular-nums">
                          Price range: {formatInr(bucket.minPrice)}
                          {bucket.maxPrice !== bucket.minPrice ? ` – ${formatInr(bucket.maxPrice)}` : ''}
                        </p>
                      )}
                      {bucket.categories.size > 0 && (
                        <p className="mt-1.5 text-xs text-slate-600 line-clamp-2">
                          Trades: {Array.from(bucket.categories).join(' · ')}
                        </p>
                      )}
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        setLocationFilter(bucket.area);
                        setPage(1);
                        setDiscoverMode('listings');
                      }}
                      className="w-full min-h-[38px] px-3 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-xl"
                    >
                      Filter to Area
                    </button>
                  </div>
                ))}
              </div>
            )
          ) : displayedFixers.length === 0 ? (
            <div className="bg-white border border-slate-200 rounded-2xl p-10 text-center">
              <h3 className="font-display text-lg font-bold text-slate-900">
                No registered fixers match your filters
              </h3>
              <p className="mt-1 text-sm text-slate-600">
                Real fixer profiles appear here automatically as specialists register on FixGo.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {displayedFixers.map((f) => {
                const isFav = favouriteFixerIds.includes(f.id);
                return (
                <div
                  key={f.id}
                  className="bg-white border border-slate-200 rounded-2xl p-5 flex flex-col justify-between"
                >
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <h3 className="font-display text-lg font-bold text-slate-900 flex items-center gap-1.5">
                          <span>{f.professionalName}</span>
                          {f.verificationStatus === 'verified' && (
                            <ShieldCheck className="w-4 h-4 text-emerald-600" />
                          )}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          {f.experienceYears} yrs exp · {f.availabilityStatus}
                        </p>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          aria-label={isFav ? `Unfavourite ${f.professionalName}` : `Favourite ${f.professionalName}`}
                          onClick={() => handleToggleFavourite(f.id)}
                          className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                        >
                          <Heart className={`w-4 h-4 ${isFav ? 'fill-rose-600 text-rose-600' : ''}`} />
                        </button>
                        <span className="font-mono text-xs font-semibold text-slate-800 tabular-nums flex items-center gap-1">
                          <Star className="w-3.5 h-3.5 text-amber-500 fill-amber-500" />
                          {Number(f.ratingAvg) > 0 ? f.ratingAvg : 'New'}
                        </span>
                      </div>
                    </div>
                    {f.headline && (
                      <p className="mt-2 text-sm text-slate-600">{f.headline}</p>
                    )}
                    <p className="mt-2 text-xs text-slate-500 flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5" />
                      {f.serviceAreas.join(', ') || 'Location not specified'}
                    </p>
                    {f.languagesSupported && f.languagesSupported.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500">
                        Languages: {f.languagesSupported.join(', ')}
                      </p>
                    )}
                    {f.skills.length > 0 && (
                      <p className="mt-2 text-xs text-slate-600">
                        Skills: {f.skills.map((s) => s.skillName).join(' · ')}
                      </p>
                    )}
                  </div>

                  <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setSelectedFixerId(f.id)}
                      className="flex-1 min-h-[40px] px-3 py-2 border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 hover:bg-slate-50"
                    >
                      View Profile
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        onBookFixer({
                          fixerProfileId: f.id,
                          fixerName: f.professionalName,
                        })
                      }
                      className="flex-1 min-h-[40px] px-3 py-2 bg-emerald-600 hover:bg-emerald-700 text-white rounded-xl text-xs font-semibold"
                    >
                      Request Quote
                    </button>
                  </div>
                </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* FIXER STUDIO TAB */}
      {subTab === 'studio' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          {/* Left: Fixer Profile & Skills */}
          <div className="lg:col-span-6 space-y-6">
            <form
              onSubmit={handleSaveFixerProfile}
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h2 className="font-display text-lg font-bold text-slate-900">
                    Fixer Professional Profile
                  </h2>
                  <p className="text-xs text-slate-500 mt-0.5">
                    No resume required. Share your practical skills and service areas.
                  </p>
                </div>
                {ownFixer && (
                  <span className="text-xs font-semibold text-slate-700 capitalize">
                    Status: {ownFixer.verificationStatus}
                  </span>
                )}
              </div>

              {studioError && (
                <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {studioError}
                </div>
              )}
              {studioNotice && (
                <div className="p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800">
                  {studioNotice}
                </div>
              )}

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fp-name" className="block text-xs font-medium text-slate-700 mb-1">
                    Professional Name
                  </label>
                  <input
                    id="fp-name"
                    type="text"
                    required
                    value={proName}
                    onChange={(e) => setProName(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="fp-exp" className="block text-xs font-medium text-slate-700 mb-1">
                    Experience (years)
                  </label>
                  <input
                    id="fp-exp"
                    type="number"
                    min={0}
                    max={60}
                    value={expYears}
                    onChange={(e) => setExpYears(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm tabular-nums"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="fp-headline" className="block text-xs font-medium text-slate-700 mb-1">
                  Specialty Headline
                </label>
                <input
                  id="fp-headline"
                  type="text"
                  value={headline}
                  onChange={(e) => setHeadline(e.target.value)}
                  placeholder="e.g. Certified Appliance & Inverter Technician"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div>
                <label htmlFor="fp-bio" className="block text-xs font-medium text-slate-700 mb-1">
                  Work Overview
                </label>
                <textarea
                  id="fp-bio"
                  rows={2}
                  value={bio}
                  onChange={(e) => setBio(e.target.value)}
                  placeholder="Tools you carry, brands you service, warranty offered..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fp-areas" className="block text-xs font-medium text-slate-700 mb-1">
                    Service Areas (comma-separated)
                  </label>
                  <input
                    id="fp-areas"
                    type="text"
                    value={areasText}
                    onChange={(e) => setAreasText(e.target.value)}
                    placeholder="Indiranagar, Koramangala, Bengaluru"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="fp-avail" className="block text-xs font-medium text-slate-700 mb-1">
                    Current Availability
                  </label>
                  <select
                    id="fp-avail"
                    value={availStatus}
                    onChange={(e) =>
                      setAvailStatus(e.target.value as 'available' | 'busy' | 'offline')
                    }
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    <option value="available">Available</option>
                    <option value="busy">Busy</option>
                    <option value="offline">Offline</option>
                  </select>
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="fp-hours" className="block text-xs font-medium text-slate-700 mb-1">
                    Working Hours
                  </label>
                  <input
                    id="fp-hours"
                    type="text"
                    value={availHours}
                    onChange={(e) => setAvailHours(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
                <div>
                  <label htmlFor="fp-languages" className="block text-xs font-medium text-slate-700 mb-1">
                    Languages Supported (comma-separated)
                  </label>
                  <input
                    id="fp-languages"
                    type="text"
                    value={languagesText}
                    onChange={(e) => setLanguagesText(e.target.value)}
                    placeholder="English, Hindi, Kannada"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              {/* Skills editor */}
              <div className="pt-2 border-t border-slate-100">
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Skills & Categories
                </span>
                <div className="flex flex-wrap gap-2 mb-2">
                  <select
                    aria-label="Skill category"
                    value={newSkillCategoryId}
                    onChange={(e) => setNewSkillCategoryId(Number(e.target.value))}
                    className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                  <input
                    type="text"
                    value={newSkillName}
                    onChange={(e) => setNewSkillName(e.target.value)}
                    placeholder="Add skill (e.g. Split AC)"
                    className="flex-1 min-w-[140px] min-h-[38px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (!newSkillName.trim()) return;
                      setSelectedSkills((prev) => [
                        ...prev,
                        { categoryId: newSkillCategoryId, skillName: newSkillName.trim() },
                      ]);
                      setNewSkillName('');
                    }}
                    className="min-h-[38px] px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                  >
                    Add
                  </button>
                </div>
                {selectedSkills.length > 0 && (
                  <div className="flex flex-wrap gap-2 text-xs text-slate-700">
                    {selectedSkills.map((sk, idx) => (
                      <span key={`${sk.skillName}-${idx}`} className="inline-flex items-center gap-1 bg-slate-100 px-2.5 py-1 rounded-lg">
                        {sk.skillName}
                        <button
                          type="button"
                          aria-label={`Remove ${sk.skillName}`}
                          onClick={() =>
                            setSelectedSkills((prev) => prev.filter((_, i) => i !== idx))
                          }
                          className="text-slate-500 hover:text-red-600"
                        >
                          ×
                        </button>
                      </span>
                    ))}
                  </div>
                )}
              </div>

              {/* Portfolio Upload */}
              <div>
                <span className="block text-xs font-medium text-slate-700 mb-1.5">
                  Work Portfolio Photos
                </span>
                <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-700 cursor-pointer hover:border-emerald-600">
                  <Upload className="w-4 h-4" />
                  <span>Upload work photo</span>
                  <input
                    type="file"
                    accept="image/jpeg,image/png,image/webp"
                    onChange={async (e) => {
                      const file = e.target.files?.[0];
                      if (!file) return;
                      const up = await uploadMediaFile(file);
                      setPortfolioUrls((prev) => [...prev, up.url]);
                    }}
                    className="hidden"
                  />
                </label>
                {portfolioUrls.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {portfolioUrls.map((url) => (
                      <img
                        key={url}
                        src={url}
                        alt="Portfolio upload"
                        referrerPolicy="no-referrer"
                        className="w-14 h-14 rounded-lg object-cover border border-slate-200"
                      />
                    ))}
                  </div>
                )}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
                <button
                  type="submit"
                  className="min-h-[42px] px-5 py-2 bg-emerald-600 hover:bg-emerald-700 text-white text-sm font-semibold rounded-xl"
                >
                  Save Fixer Profile
                </button>
              </div>
            </form>

            {/* Verification Documents & Admin Review Submission */}
            {ownFixer && (
              <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4">
                <div className="flex items-center justify-between gap-2">
                  <div className="flex items-center gap-2">
                    <ShieldCheck
                      className={`w-5 h-5 ${
                        ownFixer.verificationStatus === 'verified'
                          ? 'text-emerald-600'
                          : 'text-amber-600'
                      }`}
                    />
                    <h2 className="font-display text-lg font-bold text-slate-900">
                      Technician Verification
                    </h2>
                  </div>
                  <span className="text-xs font-semibold capitalize px-2.5 py-1 rounded-lg bg-slate-100 text-slate-800">
                    {ownFixer.verificationStatus}
                  </span>
                </div>

                {ownFixer.verificationNotes && (
                  <div className="p-3 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-950">
                    <span className="font-semibold">Admin Feedback: </span>
                    {ownFixer.verificationNotes}
                  </div>
                )}

                {ownFixer.verificationStatus !== 'verified' && (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label htmlFor="ver-idtype" className="block text-xs font-medium text-slate-700 mb-1">
                          ID Document Type
                        </label>
                        <select
                          id="ver-idtype"
                          value={idType}
                          onChange={(e) => setIdType(e.target.value)}
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 text-xs bg-white"
                        >
                          <option value="Government ID / Aadhaar">Government ID / Aadhaar</option>
                          <option value="PAN Card">PAN Card</option>
                          <option value="Driving License">Driving License</option>
                          <option value="Passport">Passport</option>
                          <option value="Trade License">Trade License</option>
                        </select>
                      </div>
                      <div>
                        <label htmlFor="ver-last4" className="block text-xs font-medium text-slate-700 mb-1">
                          ID Number (Last 4 chars)
                        </label>
                        <input
                          id="ver-last4"
                          type="text"
                          maxLength={8}
                          value={idLast4}
                          onChange={(e) => setIdLast4(e.target.value)}
                          placeholder="e.g. 4821"
                          className="w-full min-h-[40px] px-3 py-1.5 rounded-xl border border-slate-300 font-mono text-xs"
                        />
                      </div>
                    </div>

                    <div className="flex flex-wrap gap-2.5">
                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-700 cursor-pointer hover:border-emerald-600">
                        <FileText className="w-4 h-4" />
                        <span>{idDocUrl ? 'ID Document Attached' : 'Upload ID (Image / PDF)'}</span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setUploadingDoc(true);
                            try {
                              const up = await uploadMediaFile(file);
                              setIdDocUrl(up.url);
                            } finally {
                              setUploadingDoc(false);
                            }
                          }}
                          className="hidden"
                        />
                      </label>

                      <label className="inline-flex items-center gap-2 px-3 py-2 rounded-xl border border-dashed border-slate-300 text-xs font-medium text-slate-700 cursor-pointer hover:border-emerald-600">
                        <Upload className="w-4 h-4" />
                        <span>
                          {certUrls.length > 0
                            ? `${certUrls.length} Certificate(s) Attached`
                            : 'Upload Trade Certification (optional)'}
                        </span>
                        <input
                          type="file"
                          accept="image/jpeg,image/png,image/webp,application/pdf"
                          onChange={async (e) => {
                            const file = e.target.files?.[0];
                            if (!file) return;
                            setUploadingDoc(true);
                            try {
                              const up = await uploadMediaFile(file);
                              setCertUrls((prev) => [...prev, up.url]);
                            } finally {
                              setUploadingDoc(false);
                            }
                          }}
                          className="hidden"
                        />
                      </label>
                    </div>

                    <button
                      type="button"
                      disabled={uploadingDoc}
                      onClick={handleRequestVerification}
                      className="min-h-[40px] px-4 py-2 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-xl"
                    >
                      {uploadingDoc
                        ? 'Uploading...'
                        : ownFixer.verificationStatus === 'pending'
                          ? 'Update Submitted Verification Docs'
                          : 'Submit Credentials for Admin Verification'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* Publish New Service Listing */}
            <form
              onSubmit={handlePublishListing}
              className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6 space-y-4"
            >
              <div className="flex items-center gap-2">
                <Plus className="w-5 h-5 text-emerald-600" />
                <h2 className="font-display text-lg font-bold text-slate-900">
                  Publish Service Listing
                </h2>
              </div>

              <div>
                <label htmlFor="sl-title" className="block text-xs font-medium text-slate-700 mb-1">
                  Service Title
                </label>
                <input
                  id="sl-title"
                  type="text"
                  required
                  value={listingTitle}
                  onChange={(e) => setListingTitle(e.target.value)}
                  placeholder="e.g. Split AC Deep Cleaning & Gas Check"
                  className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label htmlFor="sl-cat" className="block text-xs font-medium text-slate-700 mb-1">
                    Category
                  </label>
                  <select
                    id="sl-cat"
                    value={listingCategory}
                    onChange={(e) => setListingCategory(Number(e.target.value))}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {categories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label htmlFor="sl-loc" className="block text-xs font-medium text-slate-700 mb-1">
                    Service Location
                  </label>
                  <input
                    id="sl-loc"
                    type="text"
                    required
                    value={listingLocation}
                    onChange={(e) => setListingLocation(e.target.value)}
                    placeholder="Bengaluru"
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>

              <div>
                <label htmlFor="sl-desc" className="block text-xs font-medium text-slate-700 mb-1">
                  What is included
                </label>
                <textarea
                  id="sl-desc"
                  required
                  rows={2}
                  value={listingDesc}
                  onChange={(e) => setListingDesc(e.target.value)}
                  placeholder="Describe inspection scope, tools, and parts policy..."
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>

              <div className="grid grid-cols-3 gap-2.5">
                <div>
                  <label htmlFor="sl-price" className="block text-xs font-medium text-slate-700 mb-1">
                    Price (₹)
                  </label>
                  <input
                    id="sl-price"
                    type="number"
                    required
                    min={50}
                    value={listingPrice}
                    onChange={(e) => setListingPrice(e.target.value)}
                    className="w-full min-h-[42px] px-3 py-2 rounded-xl border border-slate-300 text-sm tabular-nums"
                  />
                </div>
                <div>
                  <label htmlFor="sl-unit" className="block text-xs font-medium text-slate-700 mb-1">
                    Billing
                  </label>
                  <select
                    id="sl-unit"
                    value={listingUnit}
                    onChange={(e) =>
                      setListingUnit(e.target.value as 'fixed' | 'hourly' | 'inspection')
                    }
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="fixed">Fixed</option>
                    <option value="hourly">Hourly</option>
                    <option value="inspection">Inspection</option>
                  </select>
                </div>
                <div>
                  <label htmlFor="sl-mode" className="block text-xs font-medium text-slate-700 mb-1">
                    Mode
                  </label>
                  <select
                    id="sl-mode"
                    value={listingMode}
                    onChange={(e) =>
                      setListingMode(e.target.value as 'onsite' | 'remote' | 'both')
                    }
                    className="w-full min-h-[42px] px-2.5 py-2 rounded-xl border border-slate-300 text-xs bg-white"
                  >
                    <option value="onsite">On-site</option>
                    <option value="remote">Remote</option>
                    <option value="both">Both</option>
                  </select>
                </div>
              </div>

              <button
                type="submit"
                className="w-full min-h-[44px] px-4 py-2 bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold rounded-xl"
              >
                Publish Service Listing
              </button>
            </form>
          </div>

          {/* Right: Manage Published Listings & Incoming Booking Leads */}
          <div className="lg:col-span-6 space-y-6">
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-slate-900 mb-3">
                Your Published Listings ({ownListings.length})
              </h2>
              {ownListings.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Save your Fixer Profile first, then publish your first service listing.
                </p>
              ) : (
                <div className="space-y-3">
                  {ownListings.map((l) => (
                    <div
                      key={l.id}
                      className="p-3.5 rounded-xl border border-slate-200 flex items-center justify-between gap-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-slate-900 truncate">{l.title}</p>
                        <p className="text-xs text-slate-500 mt-0.5 tabular-nums">
                          {formatInr(l.priceInr)} / {l.pricingUnit} · {l.isActive ? 'Active' : 'Paused'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleToggleListing(l)}
                          className="min-h-[36px] px-2.5 py-1 border border-slate-200 rounded-lg text-xs font-medium text-slate-700 hover:bg-slate-50 inline-flex items-center gap-1"
                        >
                          {l.isActive ? <Pause className="w-3.5 h-3.5" /> : <Play className="w-3.5 h-3.5" />}
                          <span>{l.isActive ? 'Pause' : 'Activate'}</span>
                        </button>
                        <button
                          type="button"
                          aria-label={`Delete ${l.title}`}
                          onClick={() => handleDeleteListing(l.id)}
                          className="min-h-[36px] min-w-[36px] flex items-center justify-center border border-slate-200 rounded-lg text-slate-500 hover:text-red-600"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-slate-900 mb-3">
                Incoming Booking Leads ({bookingsAsFixer.length})
              </h2>
              {bookingActionError && (
                <div className="mb-3 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                  {bookingActionError}
                </div>
              )}
              {bookingsAsFixer.length === 0 ? (
                <p className="text-sm text-slate-500">
                  Customer booking requests will appear here once customers book your services.
                </p>
              ) : (
                <div className="space-y-4">
                  {bookingsAsFixer.map((b) => (
                    <div key={b.id} className="p-4 rounded-xl border border-slate-200 space-y-2.5">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <p className="text-sm font-bold text-slate-900">{b.problemTitle}</p>
                          <p className="text-xs text-slate-500 mt-0.5">
                            Customer: {b.customerName} · {b.assistanceMode} · {b.serviceLocation}
                          </p>
                        </div>
                        <span className="text-xs font-semibold text-sky-700 whitespace-nowrap">
                          {b.status}
                        </span>
                      </div>
                      <p className="text-sm text-slate-700">{b.problemDescription}</p>
                      {(b.appointmentAt || b.proposedAppointmentAt) && (
                        <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                          {b.appointmentAt && (
                            <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                              <CalendarClock className="w-3.5 h-3.5 text-emerald-600" />
                              Appointment: {b.appointmentAt}
                            </span>
                          )}
                          {b.proposedAppointmentAt && (
                            <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                              <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
                              Proposed Reschedule: {b.proposedAppointmentAt}
                            </span>
                          )}
                        </div>
                      )}
                      {b.disputeReason && (
                        <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                          <span className="font-semibold">Dispute:</span> {b.disputeReason}
                        </p>
                      )}
                      {b.quotedPriceInr && (
                        <div className="flex flex-wrap items-center gap-2 text-xs font-mono font-semibold tabular-nums">
                          <span className="text-emerald-700">
                            Quoted: {formatInr(b.quotedPriceInr)}
                          </span>
                          {b.paymentStatus === 'paid' && (
                            <span className="inline-flex items-center gap-1 text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md">
                              <CheckCircle2 className="w-3.5 h-3.5" />
                              Paid (Sandbox)
                            </span>
                          )}
                        </div>
                      )}

                      <div className="flex flex-wrap items-center gap-2 pt-1">
                        {b.status === 'Pending' && (
                          <>
                            <button
                              type="button"
                              onClick={() => handleBookingStatus(b.id, 'Accepted')}
                              className="min-h-[36px] px-3 py-1 bg-emerald-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                            >
                              <Check className="w-3.5 h-3.5" /> Accept
                            </button>
                            <button
                              type="button"
                              onClick={() => handleBookingStatus(b.id, 'Rejected')}
                              className="min-h-[36px] px-3 py-1 border border-red-200 text-red-700 text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                            >
                              <X className="w-3.5 h-3.5" /> Reject
                            </button>
                          </>
                        )}
                        {(b.status === 'Pending' || b.status === 'Accepted') && (
                          <button
                            type="button"
                            onClick={() => setQuoteBookingId(b.id)}
                            className="min-h-[36px] px-3 py-1 border border-sky-300 bg-sky-50 text-sky-800 text-xs font-semibold rounded-lg"
                          >
                            Send Quotation
                          </button>
                        )}
                        {b.status === 'Changes Proposed' && (
                          <button
                            type="button"
                            onClick={() =>
                              handleBookingStatus(b.id, 'Confirmed', {
                                proposedAppointmentAt: b.proposedAppointmentAt || undefined,
                              })
                            }
                            className="min-h-[36px] px-3 py-1 bg-emerald-600 text-white text-xs font-semibold rounded-lg"
                          >
                            Accept Proposed Time
                          </button>
                        )}
                        {(b.status === 'Accepted' || b.status === 'Confirmed') && (
                          <button
                            type="button"
                            onClick={() => handleBookingStatus(b.id, 'In Progress')}
                            className="min-h-[36px] px-3 py-1 bg-sky-600 text-white text-xs font-semibold rounded-lg"
                          >
                            Start Job
                          </button>
                        )}
                        {['Accepted', 'Quotation Sent', 'Confirmed', 'Changes Proposed'].includes(
                          b.status
                        ) && (
                          <button
                            type="button"
                            onClick={() => {
                              setRescheduleBookingId(b.id);
                              setProposedSlotInput(b.proposedAppointmentAt || b.appointmentAt || '');
                              setDisputeBookingId(null);
                            }}
                            className="min-h-[36px] px-3 py-1 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                          >
                            <CalendarClock className="w-3.5 h-3.5" /> Propose Time
                          </button>
                        )}
                        {['Confirmed', 'In Progress'].includes(b.status) && !b.fixerCompleted && (
                          <button
                            type="button"
                            onClick={() => handleBookingStatus(b.id, 'Completed')}
                            className="min-h-[36px] px-3 py-1 bg-emerald-600 text-white text-xs font-semibold rounded-lg"
                          >
                            Mark Job Complete
                          </button>
                        )}
                        {['Confirmed', 'In Progress', 'Changes Proposed'].includes(b.status) && (
                          <button
                            type="button"
                            onClick={() => {
                              setDisputeBookingId(b.id);
                              setDisputeReasonInput('');
                              setRescheduleBookingId(null);
                            }}
                            className="min-h-[36px] px-3 py-1 border border-amber-300 text-amber-800 text-xs font-semibold rounded-lg hover:bg-amber-50 inline-flex items-center gap-1"
                          >
                            <AlertTriangle className="w-3.5 h-3.5" /> Dispute
                          </button>
                        )}
                        {b.fixerCompleted && !b.customerCompleted && (
                          <span className="text-xs font-medium text-amber-700">
                            Fixer confirmed · Waiting for customer confirmation
                          </span>
                        )}
                      </div>

                      {rescheduleBookingId === b.id && (
                        <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2">
                          <input
                            type="text"
                            placeholder="New slot (e.g. 2026-12-05 11:00 AM)"
                            value={proposedSlotInput}
                            onChange={(e) => setProposedSlotInput(e.target.value)}
                            className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                          />
                          <button
                            type="button"
                            onClick={() =>
                              handleBookingStatus(b.id, 'Changes Proposed', {
                                proposedAppointmentAt: proposedSlotInput,
                              })
                            }
                            className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                          >
                            Propose
                          </button>
                          <button
                            type="button"
                            onClick={() => setRescheduleBookingId(null)}
                            className="px-2.5 py-1.5 text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                        </div>
                      )}

                      {disputeBookingId === b.id && (
                        <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                          <textarea
                            rows={2}
                            placeholder="Explain the issue for FixGo Admin dispute review (min 5 chars)..."
                            value={disputeReasonInput}
                            onChange={(e) => setDisputeReasonInput(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-amber-300 text-xs bg-white"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setDisputeBookingId(null)}
                              className="px-2.5 py-1 text-xs text-slate-600"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleBookingStatus(b.id, 'Disputed', {
                                  disputeReason: disputeReasonInput,
                                })
                              }
                              className="px-3 py-1 bg-amber-700 text-white text-xs font-semibold rounded-lg"
                            >
                              Submit Dispute
                            </button>
                          </div>
                        </div>
                      )}

                      {quoteBookingId === b.id && (
                        <form onSubmit={handleSendQuotation} className="mt-2 p-3 bg-slate-50 rounded-xl border border-slate-200 space-y-2">
                          <div className="grid grid-cols-2 gap-2">
                            <input
                              type="number"
                              required
                              min={50}
                              placeholder="Amount ₹"
                              value={quoteAmount}
                              onChange={(e) => setQuoteAmount(e.target.value)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs tabular-nums"
                            />
                            <input
                              type="text"
                              placeholder="Duration (e.g. 2 hrs)"
                              value={quoteDuration}
                              onChange={(e) => setQuoteDuration(e.target.value)}
                              className="px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                            />
                          </div>
                          <input
                            type="text"
                            placeholder="Appointment slot (optional)"
                            value={quoteAppointment}
                            onChange={(e) => setQuoteAppointment(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                          />
                          <textarea
                            required
                            rows={2}
                            placeholder="Breakdown of parts & labor..."
                            value={quoteBreakdown}
                            onChange={(e) => setQuoteBreakdown(e.target.value)}
                            className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                          />
                          <div className="flex justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => setQuoteBookingId(null)}
                              className="px-3 py-1.5 text-xs text-slate-600"
                            >
                              Cancel
                            </button>
                            <button
                              type="submit"
                              className="px-3 py-1.5 bg-sky-600 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                            >
                              <Send className="w-3 h-3" /> Send Quote
                            </button>
                          </div>
                        </form>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* CUSTOMER BOOKINGS TAB */}
      {subTab === 'bookings' && (
        <div className="space-y-6">
          {/* Open Standalone Repair Requests */}
          {repairRequests.length > 0 && (
            <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
              <h2 className="font-display text-lg font-bold text-slate-900 mb-3">
                My Open Repair Requests ({repairRequests.length})
              </h2>
              <div className="space-y-3">
                {repairRequests.map((req) => (
                  <div
                    key={req.id}
                    className="p-4 rounded-xl border border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                  >
                    <div className="space-y-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="font-display text-sm font-bold text-slate-900">{req.title}</p>
                        <span className="text-xs font-semibold text-sky-700 capitalize">
                          {req.status} · {req.urgency}
                        </span>
                      </div>
                      <p className="text-xs text-slate-600">
                        {req.categoryName} · {req.location} · {req.assistanceMode}
                        {req.preferredDate ? ` · Target: ${req.preferredDate}` : ''}
                        {req.budgetInr ? ` · Budget: ${formatInr(req.budgetInr)}` : ''}
                      </p>
                      <p className="text-xs text-slate-700">{req.description}</p>
                    </div>

                    {req.status === 'open' && (
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => setEditingRequest(req)}
                          className="min-h-[36px] px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                        >
                          <Edit3 className="w-3.5 h-3.5" /> Edit
                        </button>
                        <button
                          type="button"
                          onClick={() => handleCancelRepairRequest(req.id)}
                          className="min-h-[36px] px-3 py-1.5 border border-red-200 text-red-700 text-xs font-semibold rounded-lg hover:bg-red-50"
                        >
                          Cancel Request
                        </button>
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="bg-white border border-slate-200 rounded-2xl p-5 sm:p-6">
            <h2 className="font-display text-lg font-bold text-slate-900 mb-4">
              My Repair Bookings ({bookingsAsCustomer.length})
            </h2>
            {bookingActionError && (
              <div className="mb-4 p-3 rounded-xl bg-red-50 border border-red-200 text-xs text-red-700">
                {bookingActionError}
              </div>
            )}
            {bookingPayNotice && (
              <div className="mb-4 p-3 rounded-xl bg-emerald-50 border border-emerald-200 text-xs text-emerald-800 font-medium space-y-1">
                <p>{bookingPayNotice}</p>
                {bookingReceiptUrl && (
                  <p>
                    <a
                      href={bookingReceiptUrl}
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
            {bookingsAsCustomer.length === 0 ? (
              <div className="py-10 text-center">
                <p className="text-sm text-slate-600">
                  You haven&apos;t booked any repairs yet. Discover registered fixers to send your first request.
                </p>
                <button
                  type="button"
                  onClick={() => setSubTab('discover')}
                  className="mt-3 min-h-[40px] px-4 py-2 bg-emerald-600 text-white text-xs font-semibold rounded-xl"
                >
                  Explore Marketplace
                </button>
              </div>
            ) : (
              <div className="space-y-4">
                {bookingsAsCustomer.map((b) => {
                  const payCheck = canPayBooking({
                    status: b.status,
                    quotedPriceInr: b.quotedPriceInr,
                    alreadyPaid: b.paymentStatus === 'paid',
                  });
                  return (
                  <div key={b.id} className="p-4 rounded-xl border border-slate-200 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <div>
                        <h3 className="font-display text-base font-bold text-slate-900">
                          {b.problemTitle}
                        </h3>
                        <p className="text-xs text-slate-500 mt-0.5">
                          Fixer: {b.fixerName} · {b.categoryName} · {b.serviceLocation}
                        </p>
                      </div>
                      <div className="flex items-center gap-2.5">
                        {b.paymentStatus === 'paid' && b.paidAmountInr && (
                          <span className="text-xs font-mono font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-md tabular-nums">
                            Paid {formatInr(b.paidAmountInr)} (Sandbox)
                          </span>
                        )}
                        <span className="text-xs font-semibold text-emerald-700">
                          Status: {b.status}
                        </span>
                      </div>
                    </div>

                    <p className="text-sm text-slate-700">{b.problemDescription}</p>

                    {(b.appointmentAt || b.proposedAppointmentAt) && (
                      <div className="text-xs text-slate-600 flex flex-wrap gap-3">
                        {b.appointmentAt && (
                          <span className="inline-flex items-center gap-1 font-medium text-slate-800">
                            <CalendarClock className="w-3.5 h-3.5 text-emerald-600" />
                            Scheduled: {b.appointmentAt}
                          </span>
                        )}
                        {b.proposedAppointmentAt && (
                          <span className="inline-flex items-center gap-1 font-medium text-amber-800">
                            <CalendarClock className="w-3.5 h-3.5 text-amber-600" />
                            Proposed Reschedule: {b.proposedAppointmentAt}
                          </span>
                        )}
                      </div>
                    )}

                    {b.disputeReason && (
                      <p className="text-xs text-red-700 bg-red-50 border border-red-200 rounded-lg px-2.5 py-1.5">
                        <span className="font-semibold">Dispute Logged:</span> {b.disputeReason}
                      </p>
                    )}

                    {b.quotations.length > 0 && (
                      <div className="p-3 bg-sky-50 border border-sky-200 rounded-xl text-xs space-y-1">
                        <p className="font-semibold text-sky-900 tabular-nums">
                          Quotation: {formatInr(b.quotations[0].amountInr)} ({b.quotations[0].estimatedDuration})
                        </p>
                        <p className="text-sky-800">{b.quotations[0].breakdown}</p>
                      </div>
                    )}

                    <div className="flex flex-wrap items-center gap-2">
                      {b.status === 'Quotation Sent' && (
                        <button
                          type="button"
                          onClick={() => handleBookingStatus(b.id, 'Confirmed')}
                          className="min-h-[38px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                        >
                          Accept Quote & Confirm
                        </button>
                      )}
                      {b.status === 'Changes Proposed' && (
                        <button
                          type="button"
                          onClick={() =>
                            handleBookingStatus(b.id, 'Confirmed', {
                              proposedAppointmentAt: b.proposedAppointmentAt || undefined,
                            })
                          }
                          className="min-h-[38px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg"
                        >
                          Accept Proposed Time
                        </button>
                      )}
                      {payCheck.allowed && b.quotedPriceInr && (
                        <button
                          type="button"
                          onClick={() => {
                            setBookingReceiptUrl(null);
                            setPayingBooking(b);
                          }}
                          className="min-h-[38px] px-3.5 py-1.5 bg-sky-600 hover:bg-sky-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1.5"
                        >
                          <CreditCard className="w-3.5 h-3.5" />
                          <span>
                            {b.status === 'Quotation Sent'
                              ? `Accept & Pay ${formatInr(b.quotedPriceInr)} (Sandbox)`
                              : `Pay ${formatInr(b.quotedPriceInr)} (Sandbox)`}
                          </span>
                        </button>
                      )}
                      {['Confirmed', 'In Progress'].includes(b.status) && !b.customerCompleted && (
                        <button
                          type="button"
                          onClick={() => handleBookingStatus(b.id, 'Completed')}
                          className="min-h-[38px] px-3.5 py-1.5 bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold rounded-lg inline-flex items-center gap-1"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>Mark Job Complete</span>
                        </button>
                      )}
                      {['Accepted', 'Quotation Sent', 'Confirmed', 'Changes Proposed'].includes(
                        b.status
                      ) && (
                        <button
                          type="button"
                          onClick={() => {
                            setRescheduleBookingId(b.id);
                            setProposedSlotInput(b.proposedAppointmentAt || b.appointmentAt || '');
                            setDisputeBookingId(null);
                          }}
                          className="min-h-[38px] px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                        >
                          <CalendarClock className="w-3.5 h-3.5" /> Reschedule
                        </button>
                      )}
                      {['Confirmed', 'In Progress', 'Changes Proposed'].includes(b.status) && (
                        <button
                          type="button"
                          onClick={() => {
                            setDisputeBookingId(b.id);
                            setDisputeReasonInput('');
                            setRescheduleBookingId(null);
                          }}
                          className="min-h-[38px] px-3 py-1.5 border border-amber-300 text-amber-800 text-xs font-semibold rounded-lg hover:bg-amber-50 inline-flex items-center gap-1"
                        >
                          <AlertTriangle className="w-3.5 h-3.5" /> Raise Dispute
                        </button>
                      )}
                      {b.customerCompleted && !b.fixerCompleted && (
                        <span className="text-xs font-medium text-amber-700">
                          You confirmed · Waiting for fixer confirmation to unlock review
                        </span>
                      )}
                      {!b.customerCompleted && b.fixerCompleted && (
                        <span className="text-xs font-medium text-sky-700">
                          Fixer marked complete — confirm completion to unlock review
                        </span>
                      )}
                      {!['Completed', 'Rejected', 'Cancelled', 'Disputed'].includes(b.status) && (
                        <button
                          type="button"
                          onClick={() => handleBookingStatus(b.id, 'Cancelled')}
                          className="min-h-[38px] px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50"
                        >
                          Cancel Booking
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onMessageFixer(b.fixerProfileId)}
                        className="min-h-[38px] px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        <MessageSquare className="w-3.5 h-3.5" /> Message Fixer
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onBookFixer({
                            fixerProfileId: b.fixerProfileId,
                            fixerName: b.fixerName || 'Fixer',
                            serviceListingId: b.serviceListingId || undefined,
                            listingTitle: b.problemTitle,
                            defaultCategoryId: b.categoryId,
                          })
                        }
                        className="min-h-[38px] px-3 py-1.5 border border-slate-300 text-slate-700 text-xs font-semibold rounded-lg hover:bg-slate-50 inline-flex items-center gap-1"
                      >
                        <RotateCcw className="w-3.5 h-3.5" /> Rebook
                      </button>
                      {b.status === 'Completed' && b.customerCompleted && b.fixerCompleted && !b.review && (
                        <button
                          type="button"
                          onClick={() => {
                            setReviewBookingId(b.id);
                            setReviewRating(5);
                          }}
                          className="min-h-[38px] px-3.5 py-1.5 bg-amber-500 hover:bg-amber-600 text-white text-xs font-semibold rounded-lg"
                        >
                          Leave 5-Star Review
                        </button>
                      )}
                      {b.review && b.status === 'Completed' && b.customerCompleted && b.fixerCompleted && (
                        <span className="text-xs font-medium text-slate-600">
                          Reviewed: {b.review.rating}/5 ★ — &quot;{b.review.comment}&quot;
                        </span>
                      )}
                    </div>

                    {rescheduleBookingId === b.id && (
                      <div className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center gap-2">
                        <input
                          type="text"
                          placeholder="Proposed date/time (e.g. 2026-12-05 11:00 AM)"
                          value={proposedSlotInput}
                          onChange={(e) => setProposedSlotInput(e.target.value)}
                          className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg border border-slate-300 text-xs bg-white"
                        />
                        <button
                          type="button"
                          onClick={() =>
                            handleBookingStatus(b.id, 'Changes Proposed', {
                              proposedAppointmentAt: proposedSlotInput,
                            })
                          }
                          className="px-3 py-1.5 bg-slate-900 text-white text-xs font-semibold rounded-lg"
                        >
                          Send Reschedule Proposal
                        </button>
                        <button
                          type="button"
                          onClick={() => setRescheduleBookingId(null)}
                          className="px-2.5 py-1.5 text-xs text-slate-600"
                        >
                          Cancel
                        </button>
                      </div>
                    )}

                    {disputeBookingId === b.id && (
                      <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 space-y-2">
                        <textarea
                          rows={2}
                          placeholder="Describe the dispute reason for FixGo Admin resolution (min 5 chars)..."
                          value={disputeReasonInput}
                          onChange={(e) => setDisputeReasonInput(e.target.value)}
                          className="w-full px-3 py-1.5 rounded-lg border border-amber-300 text-xs bg-white"
                        />
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setDisputeBookingId(null)}
                            className="px-2.5 py-1 text-xs text-slate-600"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            onClick={() =>
                              handleBookingStatus(b.id, 'Disputed', {
                                disputeReason: disputeReasonInput,
                              })
                            }
                            className="px-3 py-1 bg-amber-700 text-white text-xs font-semibold rounded-lg"
                          >
                            Submit Dispute
                          </button>
                        </div>
                      </div>
                    )}

                  {reviewBookingId === b.id && (
                    <form onSubmit={handleSubmitReview} className="p-3.5 bg-slate-50 rounded-xl border border-slate-200 space-y-2.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-xs font-medium text-slate-700">Your Rating:</span>
                        <div className="flex items-center gap-1" role="group" aria-label="Star rating selector">
                          {[1, 2, 3, 4, 5].map((starVal) => (
                            <button
                              key={starVal}
                              type="button"
                              aria-label={`${starVal} star${starVal > 1 ? 's' : ''}`}
                              onClick={() => setReviewRating(starVal)}
                              className="p-1 rounded-lg hover:bg-amber-50"
                            >
                              <Star
                                className={`w-5 h-5 ${
                                  starVal <= reviewRating
                                    ? 'text-amber-500 fill-amber-500'
                                    : 'text-slate-300'
                                }`}
                              />
                            </button>
                          ))}
                        </div>
                        <span className="text-xs font-mono font-semibold text-slate-700 tabular-nums">
                          {reviewRating}/5
                        </span>
                      </div>
                      <textarea
                        required
                        rows={2}
                        placeholder="Share how the repair went..."
                        value={reviewComment}
                        onChange={(e) => setReviewComment(e.target.value)}
                        className="w-full px-3 py-1.5 rounded-lg border border-slate-300 text-xs"
                      />
                      <div className="flex justify-end gap-2">
                        <button
                          type="button"
                          onClick={() => setReviewBookingId(null)}
                          className="px-3 py-1 text-xs text-slate-600"
                        >
                          Cancel
                        </button>
                        <button
                          type="submit"
                          className="px-3.5 py-1.5 bg-emerald-600 text-white text-xs font-semibold rounded-lg"
                        >
                          Submit Review
                        </button>
                      </div>
                    </form>
                  )}
                </div>
                );
              })}
              </div>
            )}
          </div>
        </div>
      )}

      {selectedFixerId !== null && (
        <FixerDetailModal
          fixerId={selectedFixerId}
          isFavourite={favouriteFixerIds.includes(selectedFixerId)}
          onToggleFavourite={handleToggleFavourite}
          onClose={() => setSelectedFixerId(null)}
          onBookFixer={(f) => {
            setSelectedFixerId(null);
            onBookFixer(f);
          }}
          onMessageFixer={(fpId) => {
            setSelectedFixerId(null);
            onMessageFixer(fpId);
          }}
        />
      )}

      {payingBooking && payingBooking.quotedPriceInr && (
        <SandboxPaymentModal
          title={
            payingBooking.status === 'Quotation Sent'
              ? 'Accept Quote & Pay (Sandbox)'
              : 'Pay Repair Quotation'
          }
          description={`${payingBooking.problemTitle} · Fixer: ${payingBooking.fixerName || 'Assigned Fixer'}`}
          amountInr={payingBooking.quotedPriceInr}
          endpoint={`/api/bookings/${payingBooking.id}/sandbox-pay`}
          userEmail={user.email}
          onClose={() => setPayingBooking(null)}
          onSuccess={(res) => {
            setPayingBooking(null);
            setBookingPayNotice(
              `Sandbox payment of ${formatInr(res.payment.amountInr)} recorded via ${res.instrumentLabel}. Receipt: ${res.payment.providerOrderId}`
            );
            setBookingReceiptUrl(res.emailPreviewUrl || null);
            onRefreshBookings();
          }}
        />
      )}

      {editingRequest && (
        <RepairRequestModal
          categories={categories}
          defaultLocation={user.location || ''}
          initialRequest={editingRequest}
          onClose={() => setEditingRequest(null)}
          onSuccess={() => {
            setEditingRequest(null);
            loadRepairRequests();
          }}
        />
      )}
    </div>
  );
}
