import { z } from "zod";

/**
 * Starting templates for the documents candidates sign electronically. Pure functions, so the
 * administrator's screen can regenerate the text as they change the terms, and tests can check it.
 *
 * IMPORTANT: these are plain-language starting drafts, not legal advice. CoreTech's attorney must
 * review them (and any edits) before they are used with real candidates — see TEMPLATE_NOTICE.
 */

export const TEMPLATE_NOTICE =
  "These templates are starting drafts written in plain language, not legal advice. Have your attorney review the wording before you send them to real candidates. You can edit the text before sending; the candidate signs exactly what you send.";

export const ESIGN_CONSENT =
  "I agree to sign this document electronically. I understand my typed name is my legal signature, has the same effect as a handwritten signature, and that I can print or save a copy of the signed document.";

const money = (n: number, digits = 2) =>
  new Intl.NumberFormat("en-US", { style: "currency", currency: "USD", minimumFractionDigits: digits, maximumFractionDigits: digits }).format(n);

/** "2026-12-15" → "December 15, 2026" (no time-zone drift). */
export function longDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Intl.DateTimeFormat("en-US", { dateStyle: "long", timeZone: "UTC" }).format(new Date(Date.UTC(y, m - 1, d)));
}

const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use a valid date");
const text = (max: number) => z.string().trim().max(max, `Keep this under ${max} characters`);
const optionalText = (max: number) =>
  text(max)
    .optional()
    .transform((v) => (v ? v : undefined));
const amount = (max: number, label: string) =>
  z.coerce.number({ message: `Enter the ${label}` }).positive(`Enter the ${label}`).max(max, `The ${label} looks too high`);

export const contractorTermsSchema = z
  .object({
    workerName: text(120).min(2, "Enter the worker's name"),
    title: text(200).min(2, "Enter the role title"),
    clientName: text(200).min(2, "Enter the client's name"),
    location: optionalText(200),
    employmentModel: z.enum(["w2_payroll_provider", "c2c", "1099"]),
    startDate: isoDate,
    endDate: z
      .string()
      .optional()
      .transform((v) => (v ? v : undefined))
      .pipe(isoDate.optional()),
    payRate: amount(2000, "pay rate"),
    otMultiplier: z.coerce.number().min(1).max(3),
    payFrequency: z.enum(["weekly", "biweekly", "semimonthly", "monthly"]),
    reportsTo: optionalText(200),
    extraTerms: optionalText(4000),
  })
  .refine((t) => !t.endDate || t.endDate >= t.startDate, { path: ["endDate"], message: "The end date must be after the start date" });

export const directHireTermsSchema = z.object({
  candidateName: text(120).min(2, "Enter the candidate's name"),
  jobTitle: text(200).min(2, "Enter the job title"),
  companyName: text(200).min(2, "Enter the employer's name"),
  location: optionalText(200),
  workArrangement: z.enum(["onsite", "hybrid", "remote", ""]).optional().transform((v) => v || undefined),
  baseSalary: amount(10_000_000, "base salary"),
  startDate: isoDate,
  bonus: optionalText(500),
  benefits: optionalText(1000),
  reportsTo: optionalText(200),
  contingencies: optionalText(1000),
  extraTerms: optionalText(4000),
});

export type ContractorTerms = z.output<typeof contractorTermsSchema>;
export type DirectHireTerms = z.output<typeof directHireTermsSchema>;

const PAY_FREQUENCY_TEXT: Record<ContractorTerms["payFrequency"], string> = {
  weekly: "weekly",
  biweekly: "every two weeks",
  semimonthly: "twice a month",
  monthly: "monthly",
};

const ARRANGEMENT_TEXT = { onsite: "on-site", hybrid: "hybrid", remote: "remote" } as const;

function numbered(sections: [string, string][]): string {
  return sections.map(([heading, body], i) => `${i + 1}. ${heading.toUpperCase()}\n${body.trim()}`).join("\n\n");
}

