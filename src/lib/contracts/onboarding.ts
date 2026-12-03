import { z } from "zod";

/**
 * Contractor onboarding checklist: labels, the summary shown on contract pages, and form validation.
 * The checklist records STATUS and where paperwork lives — never SSNs, bank details or ID scans
 * (those stay in the payroll / employer-of-record provider). The database enforces the same rule.
 */
export const ONBOARDING_ITEMS = [
  { value: "offer_sent", label: "Offer sent", hint: "Rate, start date and assignment details sent to the contractor." },
  { value: "contract_signed", label: "Contract signed", hint: "Contractor agreement signed (e-signature is fine)." },
  { value: "i9_verified", label: "I-9 verified", hint: "Right-to-work check, W-2 workers only. Done by the payroll provider or EOR." },
  { value: "tax_form", label: "Tax form done", hint: "W-4 for W-2 workers, W-9 for 1099 or corp-to-corp. Filed in the provider." },
  { value: "direct_deposit", label: "Direct deposit set up", hint: "Entered by the contractor in the provider. Never record bank details here." },
  { value: "background_check", label: "Background check", hint: "Only if the client requires it, with the contractor's written consent." },
  { value: "start_confirmed", label: "Start date confirmed", hint: "Start date, location and first-day contact confirmed with both sides." },
] as const;

export const ONBOARDING_STATUS = [
  { value: "not_started", label: "Not started" },
  { value: "in_progress", label: "In progress" },
  { value: "done", label: "Done" },
  { value: "not_needed", label: "Not needed" },
] as const;

export type OnboardingItem = {
  id: string;
  item_key: string;
  status: string;
  due_date: string | null;
  stored_in: string | null;
  reference: string | null;
  completed_at: string | null;
};

const finished = (status: string) => status === "done" || status === "not_needed";

/** Progress and reminders for one checklist. `today` is YYYY-MM-DD (Central time on the server). */
export function onboardingSummary(items: Pick<OnboardingItem, "status" | "due_date">[], today: string) {
  const open = items.filter((i) => !finished(i.status));
  const soon = addDays(today, 3);
  return {
    total: items.length,
    finished: items.length - open.length,
    ready: items.length > 0 && open.length === 0,
    overdue: open.filter((i) => i.due_date !== null && i.due_date < today).length,
    dueSoon: open.filter((i) => i.due_date !== null && i.due_date >= today && i.due_date <= soon).length,
  };
}

/** Reminder state for one item: overdue, due within 3 days, or nothing to flag. */
export function itemReminder(item: Pick<OnboardingItem, "status" | "due_date">, today: string): "overdue" | "soon" | null {
  if (finished(item.status) || !item.due_date) return null;
  if (item.due_date < today) return "overdue";
  return item.due_date <= addDays(today, 3) ? "soon" : null;
}

function addDays(iso: string, days: number): string {
  return new Date(new Date(`${iso}T12:00:00Z`).getTime() + days * 86_400_000).toISOString().slice(0, 10);
}

/** Same rule as the database CHECK: no SSN-shaped values and no 7+ digit runs (account/routing numbers). */
export function looksSensitive(text: string): boolean {
  return /\d{3}-\d{2}-\d{4}/.test(text) || /\d{7,}/.test(text);
}

const SENSITIVE = "Don't record SSNs or bank numbers here — keep them in the payroll provider. Write where it's stored instead.";

const note = (max: number) =>
  z
    .string()
    .trim()
    .max(max, `Keep it under ${max} characters.`)
    .refine((v) => !looksSensitive(v), SENSITIVE)
    .optional()
    .transform((v) => (v ? v : undefined));

export const onboardingItemSchema = z.object({
  itemId: z.uuid(),
  assignmentId: z.uuid(),
  status: z.enum(["not_started", "in_progress", "done", "not_needed"], { error: "Choose a status." }),
  dueDate: z.union([z.iso.date({ error: "Enter a valid date." }), z.literal("")]).transform((v) => (v === "" ? undefined : v)),
  storedIn: note(120),
  reference: note(300),
});
