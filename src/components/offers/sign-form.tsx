"use client";

import { useActionState, useState } from "react";

import { declineOffer, signOffer } from "@/app/sign/[token]/actions";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { initialFormState } from "@/lib/forms";
import { ESIGN_CONSENT } from "@/lib/offers/templates";

const control =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-base focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

export function SignForm({ token, bodySha256, expectedName }: { token: string; bodySha256: string; expectedName: string }) {
  const [state, action] = useActionState(signOffer, initialFormState);
  const [declineState, declineAction] = useActionState(declineOffer, initialFormState);
  const [declining, setDeclining] = useState(false);
  const [name, setName] = useState(state.values?.signerName ?? "");
  const errors = state.fieldErrors ?? {};

  if (state.status === "success" || declineState.status === "success") {
    return (
      <p role="status" className="rounded-xl border border-brand/30 bg-brand-50/60 p-5 font-medium text-ink">
        {state.status === "success" ? state.message : declineState.message}
      </p>
    );
  }

  return (
    <section aria-labelledby="sign-heading" className="grid gap-5 rounded-2xl border border-brand/30 bg-background p-6 sm:p-8 print:hidden">
      <div>
        <h2 id="sign-heading" className="text-xl font-semibold text-ink">
          Accept and sign
        </h2>
        <p className="mt-1 text-sm text-muted-foreground">Read the whole document above first. If anything is wrong, decline below or contact your recruiter before signing.</p>
      </div>
      <form action={action} className="grid gap-4">
        <input type="hidden" name="token" value={token} />
        <input type="hidden" name="bodySha256" value={bodySha256} />
        <div className="grid gap-1">
          <label htmlFor="signer-name" className="text-sm font-medium">
            Type your full legal name
          </label>
          <input
            id="signer-name"
            name="signerName"
            value={name}
            onChange={(e) => setName(e.target.value)}
            autoComplete="name"
            maxLength={120}
            required
            placeholder={expectedName}
            aria-invalid={errors.signerName ? true : undefined}
            aria-describedby={errors.signerName ? "signer-name-error" : undefined}
            className={control}
          />
          {errors.signerName && (
            <p id="signer-name-error" className="text-sm text-destructive">
              {errors.signerName}
            </p>
          )}
          {name.trim().length > 1 && (
            <p aria-hidden="true" className="mt-2 font-serif text-3xl text-ink italic">
              {name}
            </p>
          )}
        </div>
        <label className="flex items-start gap-3 text-sm">
          <input type="checkbox" name="consent" value="yes" required className="mt-0.5 size-4 shrink-0" aria-invalid={errors.consent ? true : undefined} />
          <span>{ESIGN_CONSENT}</span>
        </label>
        {errors.consent && <p className="text-sm text-destructive">{errors.consent}</p>}
        {state.status === "error" && state.message && (
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        )}
        <div>
          <SubmitButton size="lg" className="h-12 rounded-full bg-gradient-to-r from-brand-400 to-teal px-8 font-semibold text-night" pendingLabel="Signing…">
            Accept and sign
          </SubmitButton>
        </div>
      </form>

      <div className="border-t border-border pt-4">
        {!declining ? (
          <Button type="button" variant="ghost" size="sm" onClick={() => setDeclining(true)}>
            I don&apos;t accept — decline
          </Button>
        ) : (
          <form action={declineAction} className="grid gap-2">
            <input type="hidden" name="token" value={token} />
            <label htmlFor="decline-reason" className="text-sm font-medium">
              Tell us why (optional)
            </label>
            <textarea id="decline-reason" name="reason" rows={3} maxLength={1000} className={control} />
            {declineState.status === "error" && declineState.message && (
              <p role="alert" className="text-sm text-destructive">
                {declineState.message}
              </p>
            )}
            <div className="flex flex-wrap gap-2">
              <SubmitButton variant="outline" pendingLabel="Sending…">
                Decline this document
              </SubmitButton>
              <Button type="button" variant="ghost" onClick={() => setDeclining(false)}>
                Cancel
              </Button>
            </div>
          </form>
        )}
      </div>
    </section>
  );
}
