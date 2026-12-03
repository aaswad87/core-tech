import "server-only";

import type { PortalStatus } from "@/components/portal/portal-invite-form";
import { createClient } from "@/lib/supabase/server";

/** Staff view of a candidate's portal access: linked account, open invitation, or nothing yet. */
export async function getPortalStatus(candidate: { id: string; user_id: string | null; email: string | null }): Promise<PortalStatus> {
  if (candidate.user_id) return { kind: "linked" };
  if (!candidate.email) return { kind: "no-email" };
  const supabase = await createClient();
  const { data } = await supabase
    .from("candidate_portal_invites")
    .select("email, expires_at, created_at")
    .eq("candidate_id", candidate.id)
    .is("claimed_at", null)
    .is("revoked_at", null)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!data) return { kind: "none" };
  const invite = data as { email: string; expires_at: string; created_at: string };
  if (new Date(invite.expires_at) <= new Date()) return { kind: "expired", email: invite.email, expiresAt: invite.expires_at };
  return { kind: "invited", email: invite.email, expiresAt: invite.expires_at, createdAt: invite.created_at };
}

export type WorkerAssignment = {
  id: string;
  title: string;
  client_name: string;
  status: "active" | "ended";
  employment_model: string;
  start_date: string;
  end_date: string | null;
  pay_rate: number;
  ot_pay_multiplier: number;
  worker_pay_frequency: string;
};

export type WorkerTimesheet = {
  id: string;
  week_start: string;
  regular_hours: number;
  overtime_hours: number;
  gross_pay: number;
  status: "draft" | "submitted" | "approved" | "rejected";
  notes: string | null;
  rejection_reason: string | null;
  submitted_at: string | null;
  approved_at: string | null;
};

/** The signed-in worker's own assignments — worker-safe fields only (never bill rate or margin). */
export async function getMyAssignments(): Promise<WorkerAssignment[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_contract_assignments");
  if (error) throw new Error(`Failed to load assignments: ${error.message}`);
  return ((data ?? []) as WorkerAssignment[]).map((a) => ({ ...a, pay_rate: Number(a.pay_rate), ot_pay_multiplier: Number(a.ot_pay_multiplier) }));
}

export async function getMyTimesheets(assignmentId: string): Promise<WorkerTimesheet[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("my_timesheets", { p_assignment_id: assignmentId });
  if (error) throw new Error(`Failed to load timesheets: ${error.message}`);
  return ((data ?? []) as WorkerTimesheet[]).map((t) => ({
    ...t,
    regular_hours: Number(t.regular_hours),
    overtime_hours: Number(t.overtime_hours),
    gross_pay: Number(t.gross_pay),
  }));
}
