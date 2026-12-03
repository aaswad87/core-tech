"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";

import { siteConfig } from "@/config/site";
import { isLeadCaptureConfigured } from "@/lib/env.server";
import { type FormState, formString } from "@/lib/forms";
import { sendResponseEmails } from "@/lib/offers/notify-server";
import { signSchema } from "@/lib/offers/templates";
import { hashSigningToken, isSigningToken, signingUrl } from "@/lib/offers/token";
import { createAdminClient } from "@/lib/supabase/admin";
import { toFieldErrors } from "@/lib/validation/auth";

/**
 * Public signing actions. There is no login: the random token in the link is the credential. The
 * server hashes it and calls the service-role-only database functions, which enforce status, expiry,
 * consent and that the text signed is exactly the text shown.
 */

const UNAVAILABLE: FormState = { status: "error", message: "Signing isn't available right now. Please try again later or contact your recruiter." };

type SigningView = {
  id: string;
  organization_id: string;
  title: string;
  body: string;
  body_sha256: string;
  issuer_name: string;
  issuer_title: string;
  signed_at: string | null;
  signer_name: string | null;
  declined_at: string | null;
  candidate_name: string;
  recipient_email: string;
};

function knownError(error: { code?: string; message: string }): string {
  if (["22023", "P0002"].includes(error.code ?? "")) return error.message;
  console.error("Signing failed", error.code, error.message);
  return "That didn't go through. Please try again.";
}

async function requestEvidence() {
  const h = await headers();
  const forwarded = h.get("x-forwarded-for")?.split(",")[0]?.trim();
  const ip = (forwarded || h.get("x-real-ip") || "").slice(0, 64) || null;
  const userAgent = (h.get("user-agent") ?? "").slice(0, 400) || null;
  return { ip, userAgent };
}

export async function signOffer(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = formString(formData, "token");
  if (!isSigningToken(token)) return { status: "error", message: "This signing link is not valid." };
  if (!isLeadCaptureConfigured()) return UNAVAILABLE;

  const values = { signerName: formString(formData, "signerName"), consent: formString(formData, "consent"), bodySha256: formString(formData, "bodySha256") };
  const parsed = signSchema.safeParse(values);
  if (!parsed.success) return { status: "error", message: "Please complete the highlighted fields.", fieldErrors: toFieldErrors(parsed.error), values: { signerName: values.signerName } };

  const admin = createAdminClient();
  const hash = hashSigningToken(token);
  const { ip, userAgent } = await requestEvidence();
  const { error } = await admin.rpc("sign_offer_document", {
    p_token_hash: hash,
    p_signer_name: parsed.data.signerName,
    p_consent: true,
    p_body_sha256: parsed.data.bodySha256,
    p_ip: ip,
    p_user_agent: userAgent,
  });
  if (error) return { status: "error", message: knownError(error), values: { signerName: values.signerName } };

  // Best-effort emails: the signer's copy and a notice to CoreTech.
  try {
    const { data } = await admin.rpc("offer_for_signing", { p_token_hash: hash });
    const view = (data as SigningView[] | null)?.[0];
    if (view?.signed_at && view.signer_name) {
      await sendResponseEmails(
        admin,
        { id: view.id, organizationId: view.organization_id, title: view.title, candidateName: view.candidate_name, recipientEmail: view.recipient_email },
        {
          kind: "signed",
          copy: {
            firstName: view.candidate_name.split(" ")[0] ?? "",
            title: view.title,
            body: view.body,
            signerName: view.signer_name,
            signedAt: view.signed_at,
            issuerName: view.issuer_name,
            issuerTitle: view.issuer_title,
            documentSha256: view.body_sha256,
            viewUrl: signingUrl(siteConfig.url, token),
          },
        },
      );
    }
  } catch (e) {
    console.error("Signed-document emails failed", e instanceof Error ? e.message : e);
  }

  revalidatePath(`/sign/${token}`);
  revalidatePath("/recruiter/offers");
  return { status: "success", message: "Signed. Thank you!" };
}

export async function declineOffer(_prev: FormState, formData: FormData): Promise<FormState> {
  const token = formString(formData, "token");
  if (!isSigningToken(token)) return { status: "error", message: "This signing link is not valid." };
  if (!isLeadCaptureConfigured()) return UNAVAILABLE;
  const reason = formString(formData, "reason").replace(/\s+/g, " ").trim().slice(0, 1000);

  const admin = createAdminClient();
  const hash = hashSigningToken(token);
  const { error } = await admin.rpc("decline_offer_document", { p_token_hash: hash, p_reason: reason || null });
  if (error) return { status: "error", message: knownError(error) };

  try {
    const { data } = await admin.rpc("offer_for_signing", { p_token_hash: hash });
    const view = (data as SigningView[] | null)?.[0];
    if (view?.declined_at) {
      await sendResponseEmails(
        admin,
        { id: view.id, organizationId: view.organization_id, title: view.title, candidateName: view.candidate_name, recipientEmail: view.recipient_email },
        { kind: "declined", at: view.declined_at, reason: reason || null },
      );
    }
  } catch (e) {
    console.error("Decline notice failed", e instanceof Error ? e.message : e);
  }

  revalidatePath(`/sign/${token}`);
  revalidatePath("/recruiter/offers");
  return { status: "success", message: "You declined this document. Your recruiter has been told." };
}
