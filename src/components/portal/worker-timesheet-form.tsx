"use client";

import { useActionState, useState } from "react";

import { submitMyTimesheet } from "@/app/candidate/timesheets/actions";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialFormState } from "@/lib/forms";
import { estimateGrossPay, money } from "@/lib/portal/timesheets";

const control =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

export type OpenWeek = {
  weekStart: string;
  label: string;
  /** A draft or a week the client sent back — its hours are filled in to correct. */
  existing: { regular: number; overtime: number; notes: string | null; status: string; rejectionReason: string | null } | null;
};

function FieldError({ id, message }: { id: string; message?: string }) {
  return message ? (
    <p id={id} className="text-sm text-destructive">
      {message}
    </p>
  ) : null;
}

export function WorkerTimesheetForm({ assignmentId, payRate, otMultiplier, weeks }: { assignmentId: string; payRate: number; otMultiplier: number; weeks: OpenWeek[] }) {
  const [state, action] = useActionState(submitMyTimesheet, initialFormState);
  const failed = state.status === "error" ? state.values : undefined;
  const [selected, setSelected] = useState(failed?.weekStart ?? weeks[0]?.weekStart ?? "");
  const week = weeks.find((w) => w.weekStart === selected) ?? weeks[0];
  // Typed values, remembered per week so a refreshed list (after submitting) never mixes weeks.
  const [typed, setHours] = useState({ week: "", regular: "", overtime: "" });
  const errors = state.fieldErrors ?? {};

  if (!week) {
    return (
      <div className="grid gap-3">
        <FormMessage state={state} />
        <p className="text-sm text-muted-foreground">Every week so far is submitted. Come back once the next week starts.</p>
      </div>
    );
  }

  const hours = typed.week === week.weekStart ? typed : { regular: "", overtime: "" };
  const regular = Number(hours.regular || (week.existing?.regular ?? 0));
  const overtime = Number(hours.overtime || (week.existing?.overtime ?? 0));
  const estimate = Number.isFinite(regular) && Number.isFinite(overtime) ? estimateGrossPay(regular, overtime, payRate, otMultiplier) : null;

  return (
    <form action={action} className="grid gap-4">
      <input type="hidden" name="assignmentId" value={assignmentId} />
      <FormMessage state={state} />
      <div className="grid gap-1">
        <label htmlFor="weekStart" className="text-sm font-medium">
          Week (Monday – Sunday)
        </label>
        <select
          id="weekStart"
          name="weekStart"
          className={control}
          value={week.weekStart}
          onChange={(e) => {
            setSelected(e.target.value);
            setHours({ week: e.target.value, regular: "", overtime: "" });
          }}
          aria-describedby={errors.weekStart ? "weekStart-error" : undefined}
        >
          {weeks.map((w) => (
            <option key={w.weekStart} value={w.weekStart}>
              {w.label}
              {w.existing?.status === "rejected" ? " — sent back" : w.existing?.status === "draft" ? " — draft" : ""}
            </option>
          ))}
        </select>
        <FieldError id="weekStart-error" message={errors.weekStart} />
      </div>

      {week.existing?.status === "rejected" && (
        <p role="alert" className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-ink">
          This week was sent back{week.existing.rejectionReason ? `: “${week.existing.rejectionReason}”` : "."} Correct the hours and submit again.
        </p>
      )}

      {/* Keyed by week so switching weeks resets the inputs to that week's saved values. */}
      <div key={week.weekStart} className="grid gap-4 sm:grid-cols-2">
        <div className="grid gap-1">
          <label htmlFor="regularHours" className="text-sm font-medium">
            Regular hours
          </label>
          <input
            id="regularHours"
            name="regularHours"
            type="number"
            inputMode="decimal"
            min={0}
            max={80}
            step={0.25}
            required
            defaultValue={failed?.weekStart === week.weekStart ? failed.regularHours : (week.existing?.regular ?? "")}
            onChange={(e) => setHours({ ...hours, week: week.weekStart, regular: e.target.value })}
            className={control}
            aria-describedby={errors.regularHours ? "regularHours-error" : "hours-hint"}
          />
          <FieldError id="regularHours-error" message={errors.regularHours} />
        </div>
        <div className="grid gap-1">
          <label htmlFor="overtimeHours" className="text-sm font-medium">
            Overtime hours
          </label>
          <input
            id="overtimeHours"
            name="overtimeHours"
            type="number"
            inputMode="decimal"
            min={0}
            max={60}
            step={0.25}
            defaultValue={failed?.weekStart === week.weekStart ? failed.overtimeHours : (week.existing?.overtime ?? 0)}
            onChange={(e) => setHours({ ...hours, week: week.weekStart, overtime: e.target.value })}
            className={control}
            aria-describedby={errors.overtimeHours ? "overtimeHours-error" : "hours-hint"}
          />
          <FieldError id="overtimeHours-error" message={errors.overtimeHours} />
        </div>
        <p id="hours-hint" className="text-sm text-muted-foreground sm:col-span-2">
          Quarter hours (for example 37.5). Only count overtime your client approved.
        </p>
        <div className="grid gap-1 sm:col-span-2">
          <label htmlFor="notes" className="text-sm font-medium">
            Note for the approver (optional)
          </label>
          <textarea
            id="notes"
            name="notes"
            rows={3}
            maxLength={1000}
            defaultValue={failed?.weekStart === week.weekStart ? failed.notes : (week.existing?.notes ?? "")}
            className={control}
            placeholder="For example: worked Saturday for the cutover"
          />
          <FieldError id="notes-error" message={errors.notes} />
        </div>
      </div>

      {estimate !== null && estimate > 0 && (
        <p className="text-sm">
          Estimated gross pay for this week: <strong>{money(estimate)}</strong>{" "}
          <span className="text-muted-foreground">(before taxes and deductions; your pay statement is final)</span>
        </p>
      )}

      <label className="flex items-start gap-2 text-sm">
        <input type="checkbox" name="confirm" value="yes" required className="mt-0.5 size-4" aria-describedby={errors.confirm ? "confirm-error" : undefined} />
        <span>I confirm these are the hours I actually worked this week. Once submitted, the week is locked until the client reviews it.</span>
      </label>
      <FieldError id="confirm-error" message={errors.confirm} />

      <div>
        <SubmitButton className="rounded-full" pendingLabel="Submitting…">
          Submit for approval
        </SubmitButton>
      </div>
    </form>
  );
}
