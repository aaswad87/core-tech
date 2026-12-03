import { describe, expect, it } from "vitest";

import { portalInviteUrl, renderPortalInviteEmail } from "./invites";
import { estimateGrossPay, openWeeks, weekRange, workerTimesheetSchema } from "./timesheets";

const base = {
  assignmentId: "6f1c2d3e-4b5a-4c7d-8e9f-0a1b2c3d4e5f",
  weekStart: "2026-11-23",
  regularHours: "40",
  overtimeHours: "0",
  notes: "",
  confirm: "yes",
};

describe("worker timesheet rules", () => {
  it("accepts a normal week and trims notes away when blank", () => {
    const parsed = workerTimesheetSchema.parse(base);
    expect(parsed).toMatchObject({ regularHours: 40, overtimeHours: 0, notes: undefined });
  });

  it("rejects bad weeks, hours and a missing confirmation", () => {
    const issues = (v: Partial<typeof base>) => {
      const r = workerTimesheetSchema.safeParse({ ...base, ...v });
      return r.success ? [] : r.error.issues.map((i) => i.message);
    };
    expect(issues({ weekStart: "2026-11-24" })).toContain("Weeks start on Monday.");
    expect(issues({ regularHours: "7.1" })[0]).toMatch(/quarter hours/);
    expect(issues({ regularHours: "81" })[0]).toMatch(/At most 80/);
    expect(issues({ regularHours: "0" })[0]).toMatch(/Enter the hours/);
    expect(issues({ regularHours: "60", overtimeHours: "45" })[0]).toMatch(/100 hours/);
    expect(issues({ confirm: "" })[0]).toMatch(/Confirm/);
  });

  it("estimates gross pay like the database column", () => {
    expect(estimateGrossPay(40, 2.5, 50, 1.5)).toBe(2187.5);
    expect(estimateGrossPay(37.25, 0, 33.33, 1.5)).toBe(1241.54);
  });

  it("offers only started, unlocked weeks inside the assignment", () => {
    const today = new Date("2026-12-03T12:00:00Z"); // Thursday
    const weeks = openWeeks({ start_date: "2026-11-12", end_date: null }, [
      { week_start: "2026-11-23", status: "approved" },
      { week_start: "2026-11-16", status: "rejected" },
    ], today);
    expect(weeks).toEqual(["2026-11-30", "2026-11-16", "2026-11-09"]);
    expect(weekRange("2026-11-30")).toMatch(/Nov 30.*Dec 6, 2026/);
  });
});

describe("portal invitation email", () => {
  it("escapes names and carries the personal link", () => {
    const url = portalInviteUrl("https://example.test", "A".repeat(43));
    const email = renderPortalInviteEmail({ firstName: "<Wes>", inviterName: "Alex", url, expiresAt: "2026-12-17T18:00:00Z" });
    expect(url).toBe(`https://example.test/invite/${"A".repeat(43)}`);
    expect(email.html).toContain("&lt;Wes&gt;");
    expect(email.html).not.toContain("<Wes>");
    expect(email.text).toContain(url);
    expect(email.subject).toBe("Your CoreTech Recruiting candidate portal");
  });
});
