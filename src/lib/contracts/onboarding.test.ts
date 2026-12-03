import { describe, expect, it } from "vitest";

import { itemReminder, looksSensitive, ONBOARDING_ITEMS, onboardingItemSchema, onboardingSummary } from "./onboarding";

const today = "2026-12-02";
const ids = { itemId: "6f1c2a4e-1b2c-4d3e-8f90-0a1b2c3d4e5f", assignmentId: "7a2b3c4d-5e6f-4a1b-9c2d-3e4f5a6b7c8d" };

describe("onboardingSummary", () => {
  it("counts finished items and flags overdue and due-soon ones", () => {
    const s = onboardingSummary(
      [
        { status: "done", due_date: "2026-11-20" },
        { status: "not_needed", due_date: null },
        { status: "in_progress", due_date: "2026-11-30" },
        { status: "not_started", due_date: "2026-12-04" },
        { status: "not_started", due_date: "2026-12-20" },
      ],
      today,
    );
    expect(s).toEqual({ total: 5, finished: 2, ready: false, overdue: 1, dueSoon: 1 });
  });

  it("is ready only when every item is done or not needed", () => {
    expect(onboardingSummary([{ status: "done", due_date: null }, { status: "not_needed", due_date: null }], today).ready).toBe(true);
    expect(onboardingSummary([], today).ready).toBe(false);
  });
});

describe("itemReminder", () => {
  it("never nags about finished items", () => {
    expect(itemReminder({ status: "done", due_date: "2026-01-01" }, today)).toBeNull();
    expect(itemReminder({ status: "not_started", due_date: "2026-12-01" }, today)).toBe("overdue");
    expect(itemReminder({ status: "not_started", due_date: "2026-12-05" }, today)).toBe("soon");
    expect(itemReminder({ status: "not_started", due_date: "2026-12-30" }, today)).toBeNull();
  });
});

describe("sensitive data guard", () => {
  it("matches the database rule", () => {
    expect(looksSensitive("SSN 123-45-6789")).toBe(true);
    expect(looksSensitive("routing 021000021")).toBe(true);
    expect(looksSensitive("I-9 done in Gusto on Dec 5, 2026")).toBe(false);
    expect(looksSensitive("Ref 55-0142")).toBe(false);
  });

  it("rejects sensitive notes with a clear message", () => {
    const r = onboardingItemSchema.safeParse({ ...ids, status: "done", dueDate: "", storedIn: "Gusto", reference: "acct 12345678" });
    expect(r.success).toBe(false);
    if (!r.success) expect(r.error.issues[0].message).toMatch(/payroll provider/);
    const ok = onboardingItemSchema.parse({ ...ids, status: "done", dueDate: "2026-12-05", storedIn: " Gusto ", reference: "" });
    expect(ok).toMatchObject({ storedIn: "Gusto", reference: undefined, dueDate: "2026-12-05" });
  });
});

describe("checklist definition", () => {
  it("lists the seven steps in order, matching the database", () => {
    expect(ONBOARDING_ITEMS.map((i) => i.value)).toEqual([
      "offer_sent", "contract_signed", "i9_verified", "tax_form", "direct_deposit", "background_check", "start_confirmed",
    ]);
  });
});
