import test from 'node:test';
import assert from 'node:assert/strict';
import {
  calculateUpdatedRating,
  canPayBooking,
  canSubmitReview,
  filterMarketplaceListings,
  formatInr,
  hasOverlappingBooking,
  resolveDualCompletionUpdate,
  validateBookingTransition,
  validateSandboxPaymentInput,
  validateUploadFile,
  type MarketplaceListingRecord,
} from './domain';

test('booking state machine enforces valid actor transitions', () => {
  assert.equal(validateBookingTransition('Pending', 'Accepted', 'fixer').allowed, true);
  assert.equal(validateBookingTransition('Pending', 'Accepted', 'customer').allowed, false);
  assert.equal(validateBookingTransition('Pending', 'Quotation Sent', 'fixer').allowed, true);
  assert.equal(validateBookingTransition('Quotation Sent', 'Confirmed', 'customer').allowed, true);
  assert.equal(validateBookingTransition('Confirmed', 'In Progress', 'fixer').allowed, true);
  assert.equal(validateBookingTransition('In Progress', 'Completed', 'fixer').allowed, true);
  assert.equal(validateBookingTransition('Confirmed', 'Changes Proposed', 'customer').allowed, true);
  assert.equal(validateBookingTransition('Changes Proposed', 'Confirmed', 'fixer').allowed, true);
  assert.equal(validateBookingTransition('Confirmed', 'Disputed', 'customer').allowed, true);
  assert.equal(validateBookingTransition('Disputed', 'Completed', 'fixer').allowed, false);
  assert.equal(validateBookingTransition('Completed', 'Cancelled', 'customer').allowed, false);
});

test('hasOverlappingBooking detects slot collisions across active confirmed/in-progress bookings', () => {
  const existing = [
    { status: 'Confirmed', appointmentAt: '2026-12-01 10:00 AM' },
    { status: 'Cancelled', appointmentAt: '2026-12-02 02:00 PM' },
  ];
  assert.equal(hasOverlappingBooking(existing, '2026-12-01 10:00 am'), true);
  assert.equal(hasOverlappingBooking(existing, '2026-12-02 02:00 PM'), false);
  assert.equal(hasOverlappingBooking(existing, ''), false);
});

test('dual-party completion requires both fixer and customer confirmation before Completed', () => {
  const step1 = resolveDualCompletionUpdate({
    currentStatus: 'Confirmed',
    customerCompleted: false,
    fixerCompleted: false,
    actor: 'fixer',
  });
  assert.equal(step1.allowed, true);
  assert.equal(step1.bothCompleted, false);
  assert.equal(step1.nextStatus, 'In Progress');
  assert.equal(step1.fixerCompleted, true);
  assert.equal(step1.customerCompleted, false);
  assert.equal(step1.awaitingParty, 'customer');

  const duplicate = resolveDualCompletionUpdate({
    currentStatus: step1.nextStatus,
    customerCompleted: step1.customerCompleted,
    fixerCompleted: step1.fixerCompleted,
    actor: 'fixer',
  });
  assert.equal(duplicate.allowed, false);

  const step2 = resolveDualCompletionUpdate({
    currentStatus: step1.nextStatus,
    customerCompleted: step1.customerCompleted,
    fixerCompleted: step1.fixerCompleted,
    actor: 'customer',
  });
  assert.equal(step2.allowed, true);
  assert.equal(step2.bothCompleted, true);
  assert.equal(step2.nextStatus, 'Completed');
  assert.equal(step2.awaitingParty, null);
});

test('rating calculation updates average and count accurately', () => {
  const first = calculateUpdatedRating(0, 0, 5);
  assert.equal(first.ratingAvg, '5.00');
  assert.equal(first.reviewCount, 1);

  const second = calculateUpdatedRating(5.0, 1, 4);
  assert.equal(second.ratingAvg, '4.50');
  assert.equal(second.reviewCount, 2);
});

test('review submission allowed only when completed by both parties without prior review', () => {
  assert.equal(
    canSubmitReview('Completed', false, { customerCompleted: true, fixerCompleted: true }).allowed,
    true
  );
  assert.equal(
    canSubmitReview('Completed', false, { customerCompleted: false, fixerCompleted: true }).allowed,
    false
  );
  assert.equal(
    canSubmitReview('Completed', true, { customerCompleted: true, fixerCompleted: true }).allowed,
    false
  );
  assert.equal(
    canSubmitReview('In Progress', false, { customerCompleted: false, fixerCompleted: true }).allowed,
    false
  );
});

