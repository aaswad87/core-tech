import type { Metadata } from "next";
import Link from "next/link";

import { Container } from "@/components/layout/container";
import { OfferComposer } from "@/components/offers/offer-composer";
import { requireRole } from "@/lib/auth/session";
import { fullName } from "@/lib/candidates/format";
import { idSchema } from "@/lib/candidates/validation";
import { isEmailConfigured } from "@/lib/interviews/notify-server";
import { getApplicationSource, getAssignmentSource, getLatestOfferFor, getMyName } from "@/lib/offers/queries";
import { stageLabel } from "@/lib/pipeline/stages";

export const metadata: Metadata = { title: "Send an offer for signature" };

function Shell({ back, title, children }: { back: { href: string; label: string }; title: string; children: React.ReactNode }) {
  return (
    <Container className="grid max-w-4xl gap-6 py-10">
      <div>
        <Link href={back.href} className="text-sm text-muted-foreground hover:text-foreground">
          ← {back.label}
        </Link>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight text-ink">{title}</h1>
      </div>
      {children}
    </Container>
  );
}

function LiveDocNotice({ docId, status }: { docId: string; status: string }) {
  return (
    <p role="alert" className="rounded-lg border border-border bg-background p-4 text-sm">
      A document is already {status === "signed" ? "signed" : "out for signature"} for this record.{" "}
      <Link href={`/recruiter/offers/${docId}`} className="text-brand hover:underline">
        Open it
      </Link>
      {status === "sent" ? " — withdraw it there to send a corrected one." : "."}
    </p>
  );
}

export default async function NewOfferPage({ searchParams }: PageProps<"/recruiter/offers/new">) {
  const user = await requireRole(["admin"], "/recruiter/offers/new");
  const { assignment, application } = await searchParams;
  const issuerName = await getMyName(user.id);
  const emailConfigured = isEmailConfigured();

  if (typeof assignment === "string" && idSchema.safeParse(assignment).success) {
    const [a, latest] = await Promise.all([getAssignmentSource(assignment), getLatestOfferFor({ assignmentId: assignment })]);
    const back = { href: `/recruiter/contracts/${assignment}`, label: "Assignment" };
    if (!a) return <Shell back={{ href: "/recruiter/contracts", label: "Contract staffing" }} title="Assignment not found">{null}</Shell>;
    const live = latest && (latest.status === "signed" || (latest.status === "sent" && new Date(latest.expires_at) > new Date())) ? latest : null;
    return (
      <Shell back={back} title="Contractor offer and agreement">
        <p className="text-muted-foreground">
          {a.candidates ? fullName(a.candidates) : "Worker"} · {a.title} at {a.companies?.name}. When the worker signs, the onboarding checklist&apos;s
          &ldquo;Offer sent&rdquo; and &ldquo;Contract signed&rdquo; steps are ticked automatically.
        </p>
        {a.status !== "pending" && a.status !== "active" ? (
          <p role="alert" className="text-sm text-destructive">This assignment is {a.status}, so no agreement can be sent.</p>
        ) : live ? (
          <LiveDocNotice docId={live.id} status={live.status} />
        ) : (
          <OfferComposer
            kind="contractor_agreement"
            sourceId={a.id}
            issuerName={issuerName}
            candidateEmail={a.candidates?.email ?? null}
            emailConfigured={emailConfigured}
            initialTerms={{
              workerName: a.candidates ? fullName(a.candidates) : "",
              title: a.title,
              clientName: a.companies?.name ?? "",
              location: a.jobs?.location ?? "",
              employmentModel: a.employment_model,
              startDate: a.start_date,
              endDate: a.end_date ?? "",
              payRate: String(a.pay_rate),
              otMultiplier: String(a.ot_pay_multiplier),
              payFrequency: a.worker_pay_frequency,
              reportsTo: "",
              extraTerms: "",
            }}
          />
        )}
      </Shell>
    );
  }

  if (typeof application === "string" && idSchema.safeParse(application).success) {
    const [app, latest] = await Promise.all([getApplicationSource(application), getLatestOfferFor({ applicationId: application })]);
    if (!app) return <Shell back={{ href: "/recruiter/candidates", label: "Candidates" }} title="Application not found">{null}</Shell>;
    const back = { href: `/recruiter/candidates/${app.candidate_id}`, label: "Candidate" };
    const live = latest && (latest.status === "signed" || (latest.status === "sent" && new Date(latest.expires_at) > new Date())) ? latest : null;
    return (
      <Shell back={back} title="Direct-hire offer letter">
        <p className="text-muted-foreground">
          {app.candidates ? fullName(app.candidates) : "Candidate"} · {app.jobs?.title} at {app.jobs?.companies?.name}. Use the numbers from the employer&apos;s
          offer. When the candidate signs, you&apos;ll get an email and can record the placement with these terms filled in.
        </p>
        {app.stage !== "offer" || app.status !== "active" ? (
          <p role="alert" className="text-sm text-destructive">
            This application is at {stageLabel(app.stage)}. Move it to Offer in the pipeline first.
          </p>
        ) : live ? (
          <LiveDocNotice docId={live.id} status={live.status} />
        ) : (
          <OfferComposer
            kind="direct_hire_offer"
            sourceId={app.id}
            issuerName={issuerName}
            candidateEmail={app.candidates?.email ?? null}
            emailConfigured={emailConfigured}
            initialTerms={{
              candidateName: app.candidates ? fullName(app.candidates) : "",
              jobTitle: app.jobs?.title ?? "",
              companyName: app.jobs?.companies?.name ?? "",
              location: app.jobs?.location ?? "",
              workArrangement: app.jobs?.work_arrangement ?? "",
              baseSalary: app.jobs?.salary_max ? String(app.jobs.salary_max) : "",
              startDate: "",
              bonus: "",
              benefits: "",
              reportsTo: "",
              contingencies: "",
              extraTerms: "",
            }}
          />
        )}
      </Shell>
    );
  }

  return (
    <Shell back={{ href: "/recruiter/offers", label: "Offers & agreements" }} title="Send an offer for signature">
      <p className="text-muted-foreground">
        Start from a contract assignment (&ldquo;Offer &amp; agreement&rdquo; panel) or from a candidate&apos;s application at the Offer stage (&ldquo;Send offer
        letter&rdquo;).
      </p>
    </Shell>
  );
}
