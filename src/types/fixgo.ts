export interface NotificationPrefs {
  frequency: 'instant' | 'daily_digest';
  quietHoursEnabled: boolean;
  quietHoursStart: string;
  quietHoursEnd: string;
  emailReminders: boolean;
}

export interface AuthUser {
  id: number;
  uid: string;
  email: string;
  authProvider?: string;
  emailVerified: boolean;
  role: 'user' | 'fixer' | 'both' | string;
  fullName: string;
  avatarUrl: string | null;
  location: string | null;
  phone: string | null;
  bio: string | null;
  status: string;
  fixerProfileId: number | null;
  isPlusActive: boolean;
  isAdmin?: boolean;
  xpPoints?: number;
  levelName?:
    | 'Beginner'
    | 'Skilled'
    | 'Expert'
    | 'Advanced Contributor'
    | 'Community Champion'
    | string;
  currentStreak?: number;
  longestStreak?: number;
  shareNeighbourhoodLocation?: boolean;
  preferredLanguage?: string;
  notificationPrefs?: NotificationPrefs;
  optOutPublicRecognition?: boolean;
}

export interface ServiceCategory {
  id: number;
  slug: string;
  name: string;
  description: string;
  iconName: string;
  sortOrder: number;
}

export interface MarketplaceListing {
  id: number;
  fixerProfileId: number;
  categoryId: number;
  title: string;
  description: string;
  priceInr: number;
  pricingUnit: 'fixed' | 'hourly' | 'inspection' | string;
  serviceMode: 'onsite' | 'remote' | 'both' | string;
  location: string;
  imageUrl: string | null;
  isActive: boolean;
  createdAt: string;
  categoryName: string;
  fixerName: string;
  fixerHeadline: string;
  fixerAvailability: 'available' | 'busy' | 'offline' | string;
  fixerVerification: 'unverified' | 'pending' | 'verified' | 'rejected' | string;
  fixerRating: string;
  fixerReviewCount: number;
  fixerCompletedJobs: number;
  fixerAvatar: string | null;
  fixerSkills: string[];
}

export interface MarketplaceFixer {
  id: number;
  userId: number;
  professionalName: string;
  headline: string;
  experienceYears: number;
  serviceAreas: string[];
  languagesSupported?: string[];
  availabilityStatus: string;
  verificationStatus: string;
  ratingAvg: string;
  reviewCount: number;
  completedJobsCount: number;
  avatarUrl: string | null;
  skills: { fixerProfileId: number; categoryId: number; skillName: string }[];
}

export interface VerificationDocs {
  idType: string;
  idNumberLast4: string;
  idDocumentUrl: string;
  certificateUrls: string[];
  submittedAt: string;
}

export interface FixerDetailPayload {
  fixer: {
    id: number;
    userId: number;
    professionalName: string;
    headline: string;
    bio: string;
    experienceYears: number;
    serviceAreas: string[];
    languagesSupported?: string[];
    availabilityStatus: string;
    availabilityHours: string;
    portfolioUrls: string[];
    verificationStatus: string;
    verificationNotes?: string | null;
    ratingAvg: string;
    reviewCount: number;
    completedJobsCount: number;
    avatarUrl: string | null;
  };
  skills: { id: number; categoryId: number; skillName: string; categoryName: string }[];
  listings: MarketplaceListing[];
  reviews: {
    id: number;
    rating: number;
    comment: string;
    createdAt: string;
    customerName: string;
  }[];
}

export interface OwnFixerProfile {
  id: number;
  userId: number;
  professionalName: string;
  headline: string;
  bio: string;
  experienceYears: number;
  serviceAreas: string[];
  languagesSupported?: string[];
  availabilityStatus: 'available' | 'busy' | 'offline';
  availabilityHours: string;
  portfolioUrls: string[];
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected';
  verificationNotes: string | null;
  verificationDocs?: VerificationDocs | null;
  ratingAvg: string;
  reviewCount: number;
  completedJobsCount: number;
}

export interface QuotationItem {
  id: number;
  bookingId: number;
  amountInr: number;
  breakdown: string;
  estimatedDuration: string;
  status: string;
  createdAt: string;
}

export interface BookingItem {
  id: number;
  repairRequestId: number | null;
  customerId: number;
  fixerProfileId: number;
  serviceListingId: number | null;
  categoryId: number;
  categoryName: string;
  problemTitle: string;
  problemDescription: string;
  serviceLocation: string;
  assistanceMode: 'physical' | 'remote';
  mediaUrls: string[];
  status: string;
  customerCompleted: boolean;
  fixerCompleted: boolean;
  customerCompletedAt: string | null;
  fixerCompletedAt: string | null;
  appointmentAt: string | null;
  proposedAppointmentAt?: string | null;
  appointmentNotes: string | null;
  disputeReason?: string | null;
  quotedPriceInr: number | null;
  paymentStatus?: 'paid' | 'unpaid';
  paidAmountInr?: number | null;
  paidProvider?: string | null;
  paidOrderId?: string | null;
  createdAt: string;
  updatedAt: string;
  fixerName?: string;
  fixerUserId?: number;
  customerName?: string;
  quotations: QuotationItem[];
  review: { id: number; rating: number; comment: string; createdAt: string } | null;
}

