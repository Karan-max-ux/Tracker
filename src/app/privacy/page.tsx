import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Privacy Policy",
};

export default function PrivacyPage() {
  return (
    <main className="min-h-screen bg-background text-on-background">
      <div className="max-w-3xl mx-auto px-4 sm:px-6 py-10 sm:py-14 flex flex-col gap-8">
        <header className="flex flex-col gap-3 border-b border-border pb-6">
          <div className="flex items-center justify-between gap-4">
            <Link
              href="/login"
              className="inline-flex items-center gap-2 text-title-md text-on-surface hover:text-secondary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary rounded-sm"
            >
              <span className="w-6 h-6 bg-primary rounded-sm flex items-center justify-center shrink-0">
                <span className="w-2.5 h-2.5 bg-on-primary rounded-[2px]" />
              </span>
              <span>CourseTrack</span>
            </Link>
            <nav className="flex items-center gap-4 text-body-sm text-text-secondary">
              <Link
                href="/terms"
                className="hover:text-on-surface underline underline-offset-4"
              >
                Terms
              </Link>
              <Link
                href="/login"
                className="hover:text-on-surface underline underline-offset-4"
              >
                Sign in
              </Link>
            </nav>
          </div>
          <h1 className="text-headline-md text-on-surface">Privacy Policy</h1>
          <p className="text-body-sm text-text-secondary">
            Last updated: January 1, 2027
          </p>
        </header>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">1. What We Store</h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            When you use CourseTrack with an account in database mode, we store
            only the data needed to run your personal study workspace:
          </p>
          <ul className="list-disc pl-5 flex flex-col gap-1.5 text-body-md text-text-secondary leading-relaxed">
            <li>
              <strong className="font-medium text-on-surface">
                Account information:
              </strong>{" "}
              name, email address, email verification status, optional profile
              image URL (if provided by Google), hashed password (only if created
              with email/password), and linked sign-in provider metadata managed
              by Better Auth (including provider account ID, granted scopes, and
              OAuth tokens if you sign in with or connect Google).
            </li>
            <li>
              <strong className="font-medium text-on-surface">
                Session &amp; security records:
              </strong>{" "}
              active session token, expiration timestamp, IP address, and browser
              user agent, plus email verification records.
            </li>
            <li>
              <strong className="font-medium text-on-surface">
                Study workspace data:
              </strong>{" "}
              courses (titles, URLs, platforms, descriptions, modules, chapters,
              lessons, durations, and completion status), tasks, study sessions,
              weekly availability windows, recurring/one-time/overnight
              commitments, display and study preferences, non-sensitive
              integration UI preferences, and data import run summaries.
            </li>
            <li>
              <strong className="font-medium text-on-surface">
                AI Assistant history:
              </strong>{" "}
              your conversation titles, messages, generated plan cards, and
              action proposals. Workspace context summaries built for an AI
              request are <em>not</em> saved in the database.
            </li>
            <li>
              <strong className="font-medium text-on-surface">
                Browser storage (local mode):
              </strong>{" "}
              if the app runs in local storage mode or you keep prior browser
              data, CourseTrack uses browser{" "}
              <code className="font-mono text-label-sm bg-surface-subtle px-1 py-0.5 rounded border border-border text-on-surface">
                localStorage
              </code>{" "}
              keys (<code className="font-mono text-label-sm">coursetrack:*:v1</code>).
              Database mode never deletes or overwrites those browser keys.
            </li>
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">
            2. Services That Process Your Data
          </h2>
          <ul className="list-disc pl-5 flex flex-col gap-1.5 text-body-md text-text-secondary leading-relaxed">
            <li>
              <strong className="font-medium text-on-surface">Vercel:</strong>{" "}
              hosts the web application and API routes, terminates HTTPS, and
              processes incoming HTTP requests and runtime logs.
            </li>
            <li>
              <strong className="font-medium text-on-surface">Neon:</strong>{" "}
              hosts the PostgreSQL database where account and workspace records
              are stored (local development uses a local PostgreSQL instance).
            </li>
            <li>
              <strong className="font-medium text-on-surface">
                Upstash Redis:
              </strong>{" "}
              stores short-lived rate-limiting and daily quota counters (using
              user IDs, request IP identifiers for login endpoints, and UTC date
              keys). Course content and passwords are not sent to Upstash.
            </li>
            <li>
              <strong className="font-medium text-on-surface">
                Google OAuth:
              </strong>{" "}
              used only if you sign in with Google or explicitly connect your
              Google account in Preferences. CourseTrack requests only basic{" "}
              <code className="font-mono text-label-sm">openid</code>,{" "}
              <code className="font-mono text-label-sm">email</code>, and{" "}
              <code className="font-mono text-label-sm">profile</code> scopes.
              It does not request access to Gmail, Google Drive, or Google
              Calendar.
            </li>
            <li>
              <strong className="font-medium text-on-surface">
                YouTube Data API v3:
              </strong>{" "}
              called only when you explicitly submit a public YouTube playlist
              URL to preview/import course metadata. Only the playlist ID and
              server API key are sent to YouTube.
            </li>
            <li>
              <strong className="font-medium text-on-surface">
                OpenAI API (optional):
              </strong>{" "}
              called only if the server operator configures{" "}
              <code className="font-mono text-label-sm">OPENAI_API_KEY</code>{" "}
              and you send a message in the AI Assistant. A summary of your
              workspace data is included <strong>only</strong> if you explicitly
              enable workspace context for that message (off by default). Without
              an API key, the assistant uses local fallback mode and sends no
              data to OpenAI.
            </li>
          </ul>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">
            3. What We Do Not Collect
          </h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            CourseTrack does not ask for or store passwords, cookies, or private
            session tokens for third-party course platforms (such as Apna
            College, Udemy, or Coursera). We do not sell personal data, run
            third-party advertising networks, or embed behavioral analytics
            trackers.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">
            4. Export &amp; Account Deletion
          </h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            You can export your database workspace as JSON at any time from{" "}
            <strong className="font-medium text-on-surface">
              Settings → Data Transfer
            </strong>
            . You can permanently delete your account and all associated database
            records at any time from{" "}
            <strong className="font-medium text-on-surface">
              Settings → Preferences → Delete Account
            </strong>
            . Deletion immediately cascades across your profile, sessions,
            linked accounts, courses, modules, lessons, tasks, study sessions,
            availability, commitments, preferences, assistant history, import
            runs, and email verification records.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">5. Contact</h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            For privacy questions or data requests, contact:{" "}
            <strong className="font-medium text-on-surface">
              venongaming2436@gmail.com
            </strong>
            .
          </p>
        </section>

        <footer className="border-t border-border pt-6 text-body-sm text-text-secondary flex flex-wrap items-center justify-between gap-3">
          <span>CourseTrack</span>
          <div className="flex items-center gap-4">
            <Link href="/terms" className="hover:text-on-surface underline underline-offset-4">
              Terms of Service
            </Link>
            <Link href="/login" className="hover:text-on-surface underline underline-offset-4">
              Sign in
            </Link>
          </div>
        </footer>
      </div>
    </main>
  );
}
