import type { Metadata } from "next";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Terms of Service",
};

export default function TermsPage() {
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
                href="/privacy"
                className="hover:text-on-surface underline underline-offset-4"
              >
                Privacy
              </Link>
              <Link
                href="/login"
                className="hover:text-on-surface underline underline-offset-4"
              >
                Sign in
              </Link>
            </nav>
          </div>
          <h1 className="text-headline-md text-on-surface">Terms of Service</h1>
          <p className="text-body-sm text-text-secondary">
            Last updated: January 1, 2027
          </p>
        </header>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">
            1. Service Overview
          </h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            CourseTrack is a personal course management and study planning web
            application. It is provided &ldquo;as is&rdquo; and &ldquo;as
            available&rdquo; without warranties of uninterrupted uptime or data
            permanence. Keep your own JSON backups using{" "}
            <strong className="font-medium text-on-surface">
              Settings → Data Transfer
            </strong>{" "}
            for important study records.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">
            2. Accounts &amp; Sign-In
          </h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            When public Google registration is enabled, new accounts may be
            created using a Google account. Email/password registration remains
            disabled by default unless explicitly enabled by the operator.
            Accounts are never automatically linked across sign-in providers by
            email; existing users must explicitly connect Google from{" "}
            <strong className="font-medium text-on-surface">
              Settings → Preferences
            </strong>
            . You are responsible for keeping access to your sign-in credentials
            secure.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">
            3. Usage &amp; Storage Limits
          </h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            To keep hosting and third-party API costs sustainable, CourseTrack
            enforces fair-use limits, including:
          </p>
          <ul className="list-disc pl-5 flex flex-col gap-1.5 text-body-md text-text-secondary leading-relaxed">
            <li>Maximum number of registered accounts on the server (default: 100).</li>
            <li>
              Per-user record limits (defaults: 50 courses, 40 modules and 500
              lessons per course, 500 tasks, 2,000 study sessions, 100
              commitments, 30 assistant conversations, and 100 messages per
              conversation).
            </li>
            <li>Maximum backup import request size (default: 4 MB).</li>
            <li>
              Per-minute rate limits and an app-wide daily cap on YouTube
              playlist imports (default: 200/day across all users, reset at
              00:00 UTC).
            </li>
          </ul>
          <p className="text-body-md text-text-secondary leading-relaxed">
            These limits may be adjusted by the operator at any time to protect
            service stability.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">4. Acceptable Use</h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            You agree not to abuse rate limits, attempt to access another
            user&apos;s workspace data, upload malicious content, or use
            CourseTrack to violate the terms of third-party platforms (such as
            YouTube, OpenAI, or course providers). You retain ownership of the
            personal study data and notes you enter into your account.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">
            5. Third-Party Services &amp; AI Outputs
          </h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            Optional YouTube playlist imports and AI Assistant responses depend
            on third-party APIs that may be unavailable or rate-limited. AI
            suggestions and local fallback recommendations are planning aids
            only—review schedules and proposals before saving them.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">
            6. Termination &amp; Deletion
          </h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            You may permanently delete your account at any time from{" "}
            <strong className="font-medium text-on-surface">
              Settings → Preferences → Delete Account
            </strong>
            . The operator may suspend or remove accounts that abuse the service
            or violate these terms.
          </p>
        </section>

        <section className="flex flex-col gap-3">
          <h2 className="text-title-md text-on-surface">7. Contact</h2>
          <p className="text-body-md text-text-secondary leading-relaxed">
            Questions about these terms can be sent to:{" "}
            <strong className="font-medium text-on-surface">
              venongaming2436@gmail.com
            </strong>
            .
          </p>
        </section>

        <footer className="border-t border-border pt-6 text-body-sm text-text-secondary flex flex-wrap items-center justify-between gap-3">
          <span>CourseTrack</span>
          <div className="flex items-center gap-4">
            <Link href="/privacy" className="hover:text-on-surface underline underline-offset-4">
              Privacy Policy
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
