import type { PGlite } from '@electric-sql/pglite';
import type { Pool } from 'pg';

const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS profiles (
  id SERIAL PRIMARY KEY,
  uid TEXT NOT NULL UNIQUE,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT,
  auth_provider TEXT NOT NULL DEFAULT 'email',
  email_verified BOOLEAN NOT NULL DEFAULT FALSE,
  verification_token TEXT,
  reset_token TEXT,
  reset_expires_at TIMESTAMP,
  role TEXT NOT NULL DEFAULT 'user',
  full_name TEXT NOT NULL,
  avatar_url TEXT,
  location TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  bio TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'active',
  xp_points INTEGER NOT NULL DEFAULT 0,
  level_name TEXT NOT NULL DEFAULT 'Beginner',
  current_streak INTEGER NOT NULL DEFAULT 0,
  longest_streak INTEGER NOT NULL DEFAULT 0,
  last_activity_date TEXT,
  share_neighbourhood_location BOOLEAN NOT NULL DEFAULT FALSE,
  preferred_language TEXT NOT NULL DEFAULT 'English',
  notification_prefs JSONB NOT NULL DEFAULT '{"frequency":"instant","quietHoursEnabled":false,"quietHoursStart":"22:00","quietHoursEnd":"07:00","emailReminders":true}'::jsonb,
  opt_out_public_recognition BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS xp_points INTEGER NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS level_name TEXT NOT NULL DEFAULT 'Beginner';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS current_streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS longest_streak INTEGER NOT NULL DEFAULT 0;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS last_activity_date TEXT;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS share_neighbourhood_location BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS preferred_language TEXT NOT NULL DEFAULT 'English';
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS notification_prefs JSONB NOT NULL DEFAULT '{"frequency":"instant","quietHoursEnabled":false,"quietHoursStart":"22:00","quietHoursEnd":"07:00","emailReminders":true}'::jsonb;
ALTER TABLE profiles ADD COLUMN IF NOT EXISTS opt_out_public_recognition BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_profiles_email ON profiles (email);
CREATE INDEX IF NOT EXISTS idx_profiles_role ON profiles (role);

CREATE TABLE IF NOT EXISTS service_categories (
  id SERIAL PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  icon_name TEXT NOT NULL,
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS fixer_profiles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  professional_name TEXT NOT NULL,
  headline TEXT NOT NULL DEFAULT '',
  bio TEXT NOT NULL DEFAULT '',
  experience_years INTEGER NOT NULL DEFAULT 0,
  service_areas JSONB NOT NULL DEFAULT '[]'::jsonb,
  languages_supported JSONB NOT NULL DEFAULT '["English"]'::jsonb,
  availability_status TEXT NOT NULL DEFAULT 'available',
  availability_hours TEXT NOT NULL DEFAULT 'Mon–Sat, 9:00 AM – 7:00 PM',
  portfolio_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  verification_status TEXT NOT NULL DEFAULT 'unverified',
  verification_notes TEXT DEFAULT '',
  verification_docs JSONB NOT NULL DEFAULT '{}'::jsonb,
  verified_at TIMESTAMP,
  verified_by_admin_id INTEGER,
  rating_avg NUMERIC(3,2) NOT NULL DEFAULT '0.00',
  review_count INTEGER NOT NULL DEFAULT 0,
  completed_jobs_count INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE fixer_profiles ADD COLUMN IF NOT EXISTS verification_docs JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE fixer_profiles ADD COLUMN IF NOT EXISTS languages_supported JSONB NOT NULL DEFAULT '["English"]'::jsonb;
CREATE INDEX IF NOT EXISTS idx_fixer_profiles_user ON fixer_profiles (user_id);
CREATE INDEX IF NOT EXISTS idx_fixer_profiles_availability ON fixer_profiles (availability_status);
CREATE INDEX IF NOT EXISTS idx_fixer_profiles_verification ON fixer_profiles (verification_status);

CREATE TABLE IF NOT EXISTS fixer_skills (
  id SERIAL PRIMARY KEY,
  fixer_profile_id INTEGER NOT NULL REFERENCES fixer_profiles(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES service_categories(id) ON DELETE CASCADE,
  skill_name TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fixer_skills_fixer ON fixer_skills (fixer_profile_id);
CREATE INDEX IF NOT EXISTS idx_fixer_skills_category ON fixer_skills (category_id);

CREATE TABLE IF NOT EXISTS service_listings (
  id SERIAL PRIMARY KEY,
  fixer_profile_id INTEGER NOT NULL REFERENCES fixer_profiles(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES service_categories(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  price_inr INTEGER NOT NULL,
  pricing_unit TEXT NOT NULL DEFAULT 'fixed',
  service_mode TEXT NOT NULL DEFAULT 'onsite',
  location TEXT NOT NULL,
  image_url TEXT,
  is_active BOOLEAN NOT NULL DEFAULT TRUE,
  moderation_status TEXT NOT NULL DEFAULT 'approved',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_listings_fixer ON service_listings (fixer_profile_id);
CREATE INDEX IF NOT EXISTS idx_listings_category ON service_listings (category_id);
CREATE INDEX IF NOT EXISTS idx_listings_active ON service_listings (is_active);

CREATE TABLE IF NOT EXISTS repair_requests (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES service_categories(id) ON DELETE RESTRICT,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  assistance_mode TEXT NOT NULL DEFAULT 'physical',
  media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  budget_inr INTEGER,
  urgency TEXT NOT NULL DEFAULT 'normal',
  preferred_date TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE repair_requests ADD COLUMN IF NOT EXISTS urgency TEXT NOT NULL DEFAULT 'normal';
ALTER TABLE repair_requests ADD COLUMN IF NOT EXISTS preferred_date TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_repair_requests_customer ON repair_requests (customer_id);
CREATE INDEX IF NOT EXISTS idx_repair_requests_category ON repair_requests (category_id);

CREATE TABLE IF NOT EXISTS bookings (
  id SERIAL PRIMARY KEY,
  repair_request_id INTEGER REFERENCES repair_requests(id) ON DELETE SET NULL,
  customer_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  fixer_profile_id INTEGER NOT NULL REFERENCES fixer_profiles(id) ON DELETE CASCADE,
  service_listing_id INTEGER REFERENCES service_listings(id) ON DELETE SET NULL,
  category_id INTEGER NOT NULL REFERENCES service_categories(id) ON DELETE RESTRICT,
  problem_title TEXT NOT NULL,
  problem_description TEXT NOT NULL,
  service_location TEXT NOT NULL,
  assistance_mode TEXT NOT NULL DEFAULT 'physical',
  media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'Pending',
  customer_completed BOOLEAN NOT NULL DEFAULT FALSE,
  fixer_completed BOOLEAN NOT NULL DEFAULT FALSE,
  customer_completed_at TIMESTAMP,
  fixer_completed_at TIMESTAMP,
  appointment_at TEXT,
  proposed_appointment_at TEXT,
  appointment_notes TEXT,
  dispute_reason TEXT DEFAULT '',
  quoted_price_inr INTEGER,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_completed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS fixer_completed BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS customer_completed_at TIMESTAMP;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS fixer_completed_at TIMESTAMP;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS proposed_appointment_at TEXT;
ALTER TABLE bookings ADD COLUMN IF NOT EXISTS dispute_reason TEXT DEFAULT '';
CREATE INDEX IF NOT EXISTS idx_bookings_customer ON bookings (customer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_fixer ON bookings (fixer_profile_id);
CREATE INDEX IF NOT EXISTS idx_bookings_status ON bookings (status);

CREATE TABLE IF NOT EXISTS quotations (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
  fixer_profile_id INTEGER NOT NULL REFERENCES fixer_profiles(id) ON DELETE CASCADE,
  amount_inr INTEGER NOT NULL,
  breakdown TEXT NOT NULL,
  estimated_duration TEXT NOT NULL DEFAULT '1–2 hours',
  status TEXT NOT NULL DEFAULT 'sent',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_quotations_booking ON quotations (booking_id);

CREATE TABLE IF NOT EXISTS conversations (
  id SERIAL PRIMARY KEY,
  customer_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  fixer_profile_id INTEGER NOT NULL REFERENCES fixer_profiles(id) ON DELETE CASCADE,
  booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
  muted_by_customer BOOLEAN NOT NULL DEFAULT FALSE,
  muted_by_fixer BOOLEAN NOT NULL DEFAULT FALSE,
  last_message_at TIMESTAMP NOT NULL DEFAULT NOW(),
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS muted_by_customer BOOLEAN NOT NULL DEFAULT FALSE;
ALTER TABLE conversations ADD COLUMN IF NOT EXISTS muted_by_fixer BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_conversations_customer ON conversations (customer_id);
CREATE INDEX IF NOT EXISTS idx_conversations_fixer ON conversations (fixer_profile_id);

CREATE TABLE IF NOT EXISTS messages (
  id SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  sender_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  body TEXT NOT NULL DEFAULT '',
  attachment_url TEXT,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  read_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_messages_conversation ON messages (conversation_id);
CREATE INDEX IF NOT EXISTS idx_messages_sender ON messages (sender_id);

CREATE TABLE IF NOT EXISTS community_posts (
  id SERIAL PRIMARY KEY,
  author_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category_id INTEGER REFERENCES service_categories(id) ON DELETE SET NULL,
  post_type TEXT NOT NULL DEFAULT 'question',
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  media_urls JSONB NOT NULL DEFAULT '[]'::jsonb,
  before_media_url TEXT,
  after_media_url TEXT,
  likes_count INTEGER NOT NULL DEFAULT 0,
  comments_count INTEGER NOT NULL DEFAULT 0,
  moderation_status TEXT NOT NULL DEFAULT 'visible',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS before_media_url TEXT;
ALTER TABLE community_posts ADD COLUMN IF NOT EXISTS after_media_url TEXT;
CREATE INDEX IF NOT EXISTS idx_community_posts_author ON community_posts (author_id);
CREATE INDEX IF NOT EXISTS idx_community_posts_category ON community_posts (category_id);
CREATE INDEX IF NOT EXISTS idx_community_posts_type ON community_posts (post_type);

CREATE TABLE IF NOT EXISTS community_comments (
  id SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  author_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  parent_comment_id INTEGER,
  body TEXT NOT NULL,
  is_accepted_solution BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
ALTER TABLE community_comments ADD COLUMN IF NOT EXISTS parent_comment_id INTEGER;
CREATE INDEX IF NOT EXISTS idx_community_comments_post ON community_comments (post_id);

CREATE TABLE IF NOT EXISTS community_likes (
  id SERIAL PRIMARY KEY,
  post_id INTEGER NOT NULL REFERENCES community_posts(id) ON DELETE CASCADE,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_community_likes_post_user ON community_likes (post_id, user_id);

CREATE TABLE IF NOT EXISTS reviews (
  id SERIAL PRIMARY KEY,
  booking_id INTEGER NOT NULL UNIQUE REFERENCES bookings(id) ON DELETE CASCADE,
  customer_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  fixer_profile_id INTEGER NOT NULL REFERENCES fixer_profiles(id) ON DELETE CASCADE,
  rating INTEGER NOT NULL,
  comment TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reviews_fixer ON reviews (fixer_profile_id);

CREATE TABLE IF NOT EXISTS notifications (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  type TEXT NOT NULL,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  link_tab TEXT DEFAULT 'home',
  reference_id INTEGER,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_notifications_user ON notifications (user_id);

CREATE TABLE IF NOT EXISTS reports (
  id SERIAL PRIMARY KEY,
  reporter_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  target_type TEXT NOT NULL,
  target_id INTEGER NOT NULL,
  reason TEXT NOT NULL,
  details TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  reviewed_by_admin_id INTEGER,
  resolution_notes TEXT DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_reports_status ON reports (status);

CREATE TABLE IF NOT EXISTS subscriptions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL DEFAULT 'free',
  price_inr INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'inactive',
  provider_name TEXT DEFAULT 'razorpay',
  provider_subscription_id TEXT,
  current_period_start TIMESTAMP,
  current_period_end TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  booking_id INTEGER REFERENCES bookings(id) ON DELETE SET NULL,
  subscription_id INTEGER REFERENCES subscriptions(id) ON DELETE SET NULL,
  amount_inr INTEGER NOT NULL,
  currency TEXT NOT NULL DEFAULT 'INR',
  provider TEXT NOT NULL DEFAULT 'unconfigured',
  provider_order_id TEXT,
  status TEXT NOT NULL DEFAULT 'pending',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_payments_user ON payments (user_id);

CREATE TABLE IF NOT EXISTS admin_roles (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL UNIQUE REFERENCES profiles(id) ON DELETE CASCADE,
  role_level TEXT NOT NULL DEFAULT 'super_admin',
  granted_at TIMESTAMP NOT NULL DEFAULT NOW(),
  granted_by TEXT DEFAULT 'system'
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  admin_user_id INTEGER REFERENCES profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_id INTEGER,
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON audit_logs (created_at);

CREATE TABLE IF NOT EXISTS fixai_conversations (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  language TEXT NOT NULL DEFAULT 'English',
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fixai_conv_user ON fixai_conversations (user_id);

CREATE TABLE IF NOT EXISTS fixai_messages (
  id SERIAL PRIMARY KEY,
  conversation_id INTEGER NOT NULL REFERENCES fixai_conversations(id) ON DELETE CASCADE,
  role TEXT NOT NULL,
  prompt_text TEXT NOT NULL DEFAULT '',
  media_url TEXT,
  media_mime_type TEXT,
  structured_response JSONB,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fixai_messages_conv ON fixai_messages (conversation_id);

CREATE TABLE IF NOT EXISTS fixai_templates (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  checklist JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_fixai_templates_user ON fixai_templates (user_id);

CREATE TABLE IF NOT EXISTS daily_activities (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  activity_date TEXT NOT NULL,
  week_key TEXT NOT NULL,
  activity_type TEXT NOT NULL,
  activity_key TEXT NOT NULL,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_daily_activity_once ON daily_activities (user_id, activity_date, activity_type, activity_key);
CREATE INDEX IF NOT EXISTS idx_daily_activities_user_week ON daily_activities (user_id, week_key);

CREATE TABLE IF NOT EXISTS xp_ledger (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_ref TEXT NOT NULL,
  xp_delta INTEGER NOT NULL,
  description TEXT NOT NULL,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_xp_ledger_source ON xp_ledger (user_id, source_type, source_ref);
CREATE INDEX IF NOT EXISTS idx_xp_ledger_user_created ON xp_ledger (user_id, created_at);

CREATE TABLE IF NOT EXISTS user_badges (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  badge_code TEXT NOT NULL,
  badge_title TEXT NOT NULL,
  badge_description TEXT NOT NULL,
  earned_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_user_badge ON user_badges (user_id, badge_code);

CREATE TABLE IF NOT EXISTS followed_topics (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  category_id INTEGER NOT NULL REFERENCES service_categories(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_followed_topic_user_cat ON followed_topics (user_id, category_id);

CREATE TABLE IF NOT EXISTS saved_solutions (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  source_type TEXT NOT NULL,
  source_id INTEGER NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  category_name TEXT NOT NULL DEFAULT 'General',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_saved_solution_once ON saved_solutions (user_id, source_type, source_id);

CREATE TABLE IF NOT EXISTS academy_progress (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  lesson_slug TEXT NOT NULL,
  quiz_score INTEGER NOT NULL DEFAULT 0,
  quiz_total INTEGER NOT NULL DEFAULT 0,
  passed BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_academy_user_lesson ON academy_progress (user_id, lesson_slug);

CREATE TABLE IF NOT EXISTS favourite_fixers (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  fixer_profile_id INTEGER NOT NULL REFERENCES fixer_profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_favourite_fixer ON favourite_fixers (user_id, fixer_profile_id);

CREATE TABLE IF NOT EXISTS home_appliances (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  model_number TEXT NOT NULL DEFAULT '',
  category TEXT NOT NULL DEFAULT 'Home Appliances',
  purchase_date TEXT NOT NULL DEFAULT '',
  photo_url TEXT,
  notes TEXT NOT NULL DEFAULT '',
  maintenance_interval_days INTEGER,
  last_serviced_date TEXT NOT NULL DEFAULT '',
  next_maintenance_date TEXT NOT NULL DEFAULT '',
  reminder_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_home_appliances_user ON home_appliances (user_id);

CREATE TABLE IF NOT EXISTS home_repair_history (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  appliance_id INTEGER REFERENCES home_appliances(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  service_date TEXT NOT NULL,
  cost_inr INTEGER,
  performed_by TEXT NOT NULL DEFAULT '',
  receipt_url TEXT,
  notes TEXT NOT NULL DEFAULT '',
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_home_repair_history_user ON home_repair_history (user_id);

CREATE TABLE IF NOT EXISTS warranty_records (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  appliance_id INTEGER REFERENCES home_appliances(id) ON DELETE SET NULL,
  item_name TEXT NOT NULL,
  brand TEXT NOT NULL DEFAULT '',
  provider TEXT NOT NULL DEFAULT '',
  purchase_date TEXT NOT NULL DEFAULT '',
  expiry_date TEXT NOT NULL,
  document_url TEXT,
  notes TEXT NOT NULL DEFAULT '',
  reminder_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_warranty_records_user ON warranty_records (user_id);

CREATE TABLE IF NOT EXISTS maintenance_tasks (
  id SERIAL PRIMARY KEY,
  user_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  appliance_id INTEGER REFERENCES home_appliances(id) ON DELETE SET NULL,
  title TEXT NOT NULL,
  due_date TEXT NOT NULL,
  notes TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'pending',
  reminder_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  completed_at TIMESTAMP,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_maintenance_tasks_user ON maintenance_tasks (user_id);
CREATE INDEX IF NOT EXISTS idx_maintenance_tasks_due ON maintenance_tasks (due_date);

CREATE TABLE IF NOT EXISTS blocked_users (
  id SERIAL PRIMARY KEY,
  blocker_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  blocked_id INTEGER NOT NULL REFERENCES profiles(id) ON DELETE CASCADE,
  created_at TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_blocked_users_pair ON blocked_users (blocker_id, blocked_id);
`;

const SEED_CATEGORIES_SQL = `
INSERT INTO service_categories (slug, name, description, icon_name, sort_order) VALUES
  ('plumbing', 'Plumbing & Pipes', 'Leaks, taps, water heaters, drainage, and bathroom fittings.', 'Droplets', 1),
  ('electrical', 'Electrical & Wiring', 'Switches, MCBs, ceiling fans, inverters, and lighting.', 'Zap', 2),
  ('appliances', 'Home Appliances', 'Washing machines, refrigerators, microwaves, and RO purifiers.', 'Settings', 3),
  ('electronics', 'Electronics & Tech', 'Laptops, phones, Wi-Fi routers, printers, and PCB repairs.', 'Cpu', 4),
  ('carpentry', 'Carpentry & Woodwork', 'Doors, hinges, cabinets, furniture assembly, and locks.', 'Hammer', 5),
  ('ac-cooling', 'AC & Cooling', 'Split/window AC servicing, gas checks, and airflow diagnostics.', 'Wind', 6),
  ('painting', 'Painting & Masonry', 'Wall touch-ups, waterproofing, tile grouting, and sealing.', 'Paintbrush', 7),
  ('general-repair', 'General Handyman', 'Mounting, shelving, odd jobs, and multi-trade home fixes.', 'Wrench', 8),
  ('furniture', 'Furniture Assembly & Repair', 'Wardrobes, beds, modular desks, hinges, and shelving.', 'Hammer', 9),
  ('gardening', 'Gardening & Outdoor', 'Lawn care, balcony planters, pruning, and outdoor upkeep.', 'Sprout', 10),
  ('vehicle', 'Vehicle-Related Services', 'Two-wheeler/car battery checks, puncture help, and detailing.', 'Car', 11)
ON CONFLICT (slug) DO NOTHING;
`;

export async function ensurePostgresSchema(client: PGlite | Pool) {
  if ('exec' in client && typeof client.exec === 'function') {
    await client.exec(SCHEMA_SQL);
    await client.exec(SEED_CATEGORIES_SQL);
    return;
  }
  const pool = client as Pool;
  await pool.query(SCHEMA_SQL);
  await pool.query(SEED_CATEGORIES_SQL);
}

export async function ensureLocalPostgresSchema(client: PGlite) {
  return ensurePostgresSchema(client);
}
