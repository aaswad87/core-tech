import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "@/components/layout/container";
import { Badge } from "@/components/ui/badge";
import { requireRole } from "@/lib/auth/session";
import { fullName } from "@/lib/candidates/format";
import { labelOf } from "@/lib/contracts/validation";
import { formatStamp } from "@/lib/offers/email";
import { listOfferDocuments } from "@/lib/offers/queries";
import { effectiveStatus, OFFER_KINDS, OFFER_STATUS } from "@/lib/offers/templates";

export const metadata: Metadata = { title: "Offers & agreements" };

const TONE: Record<string, string> = {
  sent: "border-amber-300 bg-amber-50 text-amber-900",
  signed: "border-emerald-300 bg-emerald-50 text-emerald-900",
  declined: "border-red-200 bg-red-50 text-red-800",
  withdrawn: "border-border text-muted-foreground",
  expired: "border-border text-muted-foreground",
};

export default async function OffersPage() {
  await requireRole(["admin"], "/recruiter/offers");
  const { docs, error } = await listOfferDocuments();
  const now = new Date();
  const waiting = docs.filter((d) => effectiveStatus(d.status, d.expires_at, now) === "sent").length;

  return (
    <Container className="grid gap-6 py-10">
      <div>
        <h1 className="text-3xl font-semibold tracking-tight text-ink">Offers &amp; agreements</h1>
        <p className="mt-2 max-w-3xl text-muted-foreground">
          Documents sent for electronic signature. Generate a contractor offer + agreement from an assignment, or a direct-hire offer letter from an application at
          the Offer stage. Candidates sign from an emailed link — no account needed.
        </p>
        {waiting > 0 && <p className="mt-2 text-sm font-medium text-amber-900">{waiting} waiting for a signature.</p>}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          The documents couldn&apos;t be loaded. Please refresh the page.
        </p>
      ) : docs.length === 0 ? (
        <p className="rounded-xl border border-border bg-background p-6 text-sm text-muted-foreground">
          Nothing sent yet. Open a{" "}
          <Link href="/recruiter/contracts" className="text-brand hover:underline">
            contract assignment
          </Link>{" "}
          or a candidate whose application is at the Offer stage to send the first one.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-background">
          <table className="w-full text-sm">
            <thead className="border-b border-border text-left text-muted-foreground">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Document</th>
                <th scope="col" className="px-4 py-3 font-medium">Candidate</th>
                <th scope="col" className="px-4 py-3 font-medium">Type</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
                <th scope="col" className="px-4 py-3 font-medium">Sent</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border">
              {docs.map((d) => {
                const status = effectiveStatus(d.status, d.expires_at, now);
                return (
                  <tr key={d.id}>
                    <td className="px-4 py-3">
                      <Link href={`/recruiter/offers/${d.id}`} className="font-medium text-brand hover:underline">
                        {d.title}
                      </Link>
                    </td>
                    <td className="px-4 py-3">{d.candidates ? fullName(d.candidates) : "—"}</td>
                    <td className="px-4 py-3 text-muted-foreground">{labelOf(OFFER_KINDS, d.kind)}</td>
                    <td className="px-4 py-3">
                      <Badge variant="outline" className={TONE[status]}>
                        {labelOf(OFFER_STATUS, status)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 whitespace-nowrap text-muted-foreground">{formatStamp(d.issued_at)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </Container>
  );
}
