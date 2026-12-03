"use server";

import { revalidatePath } from "next/cache";

import { siteConfig } from "@/config/site";
import { isAdmin } from "@/lib/auth/roles";
import { getSessionUser } from "@/lib/auth/session";
import { idSchema } from "@/lib/candidates/validation";
import { type FormState, formString } from "@/lib/forms";
import { sendOfferIssuedEmail } from "@/lib/offers/notify-server";
import { getApplicationSource, getAssignmentSource } from "@/lib/offers/queries";
import { CONTRACTOR_FIELDS, contractorTermsSchema, DIRECT_HIRE_FIELDS, directHireTermsSchema, issueDocumentSchema } from "@/lib/offers/templates";
import { newSigningToken, signingUrl } from "@/lib/offers/token";
import { createClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation/auth";

const NOT_ADMIN: FormState = { status: "error", message: "Only administrators can send offer letters and agreements." };

const ISSUE_FIELDS = ["docTitle", "body", "issuerName", "issuerTitle", "expiresInDays"] as const;

function dbMessage(error: { code?: string; message: string }): string {
  if (["22023", "23505", "42501", "P0002"].includes(error.code ?? "")) return error.message;
  if (error.code === "23514") return "Some values aren't allowed. Check the text length, title and email address.";
  console.error("Offer action failed", error.code, error.message);
  return "The document could not be sent. Please try again.";
}

function refresh(docId?: string, source?: { assignmentId?: string; candidateId?: string }) {
  revalidatePath("/recruiter/offers");
  if (docId) revalidatePath(`/recruiter/offers/${docId}`);
  if (source?.assignmentId) {
    revalidatePath(`/recruiter/contracts/${source.assignmentId}`);
    revalidatePath("/recruiter/contracts");
  }
  if (source?.candidateId) revalidatePath(`/recruiter/candidates/${source.candidateId}`);
}

/**
 * Issues a document for signature: validates the terms and the (possibly edited) text, stores it
 * frozen with a hashed one-time token, and — if asked — emails the candidate the signing link.
 * The link is returned once so the administrator can copy it; it is never stored.
 */
export async function issueOfferDocument(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user || !isAdmin(user.roles)) return NOT_ADMIN;

  const kind = formString(formData, "kind");
  const sourceId = idSchema.safeParse(formString(formData, "sourceId"));
  if ((kind !== "contractor_agreement" && kind !== "direct_hire_offer") || !sourceId.success) return { status: "error", message: "Unknown document." };

  const fields = kind === "contractor_agreement" ? CONTRACTOR_FIELDS : DIRECT_HIRE_FIELDS;
  const values: Record<string, string> = Object.fromEntries([...fields, ...ISSUE_FIELDS].map((k) => [k, formString(formData, k)]));
  const terms = (kind === "contractor_agreement" ? contractorTermsSchema : directHireTermsSchema).safeParse(values);
  const doc = issueDocumentSchema.safeParse({ ...values, title: values.docTitle });
  if (!terms.success || !doc.success) {
    const docErrors = doc.success ? {} : toFieldErrors(doc.error);
    const { title: docTitleError, ...otherDocErrors } = docErrors;
    const fieldErrors = { ...(terms.success ? {} : toFieldErrors(terms.error)), ...otherDocErrors, ...(docTitleError ? { docTitle: docTitleError } : {}) };
    return { status: "error", message: "Please correct the highlighted fields.", fieldErrors, values };
  }

  const supabase = await createClient();
  // Load the source as this administrator (RLS) for the email details.
  let to: string | null = null;
  let firstName = "";
  let companyName = "";
  let candidateId: string | undefined;
  if (kind === "contractor_agreement") {
    const a = await getAssignmentSource(sourceId.data);
    if (!a) return { status: "error", message: "This assignment no longer exists.", values };
    to = a.candidates?.email ?? null;
    firstName = a.candidates?.first_name ?? "";
    companyName = a.companies?.name ?? "";
  } else {
    const app = await getApplicationSource(sourceId.data);
    if (!app) return { status: "error", message: "This application no longer exists.", values };
    to = app.candidates?.email ?? null;
    firstName = app.candidates?.first_name ?? "";
    companyName = app.jobs?.companies?.name ?? "";
    candidateId = app.candidate_id;
  }

  const { token, hash } = newSigningToken();
  const { data: docId, error } = await supabase.rpc("issue_offer_document", {
    p_kind: kind,
    p_source_id: sourceId.data,
    p_title: doc.data.title,
    p_body: doc.data.body,
    p_terms: terms.data,
    p_issuer_name: doc.data.issuerName,
    p_issuer_title: doc.data.issuerTitle,
    p_expires_in_days: doc.data.expiresInDays,
    p_token_hash: hash,
  });
  if (error || typeof docId !== "string") return { status: "error", message: error ? dbMessage(error) : "The document could not be sent.", values };

  const url = signingUrl(siteConfig.url, token);
  const expiresAt = new Date(Date.now() + doc.data.expiresInDays * 86_400_000).toISOString();
  let emailNote = "No email sent — copy the signing link below and send it to the candidate.";
  if (formString(formData, "sendEmail") === "yes" && to) {
    const outcome = await sendOfferIssuedEmail(supabase, docId, to, {
      firstName: firstName === "Candidate" ? "" : firstName,
      title: doc.data.title,
      companyName,
      issuerName: doc.data.issuerName,
      signUrl: url,
      expiresAt,
    });
    emailNote = outcome.message;
  }

  refresh(docId, { assignmentId: kind === "contractor_agreement" ? sourceId.data : undefined, candidateId });
  return { status: "success", message: `Sent for signature. ${emailNote}`, values: { docId, signUrl: url } };
}

export async function withdrawOfferDocument(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user || !isAdmin(user.roles)) return NOT_ADMIN;
  const id = idSchema.safeParse(formString(formData, "docId"));
  if (!id.success) return { status: "error", message: "Unknown document." };
  const reason = formString(formData, "reason").trim().slice(0, 1000);
  const supabase = await createClient();
  const { error } = await supabase.rpc("withdraw_offer_document", { p_id: id.data, p_reason: reason || null });
  if (error) return { status: "error", message: dbMessage(error) };
  const assignmentId = formString(formData, "assignmentId");
  refresh(id.data, { assignmentId: idSchema.safeParse(assignmentId).success ? assignmentId : undefined });
  return { status: "success", message: "Withdrawn. The signing link no longer works. You can now send a corrected document." };
}
