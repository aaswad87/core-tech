import "server-only";

import { siteConfig } from "@/config/site";
import { getMarketConfig } from "@/lib/env.server";
import type { EmailOutcome } from "@/lib/interviews/notify-server";
import { sendEmail } from "@/lib/market/notify";
import { type PortalInviteEmailData, renderPortalInviteEmail } from "@/lib/portal/invites";
import { createAdminClient } from "@/lib/supabase/admin";

/**
 * Emails a portal invitation and logs the attempt in notification_deliveries (written with the
 * service role, after the database has already accepted the invitation from this staff member).
 * "sent" means the provider accepted the message — never that it was delivered.
 */
export async function sendPortalInviteEmail(
  invite: { id: string; organizationId: string; candidateId: string; to: string },
  data: PortalInviteEmailData,
): Promise<EmailOutcome> {
  const email = renderPortalInviteEmail(data);
  let config: ReturnType<typeof getMarketConfig>["email"] | null = null;
  try {
    config = getMarketConfig().email;
  } catch (e) {
    console.error("Email configuration invalid", e instanceof Error ? e.message : e);
  }

  let outcome: EmailOutcome;
  let providerId: string | null = null;
  let error: string | null = null;
  if (!config) {
    error = "Email is not configured";
    outcome = { status: "skipped", message: "No email sent: email isn't set up yet. Copy the link below and send it to the candidate yourself." };
  } else {
    const result = await sendEmail(fetch, {
      apiKey: config.apiKey,
      from: config.from,
      to: invite.to,
      subject: email.subject,
      html: email.html,
      text: email.text,
      category: "portal_invite",
      replyTo: siteConfig.email.info,
      idempotencyKey: `portal-invite-${invite.id}`,
    });
    if (result.ok) {
      providerId = result.providerMessageId;
      outcome = { status: "sent", message: `Invitation email accepted by the email provider for ${invite.to}.` };
    } else {
      error = result.error;
      outcome = { status: "failed", message: `The email to ${invite.to} failed (${result.error}). Copy the link below and send it yourself.` };
    }
  }

  try {
    const { error: logError } = await createAdminClient()
      .from("notification_deliveries")
      .insert({
        organization_id: invite.organizationId,
        channel: "email",
        recipient: invite.to.slice(0, 320),
        subject: email.subject.slice(0, 300),
        related_type: "portal_invite",
        related_id: invite.id,
        status: outcome.status,
        provider_message_id: providerId,
        error: error?.slice(0, 1000) ?? null,
      });
    if (logError) console.error("Invite email log failed", logError.code, logError.message);
  } catch (e) {
    console.error("Invite email log failed", e instanceof Error ? e.message : e);
  }
  return outcome;
}
