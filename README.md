# FixGo — Everyday Problem-Solving & Home-Maintenance Platform

FixGo (*"Every Problem Has a Fix."*) is a full-stack home-maintenance, verified repair marketplace, diagnostic AI (`FixAI`), community & learning platform, and private household passport built with React, TypeScript, Express, Drizzle ORM, and PostgreSQL.

## Architecture & Strict Admin Separation

FixGo separates customer/fixer operations from platform administration across two dedicated applications sharing the database schema:

- **Customer & Fixer App (`/`)**: Express + Vite SPA (`server.ts`, `src/`), port `3000`. Includes authentication, Marketplace, Fixer Studio, FixAI diagnostics, Community, FixGo Daily, Jugaad Academy, Neighbourhood Help, My Home Passport, Warranty Vault, Maintenance Calendar, Messages, Notifications, Sandbox Payments, and User Profile. Contains zero admin controls or routes.
- **Standalone Admin Console (`/admin-app/`)**: Express + Vite SPA (`admin-app/server.ts`, `admin-app/src/`), port `3001`. Database-authorized admin roles (`super_admin`, `verifier`, `moderator`) with HttpOnly cookie auth, Fixer verification document review, Listing & Community moderation, Reports queue, Booking Dispute Resolution, Service Categories CRUD, Platform Announcements, Engagement analytics, Admin Role management, and Audit Logs.

## 100% Free Stack (No Google Cloud Required)

FixGo is built to run completely free with zero paid cloud infrastructure or billing accounts:

- **Local Embedded PostgreSQL (default, $0)**: With no database environment variables set (or with `USE_EMBEDDED_DB=true`), FixGo automatically runs an embedded `@electric-sql/pglite` PostgreSQL database stored in `.fixgo-pgdata` and initializes all tables automatically (`src/db/bootstrap.ts`). Because PGlite uses an exclusive file lock on `.fixgo-pgdata`, do not run the customer server (`port 3000`) and standalone admin server (`port 3001`) simultaneously against `.fixgo-pgdata`.
- **Free Hosted PostgreSQL (`DATABASE_URL`, $0)**: To share a single database between the Customer/Fixer App and the Standalone Admin Console (for example on Vercel free tier), paste any free PostgreSQL `DATABASE_URL` (e.g., **Neon**, **Supabase**, **Render**, or local PostgreSQL) into `.env`. Schema tables and categories are auto-initialized on boot.
- **Sandbox Payments & Free Email ($0)**: Built-in FixGo Sandbox Checkout (`PAYMENT_MODE="sandbox"`) handles test payments locally with zero payment gateway fees, and email verification/receipts default to free Ethereal preview links unless custom SMTP credentials are provided.

## Setup & Local Development

1. **Install dependencies**:
   ```bash
   npm install
   npm --prefix admin-app install
   ```
2. **Environment variables**: Copy `.env.example` to `.env` and configure any optional free integrations:
   - `DATABASE_URL`: Optional free-tier PostgreSQL URL (Neon/Supabase/local Postgres). Leave blank to use built-in `.fixgo-pgdata`.
   - `GEMINI_API_KEY`: Optional free-tier key from Google AI Studio (no Google Cloud billing required) for FixAI diagnostics (`src/server/fixai.ts`).
   - `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM`: Optional SMTP credentials; defaults to free Nodemailer Ethereal preview URLs or user-authorized Gmail OAuth send tokens.
   - `ADMIN_OWNER_EMAIL`: Primary `super_admin` email (`pathakhiramani436@gmail.com`).
3. **Run the Customer & Fixer App (port 3000)**:
   ```bash
   npm run dev
   ```
4. **Run the Admin Console (port 3001)**:
   ```bash
   npm --prefix admin-app run dev
   ```

## Scripts & Verification

```bash
# Unit & domain logic tests
npx --yes tsx --test src/lib/domain.test.ts src/lib/platform.test.ts

# Typecheck / lint & production build (Main App)
npm run lint
npm run build

# Typecheck / lint & production build (Admin App)
npm --prefix admin-app run lint
npm --prefix admin-app run build
```