export function buildContractorAgreement(t: ContractorTerms): { title: string; body: string } {
  const rate = money(t.payRate);
  const otRate = money(Math.round(t.payRate * t.otMultiplier * 100) / 100);
  const period = t.endDate ? `from ${longDate(t.startDate)} through ${longDate(t.endDate)}` : `starting ${longDate(t.startDate)}, with no fixed end date`;

  const status: Record<ContractorTerms["employmentModel"], [string, string]> = {
    w2_payroll_provider: [
      "Employment status",
      `For this assignment you will be a W-2 employee of CoreTech Recruiting's payroll / employer-of-record provider, which will run payroll, withhold taxes and issue your pay statements. Before you start, you will complete the provider's new-hire paperwork, including Form I-9 (with original identity documents) and Form W-4. Do not send identity documents, Social Security numbers or bank details to CoreTech by email — enter them only in the provider's secure system.`,
    ],
    "1099": [
      "Independent contractor status",
      `You are an independent contractor, not an employee of CoreTech Recruiting or ${t.clientName}. You control how you perform the work, provide your own tools unless the client requires otherwise, and are responsible for your own taxes, insurance and benefits. CoreTech will not withhold taxes and will issue Form 1099-NEC where required. You will provide a completed Form W-9 through a secure method CoreTech gives you.`,
    ],
    c2c: [
      "Corp-to-corp arrangement",
      `You will provide services through your own company, which will invoice CoreTech Recruiting for approved hours at the rate above. Your company is responsible for your pay, taxes, insurance and benefits, and will provide a Form W-9 and a certificate of insurance if requested. Your company agrees to these terms as well as you personally.`,
    ],
  };

  const sections: [string, string][] = [
    [
      "Assignment",
      `CoreTech Recruiting ("CoreTech") offers you, ${t.workerName}, a contract assignment as ${t.title} with our client ${t.clientName}${t.location ? ` in ${t.location}` : ""}, ${period}.${t.reportsTo ? ` You will report day to day to ${t.reportsTo}.` : ""} The client may change your schedule or end the assignment early; CoreTech will tell you as soon as we know.`,
    ],
    [
      "Pay",
      `You will be paid ${rate} per hour worked${t.employmentModel === "c2c" ? " (billed by your company)" : ""}. Hours over 40 in a work week that the client approves in advance are paid at ${otRate} per hour (${t.otMultiplier}× the regular rate). Pay is ${PAY_FREQUENCY_TEXT[t.payFrequency]}, for hours on timesheets the client has approved. There is no pay for hours that were not approved.`,
    ],
    [
      "Timesheets",
      `Submit accurate hours every week by the deadline CoreTech gives you. Your timesheet is the record used to pay you and to bill the client, so never report hours you did not work.`,
    ],
    status[t.employmentModel],
    [
      "Before you start",
      `This offer depends on a satisfactory background check (with your written authorization, as required by the Fair Credit Reporting Act) and any client requirements CoreTech tells you about in writing.`,
    ],
    [
      "Confidentiality and conduct",
      `Keep CoreTech's and the client's confidential information private during and after the assignment, follow the client's workplace, security and safety rules, and return all equipment and access when the assignment ends. Work you create for the client on this assignment belongs to the client to the extent the law allows.`,
    ],
    [
      "Ending the assignment",
      `Either you or CoreTech may end this assignment at any time, for any lawful reason. Please give at least two weeks' notice if you plan to leave. You will be paid for all approved hours worked through your last day.`,
    ],
  ];
  if (t.extraTerms) sections.push(["Additional terms", t.extraTerms]);
  sections.push([
    "Entire agreement and signatures",
    `This document is the full agreement about this assignment and replaces any earlier discussions. Changes must be in writing and accepted by both of us. It is signed electronically: your typed name below is your signature. Texas law applies.`,
  ]);

  return {
    title: `Contractor offer and agreement — ${t.title}`.slice(0, 200),
    body: `CONTRACTOR OFFER AND AGREEMENT\n${t.title} · ${t.clientName}\n\n${numbered(sections)}`,
  };
}

