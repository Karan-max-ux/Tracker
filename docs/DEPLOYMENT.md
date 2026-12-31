# CourseTrack Deployment Runbook

**Target stack:** Vercel Hobby · Neon Postgres (Free Tier) · Upstash Redis (Free Tier)  
**Verified against official docs:** 2026-12-31

> **Never commit `.env.local`, database passwords, API keys, or `pg_dump` backups to Git.**  
> **Never run `prisma migrate deploy` automatically inside preview or ordinary Vercel builds.**

---

## 1. Accounts & Current Free-Tier Limits (Costs)

| Service | Plan | Monthly Cost | Key Free-Tier Limits (2026) |
|---|---|---|---|
| **Vercel** | Hobby | **$0** | **4.5 MB** default inbound request body limit (`413` above limit; 20 MiB beta requires Fluid compute + Performance tier + `VERCEL_SUPPORT_LARGE_REQUEST_BODY=1`); up to **300s** Fluid compute max duration on Hobby; personal/non-commercial use. |
| **Neon Postgres** | Free Tier | **$0** | **1 GB** storage/project, **100 CU-hours/month**, auto-scales up to 2 CU (8 GB RAM), **scale-to-zero after 5 min idle** (~0.5–2s cold start), up to **10,000 pooled connections** via built-in PgBouncer, up to 10 branches/project. |
| **Upstash Redis** | Free Tier | **$0** | **250 MB** storage, **500,000 commands/month**, **10 GB** monthly bandwidth, 1 database, no credit card required. (PAYG overflow if upgraded: $0.20 / 100k commands.) |

*All three services stay at **$0/month** for single-owner / small personal usage. Optional paid APIs: OpenAI (`OPENAI_API_KEY`, only if you choose remote AI instead of Local Mode) and YouTube Data API v3 (free quota tier).*

---

## 2. Region Choice (Co-Locate All Three Services)

Pick the **closest region supported by all three providers** so auth/DB/rate-limit round trips stay fast:

- **Recommended from India / South Asia:** Singapore (`ap-southeast-1` on Neon & Upstash, `sin1` on Vercel) — or Mumbai (`ap-south-1` / `bom1`) if available in your Neon/Upstash Free Tier dropdown.
- **Alternative (US):** US East (`us-east-1` / `iad1`).
- Keep **Vercel Function Region**, **Neon Project Region**, and **Upstash Primary Region** in the **same geographic region**.

---

## 3. Environment Variables Reference

Configure these in **Vercel → Project Settings → Environment Variables** (never put secrets in `NEXT_PUBLIC_*`).

| Variable Name | Required in Prod? | Scope | Notes |
|---|---|---|---|
| `DATABASE_URL` | **Yes** | Server | **Neon Pooled URL** (hostname includes `-pooler`, ends with `?sslmode=require`). Used by the app runtime (`src/lib/server/db.ts`). |
| `DIRECT_URL` | **Yes** | CLI / Migrations | **Neon Direct (unpooled) URL** (no `-pooler`, ends with `?sslmode=require`). Used **only** by `prisma.config.ts` for manual migrations. |
| `BETTER_AUTH_SECRET` | **Yes** | Server | Random secret ≥ 32 chars. Generate locally: `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`. Use a **fresh secret** for production (do not reuse dev). |
| `BETTER_AUTH_URL` | **Yes** | Server | Canonical **`https://`** URL (e.g., `https://your-app.vercel.app`). Required to mark session cookies `Secure`. |
| `ALLOW_PUBLIC_SIGNUP` | Recommended | Server | Set to `false` (default). Keeps public registration blocked server-side. |
| `STORAGE_MODE` | Recommended | Server | Set to `database` (default). Only change to `local` for rollback. |
| `UPSTASH_REDIS_REST_URL` | **Yes** | Server | Upstash Redis REST URL (`https://...`). Required for shared serverless rate limiting across auth, assistant, YouTube import, and writes. |
| `UPSTASH_REDIS_REST_TOKEN` | **Yes** | Server | Upstash Redis REST token. |
| `AUTH_RATE_LIMIT_PER_MIN` | Optional | Server | Default `10` per IP/min on sign-in / sign-up / password-reset POST routes. |
| `ASSISTANT_RATE_LIMIT_PER_MIN` | Optional | Server | Default `20` per user/min. |
| `YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN` | Optional | Server | Default `15` per user/min. |
| `YOUTUBE_API_KEY` | Optional | Server | Only needed for live YouTube Data API v3 playlist imports. |
| `GOOGLE_CLIENT_ID` | Optional (pair) | Server | Google OAuth Client ID. Must be set **together** with `GOOGLE_CLIENT_SECRET` to display the Google button; leave both empty to disable Google login. |
| `GOOGLE_CLIENT_SECRET` | Optional (pair) | Server | Google OAuth Client Secret. Never expose in `NEXT_PUBLIC_*`. |
| `OPENAI_API_KEY` | Optional | Server | Only needed if using remote AI replies instead of Local Mode. |
| `OPENAI_MODEL` | Optional | Server | Optional override (default `gpt-4o-mini`). |

