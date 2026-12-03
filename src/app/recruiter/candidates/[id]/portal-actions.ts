"use server";

import { revalidatePath } from "next/cache";

import { siteConfig } from "@/config/site";
import { getStaffUser } from "@/lib/auth/session";
import { idSchema } from "@/lib/candidates/validation";
import { type FormState, formString } from "@/lib/forms";
import { getMyName } from "@/lib/offers/queries";
import { newSigningToken } from "@/lib/offers/token";
import { INVITE_DAYS, portalInviteUrl } from "@/lib/portal/invites";
import { sendPortalInviteEmail } from "@/lib/portal/notify-server";
import { createClient } from "@/lib/supabase/server";

/**
 * Invites an existing candidate record to the candidate portal. The database checks staff access, that
 * the record has an email and no account yet, and replaces any older open invitation. The link is
 * returned once (for copying) and never stored — only its SHA-256 is.
 */
export async function inviteToPortal(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getStaffUser();
  if (!user) return { status: "error", message: "Only CoreTech staff can invite candidates." };
  const candidateId = idSchema.safeParse(formString(formData, "candidateId"));
  if (!candidateId.success) return { status: "error", message: "Unknown candidate." };

  const supabase = await createClient();
  const { data: candidate } = await supabase.from("candidates").select("organization_id, first_name").eq("id", candidateId.data).maybeSingle();
  if (!candidate) return { status: "error", message: "Candidate not found." };

  const { token, hash } = newSigningToken();
  const { data, error } = await supabase.rpc("invite_candidate_to_portal", { p_candidate_id: candidateId.data, p_token_hash: hash, p_expires_in_days: INVITE_DAYS });
  const row = Array.isArray(data) ? (data[0] as { invite_id: string; email: string; expires_at: string } | undefined) : undefined;
  if (error || !row) {
    if (error && !["22023", "42501", "P0002"].includes(error.code ?? "")) console.error("Portal invite failed", error.code, error.message);
    return { status: "error", message: error && ["22023", "42501", "P0002"].includes(error.code ?? "") ? error.message : "The invitation could not be created. Please try again." };
  }

  const url = portalInviteUrl(siteConfig.url, token);
  let note = "No email sent — copy the link below and send it to the candidate.";
  if (formString(formData, "sendEmail") === "yes") {
    const outcome = await sendPortalInviteEmail(
      { id: row.invite_id, organizationId: candidate.organization_id as string, candidateId: candidateId.data, to: row.email },
      { firstName: (candidate.first_name as string) === "Candidate" ? "" : (candidate.first_name as string), inviterName: await getMyName(user.id), url, expiresAt: row.expires_at },
    );
    note = outcome.message;
  }

  revalidatePath(`/recruiter/candidates/${candidateId.data}`);
  return { status: "success", message: `Invitation created. ${note}`, values: { inviteUrl: url } };
}