export function buildDirectHireOffer(t: DirectHireTerms): { title: string; body: string } {
  const where = [t.location, t.workArrangement ? ARRANGEMENT_TEXT[t.workArrangement] : null].filter(Boolean).join(", ");
  const sections: [string, string][] = [
    [
      "The offer",
      `${t.companyName} is offering you, ${t.candidateName}, the position of ${t.jobTitle}${where ? ` (${where})` : ""}, starting ${longDate(t.startDate)}.${t.reportsTo ? ` You will report to ${t.reportsTo}.` : ""} CoreTech Recruiting is presenting this offer on ${t.companyName}'s behalf.`,
    ],
    ["Compensation", `Base salary of ${money(t.baseSalary, 0)} per year, paid on ${t.companyName}'s regular payroll schedule.${t.bonus ? `\n${t.bonus}` : ""}`],
  ];
  if (t.benefits) sections.push(["Benefits", t.benefits]);
  sections.push([
    "Conditions",
    t.contingencies ??
      `This offer depends on the employer's standard pre-employment checks, which may include a background check (with your written authorization) and verification of your eligibility to work in the United States (Form I-9) on or before your first day.`,
  ]);
  if (t.extraTerms) sections.push(["Additional terms", t.extraTerms]);
  sections.push(
    [
      "Employment relationship",
      `${t.companyName} will be your employer, not CoreTech Recruiting. ${t.companyName}'s own offer letter, policies and new-hire paperwork control the details of your employment. Unless ${t.companyName}'s written offer says otherwise, employment is at will: you or the employer may end it at any time.`,
    ],
    [
      "Your acceptance",
      `By signing below you accept this offer and authorize CoreTech Recruiting to tell ${t.companyName} that you have accepted. It is signed electronically: your typed name below is your signature.`,
    ],
  );

  return {
    title: `Offer — ${t.jobTitle} at ${t.companyName}`.slice(0, 200),
    body: `OFFER SUMMARY\n${t.jobTitle} · ${t.companyName}\n\n${numbered(sections)}`,
  };
}

/** Server-side checks on the text an administrator is about to send. */
export const issueDocumentSchema = z.object({
  title: z.string().trim().min(2, "Enter a title").max(200, "Keep the title under 200 characters"),
  body: z
    .string()
    .transform((v) => v.replace(/\r\n?/g, "\n").trim())
    .pipe(z.string().min(50, "The document is too short").max(60000, "The document is too long")),
  issuerName: z.string().trim().min(2, "Enter your name as CoreTech's signer").max(120),
  issuerTitle: z.string().trim().min(2, "Enter your title").max(120),
  expiresInDays: z.coerce.number().int().min(1, "Between 1 and 60 days").max(60, "Between 1 and 60 days"),
});

/** What the signer submits. */
export const signSchema = z.object({
  signerName: z
    .string()
    .transform((v) => v.replace(/\s+/g, " ").trim())
    .pipe(z.string().min(2, "Type your full legal name").max(120, "Keep your name under 120 characters")),
  consent: z.literal("yes", { message: "Tick the box to agree to sign electronically" }),
  bodySha256: z.string().regex(/^[0-9a-f]{64}$/),
});

export const OFFER_STATUS = [
  { value: "sent", label: "Waiting for signature" },
  { value: "signed", label: "Signed" },
  { value: "declined", label: "Declined" },
  { value: "withdrawn", label: "Withdrawn" },
  { value: "expired", label: "Link expired" },
] as const;

export const OFFER_KINDS = [
  { value: "contractor_agreement", label: "Contractor offer + agreement" },
  { value: "direct_hire_offer", label: "Direct-hire offer" },
] as const;

/** A sent document whose link has passed its expiry shows as expired. */
export function effectiveStatus(status: string, expiresAt: string, now: Date = new Date()): string {
  return status === "sent" && new Date(expiresAt).getTime() <= now.getTime() ? "expired" : status;
}

/** Form field names for each kind of terms (shared by the composer and the server action). */
export const CONTRACTOR_FIELDS = [
  "workerName", "title", "clientName", "location", "employmentModel", "startDate", "endDate", "payRate", "otMultiplier", "payFrequency", "reportsTo", "extraTerms",
] as const;
export const DIRECT_HIRE_FIELDS = [
  "candidateName", "jobTitle", "companyName", "location", "workArrangement", "baseSalary", "startDate", "bonus", "benefits", "reportsTo", "contingencies", "extraTerms",
] as const;
