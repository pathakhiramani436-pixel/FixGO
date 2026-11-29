import { relations, sql } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  jsonb,
  numeric,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

// 1. User Profiles & Auth Accounts
export const profiles = pgTable(
  'profiles',
  {
    id: serial('id').primaryKey(),
    uid: text('uid').notNull().unique(),
    email: text('email').notNull().unique(),
    passwordHash: text('password_hash'),
    authProvider: text('auth_provider').notNull().default('email'), // 'email' | 'google'
    emailVerified: boolean('email_verified').notNull().default(false),
    verificationToken: text('verification_token'),
    resetToken: text('reset_token'),
    resetExpiresAt: timestamp('reset_expires_at'),
    role: text('role').notNull().default('user'), // 'user' | 'fixer' | 'both'
    fullName: text('full_name').notNull(),
    avatarUrl: text('avatar_url'),
    location: text('location').default(''),
    phone: text('phone').default(''),
    bio: text('bio').default(''),
    status: text('status').notNull().default('active'), // 'active' | 'suspended'
    xpPoints: integer('xp_points').notNull().default(0),
    levelName: text('level_name').notNull().default('Beginner'),
    currentStreak: integer('current_streak').notNull().default(0),
    longestStreak: integer('longest_streak').notNull().default(0),
    lastActivityDate: text('last_activity_date'),
    shareNeighbourhoodLocation: boolean('share_neighbourhood_location').notNull().default(false),
    preferredLanguage: text('preferred_language').notNull().default('English'),
    notificationPrefs: jsonb('notification_prefs')
      .$type<{
        frequency: 'instant' | 'daily_digest';
        quietHoursEnabled: boolean;
        quietHoursStart: string;
        quietHoursEnd: string;
        emailReminders: boolean;
      }>()
      .notNull()
      .default({
        frequency: 'instant',
        quietHoursEnabled: false,
        quietHoursStart: '22:00',
        quietHoursEnd: '07:00',
        emailReminders: true,
      }),
    optOutPublicRecognition: boolean('opt_out_public_recognition').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_profiles_email').on(table.email),
    index('idx_profiles_role').on(table.role),
  ]
);

// 2. Service Categories (taxonomy lookup)
export const serviceCategories = pgTable('service_categories', {
  id: serial('id').primaryKey(),
  slug: text('slug').notNull().unique(),
  name: text('name').notNull(),
  description: text('description').notNull(),
  iconName: text('icon_name').notNull(),
  sortOrder: integer('sort_order').notNull().default(0),
});

// 3. Fixer Professional Profiles
export const fixerProfiles = pgTable(
  'fixer_profiles',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    professionalName: text('professional_name').notNull(),
    headline: text('headline').notNull().default(''),
    bio: text('bio').notNull().default(''),
    experienceYears: integer('experience_years').notNull().default(0),
    serviceAreas: jsonb('service_areas').$type<string[]>().notNull().default([]),
    languagesSupported: jsonb('languages_supported').$type<string[]>().notNull().default(['English']),
    availabilityStatus: text('availability_status').notNull().default('available'), // 'available' | 'busy' | 'offline'
    availabilityHours: text('availability_hours').notNull().default('Mon–Sat, 9:00 AM – 7:00 PM'),
    portfolioUrls: jsonb('portfolio_urls').$type<string[]>().notNull().default([]),
    verificationStatus: text('verification_status').notNull().default('unverified'), // 'unverified' | 'pending' | 'verified' | 'rejected'
    verificationNotes: text('verification_notes').default(''),
    verificationDocs: jsonb('verification_docs')
      .$type<{
        idType?: string;
        idNumberLast4?: string;
        idDocumentUrl?: string | null;
        certificateUrls?: string[];
        submittedAt?: string;
      }>()
      .notNull()
      .default({}),
    verifiedAt: timestamp('verified_at'),
    verifiedByAdminId: integer('verified_by_admin_id'),
    ratingAvg: numeric('rating_avg', { precision: 3, scale: 2 }).notNull().default('0.00'),
    reviewCount: integer('review_count').notNull().default(0),
    completedJobsCount: integer('completed_jobs_count').notNull().default(0),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_fixer_profiles_user').on(table.userId),
    index('idx_fixer_profiles_availability').on(table.availabilityStatus),
    index('idx_fixer_profiles_verification').on(table.verificationStatus),
  ]
);

