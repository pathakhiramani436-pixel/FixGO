export const BOOKING_STATUSES = [
  'Pending',
  'Accepted',
  'Rejected',
  'Quotation Sent',
  'Changes Proposed',
  'Confirmed',
  'In Progress',
  'Completed',
  'Cancelled',
  'Disputed',
] as const;

export type BookingStatus = (typeof BOOKING_STATUSES)[number];

export type BookingActorRole = 'customer' | 'fixer';

const TRANSITIONS: Record<BookingStatus, { to: BookingStatus; actors: BookingActorRole[] }[]> = {
  Pending: [
    { to: 'Accepted', actors: ['fixer'] },
    { to: 'Rejected', actors: ['fixer'] },
    { to: 'Quotation Sent', actors: ['fixer'] },
    { to: 'Changes Proposed', actors: ['customer', 'fixer'] },
    { to: 'Cancelled', actors: ['customer'] },
  ],
  Accepted: [
    { to: 'Quotation Sent', actors: ['fixer'] },
    { to: 'Changes Proposed', actors: ['customer', 'fixer'] },
    { to: 'Confirmed', actors: ['customer', 'fixer'] },
    { to: 'In Progress', actors: ['fixer'] },
    { to: 'Cancelled', actors: ['customer', 'fixer'] },
  ],
  'Quotation Sent': [
    { to: 'Confirmed', actors: ['customer'] },
    { to: 'Changes Proposed', actors: ['customer', 'fixer'] },
    { to: 'Rejected', actors: ['customer'] },
    { to: 'Cancelled', actors: ['customer', 'fixer'] },
  ],
  'Changes Proposed': [
    { to: 'Confirmed', actors: ['customer', 'fixer'] },
    { to: 'Changes Proposed', actors: ['customer', 'fixer'] },
    { to: 'Disputed', actors: ['customer', 'fixer'] },
    { to: 'Cancelled', actors: ['customer', 'fixer'] },
  ],
  Confirmed: [
    { to: 'Changes Proposed', actors: ['customer', 'fixer'] },
    { to: 'In Progress', actors: ['fixer'] },
    { to: 'Completed', actors: ['customer', 'fixer'] },
    { to: 'Disputed', actors: ['customer', 'fixer'] },
    { to: 'Cancelled', actors: ['customer', 'fixer'] },
  ],
  'In Progress': [
    { to: 'Completed', actors: ['fixer', 'customer'] },
    { to: 'Disputed', actors: ['customer', 'fixer'] },
    { to: 'Cancelled', actors: ['customer', 'fixer'] },
  ],
  Completed: [],
  Rejected: [],
  Cancelled: [],
  Disputed: [],
};

export function validateBookingTransition(
  currentStatus: BookingStatus,
  nextStatus: BookingStatus,
  actor: BookingActorRole
): { allowed: boolean; reason?: string } {
  if (currentStatus === nextStatus) {
    return { allowed: false, reason: `Booking is already in ${currentStatus} state.` };
  }
  const options = TRANSITIONS[currentStatus] || [];
  const match = options.find((opt) => opt.to === nextStatus);
  if (!match) {
    return {
      allowed: false,
      reason: `Cannot transition booking from ${currentStatus} to ${nextStatus}.`,
    };
  }
  if (!match.actors.includes(actor)) {
    return {
      allowed: false,
      reason: `Only ${match.actors.join(' or ')} can change status from ${currentStatus} to ${nextStatus}.`,
    };
  }
  return { allowed: true };
}

export function hasOverlappingBooking(
  existingBookings: { status: string; appointmentAt?: string | null }[],
  candidateAppointmentAt?: string | null
): boolean {
  const candidate = (candidateAppointmentAt || '').trim().toLowerCase();
  if (!candidate) return false;
  return existingBookings.some((b) => {
    if (!['Confirmed', 'In Progress'].includes(b.status)) return false;
    const slot = (b.appointmentAt || '').trim().toLowerCase();
    return Boolean(slot) && slot === candidate;
  });
}

