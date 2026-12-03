import type { Metadata } from "next";

import { Container } from "@/components/layout/container";
import { DocumentView } from "@/components/offers/document-view";
import { PrintButton } from "@/components/offers/offer-controls";
import { SignForm } from "@/components/offers/sign-form";
import { siteConfig } from "@/config/site";
import { isLeadCaptureConfigured } from "@/lib/env.server";
import { formatStamp } from "@/lib/offers/email";
import { hashSigningToken, isSigningToken } from "@/lib/offers/token";
import { createAdminClient } from "@/lib/supabase/admin";

// The link is a credential: never index it, and never send it to other sites as a referrer.
export const metadata: Metadata = {
  title: "Review and sign",
  robots: { index: false, follow: false },
  referrer: "no-referrer",
};

type View = {
  id: string;
  kind: string;
  title: string;
  body: string;
  body_sha256: string;
  status: "sent" | "signed" | "declined" | "withdrawn" | "expired";
  issuer_name: string;
  issuer_title: string;
  issued_at: string;
  expires_at: string;
  signer_name: string | null;
  signed_at: string | null;
  declined_at: string | null;
  candidate_name: string;
  company_name: string;
};

function Message({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <Container className="max-w-2xl py-16">
      <h1 className="text-3xl font-semibold tracking-tight text-ink">{title}</h1>
      <div className="mt-3 grid gap-2 text-muted-foreground">{children}</div>
    </Container>
  );
}

const contact = (
  <p>
    Questions? Email{" "}
    <a href={`mailto:${siteConfig.email.info}`} className="text-brand hover:underline">
      {siteConfig.email.info}
    </a>
    .
  </p>
);

export default async function SignPage({ params }: PageProps<"/sign/[token]">) {
  const { token } = await params;
  if (!isSigningToken(token)) {
    return <Message title="This link isn't valid">{<p>Check that you copied the whole link from the email.</p>}{contact}</Message>;
  }
  if (!isLeadCaptureConfigured()) {
    return <Message title="Signing isn't available right now">{contact}</Message>;
  }

  const { data, error } = await createAdminClient().rpc("offer_for_signing", { p_token_hash: hashSigningToken(token) });
  const doc = (data as View[] | null)?.[0];
  if (error) {
    console.error("Signing page failed", error.code, error.message);
    return <Message title="Something went wrong">{<p>Please refresh the page in a minute.</p>}{contact}</Message>;
  }
  if (!doc) return <Message title="This link isn't valid">{<p>It may have been replaced by a newer one. Check your latest email from CoreTech.</p>}{contact}</Message>;
  if (doc.status === "withdrawn") {
    return <Message title="This document was withdrawn">{<p>CoreTech withdrew it — you may receive a corrected version. There is nothing to sign here.</p>}{contact}</Message>;
  }
  if (doc.status === "expired") {
    return <Message title="This signing link has expired">{<p>It expired on {formatStamp(doc.expires_at)}. Ask your recruiter to send a new one.</p>}{contact}</Message>;
  }
  if (doc.status === "declined") {
    return <Message title="You declined this document">{<p>You declined it on {formatStamp(doc.declined_at!)}. Your recruiter has been told.</p>}{contact}</Message>;
  }

  const firstName = doc.candidate_name.split(" ")[0];
  return (
    <Container className="grid max-w-4xl gap-6 py-10 print:max-w-none print:py-0">
      <div className="print:hidden">
        {doc.status === "signed" ? (
          <>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">Signed — thank you{firstName ? `, ${firstName}` : ""}!</h1>
            <p className="mt-2 text-muted-foreground">
              You signed this on {formatStamp(doc.signed_at!)}. A copy was emailed to you. Keep it for your records, or print / save it as a PDF.
            </p>
            <div className="mt-4">
              <PrintButton />
            </div>
          </>
        ) : (
          <>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">Hi {firstName || "there"}, please review and sign</h1>
            <p className="mt-2 text-muted-foreground">
              {doc.issuer_name} ({doc.issuer_title}) at CoreTech Recruiting sent you this document about your role with {doc.company_name}. This link expires on{" "}
              {formatStamp(doc.expires_at)}.
            </p>
          </>
        )}
      </div>

      <DocumentView
        doc={{
          title: doc.title,
          body: doc.body,
          bodySha256: doc.body_sha256,
          issuerName: doc.issuer_name,
          issuerTitle: doc.issuer_title,
          issuedAt: doc.issued_at,
          candidateName: doc.candidate_name,
          signerName: doc.signer_name,
          signedAt: doc.signed_at,
        }}
      />

      {doc.status === "sent" && <SignForm token={token} bodySha256={doc.body_sha256} expectedName={doc.candidate_name} />}
      <div className="text-sm text-muted-foreground print:hidden">{contact}</div>
    </Container>
  );
}
