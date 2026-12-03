import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "@/components/layout/container";
import { type OpenWeek, WorkerTimesheetForm } from "@/components/portal/worker-timesheet-form";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { requireRole } from "@/lib/auth/session";
import { idSchema } from "@/lib/candidates/validation";
import { WORKER_TIMESHEET_STATUS } from "@/lib/portal/invites";
import { getMyAssignments, getMyTimesheets } from "@/lib/portal/queries";
import { money, openWeeks, weekRange } from "@/lib/portal/timesheets";
import { cn } from "@/lib/utils";

export const metadata: Metadata = { title: "Timesheets" };

const PAY_FREQUENCY: Record<string, string> = { weekly: "weekly", biweekly: "every two weeks", semimonthly: "twice a month", monthly: "monthly" };
const shortDate = new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeZone: "UTC" });
const fmtDate = (d: string) => shortDate.format(new Date(`${d}T00:00:00Z`));
const hrs = (n: number) => n.toLocaleString("en-US", { maximumFractionDigits: 2 });

const TONE: Record<string, "secondary" | "outline" | "destructive" | "default"> = { neutral: "outline", info: "secondary", success: "default", warning: "destructive" };

export default async function WorkerTimesheetsPage({ searchParams }: PageProps<"/candidate/timesheets">) {
  await requireRole(["candidate"], "/candidate/timesheets");
  const assignments = await getMyAssignments();
  const requested = (await searchParams).assignment;
  const current =
    (typeof requested === "string" && idSchema.safeParse(requested).success ? assignments.find((a) => a.id === requested) : undefined) ?? assignments[0];

  if (!current) {
    return (
      <Container className="max-w-4xl py-10">
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Timesheets</h1>
        <p className="mt-3 text-muted-foreground">
          Timesheets appear here when you&apos;re on a contract assignment through CoreTech Recruiting. If you are and don&apos;t see it, contact your recruiter —
          your account may not be connected to your profile yet.
        </p>
      </Container>
    );
  }

  const timesheets = await getMyTimesheets(current.id);
  const byWeek = new Map(timesheets.map((t) => [t.week_start, t]));
  const weeks: OpenWeek[] = openWeeks(current, timesheets).map((w) => {
    const t = byWeek.get(w);
    return {
      weekStart: w,
      label: weekRange(w),
      existing: t ? { regular: t.regular_hours, overtime: t.overtime_hours, notes: t.notes, status: t.status, rejectionReason: t.rejection_reason } : null,
    };
  });
  const sentBack = timesheets.filter((t) => t.status === "rejected").length;

  return (
    <Container className="grid max-w-4xl gap-8 py-10">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Timesheets</h1>
        <p className="mt-2 text-muted-foreground">Enter your hours for each week. They go to the client for approval; your recruiter can see them too.</p>
      </div>

      {assignments.length > 1 && (
        <nav aria-label="Assignments" className="flex flex-wrap gap-2">
          {assignments.map((a) => (
            <Link
              key={a.id}
              href={`/candidate/timesheets?assignment=${a.id}`}
              aria-current={a.id === current.id ? "page" : undefined}
              className={cn(
                "rounded-full border px-3 py-1 text-sm",
                a.id === current.id ? "border-brand bg-brand-50 text-ink" : "border-border text-muted-foreground hover:text-foreground",
              )}
            >
              {a.title} · {a.client_name}
            </Link>
          ))}
        </nav>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-lg">
            {current.title} <span className="text-muted-foreground">· {current.client_name}</span>
          </CardTitle>
          <CardDescription>
            {fmtDate(current.start_date)} – {current.end_date ? fmtDate(current.end_date) : "ongoing"}
            {current.status === "ended" && " (ended)"} · Pay rate {money(current.pay_rate)}/hour, overtime ×{current.ot_pay_multiplier} · paid{" "}
            {PAY_FREQUENCY[current.worker_pay_frequency] ?? current.worker_pay_frequency}
          </CardDescription>
        </CardHeader>
        <CardContent className="grid gap-4">
          {sentBack > 0 && (
            <p role="alert" className="text-sm font-medium text-destructive">
              {sentBack === 1 ? "One week was" : `${sentBack} weeks were`} sent back for correction — choose {sentBack === 1 ? "it" : "them"} below.
            </p>
          )}
          <WorkerTimesheetForm assignmentId={current.id} payRate={current.pay_rate} otMultiplier={current.ot_pay_multiplier} weeks={weeks} />
        </CardContent>
      </Card>

      <section aria-labelledby="history-heading" className="grid gap-3">
        <h2 id="history-heading" className="text-xl font-semibold text-ink">
          Your weeks
        </h2>
        {timesheets.length === 0 ? (
          <p className="text-sm text-muted-foreground">Nothing submitted yet.</p>
        ) : (
          <div className="overflow-x-auto rounded-xl border border-border bg-background">
            <table className="w-full text-sm">
              <thead className="bg-surface text-left text-muted-foreground">
                <tr>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Week
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Regular
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Overtime
                  </th>
                  <th scope="col" className="px-4 py-2 text-right font-medium">
                    Est. gross pay
                  </th>
                  <th scope="col" className="px-4 py-2 font-medium">
                    Status
                  </th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {timesheets.map((t) => {
                  const s = WORKER_TIMESHEET_STATUS[t.status] ?? { label: t.status, tone: "neutral" as const };
                  return (
                    <tr key={t.id} className="align-top">
                      <td className="px-4 py-3">
                        <div className="font-medium text-ink">{weekRange(t.week_start)}</div>
                        {t.notes && <div className="text-muted-foreground">Note: {t.notes}</div>}
                        {t.status === "rejected" && t.rejection_reason && <div className="text-destructive">Reason: {t.rejection_reason}</div>}
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums">{hrs(t.regular_hours)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{hrs(t.overtime_hours)}</td>
                      <td className="px-4 py-3 text-right tabular-nums">{money(t.gross_pay)}</td>
                      <td className="px-4 py-3">
                        <Badge variant={TONE[s.tone]}>{s.label}</Badge>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <p className="text-xs text-muted-foreground">
          Estimated gross pay is before taxes and deductions and isn&apos;t a pay statement — payment is processed separately. Something wrong with a submitted
          or approved week? Contact your recruiter.
        </p>
      </section>
    </Container>
  );
}
