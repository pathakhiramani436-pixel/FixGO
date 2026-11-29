# FixGo Admin Console (Standalone Project)

This directory is an independent free-tier deployment project (e.g. Vercel) for FixGo administrators, sharing the same PostgreSQL database (`DATABASE_URL` from Neon, Supabase, Render, or local PostgreSQL — or local `.fixgo-pgdata` in dev) as the main FixGo application while enforcing strict database-backed `admin_roles` authorization.

## Granting Administrator Access
Administrators are authorized exclusively via the `admin_roles` table in PostgreSQL (never via frontend role selectors):

```sql
INSERT INTO admin_roles (user_id, role_level, granted_by)
SELECT id, 'super_admin', 'bootstrap'
FROM profiles
WHERE email = 'admin@yourdomain.com';
```

## Deploying Separately on Vercel (Free Tier)
1. Set the Vercel Project Root Directory to `admin-app`.
2. Configure environment variables (`DATABASE_URL`, `ADMIN_AUTH_SECRET`).
3. Build command: `npm run build`.
