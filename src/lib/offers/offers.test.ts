import { describe, expect, it } from "vitest";

import { renderOfferIssuedEmail, renderResponseNotice, renderSignedCopyEmail } from "@/lib/offers/email";
import {
  buildContractorAgreement,
  buildDirectHireOffer,
  contractorTermsSchema,
  directHireTermsSchema,
  effectiveStatus,
  issueDocumentSchema,
  longDate,
  signSchema,
} from "@/lib/offers/templates";
import { documentSha256, hashSigningToken, isSigningToken, newSigningToken, signingUrl } from "@/lib/offers/token";

const contractor = contractorTermsSchema.parse({
  workerName: "Wes Worker",
  title: "Network Technician",
  clientName: "Client A",
  location: "Dallas, TX",
  employmentModel: "1099",
  startDate: "2026-12-15",
  endDate: "",
  payRate: "50",
  otMultiplier: "1.5",
  payFrequency: "weekly",
});

describe("contractor agreement template", () => {
  it("fills in the pay, dates and the right status section", () => {
    const { title, body } = buildContractorAgreement(contractor);
    expect(title).toBe("Contractor offer and agreement — Network Technician");
    expect(body).toContain("$50.00 per hour");
    expect(body).toContain("$75.00 per hour (1.5× the regular rate)");
    expect(body).toContain("starting December 15, 2026, with no fixed end date");
    expect(body).toContain("INDEPENDENT CONTRACTOR STATUS");
    expect(body).not.toContain("Form I-9");
    expect(body).not.toMatch(/bill rate|margin|burden/i);
  });

  it("uses the W-2 and corp-to-corp wording for those models", () => {
    expect(buildContractorAgreement({ ...contractor, employmentModel: "w2_payroll_provider" }).body).toContain("Form I-9");
    expect(buildContractorAgreement({ ...contractor, employmentModel: "c2c" }).body).toContain("CORP-TO-CORP ARRANGEMENT");
  });

  it("validates the terms", () => {
    const bad = contractorTermsSchema.safeParse({ ...contractor, payRate: "0", startDate: "2026-12-15", endDate: "2026-12-01" });
    expect(bad.success).toBe(false);
    expect(bad.error?.issues.map((i) => i.path[0])).toEqual(expect.arrayContaining(["payRate", "endDate"]));
  });
});

describe("direct-hire offer template", () => {
  it("states the employer, salary and start date, and that CoreTech is not the employer", () => {
    const t = directHireTermsSchema.parse({
      candidateName: "Casey Candidate",
      jobTitle: "Network Engineer",
      companyName: "Client A",
      location: "Austin, TX",
      workArrangement: "hybrid",
      baseSalary: "135000",
      startDate: "2027-01-04",
      benefits: "Medical, dental and 401(k) match.",
    });
    const { title, body } = buildDirectHireOffer(t);
    expect(title).toBe("Offer — Network Engineer at Client A");
    expect(body).toContain("Base salary of $135,000 per year");
    expect(body).toContain("(Austin, TX, hybrid)");
    expect(body).toContain("starting January 4, 2027");
    expect(body).toContain("BENEFITS\nMedical, dental");
    expect(body).toContain("Client A will be your employer, not CoreTech Recruiting");
  });

  it("formats dates without time-zone drift", () => {
    expect(longDate("2026-01-01")).toBe("January 1, 2026");
  });
});

describe("issuing and signing input", () => {
  it("normalizes the document text and limits the link lifetime", () => {
    const ok = issueDocumentSchema.parse({ title: " Offer ", body: `Line one\r\n${"x".repeat(60)}\r\n`, issuerName: "Alex Admin", issuerTitle: "Director", expiresInDays: "14" });
    expect(ok.body).toBe(`Line one\n${"x".repeat(60)}`);
    expect(issueDocumentSchema.safeParse({ ...ok, expiresInDays: "90" }).success).toBe(false);
  });

  it("requires a typed name, consent and the fingerprint of what was shown", () => {
    const sha = documentSha256("doc");
    expect(signSchema.parse({ signerName: "  Wes   Worker ", consent: "yes", bodySha256: sha }).signerName).toBe("Wes Worker");
    expect(signSchema.safeParse({ signerName: "Wes Worker", consent: "", bodySha256: sha }).success).toBe(false);
    expect(signSchema.safeParse({ signerName: "W", consent: "yes", bodySha256: sha }).success).toBe(false);
    expect(signSchema.safeParse({ signerName: "Wes Worker", consent: "yes", bodySha256: "nope" }).success).toBe(false);
  });

  it("shows sent documents past their expiry as expired", () => {
    const now = new Date("2026-12-10T00:00:00Z");
    expect(effectiveStatus("sent", "2026-12-09T00:00:00Z", now)).toBe("expired");
    expect(effectiveStatus("sent", "2026-12-11T00:00:00Z", now)).toBe("sent");
    expect(effectiveStatus("signed", "2026-12-09T00:00:00Z", now)).toBe("signed");
  });
});

describe("signing tokens", () => {
  it("are random, URL-safe, and stored only as a hash", () => {
    const a = newSigningToken();
    const b = newSigningToken();
    expect(a.token).not.toBe(b.token);
    expect(isSigningToken(a.token)).toBe(true);
    expect(a.hash).toBe(hashSigningToken(a.token));
    expect(a.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(a.hash).not.toContain(a.token);
    for (const bad of ["", "short", `${a.token}x`, "../../etc/passwd/aaaaaaaaaaaaaaaaaaaaaaaaaaaaaaa", 5, null]) expect(isSigningToken(bad)).toBe(false);
    expect(signingUrl("https://coretechrecruiting.com", a.token)).toBe(`https://coretechrecruiting.com/sign/${a.token}`);
  });

  it("fingerprints text the same way the database does", () => {
    expect(documentSha256("abc")).toBe("ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad");
  });
});

describe("emails", () => {
  it("escapes everything and carries the signing link", () => {
    const e = renderOfferIssuedEmail({
      firstName: "<b>Wes</b>",
      title: "Offer\n<script>",
      companyName: "A & B",
      issuerName: "Alex",
      signUrl: "https://coretechrecruiting.com/sign/abc",
      expiresAt: "2026-12-17T18:00:00Z",
    });
    expect(e.subject).toBe("Please review and sign: Offer <script>");
    expect(e.html).not.toContain("<script>");
    expect(e.html).toContain("&lt;b&gt;Wes&lt;/b&gt;");
    expect(e.html).toContain("A &amp; B");
    expect(e.text).toContain("Review and sign: https://coretechrecruiting.com/sign/abc");
  });

  it("gives the signer the full text and signature details, and tells CoreTech", () => {
    const copy = renderSignedCopyEmail({
      firstName: "Wes",
      title: "Offer",
      body: "TERMS <here>",
      signerName: "Wes Worker",
      signedAt: "2026-12-10T15:00:00Z",
      issuerName: "Alex Admin",
      issuerTitle: "Director",
      documentSha256: documentSha256("TERMS <here>"),
      viewUrl: "https://x.test/sign/t",
    });
    expect(copy.text).toContain("TERMS <here>");
    expect(copy.html).toContain("TERMS &lt;here&gt;");
    expect(copy.text).toContain("Signed by: Wes Worker");
    const notice = renderResponseNotice({ outcome: "declined", candidateName: "Wes Worker", title: "Offer", at: "2026-12-10T15:00:00Z", reason: "Took another job", recruiterUrl: "https://x.test/r" });
    expect(notice.subject).toBe("Wes Worker declined: Offer");
    expect(notice.text).toContain("Reason given: Took another job");
  });
});