// 4. Fixer Skills (many-to-many with categories)
export const fixerSkills = pgTable(
  'fixer_skills',
  {
    id: serial('id').primaryKey(),
    fixerProfileId: integer('fixer_profile_id')
      .references(() => fixerProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => serviceCategories.id, { onDelete: 'cascade' })
      .notNull(),
    skillName: text('skill_name').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_fixer_skills_fixer').on(table.fixerProfileId),
    index('idx_fixer_skills_category').on(table.categoryId),
  ]
);

// 5. Service Listings
export const serviceListings = pgTable(
  'service_listings',
  {
    id: serial('id').primaryKey(),
    fixerProfileId: integer('fixer_profile_id')
      .references(() => fixerProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => serviceCategories.id, { onDelete: 'restrict' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    priceInr: integer('price_inr').notNull(),
    pricingUnit: text('pricing_unit').notNull().default('fixed'), // 'fixed' | 'hourly' | 'inspection'
    serviceMode: text('service_mode').notNull().default('onsite'), // 'onsite' | 'remote' | 'both'
    location: text('location').notNull(),
    imageUrl: text('image_url'),
    isActive: boolean('is_active').notNull().default(true),
    moderationStatus: text('moderation_status').notNull().default('approved'), // 'approved' | 'flagged' | 'removed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_listings_fixer').on(table.fixerProfileId),
    index('idx_listings_category').on(table.categoryId),
    index('idx_listings_active').on(table.isActive),
  ]
);

// 6. Repair Requests
export const repairRequests = pgTable(
  'repair_requests',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id')
      .references(() => serviceCategories.id, { onDelete: 'restrict' })
      .notNull(),
    title: text('title').notNull(),
    description: text('description').notNull(),
    location: text('location').notNull(),
    assistanceMode: text('assistance_mode').notNull().default('physical'), // 'physical' | 'remote'
    mediaUrls: jsonb('media_urls').$type<string[]>().notNull().default([]),
    budgetInr: integer('budget_inr'),
    urgency: text('urgency').notNull().default('normal'),
    preferredDate: text('preferred_date').notNull().default(''),
    status: text('status').notNull().default('open'), // 'open' | 'booked' | 'closed'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_repair_requests_customer').on(table.customerId),
    index('idx_repair_requests_category').on(table.categoryId),
  ]
);

// 7. Bookings
export const bookings = pgTable(
  'bookings',
  {
    id: serial('id').primaryKey(),
    repairRequestId: integer('repair_request_id').references(() => repairRequests.id, {
      onDelete: 'set null',
    }),
    customerId: integer('customer_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    fixerProfileId: integer('fixer_profile_id')
      .references(() => fixerProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    serviceListingId: integer('service_listing_id').references(() => serviceListings.id, {
      onDelete: 'set null',
    }),
    categoryId: integer('category_id')
      .references(() => serviceCategories.id, { onDelete: 'restrict' })
      .notNull(),
    problemTitle: text('problem_title').notNull(),
    problemDescription: text('problem_description').notNull(),
    serviceLocation: text('service_location').notNull(),
    assistanceMode: text('assistance_mode').notNull().default('physical'), // 'physical' | 'remote'
    mediaUrls: jsonb('media_urls').$type<string[]>().notNull().default([]),
    status: text('status').notNull().default('Pending'),
    // Allowed: 'Pending' | 'Accepted' | 'Rejected' | 'Quotation Sent' | 'Confirmed' | 'In Progress' | 'Completed' | 'Cancelled'
    customerCompleted: boolean('customer_completed').notNull().default(false),
    fixerCompleted: boolean('fixer_completed').notNull().default(false),
    customerCompletedAt: timestamp('customer_completed_at'),
    fixerCompletedAt: timestamp('fixer_completed_at'),
    appointmentAt: text('appointment_at'),
    proposedAppointmentAt: text('proposed_appointment_at'),
    appointmentNotes: text('appointment_notes'),
    disputeReason: text('dispute_reason').default(''),
    quotedPriceInr: integer('quoted_price_inr'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_bookings_customer').on(table.customerId),
    index('idx_bookings_fixer').on(table.fixerProfileId),
    index('idx_bookings_status').on(table.status),
  ]
);

// 8. Quotations
export const quotations = pgTable(
  'quotations',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull(),
    fixerProfileId: integer('fixer_profile_id')
      .references(() => fixerProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    amountInr: integer('amount_inr').notNull(),
    breakdown: text('breakdown').notNull(),
    estimatedDuration: text('estimated_duration').notNull().default('1–2 hours'),
    status: text('status').notNull().default('sent'), // 'sent' | 'accepted' | 'declined'
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_quotations_booking').on(table.bookingId)]
);

// 9. Conversations
export const conversations = pgTable(
  'conversations',
  {
    id: serial('id').primaryKey(),
    customerId: integer('customer_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    fixerProfileId: integer('fixer_profile_id')
      .references(() => fixerProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    mutedByCustomer: boolean('muted_by_customer').notNull().default(false),
    mutedByFixer: boolean('muted_by_fixer').notNull().default(false),
    lastMessageAt: timestamp('last_message_at').defaultNow().notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_conversations_customer').on(table.customerId),
    index('idx_conversations_fixer').on(table.fixerProfileId),
  ]
);

// 10. Messages
export const messages = pgTable(
  'messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => conversations.id, { onDelete: 'cascade' })
      .notNull(),
    senderId: integer('sender_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    body: text('body').notNull().default(''),
    attachmentUrl: text('attachment_url'),
    isRead: boolean('is_read').notNull().default(false),
    readAt: timestamp('read_at'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_messages_conversation').on(table.conversationId),
    index('idx_messages_sender').on(table.senderId),
  ]
);

// 11. Community Posts
export const communityPosts = pgTable(
  'community_posts',
  {
    id: serial('id').primaryKey(),
    authorId: integer('author_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    categoryId: integer('category_id').references(() => serviceCategories.id, {
      onDelete: 'set null',
    }),
    postType: text('post_type').notNull().default('question'), // 'question' | 'solution' | 'showcase'
    title: text('title').notNull(),
    body: text('body').notNull(),
    mediaUrls: jsonb('media_urls').$type<string[]>().notNull().default([]),
    likesCount: integer('likes_count').notNull().default(0),
    commentsCount: integer('comments_count').notNull().default(0),
    moderationStatus: text('moderation_status').notNull().default('visible'), // 'visible' | 'hidden'
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [
    index('idx_community_posts_author').on(table.authorId),
    index('idx_community_posts_category').on(table.categoryId),
    index('idx_community_posts_type').on(table.postType),
  ]
);

// 12. Community Comments
export const communityComments = pgTable(
  'community_comments',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => communityPosts.id, { onDelete: 'cascade' })
      .notNull(),
    authorId: integer('author_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    parentCommentId: integer('parent_comment_id'),
    body: text('body').notNull(),
    isAcceptedSolution: boolean('is_accepted_solution').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_community_comments_post').on(table.postId)]
);

// 13. Community Likes
export const communityLikes = pgTable(
  'community_likes',
  {
    id: serial('id').primaryKey(),
    postId: integer('post_id')
      .references(() => communityPosts.id, { onDelete: 'cascade' })
      .notNull(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_community_likes_post_user').on(table.postId, table.userId)]
);

// 14. Reviews
export const reviews = pgTable(
  'reviews',
  {
    id: serial('id').primaryKey(),
    bookingId: integer('booking_id')
      .references(() => bookings.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    customerId: integer('customer_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    fixerProfileId: integer('fixer_profile_id')
      .references(() => fixerProfiles.id, { onDelete: 'cascade' })
      .notNull(),
    rating: integer('rating').notNull(),
    comment: text('comment').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_reviews_fixer').on(table.fixerProfileId)]
);

// 15. Notifications
export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    type: text('type').notNull(),
    title: text('title').notNull(),
    body: text('body').notNull(),
    linkTab: text('link_tab').default('home'),
    referenceId: integer('reference_id'),
    isRead: boolean('is_read').notNull().default(false),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_notifications_user').on(table.userId)]
);

// 16. Reports
export const reports = pgTable(
  'reports',
  {
    id: serial('id').primaryKey(),
    reporterId: integer('reporter_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    targetType: text('target_type').notNull(), // 'user' | 'listing' | 'post' | 'comment'
    targetId: integer('target_id').notNull(),
    reason: text('reason').notNull(),
    details: text('details').default(''),
    status: text('status').notNull().default('open'), // 'open' | 'reviewing' | 'resolved' | 'dismissed'
    reviewedByAdminId: integer('reviewed_by_admin_id'),
    resolutionNotes: text('resolution_notes').default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_reports_status').on(table.status)]
);

// 17. Subscriptions (FixGo Plus)
export const subscriptions = pgTable(
  'subscriptions',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull()
      .unique(),
    planCode: text('plan_code').notNull().default('free'), // 'free' | 'fixgo_plus'
    priceInr: integer('price_inr').notNull().default(0),
    status: text('status').notNull().default('inactive'), // 'active' | 'inactive' | 'pending_payment'
    providerName: text('provider_name').default('razorpay'),
    providerSubscriptionId: text('provider_subscription_id'),
    currentPeriodStart: timestamp('current_period_start'),
    currentPeriodEnd: timestamp('current_period_end'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  }
);

// 18. Payments
export const payments = pgTable(
  'payments',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    bookingId: integer('booking_id').references(() => bookings.id, { onDelete: 'set null' }),
    subscriptionId: integer('subscription_id').references(() => subscriptions.id, {
      onDelete: 'set null',
    }),
    amountInr: integer('amount_inr').notNull(),
    currency: text('currency').notNull().default('INR'),
    provider: text('provider').notNull().default('unconfigured'),
    providerOrderId: text('provider_order_id'),
    status: text('status').notNull().default('pending'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_payments_user').on(table.userId)]
);

// 19. Admin Roles (database-backed RBAC for standalone Admin Dashboard)
export const adminRoles = pgTable('admin_roles', {
  id: serial('id').primaryKey(),
  userId: integer('user_id')
    .references(() => profiles.id, { onDelete: 'cascade' })
    .notNull()
    .unique(),
  roleLevel: text('role_level').notNull().default('super_admin'), // 'super_admin' | 'moderator' | 'verifier'
  grantedAt: timestamp('granted_at').defaultNow().notNull(),
  grantedBy: text('granted_by').default('system'),
});

// 20. Audit Logs
export const auditLogs = pgTable(
  'audit_logs',
  {
    id: serial('id').primaryKey(),
    adminUserId: integer('admin_user_id')
      .references(() => profiles.id, { onDelete: 'set null' }),
    action: text('action').notNull(),
    targetType: text('target_type').notNull(),
    targetId: integer('target_id'),
    metadata: jsonb('metadata').$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_audit_logs_created').on(table.createdAt)]
);

// 21. FixAI Conversations & Messages & Reusable Templates
export const fixaiConversations = pgTable(
  'fixai_conversations',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    language: text('language').notNull().default('English'),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('idx_fixai_conv_user').on(table.userId)]
);

export const fixaiMessages = pgTable(
  'fixai_messages',
  {
    id: serial('id').primaryKey(),
    conversationId: integer('conversation_id')
      .references(() => fixaiConversations.id, { onDelete: 'cascade' })
      .notNull(),
    role: text('role').notNull(), // 'user' | 'assistant'
    promptText: text('prompt_text').notNull().default(''),
    mediaUrl: text('media_url'),
    mediaMimeType: text('media_mime_type'),
    structuredResponse: jsonb('structured_response').$type<{
      assessment?: string;
      severity?: 'low' | 'moderate' | 'high_risk';
      safetyWarnings?: string[];
      toolsNeeded?: string[];
      steps?: { stepNumber: number; title: string; instruction: string }[];
      whenToCallPro?: string;
      translatedSummary?: string;
      targetLanguage?: string;
      diagramSvg?: string;
    }>(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_fixai_messages_conv').on(table.conversationId)]
);

export const fixaiTemplates = pgTable(
  'fixai_templates',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    title: text('title').notNull(),
    category: text('category').notNull(),
    checklist: jsonb('checklist').$type<string[]>().notNull().default([]),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('idx_fixai_templates_user').on(table.userId)]
);

export const dailyActivities = pgTable(
  'daily_activities',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    activityDate: text('activity_date').notNull(),
    weekKey: text('week_key').notNull(),
    activityType: text('activity_type').notNull(),
    activityKey: text('activity_key').notNull(),
    xpAwarded: integer('xp_awarded').notNull().default(0),
    notes: text('notes').notNull().default(''),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('uq_daily_activity_once').on(
      table.userId,
      table.activityDate,
      table.activityType,
      table.activityKey
    ),
    index('idx_daily_activities_user_week').on(table.userId, table.weekKey),
  ]
);

export const academyProgress = pgTable(
  'academy_progress',
  {
    id: serial('id').primaryKey(),
    userId: integer('user_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    lessonSlug: text('lesson_slug').notNull(),
    quizScore: integer('quiz_score').notNull().default(0),
    quizTotal: integer('quiz_total').notNull().default(0),
    passed: boolean('passed').notNull().default(false),
    completedAt: timestamp('completed_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_academy_user_lesson').on(table.userId, table.lessonSlug)]
);

export const blockedUsers = pgTable(
  'blocked_users',
  {
    id: serial('id').primaryKey(),
    blockerId: integer('blocker_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    blockedId: integer('blocked_id')
      .references(() => profiles.id, { onDelete: 'cascade' })
      .notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('uq_blocked_users_pair').on(table.blockerId, table.blockedId)]
);

// Relations
export const profilesRelations = relations(profiles, ({ one, many }) => ({
  fixerProfile: one(fixerProfiles, {
    fields: [profiles.id],
    references: [fixerProfiles.userId],
  }),
  repairRequests: many(repairRequests),
  bookingsAsCustomer: many(bookings),
  communityPosts: many(communityPosts),
  notifications: many(notifications),
  subscription: one(subscriptions, {
    fields: [profiles.id],
    references: [subscriptions.userId],
  }),
  adminRole: one(adminRoles, {
    fields: [profiles.id],
    references: [adminRoles.userId],
  }),
}));

export const fixerProfilesRelations = relations(fixerProfiles, ({ one, many }) => ({
  user: one(profiles, {
    fields: [fixerProfiles.userId],
    references: [profiles.id],
  }),
  skills: many(fixerSkills),
  listings: many(serviceListings),
  bookings: many(bookings),
  reviews: many(reviews),
}));

export const serviceListingsRelations = relations(serviceListings, ({ one }) => ({
  fixer: one(fixerProfiles, {
    fields: [serviceListings.fixerProfileId],
    references: [fixerProfiles.id],
  }),
  category: one(serviceCategories, {
    fields: [serviceListings.categoryId],
    references: [serviceCategories.id],
  }),
}));

export const bookingsRelations = relations(bookings, ({ one, many }) => ({
  customer: one(profiles, {
    fields: [bookings.customerId],
    references: [profiles.id],
  }),
  fixer: one(fixerProfiles, {
    fields: [bookings.fixerProfileId],
    references: [fixerProfiles.id],
  }),
  category: one(serviceCategories, {
    fields: [bookings.categoryId],
    references: [serviceCategories.id],
  }),
  quotations: many(quotations),
  review: one(reviews, {
    fields: [bookings.id],
    references: [reviews.bookingId],
  }),
}));

export { sql };