export function resolveDualCompletionUpdate(params: {
  currentStatus: BookingStatus;
  customerCompleted: boolean;
  fixerCompleted: boolean;
  actor: BookingActorRole;
}): {
  allowed: boolean;
  reason?: string;
  nextStatus: BookingStatus;
  customerCompleted: boolean;
  fixerCompleted: boolean;
  bothCompleted: boolean;
  awaitingParty: BookingActorRole | null;
} {
  if (!['Confirmed', 'In Progress'].includes(params.currentStatus)) {
    return {
      allowed: false,
      reason: `Booking must be Confirmed or In Progress before marking complete (currently ${params.currentStatus}).`,
      nextStatus: params.currentStatus,
      customerCompleted: params.customerCompleted,
      fixerCompleted: params.fixerCompleted,
      bothCompleted: false,
      awaitingParty: null,
    };
  }

  const nextCustomerCompleted =
    params.actor === 'customer' ? true : params.customerCompleted;
  const nextFixerCompleted =
    params.actor === 'fixer' ? true : params.fixerCompleted;

  if (params.actor === 'customer' && params.customerCompleted) {
    return {
      allowed: false,
      reason: 'You have already marked this job as complete. Waiting for the fixer to confirm.',
      nextStatus: params.currentStatus,
      customerCompleted: params.customerCompleted,
      fixerCompleted: params.fixerCompleted,
      bothCompleted: false,
      awaitingParty: 'fixer',
    };
  }
  if (params.actor === 'fixer' && params.fixerCompleted) {
    return {
      allowed: false,
      reason: 'You have already marked this job as complete. Waiting for the customer to confirm.',
      nextStatus: params.currentStatus,
      customerCompleted: params.customerCompleted,
      fixerCompleted: params.fixerCompleted,
      bothCompleted: false,
      awaitingParty: 'customer',
    };
  }

  const bothCompleted = nextCustomerCompleted && nextFixerCompleted;
  return {
    allowed: true,
    nextStatus: bothCompleted ? 'Completed' : 'In Progress',
    customerCompleted: nextCustomerCompleted,
    fixerCompleted: nextFixerCompleted,
    bothCompleted,
    awaitingParty: bothCompleted ? null : nextCustomerCompleted ? 'fixer' : 'customer',
  };
}

export function calculateUpdatedRating(
  currentAvg: number,
  currentCount: number,
  newRating: number
): { ratingAvg: string; reviewCount: number } {
  const clamped = Math.max(1, Math.min(5, Math.round(newRating)));
  const nextCount = currentCount + 1;
  const total = currentAvg * currentCount + clamped;
  const nextAvg = total / nextCount;
  return {
    ratingAvg: nextAvg.toFixed(2),
    reviewCount: nextCount,
  };
}

export function canSubmitReview(
  bookingStatus: string,
  hasExistingReview: boolean,
  completion?: { customerCompleted: boolean; fixerCompleted: boolean }
): { allowed: boolean; reason?: string } {
  if (bookingStatus !== 'Completed') {
    return {
      allowed: false,
      reason: 'Reviews can only be submitted and viewed after both parties mark the job Completed.',
    };
  }
  if (completion && (!completion.customerCompleted || !completion.fixerCompleted)) {
    return {
      allowed: false,
      reason: 'Both the customer and the fixer must mark the job complete before a review can be posted.',
    };
  }
  if (hasExistingReview) {
    return { allowed: false, reason: 'A review has already been submitted for this booking.' };
  }
  return { allowed: true };
}

const ALLOWED_IMAGE_MIMES = new Set(['image/jpeg', 'image/png', 'image/webp', 'image/gif']);
const ALLOWED_VIDEO_MIMES = new Set(['video/mp4', 'video/webm', 'video/quicktime']);
const ALLOWED_DOC_MIMES = new Set(['application/pdf']);

export function validateUploadFile(input: {
  mimeType: string;
  sizeBytes: number;
}): { valid: boolean; kind?: 'image' | 'video' | 'document'; extension?: string; error?: string } {
  const mime = input.mimeType.toLowerCase().trim();
  if (ALLOWED_IMAGE_MIMES.has(mime)) {
    if (input.sizeBytes <= 0 || input.sizeBytes > 5 * 1024 * 1024) {
      return { valid: false, error: 'Images must be between 1 byte and 5 MB.' };
    }
    const ext = mime === 'image/jpeg' ? 'jpg' : mime.split('/')[1];
    return { valid: true, kind: 'image', extension: ext };
  }
  if (ALLOWED_VIDEO_MIMES.has(mime)) {
    if (input.sizeBytes <= 0 || input.sizeBytes > 20 * 1024 * 1024) {
      return { valid: false, error: 'Videos must be between 1 byte and 20 MB.' };
    }
    const ext = mime === 'video/quicktime' ? 'mov' : mime.split('/')[1];
    return { valid: true, kind: 'video', extension: ext };
  }
  if (ALLOWED_DOC_MIMES.has(mime)) {
    if (input.sizeBytes <= 0 || input.sizeBytes > 10 * 1024 * 1024) {
      return { valid: false, error: 'PDF documents must be between 1 byte and 10 MB.' };
    }
    return { valid: true, kind: 'document', extension: 'pdf' };
  }
  return {
    valid: false,
    error: 'Unsupported file format. Please upload JPEG, PNG, WebP, GIF, PDF, MP4, or WebM.',
  };
}

export interface MarketplaceListingRecord {
  id: number;
  title: string;
  description: string;
  categoryId: number;
  categoryName: string;
  priceInr: number;
  serviceMode: string;
  location: string;
  isActive: boolean;
  moderationStatus: string;
  fixerName: string;
  fixerAvailability: string;
  fixerVerification?: string;
  fixerSkills: string[];
  fixerRating: number;
}

