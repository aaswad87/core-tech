import Link from "next/link";

import { Logo } from "@/components/brand/logo";
import { Container } from "@/components/layout/container";
import { InstallAppButton } from "@/components/pwa/install-app-button";
import { footerNav, siteConfig } from "@/config/site";

/** LinkedIn "in" mark (simple-icons path), drawn inline so no external image is loaded. */
function LinkedInIcon({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true" className={className} fill="currentColor">
      <path d="M20.447 20.452h-3.554v-5.569c0-1.328-.027-3.037-1.852-3.037-1.853 0-2.136 1.445-2.136 2.939v5.667H9.351V9h3.414v1.561h.046c.477-.9 1.637-1.85 3.37-1.85 3.601 0 4.267 2.37 4.267 5.455v6.286zM5.337 7.433a2.062 2.062 0 1 1 0-4.125 2.062 2.062 0 0 1 0 4.125zM7.119 20.452H3.555V9h3.564v11.452zM22.225 0H1.771C.792 0 0 .774 0 1.729v20.542C0 23.227.792 24 1.771 24h20.451C23.2 24 24 23.227 24 22.271V1.729C24 .774 23.2 0 22.222 0h.003z" />
    </svg>
  );
}

export function SiteFooter() {
  const year = new Date().getFullYear();

  return (
    <footer className="relative overflow-hidden bg-night text-white">
      <div aria-hidden="true" className="h-px bg-gradient-to-r from-transparent via-brand-400 to-transparent" />
      <div aria-hidden="true" className="pointer-events-none absolute -top-40 left-1/4 size-96 rounded-full bg-brand-500/20 blur-3xl" />
      <Container className="relative grid gap-10 py-14 md:grid-cols-[1.5fr_repeat(3,1fr)]">
        <div className="space-y-3">
          <Logo tone="dark" />
          <p className="max-w-xs text-sm text-white/75">{siteConfig.tagline}</p>
          <p className="text-sm text-white/70">{siteConfig.location}</p>
          <p className="text-sm">
            <a
              href={`mailto:${siteConfig.email.info}`}
              className="inline-block py-1 text-white/75 hover:text-teal-glow focus-visible:text-teal-glow focus-visible:outline-none"
            >
              {siteConfig.email.info}
            </a>
          </p>
          <p>
            <a
              href={siteConfig.linkedin}
              target="_blank"
              rel="noopener noreferrer"
              aria-label="CoreTech Recruiting on LinkedIn (opens in a new tab)"
              className="inline-flex size-11 items-center justify-center rounded-full border border-white/20 bg-white/5 text-white/80 transition-colors hover:border-brand-400/60 hover:text-teal-glow focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
            >
              <LinkedInIcon className="size-5" />
            </a>
          </p>
          <InstallAppButton className="mt-2 rounded-full border-white/30 bg-white/10 text-white hover:bg-white/20 hover:text-white" />
        </div>
        {footerNav.map((group) => (
          <nav key={group.title} aria-label={group.title}>
            <h2 className="mb-3 text-sm font-semibold text-white">{group.title}</h2>
            <ul className="space-y-1">
              {group.items.map((item) => (
                <li key={item.href}>
                  <Link
                    href={item.href}
                    className="inline-block py-1.5 text-sm text-white/75 hover:text-teal-glow focus-visible:text-teal-glow focus-visible:outline-none"
                  >
                    {item.title}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </Container>
      <div className="border-t border-night-700">
        <Container className="relative py-5 text-sm text-white/75">
          <p>{siteConfig.specialtiesLine}</p>
        </Container>
      </div>
      <div className="border-t border-night-700">
        <Container className="py-5 text-xs text-white/70">
          © {year} {siteConfig.name}. All rights reserved.
        </Container>
      </div>
    </footer>
  );
}
