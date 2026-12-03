"use client";

import Link from "next/link";
import { useActionState, useMemo, useState } from "react";

import { issueOfferDocument } from "@/app/recruiter/offers/actions";
import { SubmitButton } from "@/components/forms/submit-button";
import { Button } from "@/components/ui/button";
import { initialFormState } from "@/lib/forms";
import { buildContractorAgreement, buildDirectHireOffer, contractorTermsSchema, directHireTermsSchema, TEMPLATE_NOTICE } from "@/lib/offers/templates";

const control =
  "w-full rounded-lg border border-input bg-background px-3 py-2 text-sm focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none";

type Field = {
  name: string;
  label: string;
  type?: "text" | "date" | "number" | "select" | "textarea";
  options?: { value: string; label: string }[];
  hint?: string;
  required?: boolean;
};

const CONTRACTOR: Field[] = [
  { name: "workerName", label: "Worker's full name", required: true },
  { name: "title", label: "Role title", required: true },
  { name: "clientName", label: "Client", required: true },
  { name: "location", label: "Work location" },
  {
    name: "employmentModel",
    label: "Employment model",
    type: "select",
    options: [
      {
        value: "w2_payroll_provider",
        label: "W-2 through a payroll provider / EOR",
      },
      { value: "1099", label: "1099 independent contractor" },
      { value: "c2c", label: "Corp-to-corp" },
    ],
  },
  { name: "startDate", label: "Start date", type: "date", required: true },
  { name: "endDate", label: "End date (optional)", type: "date" },
  {
    name: "payRate",
    label: "Pay rate ($/hour)",
    type: "number",
    required: true,
    hint: "What the worker is paid. The bill rate is never shown.",
  },
  { name: "otMultiplier", label: "Overtime multiplier", type: "number" },
  {
    name: "payFrequency",
    label: "Pay frequency",
    type: "select",
    options: [
      { value: "weekly", label: "Weekly" },
      { value: "biweekly", label: "Every two weeks" },
      { value: "semimonthly", label: "Twice a month" },
      { value: "monthly", label: "Monthly" },
    ],
  },
  { name: "reportsTo", label: "Reports to (optional)" },
  {
    name: "extraTerms",
    label: "Additional terms (optional)",
    type: "textarea",
  },
];

const DIRECT_HIRE: Field[] = [
  { name: "candidateName", label: "Candidate's full name", required: true },
  { name: "jobTitle", label: "Job title", required: true },
  { name: "companyName", label: "Employer", required: true },
  { name: "location", label: "Location" },
  {
    name: "workArrangement",
    label: "Work arrangement",
    type: "select",
    options: [
      { value: "", label: "Not stated" },
      { value: "onsite", label: "On-site" },
      { value: "hybrid", label: "Hybrid" },
      { value: "remote", label: "Remote" },
    ],
  },
  {
    name: "baseSalary",
    label: "Base salary ($/year)",
    type: "number",
    required: true,
    hint: "From the employer's offer. Your placement fee is never shown.",
  },
  { name: "startDate", label: "Start date", type: "date", required: true },
  { name: "bonus", label: "Bonus / sign-on (optional)", type: "textarea" },
  { name: "benefits", label: "Benefits (optional)", type: "textarea" },
  { name: "reportsTo", label: "Reports to (optional)" },
  {
    name: "contingencies",
    label: "Conditions (optional — replaces the standard wording)",
    type: "textarea",
  },
  {
    name: "extraTerms",
    label: "Additional terms (optional)",
    type: "textarea",
  },
];

function generate(kind: string, terms: Record<string, string>): { title: string; body: string } | null {
  if (kind === "contractor_agreement") {
    const parsed = contractorTermsSchema.safeParse(terms);
    return parsed.success ? buildContractorAgreement(parsed.data) : null;
  }
  const parsed = directHireTermsSchema.safeParse(terms);
  return parsed.success ? buildDirectHireOffer(parsed.data) : null;
}

