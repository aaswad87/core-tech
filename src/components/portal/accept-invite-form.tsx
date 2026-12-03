"use client";

import { useActionState } from "react";

import { acceptPortalInvite } from "@/app/invite/[token]/actions";
import { FormMessage } from "@/components/forms/form-message";
import { SubmitButton } from "@/components/forms/submit-button";
import { initialFormState } from "@/lib/forms";

export function AcceptInviteForm({ token }: { token: string }) {
  const [state, action] = useActionState(acceptPortalInvite, initialFormState);
  return (
    <form action={action} className="grid gap-3">
      <input type="hidden" name="token" value={token} />
      <FormMessage state={state} />
      <div>
        <SubmitButton size="lg" className="rounded-full" pendingLabel="Connecting…">
          Connect my account
        </SubmitButton>
      </div>
    </form>
  );
}
