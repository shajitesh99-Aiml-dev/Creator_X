import { ArrowLeft } from 'lucide-react';
import { CreatorXLogo } from './CreatorXLogo.tsx';

interface LegalPageProps {
  page: 'privacy' | 'terms';
  onBack: () => void;
}

export function LegalPage({ page, onBack }: LegalPageProps) {
  const isPrivacy = page === 'privacy';

  return (
    <div className="min-h-[100dvh] bg-black text-white px-6 py-10 md:py-16">
      <div className="max-w-3xl mx-auto space-y-10">
        <header className="flex items-center justify-between gap-4 pb-6 border-b border-white/[0.1]">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-2 text-xs font-medium text-zinc-300 hover:text-white transition-colors cursor-pointer whitespace-nowrap"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>Back to Creator_X</span>
          </button>
          <CreatorXLogo
            variant="lockup"
            symbolClassName="h-4 w-auto"
            wordmarkClassName="h-3 w-auto"
          />
        </header>

        {isPrivacy ? (
          <article className="space-y-8 text-sm text-zinc-300 leading-relaxed">
            <div>
              <p className="text-[11px] font-medium tracking-[0.2em] uppercase text-zinc-400">
                Legal · Tri_X Studios
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
                Privacy Policy
              </h1>
              <p className="mt-2 text-xs text-zinc-500">
                Effective date: December 27, 2026
              </p>
            </div>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">1. Information We Collect</h2>
              <p>
                When you sign in to Creator_X using Google Sign-In, we receive basic account identity details provided by Google: your name, email address, profile photo URL, and unique Google account identifier. Inside Creator_X, we store only the brand collaboration records you create or explicitly import (brands, campaigns, deliverables, outreach logs, reminders, and optional uploaded briefs).
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">2. Optional Gmail Access (Limited Use)</h2>
              <p>
                Connecting Gmail is strictly optional and only occurs if you choose Smart Inbox inside Creator_X. When authorized, Creator_X requests read-only access (
                <span className="font-mono text-zinc-200">gmail.readonly</span>
                ) solely to scan your latest message headers and snippets for brand partnership inquiries, negotiations, and payment updates.
              </p>
              <p>
                Creator_X adheres strictly to the{' '}
                <span className="text-white">Google API Services User Data Policy</span>, including the Limited Use requirements: Gmail data is used only to provide user-facing Smart Inbox features, is never sold, is never used for advertising, and is never shared with other Creator_X users. Temporary Gmail OAuth access tokens are held only in browser memory for your active session and are never persisted to browser storage.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">3. Data Isolation &amp; Security</h2>
              <p>
                Every Creator_X record is strictly tied to your verified account ID on our backend database. Unauthenticated visitors cannot view or modify private workspaces, and separate Google accounts cannot access each other&apos;s campaigns, payments, or connected emails.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">4. Disconnecting &amp; Revoking Access</h2>
              <p>
                You may disconnect Gmail at any time inside AI Suite → Smart Inbox, which clears your session token and notifies Google to revoke it. You can also revoke Creator_X access at any time from your Google Account security settings under Third-party apps &amp; services.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">5. Contact</h2>
              <p>
                Creator_X is developed and published by Tri_X Studios. For privacy or data-deletion requests, contact the support address published on the Creator_X Google OAuth consent screen.
              </p>
            </section>
          </article>
        ) : (
          <article className="space-y-8 text-sm text-zinc-300 leading-relaxed">
            <div>
              <p className="text-[11px] font-medium tracking-[0.2em] uppercase text-zinc-400">
                Legal · Tri_X Studios
              </p>
              <h1 className="mt-2 text-3xl font-semibold tracking-tight text-white">
                Terms of Service
              </h1>
              <p className="mt-2 text-xs text-zinc-500">
                Effective date: December 27, 2026
              </p>
            </div>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">1. Acceptance of Terms</h2>
              <p>
                By accessing or using Creator_X, a product of Tri_X Studios, you agree to these Terms of Service and our Privacy Policy.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">2. Accounts &amp; Authentication</h2>
              <p>
                Access to Creator_X workspaces requires signing in with your own Google account. You are responsible for maintaining the security of your account and for the accuracy of brand, campaign, and financial records you store in your workspace.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">3. Optional Third-Party Integrations</h2>
              <p>
                Optional connections such as Gmail Smart Inbox require your explicit permission and may be disconnected at any time. Creator_X only requests the minimum permissions needed for the feature you enable.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">4. AI-Assisted Insights</h2>
              <p>
                Creator_X provides AI-assisted summaries, rate checks, and drafting tools to support your workflow. All final contract approvals, pricing negotiations, emails, and tax or financial decisions remain your responsibility.
              </p>
            </section>

            <section className="space-y-3">
              <h2 className="text-base font-semibold text-white">5. Acceptable Use &amp; Availability</h2>
              <p>
                You agree not to misuse Creator_X, attempt to access another user&apos;s workspace, or interfere with service reliability. Tri_X Studios may update or improve features over time.
              </p>
            </section>
          </article>
        )}

        <footer className="pt-8 border-t border-white/[0.1] flex flex-col sm:flex-row items-center justify-between gap-3 text-[11px] text-zinc-500">
          <span>Creator_X · A Tri_X Studios Product</span>
          <a
            href={isPrivacy ? '/terms' : '/privacy'}
            className="text-zinc-300 hover:text-white transition-colors"
          >
            {isPrivacy ? 'Terms of Service' : 'Privacy Policy'}
          </a>
        </footer>
      </div>
    </div>
  );
}
