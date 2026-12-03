"use server";

import { redirect } from "next/navigation";

import { getSessionUser } from "@/lib/auth/session";
import { type FormState, formString } from "@/lib/forms";
import { hashSigningToken, isSigningToken } from "@/lib/offers/token";
import { createClient } from "@/lib/supabase/server";

/** Links the signed-in candidate account to the invited candidate record (checked in the database). */
export async function acceptPortalInvite(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user) return { status: "error", message: "Sign in first, then open the invitation link again." };
  const token = formString(formData, "token");
  if (!isSigningToken(token)) return { status: "error", message: "This invitation link isn't valid. Check that you copied the whole link." };

  const supabase = await createClient();
  const { error } = await supabase.rpc("claim_candidate_invite", { p_token_hash: hashSigningToken(token) });
  if (error) {
    if (["22023", "42501", "P0002"].includes(error.code ?? "")) return { status: "error", message: error.message };
    console.error("Portal invite claim failed", error.code, error.message);
    return { status: "error", message: "We couldn't connect your account right now. Please try again." };
  }
  redirect("/candidate?linked=1");
}