> **Preview deployments:** Keep `ALLOW_PUBLIC_SIGNUP=false`, point previews at a **separate Neon branch** (never production!), and never put migration commands in the Vercel build command.

---

## 4. Validate Production Env Settings (Locally Before Deploy)

Use `validateProductionEnv()` in [env.ts](file:///D:/Tracker/src/lib/env.ts) — or double-check manually that:
- `DATABASE_URL` uses `-pooler` (and is NOT `localhost` / `127.0.0.1`).
- `DIRECT_URL` does **NOT** use `-pooler`.
- `BETTER_AUTH_URL` starts with **`https://`**.
- `BETTER_AUTH_SECRET` is ≥ 32 random characters.
- Both `UPSTASH_REDIS_REST_URL` (`https://`) and `UPSTASH_REDIS_REST_TOKEN` are present (without them, production **fails closed with HTTP `503`** instead of falling back to in-memory limiting).
- `ALLOW_PUBLIC_SIGNUP` is `false`.

---

## 5. Run Migrations Manually Against Neon (Never During Builds)

CourseTrack's `package.json` build script is `prisma generate && next build` — it **does not** run migrations.

From your local terminal (with Neon URLs exported for that single shell session only — do not overwrite `.env.local`):

```powershell
$env:DIRECT_URL = "postgresql://<user>:<pass>@ep-xxx.<region>.aws.neon.tech/<db>?sslmode=require"
$env:DATABASE_URL = "postgresql://<user>:<pass>@ep-xxx-pooler.<region>.aws.neon.tech/<db>?sslmode=require"
npx prisma migrate deploy
npx prisma migrate status
```

Confirm `prisma.config.ts` connects via `DIRECT_URL` and reports `Database schema is up to date!`.

---

## 6. Copy Your Local Database (Including Your Account) to an Empty Neon Database

> **Back up FIRST, and never run this against a non-empty Neon database.**

### Step A — Back up your local database (`pg_dump`)
Keep the backup outside the repository folder (e.g., `D:\Backups\coursetrack-local-YYYY-MM-DD.dump`):

```powershell
mkdir D:\Backups -Force
# Replace <container-user> / <db> with your local Docker Postgres settings (port 5434)
docker exec coursetrack-postgres pg_dump -U coursetrack -d coursetrack --format=custom --no-owner --no-acl > D:\Backups\coursetrack-local-pre-neon.dump
```

*(Also download a JSON backup via **Settings → Data Transfer → Step 1** and **Export Database JSON → Step 5** as an extra human-readable safety copy.)*

### Step B — Apply migrations to the empty Neon database
Run Section 5 (`npx prisma migrate deploy`) first so Neon has all tables and the `StudySession_endTime_gt_startTime` SQL `CHECK` constraint.

### Step C — Copy data only (preserving tables, sequences, and constraints)
Because migrations already created the schema on Neon, restore **data only** (`--data-only --disable-triggers`) or run a full `pg_restore` into an **empty** Neon database created fresh without running migrations first:

**Option 1 (Recommended — schema from `migrate deploy`, data from `pg_dump`):**
```powershell
pg_dump "postgresql://coursetrack:<local-pass>@127.0.0.1:5434/coursetrack" `
  --data-only --no-owner --no-acl --exclude-table=_prisma_migrations `
  --format=plain -f D:\Backups\coursetrack-data-only.sql

psql "$env:DIRECT_URL" -v ON_ERROR_STOP=1 -f D:\Backups\coursetrack-data-only.sql
```

*(Note: copying the `user` and `account` tables keeps your exact email and hashed password. Existing `session` rows are harmless or can be cleared with `DELETE FROM "session";` so you start with fresh Secure HTTPS sessions on Vercel.)*

### Step D — Verify row counts match local
Compare row counts for `user`, `account`, `Course`, `CourseModule`, `CourseLesson`, `Task`, `StudySession`, `AvailabilityDay`, `AvailabilityWindow`, `Commitment`, `UserPreference`, `IntegrationPreference`, `AssistantConversation`, `AssistantMessage`, `DataImportRun`:

```powershell
psql "$env:DIRECT_URL" -c "\dt" -c "SELECT 'user', count(*) FROM \"user\" UNION ALL SELECT 'Course', count(*) FROM \"Course\" UNION ALL SELECT 'Task', count(*) FROM \"Task\" UNION ALL SELECT 'StudySession', count(*) FROM \"StudySession\";"
```

### Step E — Clean up shell variables & keep backups private
```powershell
Remove-Item Env:DIRECT_URL, Env:DATABASE_URL -ErrorAction SilentlyContinue
```

> **If your local browser backup exceeds Vercel's 4.5 MB limit:** Run `npm run dev` locally with `DATABASE_URL` temporarily pointed at your Neon pooled URL and import via `/settings/data` (uses the local `16 MB` limit). On hosted Vercel, payloads > `4.5 MB` return HTTP `413` cleanly with nothing imported.

---

## 7. Deploy to Vercel Hobby

1. Push the approved branch to GitHub (`main` after PR review).
2. In **Vercel → Add New Project**, import `Karan-max-ux/Tracker`.
3. Verify build settings:
   - **Framework Preset:** Next.js
   - **Install Command:** `npm ci` (runs `postinstall: prisma generate`)
   - **Build Command:** `npm run build` (`prisma generate && next build` — **NO migrations!**)
   - **Output Directory:** default (`.next`)
4. Set **Function Region** to match Neon & Upstash.
5. Add all required environment variables from Section 3 (Production scope).
6. Click **Deploy**.

---

## 8. Post-Deploy Smoke Test Checklist

1. `GET https://<your-app>/api/health` → `200` `{"ok":true,"database":"ok"}`.
2. Open `https://<your-app>/dashboard` while signed out → redirected to `/login`.
3. Sign in with your migrated account → lands on `/dashboard` showing all your courses, tasks, sessions, preferences, and assistant history.
4. Check browser DevTools → Application → Cookies → confirm session cookie has **`HttpOnly`**, **`Secure`**, and **`SameSite=Lax`**.
5. Confirm signup is disabled: `POST /api/auth/sign-up/email` returns `400`/`403` (does not create a user).
6. Confirm **shared auth rate limiting**: repeat >10 rapid invalid `POST /api/auth/sign-in/email` calls → returns **`429`** with `Retry-After` header (and confirm keys `coursetrack:rl:auth:*` appear in the Upstash Redis Data Browser).
7. Create, reload, edit, and delete a temporary course or task, then confirm it persists across reload.
8. Confirm `/settings/data` shows `Active storage mode: Database (PostgreSQL)` and **Export Database JSON** downloads cleanly.
9. Confirm security headers (`X-Content-Type-Options`, `X-Frame-Options`, `Referrer-Policy`, `Content-Security-Policy-Report-Only`) are present via browser DevTools Network tab.

---

## 9. Optional Google Login Setup (Google Cloud Console)

CourseTrack uses Better Auth's Google provider requesting **only basic profile and email** (`openid`, `email`, `profile`, `includeGrantedScopes: false`). With `ALLOW_PUBLIC_SIGNUP=false`, Google login **never** creates a new account, and emails are **never** auto-linked unless both sides are verified (implicit linking is disabled; users explicitly connect Google inside **Preferences → Connected Sign-In Accounts**).

1. Go to **Google Cloud Console → APIs & Services → OAuth consent screen**:
   - Choose **External** (or Internal for Workspace).
   - App name: `CourseTrack`, enter your support and developer email.
   - Scopes: keep only `openid`, `.../auth/userinfo.email`, and `.../auth/userinfo.profile` (no Drive, Calendar, or sensitive scopes).
   - While in **Testing** mode, add your own Google account under **Test users** (or publish to Production when ready).
2. Go to **APIs & Services → Credentials → Create Credentials → OAuth client ID**:
   - Application type: **Web application**.
   - **Authorized JavaScript origins:**
     - `http://localhost:3000` (for local dev)
     - `https://<your-vercel-domain>` (for production)
   - **Authorized redirect URIs (exact match required):**
     - `http://localhost:3000/api/auth/callback/google`
     - `https://<your-vercel-domain>/api/auth/callback/google`
3. Copy the **Client ID** and **Client Secret** into Vercel (`GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`) — and locally into `.env.local` if testing locally. Both must be set together.
4. Redeploy, sign in with your existing email and password, open **Settings → Preferences**, click **Connect Google account**, approve the Google consent screen, and verify the **Google connected** badge appears. Your email/password sign-in remains active.

---

## 10. Rollback Procedures

- **Bad code / failed release:** In Vercel → **Deployments**, click the previous healthy deployment → **Promote to Production** (instant rollback).
- **Emergency storage rollback to local browser keys:** Set `STORAGE_MODE=local` in Vercel env vars and redeploy. **Caveat:** edits made in PostgreSQL after switching to `database` mode will **not** appear in `localStorage` — export DB JSON first if possible.
- **Bad data / bad migration on Neon:** Restore Neon via **Branches / Point-in-Time Restore** (within free-tier history window) or restore from `D:\Backups\coursetrack-local-pre-neon.dump` into a clean Neon branch, update `DATABASE_URL` / `DIRECT_URL`, and redeploy.

---

## 11. Known Open Pre-Deploy Items

- **`#17` (Shared Rate Limiting):** Code complete (auth + assistant + YouTube + writes all backed by Upstash Redis; fail-closed `503` in production without Redis). Close `#17` once Upstash is provisioned and Step 6 of the smoke test passes.
- **`#21` (`npm audit`):** 4 high severity advisories inside `prisma@7.10.1` (`effect <=3.22.0` ReDoS via `@prisma/config`, `mysql2 <=3.24.6` SQLi unused on PostgreSQL). Only available fix is breaking upgrade `prisma@8.0.2` (`npm audit fix --force`, **not applied**). Re-evaluate when Prisma publishes a 7.x patch or when planning a dedicated Prisma 8 upgrade.
- **`#19` (Low):** Fixed-text sample dates on Course Details ignore saved date format.
