import "server-only";

import { siteConfig } from "@/config/site";
import { getMarketConfig } from "@/lib/env.server";
import type { EmailOutcome } from "@/lib/interviews/notify-server";
import { sendEmail } from "@/lib/market/notify";
import { type IssuedEmailData, renderOfferIssuedEmail, renderResponseNotice, renderSignedCopyEmail, type SignedEmailData } from "@/lib/offers/email";
import type { createAdminClient } from "@/lib/supabase/admin";
import type { createClient } from "@/lib/supabase/server";

type Supabase = Awaited<ReturnType<typeof createClient>>;
type AdminSupabase = ReturnType<typeof createAdminClient>;

function emailConfig() {
  try {
    return getMarketConfig().email;
  } catch (e) {
    console.error("Email configuration invalid", e instanceof Error ? e.message : e);
    return null;
  }
}

/**
 * Emails the signing link to the candidate and logs the attempt (as the issuing administrator).
 * Never claims delivery: "sent" means the provider accepted the message.
 */
export async function sendOfferIssuedEmail(supabase: Supabase, docId: string, to: string, data: IssuedEmailData): Promise<EmailOutcome> {
  const email = renderOfferIssuedEmail(data);
  const log = async (status: EmailOutcome["status"], providerId: string | null, error: string | null) => {
    const { error: logError } = await supabase.rpc("log_offer_email", {
      p_id: docId,
      p_recipient: to,
      p_subject: email.subject,
      p_status: status,
      p_provider_message_id: providerId,
      p_error: error,
    });
    if (logError) console.error("Offer email log failed", logError.code, logError.message);
  };

  const config = emailConfig();
  if (!config) {
    await log("skipped", null, "Email is not configured");
    return { status: "skipped", message: "No email sent: email isn't set up yet. Copy the signing link below and send it to the candidate yourself." };
  }
  const result = await sendEmail(fetch, {
    apiKey: config.apiKey,
    from: config.from,
    to,
    subject: email.subject,
    html: email.html,
    text: email.text,
    category: "offer_document",
    replyTo: siteConfig.email.info,
    idempotencyKey: `offer-${docId}-issued`,
  });
  if (result.ok) {
    await log("sent", result.providerMessageId, null);
    return { status: "sent", message: `Signing email accepted by the email provider for ${to}.` };
  }
  await log("failed", null, result.error);
  return { status: "failed", message: `The email to ${to} failed (${result.error}). Copy the signing link below and send it yourself.` };
}

/**
 * After a candidate signs or declines: the signer gets their signed copy, and CoreTech's inbox gets a
 * notice. Runs on the public signing page with the service-role client, so it logs deliveries
 * directly. Best-effort — the signature is already recorded whatever happens here.
 */
export async function sendResponseEmails(
  admin: AdminSupabase,
  doc: { id: string; organizationId: string; title: string; candidateName: string; recipientEmail: string },
  outcome: { kind: "signed"; copy: SignedEmailData } | { kind: "declined"; at: string; reason: string | null },
): Promise<void> {
  const config = emailConfig();
  const recruiterUrl = `${siteConfig.url}/recruiter/offers/${doc.id}`;
  const messages: { to: string; key: string; email: { subject: string; html: string; text: string } }[] = [];
  if (outcome.kind === "signed") {
    messages.push({ to: doc.recipientEmail, key: "signed-copy", email: renderSignedCopyEmail(outcome.copy) });
    messages.push({
      to: siteConfig.email.info,
      key: "signed-notice",
      email: renderResponseNotice({ outcome: "signed", candidateName: doc.candidateName, title: doc.title, at: outcome.copy.signedAt, recruiterUrl }),
    });
  } else {
    messages.push({
      to: siteConfig.email.info,
      key: "declined-notice",
      email: renderResponseNotice({ outcome: "declined", candidateName: doc.candidateName, title: doc.title, at: outcome.at, reason: outcome.reason, recruiterUrl }),
    });
  }

  for (const m of messages) {
    let status: EmailOutcome["status"] = "skipped";
    let providerId: string | null = null;
    let error: string | null = "Email is not configured";
    if (config) {
      const result = await sendEmail(fetch, {
        apiKey: config.apiKey,
        from: config.from,
        to: m.to,
        subject: m.email.subject,
        html: m.email.html,
        text: m.email.text,
        category: "offer_document",
        replyTo: m.to === siteConfig.email.info ? null : siteConfig.email.info,
        idempotencyKey: `offer-${doc.id}-${m.key}`,
      });
      status = result.ok ? "sent" : "failed";
      providerId = result.ok ? result.providerMessageId : null;
      error = result.ok ? null : result.error;
    }
    const { error: logError } = await admin.from("notification_deliveries").insert({
      organization_id: doc.organizationId,
      channel: "email",
      recipient: m.to.slice(0, 320),
      subject: m.email.subject.slice(0, 300),
      related_type: "offer_document",
      related_id: doc.id,
      status,
      provider_message_id: providerId,
      error: error?.slice(0, 1000) ?? null,
    });
    if (logError) console.error("Offer email log failed", logError.code, logError.message);
  }
}
