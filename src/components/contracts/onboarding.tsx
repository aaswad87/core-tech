"use client";

import { useActionState } from "react";

import { updateOnboardingItem } from "@/app/recruiter/contracts/actions";
import { SubmitButton } from "@/components/forms/submit-button";
import { itemReminder, ONBOARDING_ITEMS, ONBOARDING_STATUS, type OnboardingItem } from "@/lib/contracts/onboarding";
import { initialFormState } from "@/lib/forms";
import { cn } from "@/lib/utils";

const control =
  "h-9 rounded-lg border border-input bg-background px-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

function ItemRow({ item, assignmentId, today, locked }: { item: OnboardingItem; assignmentId: string; today: string; locked: boolean }) {
  const [state, action] = useActionState(updateOnboardingItem, initialFormState);
  const def = ONBOARDING_ITEMS.find((d) => d.value === item.item_key);
  const reminder = itemReminder(item, today);
  const done = item.status === "done" || item.status === "not_needed";
  const v = (k: "status" | "dueDate" | "storedIn" | "reference", fallback: string) => state.values?.[k] ?? fallback;
  const fid = (k: string) => `onb-${item.id}-${k}`;

  return (
    <li className={cn("grid gap-3 py-4", done && "opacity-80")}>
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="grid gap-0.5">
          <p className="flex items-center gap-2 font-medium text-ink">
            <span
              aria-hidden="true"
              className={cn(
                "grid size-5 place-items-center rounded-full text-[11px] font-bold",
                done ? "bg-brand-500 text-white" : "border border-border text-muted-foreground",
              )}
            >
              {done ? "✓" : ""}
            </span>
            {def?.label ?? item.item_key}
          </p>
          <p className="text-xs text-muted-foreground">{def?.hint}</p>
        </div>
        {reminder === "overdue" && <span className="rounded-full bg-red-100 px-2.5 py-0.5 text-xs font-semibold text-red-800">Overdue · due {item.due_date}</span>}
        {reminder === "soon" && <span className="rounded-full bg-amber-100 px-2.5 py-0.5 text-xs font-semibold text-amber-900">Due {item.due_date}</span>}
        {item.status === "done" && item.completed_at && (
          <span className="text-xs text-muted-foreground">Done {item.completed_at.slice(0, 10)}</span>
        )}
      </div>

      {!locked && (
        <form action={action} className="grid gap-2 sm:grid-cols-[minmax(0,9rem)_minmax(0,9rem)_minmax(0,1fr)_minmax(0,1.4fr)_auto] sm:items-end">
          <input type="hidden" name="itemId" value={item.id} />
          <input type="hidden" name="assignmentId" value={assignmentId} />
          <div className="grid gap-1">
            <label htmlFor={fid("status")} className="text-xs font-medium text-muted-foreground">Status</label>
            <select id={fid("status")} name="status" defaultValue={v("status", item.status)} className={control}>
              {ONBOARDING_STATUS.map((s) => (
                <option key={s.value} value={s.value}>
                  {s.label}
                </option>
              ))}
            </select>
          </div>
          <div className="grid gap-1">
            <label htmlFor={fid("due")} className="text-xs font-medium text-muted-foreground">Due</label>
            <input id={fid("due")} name="dueDate" type="date" defaultValue={v("dueDate", item.due_date ?? "")} className={control} />
          </div>
          <div className="grid gap-1">
            <label htmlFor={fid("stored")} className="text-xs font-medium text-muted-foreground">Stored in</label>
            <input id={fid("stored")} name="storedIn" maxLength={120} placeholder="e.g. Gusto, DocuSign" defaultValue={v("storedIn", item.stored_in ?? "")} className={control} />
          </div>
          <div className="grid gap-1">
            <label htmlFor={fid("ref")} className="text-xs font-medium text-muted-foreground">Note</label>
            <input id={fid("ref")} name="reference" maxLength={300} placeholder="e.g. Completed in Gusto on Dec 5" defaultValue={v("reference", item.reference ?? "")} className={control} />
          </div>
          <SubmitButton size="sm" variant="outline" pendingLabel="Saving…">
            Save
          </SubmitButton>
        </form>
      )}
      {locked && (item.stored_in || item.reference) && (
        <p className="text-sm text-muted-foreground">{[item.stored_in, item.reference].filter(Boolean).join(" · ")}</p>
      )}
      {state.status !== "idle" && state.message && (
        <p role={state.status === "error" ? "alert" : "status"} className={state.status === "error" ? "text-sm text-destructive" : "text-sm text-success"}>
          {state.message}
        </p>
      )}
    </li>
  );
}

export function OnboardingChecklist({ items, assignmentId, today, locked }: { items: OnboardingItem[]; assignmentId: string; today: string; locked: boolean }) {
  if (items.length === 0) return <p className="text-sm text-muted-foreground">No checklist for this assignment.</p>;
  return (
    <ul className="divide-y divide-border">
      {items.map((item) => (
        <ItemRow key={item.id} item={item} assignmentId={assignmentId} today={today} locked={locked} />
      ))}
    </ul>
  );
}
