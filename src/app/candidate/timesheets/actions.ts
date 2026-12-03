"use server";

import { revalidatePath } from "next/cache";

import { getSessionUser } from "@/lib/auth/session";
import { type FormState, formString } from "@/lib/forms";
import { workerTimesheetSchema } from "@/lib/portal/timesheets";
import { createClient } from "@/lib/supabase/server";
import { toFieldErrors } from "@/lib/validation/auth";

const FIELDS = ["assignmentId", "weekStart", "regularHours", "overtimeHours", "notes", "confirm"] as const;

/** Submits the worker's hours for one week. The database checks ownership, dates and that the week isn't locked. */
export async function submitMyTimesheet(_prev: FormState, formData: FormData): Promise<FormState> {
  const user = await getSessionUser();
  if (!user || !user.roles.includes("candidate")) return { status: "error", message: "Sign in with your candidate account to submit timesheets." };

  const values: Record<string, string> = Object.fromEntries(FIELDS.map((k) => [k, formString(formData, k)]));
  const parsed = workerTimesheetSchema.safeParse(values);
  if (!parsed.success) return { status: "error", message: "Please correct the highlighted fields.", fieldErrors: toFieldErrors(parsed.error), values };

  const supabase = await createClient();
  const { error } = await supabase.rpc("submit_my_timesheet", {
    p_assignment_id: parsed.data.assignmentId,
    p_week_start: parsed.data.weekStart,
    p_regular_hours: parsed.data.regularHours,
    p_overtime_hours: parsed.data.overtimeHours,
    p_notes: parsed.data.notes ?? null,
  });
  if (error) {
    if (["22023", "42501", "P0002", "23514"].includes(error.code ?? "")) return { status: "error", message: error.code === "23514" ? "Those hours aren't allowed." : error.message, values };
    console.error("Worker timesheet submit failed", error.code, error.message);
    return { status: "error", message: "Your timesheet could not be submitted. Please try again.", values };
  }

  revalidatePath("/candidate/timesheets");
  return { status: "success", message: "Submitted. Your hours are waiting for the client's approval — you'll see the status below." };
}
