/**
 * Emails for documents sent for e-signature. Pure functions (previewable and unit-tested). Every
 * value is escaped for HTML; the plain-text part carries the same content.
 */
import { escapeHtml } from "@/lib/market/notify";

type Email = { subject: string; html: string; text: string };

const oneLine = (s: string) => s.replace(/[\r\n]+/g, " ").trim();

export function formatStamp(iso: string): string {
  return new Intl.DateTimeFormat("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
    timeZone: "America/Chicago",
    timeZoneName: "short",
  }).format(new Date(iso));
}

export function layout(opts: { subject: string; paragraphs: string[]; rows?: [string, string][]; button?: { href: string; label: string }; document?: string; footer: string }): Email {
  const rowsHtml = (opts.rows ?? [])
    .map(
      ([label, value]) =>
        `<tr><td style="padding:6px 16px 6px 0;color:#6b7280;font-size:14px;vertical-align:top;white-space:nowrap">${escapeHtml(label)}</td><td style="padding:6px 0;font-size:14px">${escapeHtml(value)}</td></tr>`,
    )
    .join("");
  const html = `<!doctype html><html><body style="margin:0;background:#f5f8f6;font-family:Arial,Helvetica,sans-serif;color:#111827">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0"><tr><td align="center" style="padding:24px">
    <table role="presentation" width="600" cellpadding="0" cellspacing="0" style="max-width:600px;background:#ffffff;border-radius:16px;padding:28px">
      <tr><td>
        <div style="font-size:13px;font-weight:700;letter-spacing:.06em;color:#047857;text-transform:uppercase">CoreTech Recruiting</div>
        <h1 style="font-size:22px;margin:8px 0 12px">${escapeHtml(opts.subject)}</h1>
        ${opts.paragraphs.map((p) => `<p style="font-size:15px;margin:0 0 12px">${escapeHtml(p)}</p>`).join("")}
        ${rowsHtml ? `<table role="presentation" cellpadding="0" cellspacing="0">${rowsHtml}</table>` : ""}
      </td></tr>
      ${opts.button ? `<tr><td style="padding-top:20px"><a href="${escapeHtml(opts.button.href)}" style="display:inline-block;background:#047857;color:#ffffff;padding:12px 20px;border-radius:999px;text-decoration:none;font-weight:600">${escapeHtml(opts.button.label)}</a></td></tr>` : ""}
      ${opts.document ? `<tr><td style="padding-top:20px"><div style="border:1px solid #e5e7eb;border-radius:12px;padding:16px;font-size:13px;line-height:1.5;white-space:pre-line">${escapeHtml(opts.document)}</div></td></tr>` : ""}
      <tr><td style="padding-top:20px;color:#6b7280;font-size:12px">${escapeHtml(opts.footer)}</td></tr>
    </table>
  </td></tr></table></body></html>`;
  const text = [
    "CoreTech Recruiting",
    opts.subject,
    "",
    ...opts.paragraphs,
    ...(opts.rows?.length ? ["", ...opts.rows.map(([l, v]) => `${l}: ${v}`)] : []),
    ...(opts.button ? ["", `${opts.button.label}: ${opts.button.href}`] : []),
    ...(opts.document ? ["", "----", opts.document, "----"] : []),
    "",
    opts.footer,
  ].join("\n");
  return { subject: opts.subject, html, text };
}

export type IssuedEmailData = { firstName: string; title: string; companyName: string; issuerName: string; signUrl: string; expiresAt: string };

export function renderOfferIssuedEmail(d: IssuedEmailData): Email {
  return layout({
    subject: `Please review and sign: ${oneLine(d.title)}`.slice(0, 200),
    paragraphs: [
      `Hi ${d.firstName || "there"},`,
      `${d.issuerName} at CoreTech Recruiting has sent you a document to review and sign: “${oneLine(d.title)}”.`,
      "Open the link to read it. If everything looks right, type your full name and click “Accept and sign”. If something is wrong, you can decline and tell us why, or reply to your recruiter.",
    ],
    rows: [
      ["Role with", d.companyName],
      ["Link expires", formatStamp(d.expiresAt)],
    ],
    button: { href: d.signUrl, label: "Review and sign" },
    footer: "This link is personal to you — please don't forward it. If you weren't expecting this email, you can ignore it.",
  });
}

export type SignedEmailData = {
  firstName: string;
  title: string;
  body: string;
  signerName: string;
  signedAt: string;
  issuerName: string;
  issuerTitle: string;
  documentSha256: string;
  viewUrl: string;
};

/** The signer's copy: the full signed text plus the signature details. */
export function renderSignedCopyEmail(d: SignedEmailData): Email {
  return layout({
    subject: `Signed: ${oneLine(d.title)}`.slice(0, 200),
    paragraphs: [`Hi ${d.firstName || "there"},`, "Thank you — you signed the document below. Keep this email as your copy. You can also open the link to print or save it as a PDF."],
    rows: [
      ["Signed by", d.signerName],
      ["Signed on", formatStamp(d.signedAt)],
      ["For CoreTech", `${d.issuerName}, ${d.issuerTitle}`],
      ["Document fingerprint (SHA-256)", d.documentSha256],
    ],
    button: { href: d.viewUrl, label: "View or print the signed copy" },
    document: d.body,
    footer: "Questions about the terms? Reply to your recruiter.",
  });
}

export type ResponseNoticeData = {
  outcome: "signed" | "declined";
  candidateName: string;
  title: string;
  at: string;
  reason?: string | null;
  recruiterUrl: string;
};

/** Internal notice to CoreTech's inbox when a candidate signs or declines. */
export function renderResponseNotice(d: ResponseNoticeData): Email {
  const verb = d.outcome === "signed" ? "signed" : "declined";
  return layout({
    subject: `${oneLine(d.candidateName)} ${verb}: ${oneLine(d.title)}`.slice(0, 200),
    paragraphs: [
      d.outcome === "signed"
        ? `${d.candidateName} accepted and signed “${oneLine(d.title)}”.`
        : `${d.candidateName} declined “${oneLine(d.title)}”.`,
      d.outcome === "signed" ? "Open the record for the signature details and the next steps." : "Open the record to follow up or send a revised document.",
    ],
    rows: [[d.outcome === "signed" ? "Signed on" : "Declined on", formatStamp(d.at)], ...(d.reason ? ([["Reason given", d.reason]] as [string, string][]) : [])],
    button: { href: d.recruiterUrl, label: "Open in CoreTech" },
    footer: "Automatic notice from the CoreTech Recruiting app.",
  });
}