export function OfferComposer({
  kind,
  sourceId,
  initialTerms,
  issuerName,
  candidateEmail,
  emailConfigured,
  liveDoc = null,
}: {
  kind: "contractor_agreement" | "direct_hire_offer";
  sourceId: string;
  initialTerms: Record<string, string>;
  issuerName: string;
  candidateEmail: string | null;
  emailConfigured: boolean;
  /** A document already out for signature (or signed) for this record. */
  liveDoc?: { id: string; status: string } | null;
}) {
  const [state, action] = useActionState(issueOfferDocument, initialFormState);
  const [terms, setTerms] = useState(initialTerms);
  const generated = useMemo(() => generate(kind, terms), [kind, terms]);
  const [edited, setEdited] = useState<{ title: string; body: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const fields = kind === "contractor_agreement" ? CONTRACTOR : DIRECT_HIRE;
  const errors = state.fieldErrors ?? {};
  const v = (k: string, fallback: string) => state.values?.[k] ?? fallback;

  const title = edited?.title ?? generated?.title ?? "";
  const body = edited?.body ?? generated?.body ?? "";

  if (state.status === "success" && state.values?.signUrl) {
    const url = state.values.signUrl;
    return (
      <div className="grid gap-4 rounded-xl border border-brand/30 bg-brand-50/60 p-5">
        <p role="status" className="font-medium text-ink">
          {state.message}
        </p>
        <div className="grid gap-1">
          <label htmlFor="sign-url" className="text-sm font-medium">
            Signing link — shown only once, personal to the candidate
          </label>
          <div className="flex flex-wrap gap-2">
            <input id="sign-url" readOnly value={url} className={`${control} min-w-0 flex-1 font-mono text-xs`} onFocus={(e) => e.currentTarget.select()} />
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
        <div>
          <Button asChild className="rounded-full">
            <Link href={`/recruiter/offers/${state.values.docId}`}>Open the document record</Link>
          </Button>
        </div>
      </div>
    );
  }

  // Checked after the success panel: sending refreshes the page, which then reports this new
  // document as live — the panel with the one-time link must stay on screen.
  if (liveDoc) {
    return (
      <p role="alert" className="rounded-lg border border-border bg-background p-4 text-sm">
        A document is already {liveDoc.status === "signed" ? "signed" : "out for signature"} for this record.{" "}
        <Link href={`/recruiter/offers/${liveDoc.id}`} className="text-brand hover:underline">
          Open it
        </Link>
        {liveDoc.status === "sent" ? " — withdraw it there to send a corrected one." : "."}
      </p>
    );
  }

  return (
    <form action={action} className="grid gap-6">
      <input type="hidden" name="kind" value={kind} />
      <input type="hidden" name="sourceId" value={sourceId} />
      <p className="rounded-lg border border-amber-300 bg-amber-50 p-3 text-sm text-amber-950">{TEMPLATE_NOTICE}</p>

      <fieldset className="grid gap-4 rounded-xl border border-border bg-background p-5">
        <legend className="px-1 text-lg font-semibold text-ink">1. Terms</legend>
        <p className="text-sm text-muted-foreground">Filled in from the record. Change anything here and the document below updates.</p>
        <div className="grid gap-4 sm:grid-cols-2">
          {fields.map((f) => {
            const id = `terms-${f.name}`;
            const common = {
              id,
              name: f.name,
              value: terms[f.name] ?? "",
              "aria-invalid": errors[f.name] ? true : undefined,
              "aria-describedby": errors[f.name] ? `${id}-error` : f.hint ? `${id}-hint` : undefined,
              onChange: (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) =>
                setTerms((t) => ({ ...t, [f.name]: e.target.value })),
            };
            return (
              <div key={f.name} className={f.type === "textarea" ? "grid gap-1 sm:col-span-2" : "grid gap-1"}>
                <label htmlFor={id} className="text-sm font-medium">
                  {f.label}
                  {f.required && <span className="text-destructive"> *</span>}
                </label>
                {f.type === "select" ? (
                  <select {...common} className={control}>
                    {f.options?.map((o) => (
                      <option key={o.value} value={o.value}>
                        {o.label}
                      </option>
                    ))}
                  </select>
                ) : f.type === "textarea" ? (
                  <textarea {...common} rows={2} maxLength={4000} className={control} />
                ) : (
                  <input {...common} type={f.type ?? "text"} step={f.type === "number" ? "0.01" : undefined} className={control} />
                )}
                {f.hint && !errors[f.name] && (
                  <p id={`${id}-hint`} className="text-xs text-muted-foreground">
                    {f.hint}
                  </p>
                )}
                {errors[f.name] && (
                  <p id={`${id}-error`} className="text-xs text-destructive">
                    {errors[f.name]}
                  </p>
                )}
              </div>
            );
          })}
        </div>
      </fieldset>

      <fieldset className="grid gap-4 rounded-xl border border-border bg-background p-5">
        <legend className="px-1 text-lg font-semibold text-ink">2. Document</legend>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-muted-foreground">
            {edited
              ? "You've edited the text, so changes to the terms no longer update it."
              : "Generated from the terms. You can edit the wording before sending."}
          </p>
          {edited && (
            <Button type="button" size="sm" variant="outline" onClick={() => setEdited(null)}>
              Regenerate from terms
            </Button>
          )}
        </div>
        {!generated && !edited && <p className="text-sm text-amber-900">Fill in the required terms (*) to generate the document.</p>}
        <div className="grid gap-1">
          <label htmlFor="doc-title" className="text-sm font-medium">
            Title
          </label>
          <input
            id="doc-title"
            name="docTitle"
            value={title}
            maxLength={200}
            onChange={(e) => setEdited({ title: e.target.value, body })}
            aria-invalid={errors.docTitle ? true : undefined}
            className={control}
          />
          {errors.docTitle && <p className="text-xs text-destructive">{errors.docTitle}</p>}
        </div>
        <div className="grid gap-1">
          <label htmlFor="doc-body" className="text-sm font-medium">
            Text the candidate will sign
          </label>
          <textarea
            id="doc-body"
            name="body"
            value={body}
            rows={22}
            maxLength={60000}
            onChange={(e) => setEdited({ title, body: e.target.value })}
            aria-invalid={errors.body ? true : undefined}
            className={`${control} font-mono text-[13px] leading-relaxed`}
          />
          {errors.body && <p className="text-xs text-destructive">{errors.body}</p>}
        </div>
      </fieldset>

      <fieldset className="grid gap-4 rounded-xl border border-border bg-background p-5">
        <legend className="px-1 text-lg font-semibold text-ink">3. Sign for CoreTech and send</legend>
        <p className="text-sm text-muted-foreground">
          Your name and title appear on the document as CoreTech&apos;s authorized signer. Sending freezes the text: to change it later, withdraw it and send a
          new one.
        </p>
        <div className="grid gap-4 sm:grid-cols-3">
          <div className="grid gap-1">
            <label htmlFor="issuer-name" className="text-sm font-medium">
              Your name <span className="text-destructive">*</span>
            </label>
            <input id="issuer-name" name="issuerName" defaultValue={v("issuerName", issuerName)} maxLength={120} required className={control} />
            {errors.issuerName && <p className="text-xs text-destructive">{errors.issuerName}</p>}
          </div>
          <div className="grid gap-1">
            <label htmlFor="issuer-title" className="text-sm font-medium">
              Your title <span className="text-destructive">*</span>
            </label>
            <input
              id="issuer-title"
              name="issuerTitle"
              defaultValue={v("issuerTitle", "")}
              placeholder="e.g. Managing Director"
              maxLength={120}
              required
              className={control}
            />
            {errors.issuerTitle && <p className="text-xs text-destructive">{errors.issuerTitle}</p>}
          </div>
          <div className="grid gap-1">
            <label htmlFor="expires" className="text-sm font-medium">
              Link expires after (days)
            </label>
            <input id="expires" name="expiresInDays" type="number" min={1} max={60} defaultValue={v("expiresInDays", "14")} className={control} />
            {errors.expiresInDays && <p className="text-xs text-destructive">{errors.expiresInDays}</p>}
          </div>
        </div>
        {candidateEmail ? (
          <label className="flex items-start gap-2 text-sm">
            <input type="checkbox" name="sendEmail" value="yes" defaultChecked={emailConfigured} disabled={!emailConfigured} className="mt-0.5 size-4" />
            <span>
              Email the signing link to <strong>{candidateEmail}</strong>
              {!emailConfigured && " — email isn't set up yet, so you'll copy the link and send it yourself"}
            </span>
          </label>
        ) : (
          <p role="alert" className="text-sm text-destructive">
            The candidate has no email address on file. Add one to their profile first — the signed copy is sent there.
          </p>
        )}
        {state.status === "error" && state.message && (
          <p role="alert" className="text-sm text-destructive">
            {state.message}
          </p>
        )}
        <div>
          <SubmitButton className="rounded-full" pendingLabel="Sending…" disabled={!candidateEmail}>
            Send for signature
          </SubmitButton>
        </div>
      </fieldset>
    </form>
  );
}