export interface RepairRequestItem {
  id: number;
  customerId: number;
  categoryId: number;
  categoryName: string;
  title: string;
  description: string;
  location: string;
  assistanceMode: 'physical' | 'remote' | string;
  budgetInr: number | null;
  urgency: 'low' | 'normal' | 'urgent' | 'emergency' | string;
  preferredDate: string;
  mediaUrls: string[];
  status: string;
  createdAt: string;
}

export interface SandboxPaymentRecord {
  id: number;
  userId: number;
  bookingId: number | null;
  subscriptionId: number | null;
  amountInr: number;
  currency: string;
  provider: string;
  providerOrderId: string | null;
  status: string;
  createdAt: string;
}

export interface ConversationItem {
  id: number;
  customerId: number;
  fixerProfileId: number;
  bookingId: number | null;
  lastMessageAt: string;
  customerName: string;
  fixerName: string;
  fixerUserId: number;
  counterpartUserId?: number;
  counterpartName: string;
  mutedByMe?: boolean;
  counterpartBlocked?: boolean;
  unreadCount: number;
  lastMessage: ChatMessage | null;
}

export interface ChatMessage {
  id: number;
  conversationId: number;
  senderId: number;
  body: string;
  attachmentUrl: string | null;
  isRead: boolean;
  readAt: string | null;
  createdAt: string;
}

export interface CommunityPost {
  id: number;
  authorId: number;
  categoryId: number | null;
  categoryName: string | null;
  postType: 'question' | 'solution' | 'showcase' | 'before_after' | 'video' | string;
  title: string;
  body: string;
  mediaUrls: string[];
  beforeMediaUrl?: string | null;
  afterMediaUrl?: string | null;
  likesCount: number;
  commentsCount: number;
  createdAt: string;
  authorName: string;
  authorAvatar: string | null;
  authorRole: string;
  likedByMe: boolean;
  savedByMe?: boolean;
}

export interface CommunityComment {
  id: number;
  postId: number;
  authorId: number;
  parentCommentId?: number | null;
  body: string;
  isAcceptedSolution: boolean;
  createdAt: string;
  authorName: string;
  authorRole?: string;
}

export interface FixAiResponseData {
  assessment: string;
  severity: 'low' | 'moderate' | 'high_risk';
  possibleCauses?: string[];
  clarifyingQuestions?: string[];
  suggestedCategorySlug?: string;
  safetyWarnings: string[];
  toolsNeeded: string[];
  steps: { stepNumber: number; title: string; instruction: string }[];
  whenToCallPro: string;
  translatedSummary: string;
  targetLanguage: string;
  diagramTitle?: string;
  diagramNodes?: { label: string; detail: string; kind: 'input' | 'inspect' | 'action' | string }[];
  diagramSvg: string;
  relatedCommunityPosts?: { id: number; title: string; postType: string }[];
}

export interface FixAiMessage {
  id: number;
  conversationId: number;
  role: 'user' | 'assistant';
  promptText: string;
  mediaUrl: string | null;
  mediaMimeType: string | null;
  structuredResponse: FixAiResponseData | null;
  createdAt: string;
}

export interface AppNotification {
  id: number;
  type: string;
  title: string;
  body: string;
  linkTab: string;
  referenceId: number | null;
  isRead: boolean;
  createdAt: string;
}

export interface DailyHubPayload {
  schedule: {
    activityDate: string;
    weekKey: string;
    challenge: {
      key: string;
      title: string;
      description: string;
      category: string;
      xpReward: number;
      safetyNote: string;
    };
    tip: {
      key: string;
      title: string;
      tip: string;
      category: string;
      xpReward: number;
    };
    quiz: {
      key: string;
      question: string;
      options: string[];
      correctIndex: number;
      explanation: string;
      xpReward: number;
    };
    dailyTask: {
      key: string;
      title: string;
      description: string;
      xpReward: number;
    };
    weeklyMissions: {
      key: string;
      title: string;
      description: string;
      targetCount: number;
      xpReward: number;
    }[];
  };
  completedTodayKeys: string[];
  completedThisWeekKeys: string[];
  weeklySignals: Record<string, boolean>;
  history: {
    id: number;
    activityDate: string;
    activityType: string;
    activityKey: string;
    xpAwarded: number;
    notes: string;
    createdAt: string;
  }[];
  badges: {
    id: number;
    badgeSlug: string;
    badgeTitle: string;
    badgeDescription: string;
    earnedAt: string;
  }[];
  xpLedger: {
    id: number;
    sourceType: string;
    xpDelta: number;
    description: string;
    createdAt: string;
  }[];
  gamification: {
    xpPoints: number;
    level: 'Beginner' | 'Skilled' | 'Expert' | string;
    nextThreshold: number | null;
    progressPercent: number;
    currentStreak: number;
    longestStreak: number;
  };
}

