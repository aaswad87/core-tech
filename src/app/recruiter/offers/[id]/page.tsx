import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";

import { Container } from "@/components/layout/container";
import { DocumentView } from "@/components/offers/document-view";
import { PrintButton, WithdrawOfferForm } from "@/components/offers/offer-controls";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { requireRole } from "@/lib/auth/session";
import { fullName } from "@/lib/candidates/format";
import { idSchema } from "@/lib/candidates/validation";
import { labelOf } from "@/lib/contracts/validation";
import { formatStamp } from "@/lib/offers/email";
import { getOfferDocument } from "@/lib/offers/queries";
import { effectiveStatus, OFFER_KINDS, OFFER_STATUS } from "@/lib/offers/templates";
import { createClient } from "@/lib/supabase/server";

export const metadata: Metadata = { title: "Offer document" };

export default async function OfferDocumentPage({ params }: PageProps<"/recruiter/offers/[id]">) {
  const { id } = await params;
  await requireRole(["admin"], `/recruiter/offers/${id}`);
  if (!idSchema.safeParse(id).success) notFound();
  const doc = await getOfferDocument(id);
  if (!doc) notFound();

  const supabase = await createClient();
  const { data: deliveries } = await supabase
    .from("notification_deliveries")
    .select("id, recipient, subject, status, error, created_at")
    .eq("related_type", "offer_document")
    .eq("related_id", id)
    .order("created_at");

  const status = effectiveStatus(doc.status, doc.expires_at);
  const candidateName = doc.candidates ? fullName(doc.candidates) : "Candidate";
  const source = doc.assignment_id
    ? { href: `/recruiter/contracts/${doc.assignment_id}`, label: "Open the assignment" }
    : { href: `/recruiter/candidates/${doc.candidate_id}`, label: "Open the candidate" };

  const timeline: [string, string][] = [
    ["Sent", `${formatStamp(doc.issued_at)} to ${doc.recipient_email}`],
    ...(doc.first_viewed_at ? ([["First opened", formatStamp(doc.first_viewed_at)]] as [string, string][]) : []),
    ...(doc.signed_at ? ([["Signed", formatStamp(doc.signed_at)]] as [string, string][]) : []),
    ...(doc.declined_at ? ([["Declined", `${formatStamp(doc.declined_at)}${doc.decline_reason ? ` — “${doc.decline_reason}”` : ""}`]] as [string, string][]) : []),
    ...(doc.withdrawn_at ? ([["Withdrawn", `${formatStamp(doc.withdrawn_at)}${doc.withdraw_reason ? ` — ${doc.withdraw_reason}` : ""}`]] as [string, string][]) : []),
    ...(doc.status === "sent" ? ([[status === "expired" ? "Link expired" : "Link expires", formatStamp(doc.expires_at)]] as [string, string][]) : []),
  ];

  return (
    <Container className="grid max-w-4xl gap-6 py-10 print:max-w-none print:py-0">
      <div className="print:hidden">
        <Link href="/recruiter/offers" className="text-sm text-muted-foreground hover:text-foreground">
          ← Offers &amp; agreements
        </Link>
        <h1 className="mt-2 flex flex-wrap items-center gap-3 text-3xl font-semibold tracking-tight text-ink">
          {candidateName}
          <Badge variant="outline">{labelOf(OFFER_STATUS, status)}</Badge>
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {labelOf(OFFER_KINDS, doc.kind)} · {doc.companies?.name}
        </p>
      </div>

      <section aria-labelledby="status-heading" className="grid gap-4 rounded-xl border border-border bg-background p-5 print:hidden">
        <h2 id="status-heading" className="text-lg font-semibold text-ink">
          Status
        </h2>
        <dl className="grid gap-2 text-sm sm:grid-cols-[10rem_1fr]">
          {timeline.map(([label, value]) => (
            <div key={label} className="contents">
              <dt className="text-muted-foreground">{label}</dt>
              <dd>{value}</dd>
            </div>
          ))}
        </dl>
        {doc.status === "signed" && doc.kind === "contractor_agreement" && (
          <p className="text-sm text-success">The onboarding checklist&apos;s &ldquo;Offer sent&rdquo; and &ldquo;Contract signed&rdquo; steps were ticked automatically.</p>
        )}
        <div className="flex flex-wrap gap-2">
          {doc.status === "signed" && doc.kind === "direct_hire_offer" && doc.application_id && (
            <Button asChild className="rounded-full">
              <Link href={`/recruiter/finance/placements/new?application=${doc.application_id}`}>Record the placement</Link>
            </Button>
          )}
          {(doc.status === "declined" || doc.status === "withdrawn" || status === "expired") && (
            <Button asChild className="rounded-full">
              <Link href={`/recruiter/offers/new?${doc.assignment_id ? `assignment=${doc.assignment_id}` : `application=${doc.application_id}`}`}>Send a new document</Link>
            </Button>
          )}
          <Button asChild variant="outline" className="rounded-full">
            <Link href={source.href}>{source.label}</Link>
          </Button>
          <PrintButton />
        </div>
        {status === "sent" && <WithdrawOfferForm docId={doc.id} assignmentId={doc.assignment_id} />}
        {(deliveries ?? []).length > 0 && (
          <div className="grid gap-1 text-xs text-muted-foreground">
            <p className="font-medium text-ink">Emails</p>
            {(deliveries ?? []).map((d) => (
              <p key={d.id as number}>
                {formatStamp(d.created_at as string)} · {d.recipient as string} · {d.status === "sent" ? "accepted by the email provider" : (d.status as string)}
                {d.error ? ` (${d.error as string})` : ""}
              </p>
            ))}
          </div>
        )}
      </section>

      <DocumentView
        showEvidence
        doc={{
          title: doc.title,
          body: doc.body,
          bodySha256: doc.body_sha256,
          issuerName: doc.issuer_name,
          issuerTitle: doc.issuer_title,
          issuedAt: doc.issued_at,
          candidateName,
          signerName: doc.signer_name,
          signedAt: doc.signed_at,
          signerIp: doc.signer_ip,
          signerUserAgent: doc.signer_user_agent,
        }}
      />
    </Container>
  );
}
