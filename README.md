# CourseTrack

A clean, minimal, monochrome study workspace to organize online courses, tasks, study sessions, weekly availability, and progress in one place.

**Live app:** https://coursetrack-karan.vercel.app

---

## Features

- **Dashboard (`/dashboard`):** Live overview of active/completed courses, progress, today's tasks, upcoming deadlines, upcoming study sessions, and rule-based study focus suggestions.
- **Courses (`/courses`, `/courses/new`, `/courses/[id]`):** Create, edit, pause, and delete courses across YouTube, Apna College, Udemy, Coursera, and Other platforms. Supports modules, optional chapter groupings, lessons, unknown durations (`Duration unknown`), and duplicate URL warnings.
  - **YouTube playlist import:** Paste a public YouTube playlist URL to preview and import titles, ordering, and durations when `YOUTUBE_API_KEY` is configured on the server (with manual fallback).
  - **Apna College syllabus import:** Paste syllabus text to deterministically parse modules, chapters, and lessons without credentials or scraping.
  - **Syllabus file extraction (client-side):** Choose a **PDF, DOCX, CSV, or TXT** file under **Add Course → Upload File** (max `5 MB`, max `30` PDF pages). Text is extracted locally in your browser (never uploaded or stored), placed in an editable box, and handed to the same syllabus parser and preview before saving. Spreadsheet `.xlsx` files are not supported — export as `.csv` first.
- **Tasks (`/tasks`):** Create, filter (`Today`, `Upcoming`, `Overdue`, `Completed`), prioritize, and link tasks to courses using local-timezone calendar dates (`YYYY-MM-DD`).
- **Calendar & Study Sessions (`/calendar`):** Plan sessions across Day, Week, and Month views with overlap detection and completion status tracking.
- **Availability & Commitments (`/settings/availability`):** Set weekly study windows and recurring or one-time personal commitments, including overnight schedules (e.g., `23:00–07:00`).
- **Analytics (`/analytics`):** Weekly study-hours chart, 12-calendar-week consistency heatmap, and course/task breakdowns built from live stored data.
- **AI Assistant (`/assistant`):** Persistent chat history with opt-in workspace context (default **OFF**). Uses OpenAI when `OPENAI_API_KEY` is configured, or honest Local Mode otherwise.
- **Preferences & Integrations (`/settings/preferences`, `/settings/integrations`):** Customize display name, date format, week start day, density, default course priority, notification toggles, connect a Google account, and delete your account.
- **Data Transfer (`/settings/data`):** Export/backup and restore JSON snapshots, preview and safely import browser `localStorage` data into PostgreSQL (atomic transaction, conflict choices, verification), and export database data as JSON.
- **Workspace Search & Notifications:** Topbar search across courses and tasks, plus a read-only notifications popover driven by overdue tasks, upcoming deadlines, and today's sessions.

---

## Getting Started (New Users)

