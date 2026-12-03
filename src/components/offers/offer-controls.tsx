"use client";

import { PrinterIcon } from "lucide-react";
import { useActionState } from "react";

import { withdrawOfferDocument } from "@/app/recruiter/offers/actions";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { initialFormState } from "@/lib/forms";

export function PrintButton({ label = "Print or save as PDF" }: { label?: string }) {
  return (
    <Button type="button" variant="outline" className="rounded-full print:hidden" onClick={() => window.print()}>
      <PrinterIcon aria-hidden="true" /> {label}
    </Button>
  );
}

export function WithdrawOfferForm({ docId, assignmentId }: { docId: string; assignmentId: string | null }) {
  const [state, action] = useActionState(withdrawOfferDocument, initialFormState);
  if (state.status === "success") {
    return (
      <p role="status" className="text-sm text-success">
        {state.message}
      </p>
    );
  }
  return (
    <form action={action} className="grid gap-2 print:hidden">
      <input type="hidden" name="docId" value={docId} />
      {assignmentId && <input type="hidden" name="assignmentId" value={assignmentId} />}
      <label htmlFor="withdraw-reason" className="text-sm font-medium">
        Reason (internal, optional)
      </label>
      <input
        id="withdraw-reason"
        name="reason"
        maxLength={1000}
        placeholder="e.g. Wrong start date"
        className="h-9 rounded-lg border border-input bg-background px-3 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
      />
      <div>
        <SubmitButton variant="outline" size="sm" pendingLabel="Withdrawing…">
          Withdraw — stop the signing link
        </SubmitButton>
      </div>
      {state.status === "error" && state.message && (
        <p role="alert" className="text-sm text-destructive">
          {state.message}
        </p>
      )}
    </form>
  );
}
