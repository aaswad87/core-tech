"use client";

import { Analytics, type BeforeSendEvent } from "@vercel/analytics/next";

/**
 * Vercel Web Analytics (cookieless page views). Only public marketing pages are reported:
 * signed-in areas and token links (/sign/…, /invite/… carry one-time credentials in the path)
 * are dropped before anything leaves the browser, and query strings are stripped.
 */
const PRIVATE_PREFIXES = [
  "/admin",
  "/recruiter",
  "/candidate/",
  "/employer/",
  "/account",
  "/auth",
  "/sign",
  "/invite",
  "/login",
  "/signup",
  "/forgot-password",
  "/reset-password",
  "/api",
];

function isPrivatePath(pathname: string) {
  if (pathname === "/candidate" || pathname === "/employer") return true;
  return PRIVATE_PREFIXES.some((prefix) => pathname === prefix.replace(/\/$/, "") || pathname.startsWith(prefix.endsWith("/") ? prefix : `${prefix}/`));
}

function beforeSend(event: BeforeSendEvent): BeforeSendEvent | null {
  const url = new URL(event.url);
  if (isPrivatePath(url.pathname)) return null;
  url.search = "";
  url.hash = "";
  return { ...event, url: url.toString() };
}

export function SiteAnalytics() {
  return <Analytics beforeSend={beforeSend} />;
}