test('upload validation enforces MIME types including PDF documents and size limits', () => {
  assert.equal(validateUploadFile({ mimeType: 'image/jpeg', sizeBytes: 1024 }).valid, true);
  assert.equal(validateUploadFile({ mimeType: 'image/png', sizeBytes: 6 * 1024 * 1024 }).valid, false);
  assert.equal(validateUploadFile({ mimeType: 'application/pdf', sizeBytes: 2 * 1024 * 1024 }).valid, true);
  assert.equal(validateUploadFile({ mimeType: 'application/pdf', sizeBytes: 12 * 1024 * 1024 }).valid, false);
  assert.equal(validateUploadFile({ mimeType: 'video/mp4', sizeBytes: 10 * 1024 * 1024 }).valid, true);
  assert.equal(validateUploadFile({ mimeType: 'application/x-msdownload', sizeBytes: 500 }).valid, false);
});

test('marketplace filter matches active approved listings and verifiedOnly filter', () => {
  const sample: MarketplaceListingRecord[] = [
    {
      id: 1,
      title: 'AC Gas Refill & Split Servicing',
      description: 'Complete indoor and outdoor unit cleaning',
      categoryId: 6,
      categoryName: 'AC & Cooling',
      priceInr: 799,
      serviceMode: 'onsite',
      location: 'Bengaluru',
      isActive: true,
      moderationStatus: 'approved',
      fixerName: 'Karthik Rao',
      fixerAvailability: 'available',
      fixerVerification: 'verified',
      fixerSkills: ['Split AC', 'HVAC'],
      fixerRating: 4.8,
    },
    {
      id: 2,
      title: 'AC Filter Clean',
      description: 'Basic filter clean',
      categoryId: 6,
      categoryName: 'AC & Cooling',
      priceInr: 399,
      serviceMode: 'onsite',
      location: 'Bengaluru',
      isActive: true,
      moderationStatus: 'approved',
      fixerName: 'Devendra Patil',
      fixerAvailability: 'available',
      fixerVerification: 'unverified',
      fixerSkills: ['Split AC'],
      fixerRating: 4.5,
    },
  ];

  const filtered = filterMarketplaceListings(sample, {
    q: 'ac',
    location: 'bengaluru',
    maxPrice: 1000,
    verifiedOnly: true,
  });
  assert.equal(filtered.length, 1);
  assert.equal(filtered[0].id, 1);
  assert.equal(formatInr(1250), '₹1,250');
});

test('sandbox payment validation handles approval, decline, and format checks', () => {
  const okCard = validateSandboxPaymentInput({ method: 'card', cardLast4: '4242', simulateOutcome: 'approve' });
  assert.equal(okCard.valid, true);
  assert.equal(okCard.approved, true);

  const declinedCard = validateSandboxPaymentInput({ method: 'card', cardLast4: '0002' });
  assert.equal(declinedCard.valid, true);
  assert.equal(declinedCard.approved, false);

  const okUpi = validateSandboxPaymentInput({ method: 'upi', upiId: 'success@fixgo' });
  assert.equal(okUpi.valid, true);
  assert.equal(okUpi.approved, true);

  const declinedUpi = validateSandboxPaymentInput({ method: 'upi', upiId: 'failure@fixgo' });
  assert.equal(declinedUpi.valid, true);
  assert.equal(declinedUpi.approved, false);

  const invalidCard = validateSandboxPaymentInput({ method: 'card', cardLast4: '12' });
  assert.equal(invalidCard.valid, false);
});

test('booking payment eligibility enforces status, quote, and unpaid state', () => {
  assert.equal(canPayBooking({ status: 'Quotation Sent', quotedPriceInr: 650, alreadyPaid: false }).allowed, true);
  assert.equal(canPayBooking({ status: 'Confirmed', quotedPriceInr: 650, alreadyPaid: false }).allowed, true);
  assert.equal(canPayBooking({ status: 'Completed', quotedPriceInr: 650, alreadyPaid: false }).allowed, true);
  assert.equal(canPayBooking({ status: 'Pending', quotedPriceInr: 650, alreadyPaid: false }).allowed, false);
  assert.equal(canPayBooking({ status: 'Confirmed', quotedPriceInr: null, alreadyPaid: false }).allowed, false);
  assert.equal(canPayBooking({ status: 'Confirmed', quotedPriceInr: 650, alreadyPaid: true }).allowed, false);
});