export interface MarketplaceFilterParams {
  q?: string;
  categoryId?: number;
  location?: string;
  availability?: string;
  maxPrice?: number;
  serviceMode?: string;
  verifiedOnly?: boolean;
}

export function filterMarketplaceListings(
  listings: MarketplaceListingRecord[],
  filters: MarketplaceFilterParams
): MarketplaceListingRecord[] {
  const q = filters.q?.trim().toLowerCase() ?? '';
  const loc = filters.location?.trim().toLowerCase() ?? '';

  return listings.filter((item) => {
    if (!item.isActive || item.moderationStatus !== 'approved') return false;
    if (filters.categoryId && item.categoryId !== filters.categoryId) return false;
    if (filters.availability && item.fixerAvailability !== filters.availability) return false;
    if (filters.verifiedOnly && item.fixerVerification !== 'verified') return false;
    if (filters.maxPrice && item.priceInr > filters.maxPrice) return false;
    if (filters.serviceMode && filters.serviceMode !== 'all') {
      if (item.serviceMode !== 'both' && item.serviceMode !== filters.serviceMode) return false;
    }
    if (loc && !item.location.toLowerCase().includes(loc)) return false;
    if (q) {
      const haystack = [
        item.title,
        item.description,
        item.categoryName,
        item.fixerName,
        item.location,
        ...item.fixerSkills,
      ]
        .join(' ')
        .toLowerCase();
      if (!haystack.includes(q)) return false;
    }
    return true;
  });
}

export function formatInr(amount: number): string {
  return `₹${Math.round(amount).toLocaleString('en-IN')}`;
}

export type SandboxPaymentMethod = 'card' | 'upi' | 'netbanking';

export interface SandboxPaymentInput {
  method: SandboxPaymentMethod;
  cardLast4?: string;
  upiId?: string;
  bankCode?: string;
  simulateOutcome?: 'approve' | 'decline';
}

export function validateSandboxPaymentInput(input: SandboxPaymentInput): {
  valid: boolean;
  approved: boolean;
  instrumentLabel: string;
  error?: string;
} {
  const simulate = input.simulateOutcome === 'decline' ? 'decline' : 'approve';

  if (input.method === 'card') {
    const digits = (input.cardLast4 || '').replace(/\D/g, '');
    const last4 = digits.slice(-4);
    if (last4.length !== 4) {
      return {
        valid: false,
        approved: false,
        instrumentLabel: '',
        error: 'Enter the last 4 digits of a test card (e.g. 4242 or 0002).',
      };
    }
    const declined = simulate === 'decline' || last4 === '0002';
    return {
      valid: true,
      approved: !declined,
      instrumentLabel: `Sandbox Card •••• ${last4}`,
      error: declined ? 'Sandbox bank declined this test card (card ending 0002 or simulated decline).' : undefined,
    };
  }

  if (input.method === 'upi') {
    const upi = (input.upiId || '').trim().toLowerCase();
    if (!upi.includes('@') || upi.length < 5) {
      return {
        valid: false,
        approved: false,
        instrumentLabel: '',
        error: 'Enter a valid test UPI ID (e.g. success@fixgo or failure@fixgo).',
      };
    }
    const declined = simulate === 'decline' || upi.startsWith('failure@');
    return {
      valid: true,
      approved: !declined,
      instrumentLabel: `Sandbox UPI (${upi})`,
      error: declined ? 'Sandbox UPI mandate was declined for testing.' : undefined,
    };
  }

  if (input.method === 'netbanking') {
    const bank = (input.bankCode || '').trim().toUpperCase();
    if (bank.length < 2) {
      return {
        valid: false,
        approved: false,
        instrumentLabel: '',
        error: 'Select a sandbox test bank.',
      };
    }
    const declined = simulate === 'decline';
    return {
      valid: true,
      approved: !declined,
      instrumentLabel: `Sandbox Netbanking (${bank})`,
      error: declined ? 'Sandbox netbanking authorization failed for testing.' : undefined,
    };
  }

  return {
    valid: false,
    approved: false,
    instrumentLabel: '',
    error: 'Unsupported sandbox payment method.',
  };
}

export function canPayBooking(params: {
  status: string;
  quotedPriceInr: number | null | undefined;
  alreadyPaid: boolean;
}): { allowed: boolean; reason?: string } {
  if (params.alreadyPaid) {
    return { allowed: false, reason: 'This booking quotation has already been paid.' };
  }
  if (!params.quotedPriceInr || params.quotedPriceInr <= 0) {
    return { allowed: false, reason: 'No accepted quotation amount is available to pay yet.' };
  }
  if (!['Quotation Sent', 'Confirmed', 'In Progress', 'Completed'].includes(params.status)) {
    return {
      allowed: false,
      reason: 'Payments are enabled once a quotation is sent or a booking is Confirmed, In Progress, or Completed.',
    };
  }
  return { allowed: true };
}