1. **Sign in with Google:** Visit [coursetrack-karan.vercel.app](https://coursetrack-karan.vercel.app) and click **Continue with Google** (basic `openid`, `email`, and `profile` access only). When `ALLOW_GOOGLE_SIGNUP=true`, new accounts are created through Google only — email/password registration stays off by default. Existing email/password users can connect Google explicitly from **Settings → Preferences**; accounts are never auto-linked by email.
2. **Add a course:** Open **My Courses → Add Course** to import a public YouTube playlist, paste an Apna College syllabus, or create a course manually.
3. **Track tasks:** Go to **Tasks** to add assignments or study items with due dates, priorities, and optional course links.
4. **Plan on the calendar:** Open **Calendar** to schedule study sessions around your availability and personal commitments (set under **Settings → Availability**).
5. **Check analytics:** Visit **Analytics** to review scheduled vs. completed sessions, course progress, and weekly consistency.
6. **Export or delete your account:** Download a JSON backup anytime under **Settings → Data Transfer**. To permanently delete your account and all stored data, go to **Settings → Preferences → Delete Account** and type `DELETE` to confirm.

---

## Fair-Use Limits

To keep hosting and API usage sustainable, CourseTrack enforces configurable server-side limits (defaults shown):

| Limit | Default |
|---|---|
| Maximum registered users (app-wide) | `100` (existing users can still sign in) |
| Courses per user | `50` |
| Modules / lessons per course | `40` modules / `500` lessons |
| Tasks per user | `500` |
| Study sessions per user | `2,000` |
| Commitments per user | `100` |
| Assistant conversations / messages | `30` conversations / `100` messages each |
| Import request size | `4 MB` (`16 MB` ceiling if raised) |
| YouTube imports (app-wide, UTC day) | `200` / day across all users |
| Per-minute rate limits | `10` auth (IP) · `20` assistant · `15` YouTube · `10` import · `120` writes |

---

## Privacy & Terms

- **Privacy Policy:** https://coursetrack-karan.vercel.app/privacy (or `/privacy` when self-hosting)
- **Terms of Service:** https://coursetrack-karan.vercel.app/terms (or `/terms` when self-hosting)

Both pages are publicly accessible without signing in and describe what data is stored and which services process it (Vercel, Neon, Upstash Redis, Google OAuth, YouTube Data API v3, and optional OpenAI API).

---

## Tech Stack

- **Framework:** Next.js 16 (App Router, Turbopack), React 19, TypeScript 5
- **Styling & UI:** Tailwind CSS 4, Lucide React, Recharts
- **Dates & Validation:** `date-fns` + local calendar helpers, Zod 4
- **Database:** PostgreSQL 16 (Docker locally, Neon in production) with Prisma 7 (`@prisma/adapter-pg`)
- **Authentication:** Better Auth (email/password + Google OAuth with explicit account linking)
- **Rate Limiting:** Upstash Redis (`@upstash/ratelimit`) with bounded in-memory fallback outside production
- **Testing & Quality:** Vitest (+ `@vitest/coverage-v8`), ESLint, TypeScript `tsc --noEmit`

---

## Local Setup (with Docker)

### Prerequisites
- Node.js 22+ and npm
- Docker Desktop (for local PostgreSQL 16 on `127.0.0.1:5434`)

### 1. Install dependencies

```bash
npm install
```

### 2. Configure `.env.local`

Copy [`.env.example`](.env.example) to `.env.local` and fill in your local values (never commit `.env.local`).

Required for local PostgreSQL + auth:
- `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT` (default `5434`)
- `DATABASE_URL` (pointing to `127.0.0.1:5434`)
- `BETTER_AUTH_SECRET` (generate with `node -e "console.log(require('crypto').randomBytes(32).toString('base64url'))"`)
- `BETTER_AUTH_URL` (`http://localhost:3000`)

### 3. Start PostgreSQL and apply migrations

```bash
docker compose up -d
npx prisma migrate deploy
```

### 4. Create a local user (optional, for email/password login)

Public email/password signup is off by default. Create a local account interactively (password input is hidden):

```bash
npm run user:create
```

### 5. Run the dev server

```bash
npm run dev
```

Open `http://localhost:3000`. Health check endpoint: `GET /api/health`.

---

## Environment Variables

See [`.env.example`](.env.example) for placeholders and comments.

| Group | Variables |
|---|---|
| **PostgreSQL** | `POSTGRES_USER`, `POSTGRES_PASSWORD`, `POSTGRES_DB`, `POSTGRES_PORT`, `DATABASE_URL`, `DIRECT_URL` *(unpooled Neon URL for migrations)* |
| **Auth** | `BETTER_AUTH_SECRET`, `BETTER_AUTH_URL`, `ALLOW_PUBLIC_SIGNUP` *(default `false`)*, `ALLOW_GOOGLE_SIGNUP` *(default `false`)* |
| **Google OAuth** *(optional pair)* | `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` *(leave both empty to hide the Google button)* |
| **Storage mode** | `STORAGE_MODE` (`database` default, or `local` for rollback) |
| **Rate limiting** *(required in prod)* | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` |
| **Optional integrations** | `YOUTUBE_API_KEY`, `OPENAI_API_KEY`, `OPENAI_MODEL` |
| **Optional limits & rate limits** | `AUTH_RATE_LIMIT_PER_MIN`, `ASSISTANT_RATE_LIMIT_PER_MIN`, `YOUTUBE_IMPORT_RATE_LIMIT_PER_MIN`, `MAX_USERS`, `MAX_COURSES_PER_USER`, `MAX_TASKS_PER_USER`, `MAX_STUDY_SESSIONS_PER_USER`, `MAX_COMMITMENTS_PER_USER`, `IMPORT_MAX_BYTES`, `YOUTUBE_DAILY_IMPORT_LIMIT` |

---

## Running Tests & Checks

```bash
npm run test            # Unit and route tests (no database required)
npm run test:db         # PostgreSQL integration tests (requires coursetrack_test on 127.0.0.1:5434)
npm run test:watch      # Vitest watch mode
npm run test:coverage   # Unit test coverage report
npm run typecheck       # TypeScript type check
npm run lint            # ESLint
npm run build           # prisma generate && next build
```

---

## Deployment

For deploying to Vercel Hobby, Neon Postgres, and Upstash Redis (including region setup, manual migrations via `DIRECT_URL`, env validation, backup/restore, and smoke tests), follow [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md).

---

## Known Limitations

- **Document extraction limits:** Client-side file extraction supports text-based `.pdf` (up to `30` pages), `.docx`, `.csv`, and `.txt` up to `5 MB`. Scanned/image-only PDFs (no OCR), password-protected files, legacy `.doc`, and `.xlsx` spreadsheets are not supported (export spreadsheets as `.csv` first). Multi-column PDF ordering is heuristic, so always review the extracted text before parsing.
- **AI Assistant Local Mode:** Without `OPENAI_API_KEY`, the assistant uses a deterministic local fallback rather than a live LLM. Workspace context is opt-in per message (default off) and never persisted.
- **Manual import for Apna College:** Apna College does not provide an official student API, so batches cannot be auto-synced. CourseTrack supports safe URL detection, duplicate checking, and deterministic pasted-syllabus import (with module → chapter → lesson grouping) without credentials or scraping.
- **Unknown lesson durations:** When a lesson's duration isn't available, it stays `Duration unknown` and is excluded from duration totals instead of being guessed.
- **Scheduled vs. actual study time:** Study sessions store scheduled start/end times and completion status — not timer-verified elapsed time.
- **Course Details sample dates:** Fixed-text sample dates on Course Details currently ignore the saved date-format preference.
- **Legacy browser storage:** In database mode, existing `coursetrack:*:v1` `localStorage` keys are left untouched rather than automatically deleted.
- **Dependency audit note:** `npm audit` currently reports upstream advisories under `prisma@7.10.1` (`effect` / unused `mysql2`) whose only automatic fix is the breaking major upgrade to Prisma 8.
