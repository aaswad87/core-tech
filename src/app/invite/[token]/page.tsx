import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "@/components/layout/container";
import { AcceptInviteForm } from "@/components/portal/accept-invite-form";
import { Button } from "@/components/ui/button";
import { siteConfig } from "@/config/site";
import { getSessionUser } from "@/lib/auth/session";
import { isSupabaseConfigured } from "@/lib/env";
import { isSigningToken } from "@/lib/offers/token";

// The link is a credential: never index it, and never send it to other sites as a referrer.
export const metadata: Metadata = {
  title: "Your candidate portal invitation",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

const contact = (
  <p>
    Questions? Email{" "}
    <a href={`mailto:${siteConfig.email.info}`} className="text-brand hover:underline">
      {siteConfig.email.info}
    </a>{" "}
    or reply to your recruiter.
  </p>
);

/**
 * Invitation landing page. Nothing is checked or changed by opening it: the candidate signs up or
 * signs in (returning here), then clicks "Connect my account", which the database verifies — the
 * link must be current and the account's email must match the invitation.
 */
export default async function InvitePage({ params }: PageProps<"/invite/[token]">) {
  const { token } = await params;
  const valid = isSigningToken(token) && isSupabaseConfigured();
  const user = valid ? await getSessionUser() : null;
  const here = `/invite/${token}`;

  return (
    <Container className="grid max-w-2xl gap-6 py-16">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">{valid ? "Set up your candidate portal" : "This link isn't valid"}</h1>
        <div className="mt-3 grid gap-2 text-muted-foreground">
          {!valid ? (
            <p>Check that you copied the whole link from the email, or ask your recruiter for a new invitation.</p>
          ) : (
            <p>
              CoreTech Recruiting already has a profile for you. Connect an account to it to keep your details and resume up to date, follow your applications
              and interviews, and — on a contract assignment — submit your weekly timesheets.
            </p>
          )}
        </div>
      </div>

      {valid && !user && (
        <div className="grid gap-3 rounded-xl border border-border bg-background p-5">
          <p className="text-sm">
            Use <strong>the email address the invitation was sent to</strong>. You&apos;ll come back to this page to finish.
          </p>
          <div className="flex flex-wrap gap-3">
            <Button asChild className="rounded-full">
              <Link href={`/signup?next=${encodeURIComponent(here)}`}>Create my account</Link>
            </Button>
            <Button asChild variant="outline" className="rounded-full">
              <Link href={`/login?next=${encodeURIComponent(here)}`}>I already have an account</Link>
            </Button>
          </div>
        </div>
      )}

      {valid && user && (
        <div className="grid gap-3 rounded-xl border border-border bg-background p-5">
          <p className="text-sm">
            You&apos;re signed in as <strong>{user.email ?? "your account"}</strong>. If that isn&apos;t the address the invitation was sent to, sign out and open the
            link from the email again.
          </p>
          <AcceptInviteForm token={token} />
        </div>
      )}

      <div className="text-sm text-muted-foreground">{contact}</div>
    </Container>
  );
}
