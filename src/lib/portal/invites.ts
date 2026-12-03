/**
 * Candidate-portal invitations: the link and the email. Pure functions (unit-tested). The token is the
 * same kind as e-signing links (`src/lib/offers/token.ts`): 32 random bytes, only its SHA-256 stored.
 */
import { formatStamp, layout } from "@/lib/offers/email";

export const INVITE_DAYS = 14;

export const portalInviteUrl = (siteUrl: string, token: string) => `${siteUrl}/invite/${token}`;

export type PortalInviteEmailData = { firstName: string; inviterName: string; url: string; expiresAt: string };

export function renderPortalInviteEmail(d: PortalInviteEmailData) {
  return layout({
    subject: "Your CoreTech Recruiting candidate portal",
    paragraphs: [
      `Hi ${d.firstName || "there"},`,
      `${d.inviterName || "Your recruiter"} at CoreTech Recruiting has invited you to the candidate portal, where you can keep your profile and resume up to date, see your applications and interviews, and — if you're on a contract assignment — submit your weekly timesheets.`,
      "Open the link, then create your account (or sign in) with this email address. Your account will be connected to the profile we already have for you.",
    ],
    rows: [["Link expires", formatStamp(d.expiresAt)]],
    button: { href: d.url, label: "Set up my portal account" },
    footer: "This link is personal to you — please don't forward it. If you weren't expecting this email, you can ignore it.",
  });
}

/** A worker's view of a timesheet status (no client-side or finance wording). */
export const WORKER_TIMESHEET_STATUS: Record<string, { label: string; tone: "neutral" | "info" | "success" | "warning" }> = {
  draft: { label: "Draft — not submitted", tone: "neutral" },
  submitted: { label: "Submitted — waiting for approval", tone: "info" },
  approved: { label: "Approved", tone: "success" },
  rejected: { label: "Sent back — please correct and resubmit", tone: "warning" },
};