export interface ChampionsPayload {
  leaderboard: {
    id: number;
    fullName: string;
    role: string;
    location: string | null;
    xpPoints: number;
    levelName: string;
    currentStreak: number;
  }[];
  weeklyChampions: {
    userId: number;
    fullName: string;
    levelName: string;
    postsCount: number;
    solutionsCount: number;
    commentsCount: number;
    helpfulVotes: number;
    contributionScore: number;
  }[];
  helperSpotlight: {
    fixerId: number;
    professionalName: string;
    headline: string;
    verificationStatus: string;
    ratingAvg: string;
    reviewCount: number;
    completedJobsCount: number;
  }[];
}

export interface AcademyLessonItem {
  slug: string;
  title: string;
  category: string;
  durationMinutes: number;
  difficulty: string;
  summary: string;
  safeDiyScope: string[];
  callProBoundary: string[];
  steps: string[];
  quiz: {
    question: string;
    options: string[];
    correctIndex: number;
    explanation: string;
  }[];
  xpReward: number;
  progress: {
    quizScore: number;
    quizTotal: number;
    passed: boolean;
    completedAt: string;
  } | null;
}

export interface SavedSolutionItem {
  id: number;
  sourceType: 'community_post' | 'fixai_message' | 'academy_lesson' | string;
  sourceId: number;
  title: string;
  summary: string;
  categoryName: string;
  createdAt: string;
}

export interface HomeAppliance {
  id: number;
  name: string;
  brand: string;
  modelNumber: string;
  category: string;
  purchaseDate: string;
  photoUrl: string | null;
  notes: string;
  maintenanceIntervalDays: number | null;
  nextMaintenanceDate: string;
  reminderEnabled: boolean;
  createdAt: string;
}

export interface HomeRepairRecord {
  id: number;
  applianceId: number | null;
  title: string;
  serviceDate: string;
  costInr: number | null;
  performedBy: string;
  receiptUrl: string | null;
  notes: string;
  createdAt: string;
}

export interface WarrantyRecord {
  id: number;
  applianceId: number | null;
  itemName: string;
  brand: string;
  provider: string;
  purchaseDate: string;
  expiryDate: string;
  documentUrl: string | null;
  notes: string;
  reminderEnabled: boolean;
  expiryInfo: {
    status: 'expired' | 'expiring_soon' | 'active';
    daysRemaining: number;
  };
}

export interface MaintenanceTask {
  id: number;
  applianceId: number | null;
  title: string;
  dueDate: string;
  status: 'pending' | 'completed' | string;
  notes: string;
  reminderEnabled: boolean;
  completedAt: string | null;
}

export interface MyHomePassportPayload {
  appliances: HomeAppliance[];
  repairs: HomeRepairRecord[];
  warranties: WarrantyRecord[];
  tasks: MaintenanceTask[];
  savedSolutions: SavedSolutionItem[];
  bookingAppointments: {
    id: number;
    problemTitle: string;
    status: string;
    appointmentAt: string | null;
    createdAt: string;
    fixerName: string;
  }[];
}

export interface AdminVerificationFixer {
  id: number;
  userId: number;
  professionalName: string;
  headline: string;
  bio: string;
  experienceYears: number;
  serviceAreas: string[];
  availabilityStatus: string;
  verificationStatus: 'unverified' | 'pending' | 'verified' | 'rejected' | string;
  verificationNotes: string | null;
  verificationDocs: VerificationDocs | null;
  verifiedAt: string | null;
  ratingAvg: string;
  reviewCount: number;
  completedJobsCount: number;
  updatedAt: string;
  email: string;
  fullName: string;
  location: string | null;
  accountStatus: string;
  skills: { fixerProfileId: number; skillName: string; categoryName: string }[];
}

export type AppTab = 'home' | 'marketplace' | 'fixai' | 'community' | 'myhome' | 'profile';

export type ActivityEventType =
  | 'fixer_joined'
  | 'fixer_verified'
  | 'listing_created'
  | 'community_post_shared';

export interface PublicActivityEvent {
  id: string;
  type: ActivityEventType;
  title: string;
  subtitle: string;
  actorName: string;
  location: string | null;
  categoryName: string | null;
  targetTab: 'marketplace' | 'community';
  createdAt: string;
}


