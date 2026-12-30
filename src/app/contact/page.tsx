import { ArrowRightIcon, BriefcaseIcon, MailIcon, MapPinIcon, ShieldCheckIcon, UserSearchIcon } from "lucide-react";
import Link from "next/link";

import { LeadFormSection } from "@/components/leads/lead-form-section";
import { Container } from "@/components/layout/container";
import { PageHero } from "@/components/marketing/page-hero";
import { Button } from "@/components/ui/button";
import { HIRING_REQUEST_HREF, JOBS_HREF, siteConfig } from "@/config/site";
import { pageMetadata } from "@/lib/seo";
import { CONTACT_TOPICS } from "@/lib/validation/leads";
import { photos } from "@/content/photos";

export const metadata = pageMetadata({
  title: "Contact",
  description:
    "Hiring network or security engineers? Tell CoreTech Recruiting the role and we reply within one business day.",
  path: "/contact",
});

export default async function ContactPage({ searchParams }: PageProps<"/contact">) {
  const { topic } = await searchParams;
  const defaultTopic = CONTACT_TOPICS.some((t) => t.value === topic) ? (topic as string) : undefined;

  return (
    <>
      <PageHero
        photo={photos.handshakeWomen}
        eyebrow="Contact"
        title="Hiring network or security engineers?"
        intro="Tell us the role. We reply within one business day."
        breadcrumbs={[{ title: "Contact", href: "/contact" }]}
      />

      <Container className="grid gap-10 py-12 sm:py-16 lg:grid-cols-[2fr_1fr]">
        <div className="grid min-w-0 content-start gap-8">
          {/* Primary path for employers: the structured hiring request form. */}
          <section
            aria-labelledby="hiring-request-heading"
            className="relative overflow-hidden rounded-2xl bg-night p-6 text-white shadow-[0_24px_60px_rgb(16_185_129/0.22)] ring-1 ring-brand-400/30 sm:p-8"
          >
            <div aria-hidden="true" className="pointer-events-none absolute -top-24 -right-24 size-64 rounded-full bg-brand-500/25 blur-3xl" />
            <div className="relative">
              <BriefcaseIcon className="size-7 text-brand-400" aria-hidden="true" />
              <h2 id="hiring-request-heading" className="mt-3 text-2xl font-bold tracking-tight">
                Have a role to fill?
              </h2>
              <p className="mt-2 max-w-xl text-white/75">
                The hiring request form asks for the role, location, openings and timeline, so we can start the search
                right away. Submitting it doesn&apos;t commit you to anything.
              </p>
              <Button
                asChild
                size="lg"
                className="mt-6 h-12 w-full rounded-full bg-gradient-to-r from-brand-400 to-teal px-6 text-base font-semibold text-night shadow-[0_0_30px_rgb(16_185_129/0.45)] hover:opacity-95 sm:w-auto"
              >
                <Link href={HIRING_REQUEST_HREF}>
                  Submit a hiring request <ArrowRightIcon aria-hidden="true" />
                </Link>
              </Button>
            </div>
          </section>

          {/* Secondary path: general message. */}
          <section aria-labelledby="contact-form-heading" className="rounded-xl border border-border bg-background p-5 sm:p-8">
            <h2 id="contact-form-heading" className="text-xl font-semibold tracking-tight text-ink">
              Or send a general message
            </h2>
            <p className="mt-1 text-sm text-muted-foreground">
              Fields marked <span className="text-destructive">*</span> are required.
            </p>
            <p className="mt-4 flex items-start gap-2 rounded-lg bg-surface px-3 py-2.5 text-sm text-ink">
              <ShieldCheckIcon className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
              Candidates screened by engineers with 15+ years in enterprise network security — Palo Alto, Cisco, firewall and
              infrastructure roles.
            </p>
            <div className="mt-6">
              <LeadFormSection type="contact" sourcePath="/contact" submitLabel="Send message" defaults={{ topic: defaultTopic }} />
            </div>
          </section>
        </div>

        <aside className="grid content-start gap-6">
          <div className="rounded-xl bg-surface p-6">
            <MailIcon className="size-6 text-brand" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-ink">Email us</h2>
            <p className="mt-1 text-sm font-medium text-brand-700">Email-first: we reply within one business day</p>
            <dl className="mt-3 grid gap-2 text-sm">
              <div>
                <dt className="text-muted-foreground">General questions</dt>
                <dd>
                  <a href={`mailto:${siteConfig.email.info}`} className="inline-block py-1 font-medium break-all text-brand hover:underline">
                    {siteConfig.email.info}
                  </a>
                </dd>
              </div>
              <div>
                <dt className="text-muted-foreground">Hiring and partnerships</dt>
                <dd>
                  <a href={`mailto:${siteConfig.email.sales}`} className="inline-block py-1 font-medium break-all text-brand hover:underline">
                    {siteConfig.email.sales}
                  </a>
                </dd>
              </div>
            </dl>
          </div>
          <div className="rounded-xl bg-surface p-6">
            <UserSearchIcon className="size-6 text-brand" aria-hidden="true" />
            <h2 className="mt-3 font-semibold text-ink">Looking for a job?</h2>
            <p className="mt-1 text-sm text-muted-foreground">Browse open roles or tell a recruiter what you&apos;re looking for.</p>
            <Link href={JOBS_HREF} className="mt-2 inline-block py-1 text-sm font-medium text-brand hover:underline">
              View jobs
            </Link>
          </div>
          <div className="flex items-center gap-2 px-1 text-sm text-muted-foreground">
            <MapPinIcon className="size-4" aria-hidden="true" />
            Based in {siteConfig.location}
          </div>
        </aside>
      </Container>
    </>
  );
}
