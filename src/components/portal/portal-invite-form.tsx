"use client";

import { useActionState, useState } from "react";

import { inviteToPortal } from "@/app/recruiter/candidates/[id]/portal-actions";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { initialFormState } from "@/lib/forms";

export type PortalStatus =
  | { kind: "linked" }
  | { kind: "no-email" }
  | { kind: "invited"; email: string; expiresAt: string; createdAt: string }
  | { kind: "expired"; email: string; expiresAt: string }
  | { kind: "none" };

const dateTime = (iso: string) => new Intl.DateTimeFormat("en-US", { dateStyle: "medium", timeStyle: "short", timeZone: "America/Chicago" }).format(new Date(iso));

/**
 * Invite to portal. The success panel (with the one-time link) is checked first: the action refreshes
 * the page, which then reports the new invitation — the link must stay on screen.
 */
export function PortalInviteForm({ candidateId, email, status, emailConfigured }: { candidateId: string; email: string | null; status: PortalStatus; emailConfigured: boolean }) {
  const [state, action] = useActionState(inviteToPortal, initialFormState);
  const [copied, setCopied] = useState(false);

  if (state.status === "success" && state.values?.inviteUrl) {
    const url = state.values.inviteUrl;
    return (
      <div className="grid gap-3 rounded-lg border border-brand/30 bg-brand-50/60 p-4">
        <p role="status" className="text-sm font-medium text-ink">
          {state.message}
        </p>
        <label htmlFor="invite-url" className="text-sm font-medium">
          Invitation link — shown only once, personal to the candidate
        </label>
        <div className="flex flex-wrap gap-2">
          <input
            id="invite-url"
            readOnly
            value={url}
            onFocus={(e) => e.currentTarget.select()}
            className="min-w-0 flex-1 rounded-lg border border-input bg-background px-3 py-2 font-mono text-xs"
          />
          <Button
            type="button"
            variant="outline"
            onClick={async () => {
              await navigator.clipboard.writeText(url);
              setCopied(true);
            }}
          >
            {copied ? "Copied" : "Copy link"}
          </Button>
        </div>
      </div>
    );
  }

  if (status.kind === "linked") {
    return <p className="text-sm">This candidate has a portal account linked to this record. They can update their profile and, on a contract assignment, submit timesheets.</p>;
  }
  if (status.kind === "no-email") {
    return <p className="text-sm text-muted-foreground">Add an email address to this candidate to invite them to the portal.</p>;
  }

  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="candidateId" value={candidateId} />
      {status.kind === "invited" && (
        <p className="text-sm">
          Invited {dateTime(status.createdAt)} — the link works until {dateTime(status.expiresAt)}. Sending a new invitation replaces it.
        </p>
      )}
      {status.kind === "expired" && <p className="text-sm text-muted-foreground">The last invitation expired on {dateTime(status.expiresAt)}.</p>}
      {status.kind === "none" && (
        <p className="text-sm text-muted-foreground">
          No portal account yet. Invite them so they can sign up and be linked to this record (no duplicate profile).
        </p>
      )}
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" name="sendEmail" value="yes" defaultChecked={emailConfigured} disabled={!emailConfigured} className="size-4" />
        Email the invitation to <strong>{email}</strong>
        {!emailConfigured && " — email isn't set up yet, so you'll copy the link and send it yourself"}
      </label>
      <FormMessage state={state} />
      <div>
        <SubmitButton pendingLabel="Creating invitation…">{status.kind === "invited" ? "Send a new invitation" : "Invite to portal"}</SubmitButton>
      </div>
    </form>
  );
}
