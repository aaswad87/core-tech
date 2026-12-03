import "server-only";

import { createClient } from "@/lib/supabase/server";

/** Columns administrators can read (the token hash is never selectable). */
const DOC_COLUMNS =
  "id, kind, candidate_id, assignment_id, application_id, company_id, title, body, body_sha256, terms, recipient_email, status, issuer_name, issuer_title, issued_by, issued_at, expires_at, first_viewed_at, signer_name, signed_at, signer_ip, signer_user_agent, declined_at, decline_reason, withdrawn_at, withdraw_reason, candidates(first_name, last_name), companies(name)";

export type OfferDocument = {
  id: string;
  kind: "contractor_agreement" | "direct_hire_offer";
  candidate_id: string;
  assignment_id: string | null;
  application_id: string | null;
  company_id: string;
  title: string;
  body: string;
  body_sha256: string;
  terms: Record<string, unknown>;
  recipient_email: string;
  status: "sent" | "signed" | "declined" | "withdrawn";
  issuer_name: string;
  issuer_title: string;
  issued_by: string | null;
  issued_at: string;
  expires_at: string;
  first_viewed_at: string | null;
  signer_name: string | null;
  signed_at: string | null;
  signer_ip: string | null;
  signer_user_agent: string | null;
  declined_at: string | null;
  decline_reason: string | null;
  withdrawn_at: string | null;
  withdraw_reason: string | null;
  candidates: { first_name: string; last_name: string } | null;
  companies: { name: string } | null;
};

export async function listOfferDocuments(): Promise<{ docs: OfferDocument[]; error: boolean }> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("offer_documents").select(DOC_COLUMNS).order("issued_at", { ascending: false }).limit(200);
  return { docs: (data ?? []) as unknown as OfferDocument[], error: Boolean(error) };
}

export async function getOfferDocument(id: string): Promise<OfferDocument | null> {
  const supabase = await createClient();
  const { data } = await supabase.from("offer_documents").select(DOC_COLUMNS).eq("id", id).maybeSingle();
  return (data as unknown as OfferDocument | null) ?? null;
}

/** The newest document for an assignment or application (any status), for status panels. */
export async function getLatestOfferFor(source: { assignmentId?: string; applicationId?: string }): Promise<OfferDocument | null> {
  const supabase = await createClient();
  let query = supabase.from("offer_documents").select(DOC_COLUMNS).order("issued_at", { ascending: false }).limit(1);
  query = source.assignmentId ? query.eq("assignment_id", source.assignmentId) : query.eq("application_id", source.applicationId ?? "");
  const { data } = await query.maybeSingle();
  return (data as unknown as OfferDocument | null) ?? null;
}

export async function getSignedOffersForApplications(applicationIds: string[]): Promise<Map<string, OfferDocument>> {
  if (applicationIds.length === 0) return new Map();
  const supabase = await createClient();
  const { data } = await supabase.from("offer_documents").select(DOC_COLUMNS).in("application_id", applicationIds).in("status", ["sent", "signed", "declined"]).order("issued_at");
  const map = new Map<string, OfferDocument>();
  for (const d of (data ?? []) as unknown as OfferDocument[]) if (d.application_id) map.set(d.application_id, d);
  return map;
}

export type AssignmentSource = {
  id: string;
  status: string;
  title: string;
  employment_model: "w2_payroll_provider" | "c2c" | "1099";
  start_date: string;
  end_date: string | null;
  pay_rate: number;
  ot_pay_multiplier: number;
  worker_pay_frequency: "weekly" | "biweekly" | "semimonthly" | "monthly";
  candidates: { first_name: string; last_name: string; email: string | null } | null;
  companies: { name: string } | null;
  jobs: { location: string | null } | null;
};

export async function getAssignmentSource(id: string): Promise<AssignmentSource | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("contract_assignments")
    .select(
      "id, status, title, employment_model, start_date, end_date, pay_rate, ot_pay_multiplier, worker_pay_frequency, candidates(first_name, last_name, email), companies(name), jobs(location)",
    )
    .eq("id", id)
    .maybeSingle();
  return (data as unknown as AssignmentSource | null) ?? null;
}

export type ApplicationSource = {
  id: string;
  stage: string;
  status: string;
  candidate_id: string;
  candidates: { first_name: string; last_name: string; email: string | null } | null;
  jobs: { title: string; location: string | null; work_arrangement: "onsite" | "hybrid" | "remote" | null; salary_max: number | null; companies: { name: string } | null } | null;
};

export async function getApplicationSource(id: string): Promise<ApplicationSource | null> {
  const supabase = await createClient();
  const { data } = await supabase
    .from("applications")
    .select("id, stage, status, candidate_id, candidates(first_name, last_name, email), jobs(title, location, work_arrangement, salary_max, companies(name))")
    .eq("id", id)
    .maybeSingle();
  return (data as unknown as ApplicationSource | null) ?? null;
}

/** The signed-in administrator's name, as the default CoreTech signer. */
export async function getMyName(userId: string): Promise<string> {
  const supabase = await createClient();
  const { data } = await supabase.from("profiles").select("full_name").eq("id", userId).maybeSingle();
  return (data?.full_name as string | null) ?? "";
}
