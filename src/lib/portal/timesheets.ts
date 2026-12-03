/**
 * Worker (candidate portal) timesheet rules. The database (`submit_my_timesheet`) enforces the same
 * limits; these give clear field errors first. Pure and unit-tested.
 */
import { z } from "zod";

import { recentMondays } from "@/lib/contracts/validation";

export const MAX_WEEK_HOURS = 100;

const hours = (label: string, max: number) =>
  z.coerce
    .number({ error: `Enter ${label}.` })
    .min(0, "Can't be negative.")
    .max(max, `At most ${max} ${label}.`)
    .refine((n) => Number.isInteger(n * 4), "Use quarter hours (for example 7.25 or 7.5).");

export const workerTimesheetSchema = z
  .object({
    assignmentId: z.uuid(),
    weekStart: z.iso.date({ error: "Choose the week." }).refine((d) => new Date(`${d}T00:00:00Z`).getUTCDay() === 1, "Weeks start on Monday."),
    regularHours: hours("regular hours", 80),
    overtimeHours: hours("overtime hours", 60),
    notes: z.preprocess((v) => (typeof v === "string" && v.trim() === "" ? undefined : v), z.string().trim().max(1000, "At most 1000 characters.").optional()),
    confirm: z.literal("yes", { error: "Confirm that these hours are accurate." }),
  })
  .refine((v) => v.regularHours + v.overtimeHours > 0, { path: ["regularHours"], message: "Enter the hours you worked." })
  .refine((v) => v.regularHours + v.overtimeHours <= MAX_WEEK_HOURS, {
    path: ["overtimeHours"],
    message: `More than ${MAX_WEEK_HOURS} hours in one week — please contact your recruiter.`,
  });

/** Estimated gross pay before taxes and deductions — the same formula as the database's gross_pay column. */
export function estimateGrossPay(regular: number, overtime: number, payRate: number, otMultiplier: number): number {
  return Math.round((regular * payRate + overtime * payRate * otMultiplier) * 100) / 100;
}

/** Weeks a worker can still submit: started weeks inside the assignment that aren't submitted or approved. */
export function openWeeks(
  assignment: { start_date: string; end_date: string | null },
  timesheets: { week_start: string; status: string }[],
  today: Date = new Date(),
): string[] {
  const locked = new Set(timesheets.filter((t) => t.status === "submitted" || t.status === "approved").map((t) => t.week_start));
  return recentMondays(assignment.start_date, assignment.end_date, today).filter((w) => !locked.has(w));
}

const weekFormat = new Intl.DateTimeFormat("en-US", { month: "short", day: "numeric", year: "numeric", timeZone: "UTC" });

/** "Nov 24 – Nov 30, 2026" for the Monday-start week. */
export function weekRange(weekStart: string): string {
  const start = new Date(`${weekStart}T00:00:00Z`);
  const end = new Date(start.getTime() + 6 * 86_400_000);
  return weekFormat.formatRange(start, end);
}

export const money = (n: number) => new Intl.NumberFormat("en-US", { style: "currency", currency: "USD" }).format(n);
