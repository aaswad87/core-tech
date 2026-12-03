import { formatStamp } from "@/lib/offers/email";

export type DocumentViewData = {
  title: string;
  body: string;
  bodySha256: string;
  issuerName: string;
  issuerTitle: string;
  issuedAt: string;
  candidateName: string;
  signerName: string | null;
  signedAt: string | null;
  signerIp?: string | null;
  signerUserAgent?: string | null;
};

/**
 * The document as the candidate sees and signs it, with both signature blocks. The text is plain
 * text rendered as text (never HTML). Prints cleanly (see the print: classes).
 */
export function DocumentView({ doc, showEvidence = false }: { doc: DocumentViewData; showEvidence?: boolean }) {
  return (
    <article className="grid gap-6 rounded-2xl border border-border bg-background p-6 sm:p-10 print:border-0 print:p-0">
      <header className="grid gap-1 border-b border-border pb-4">
        <p className="text-xs font-bold tracking-[0.08em] text-brand uppercase">CoreTech Recruiting</p>
        <h2 className="text-2xl font-semibold text-ink">{doc.title}</h2>
        <p className="text-sm text-muted-foreground">Issued {formatStamp(doc.issuedAt)}</p>
      </header>
      <div className="text-[15px] leading-relaxed break-words whitespace-pre-line text-foreground">{doc.body}</div>
      <section aria-label="Signatures" className="grid gap-6 border-t border-border pt-6 sm:grid-cols-2">
        <div className="grid gap-1">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">For CoreTech Recruiting</p>
          <p className="font-serif text-2xl text-ink italic">{doc.issuerName}</p>
          <p className="text-sm">
            {doc.issuerName}, {doc.issuerTitle}
          </p>
          <p className="text-xs text-muted-foreground">Signed electronically {formatStamp(doc.issuedAt)}</p>
        </div>
        <div className="grid gap-1">
          <p className="text-xs font-semibold tracking-wide text-muted-foreground uppercase">Accepted by</p>
          {doc.signerName && doc.signedAt ? (
            <>
              <p className="font-serif text-2xl text-ink italic">{doc.signerName}</p>
              <p className="text-sm">{doc.signerName}</p>
              <p className="text-xs text-muted-foreground">Signed electronically {formatStamp(doc.signedAt)}</p>
            </>
          ) : (
            <p className="text-sm text-muted-foreground">{doc.candidateName} — not signed yet</p>
          )}
        </div>
      </section>
      {doc.signedAt && (
        <section aria-label="Signature record" className="grid gap-1 rounded-lg bg-surface p-4 text-xs text-muted-foreground print:bg-transparent print:p-0">
          <p className="font-semibold text-ink">Electronic signature record</p>
          <p>
            Signed by typing their name and agreeing to sign electronically. Document fingerprint (SHA-256): <span className="font-mono break-all">{doc.bodySha256}</span>
          </p>
          {showEvidence && (doc.signerIp || doc.signerUserAgent) && (
            <p>
              {doc.signerIp && <>IP address {doc.signerIp}. </>}
              {doc.signerUserAgent && <>Browser: {doc.signerUserAgent}</>}
            </p>
          )}
        </section>
      )}
    </article>
  );
}
