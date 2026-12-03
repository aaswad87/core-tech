import { createHash } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { createTestDb, type Query, type TestDb } from "./harness";

let db: TestDb;
let org: string;
let admin: string;
let recruiter: string;
let candidateUser: string;
let company: string;
let worker: string;
let assignment: string;
let application: string;

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
const BODY = "CONTRACTOR OFFER AND AGREEMENT (Demo)\n\nThis agreement sets out the terms of your assignment. ".repeat(2);
let tokenCount = 0;
const newToken = () => sha(`token-${++tokenCount}`);

async function issue(q: Query, kind: "contractor_agreement" | "direct_hire_offer", source: string, token: string, body = BODY) {
  const [row] = await q(
    "select public.issue_offer_document($1, $2, 'Offer (Demo)', $3, $4::jsonb, 'Alex Admin', 'Managing Director', 14, $5) as id",
    [kind, source, body, JSON.stringify({ payRate: 50 }), token],
  );
  return row.id as string;
}

const onboarding = (q: Query) =>
  q("select item_key, status, reference from public.contractor_onboarding_items where assignment_id = $1 and item_key in ('offer_sent','contract_signed') order by sort_order", [
    assignment,
  ]);

beforeAll(async () => {
  db = await createTestDb();
  [{ id: org }] = (await db.admin("select id from public.organizations where is_default")) as { id: string }[];
  admin = await db.createUser("admin@coretech.test");
  await db.grantRole(admin, "admin");
  recruiter = await db.createUser("r@coretech.test", { appMeta: { invited: true } });
  candidateUser = await db.createUser("cand@example.test", { userMeta: { full_name: "Casey Candidate" } });
  await db.asUser(admin, (q) => q("select public.assign_role($1, 'recruiter')", [recruiter]));
  await db.asUser(recruiter, async (q) => {
    [{ id: company }] = (await q("insert into public.companies (organization_id, name, created_by) values ($1, 'Client A', auth.uid()) returning id", [org])) as {
      id: string;
    }[];
    [{ id: worker }] = (await q(
      "insert into public.candidates (organization_id, first_name, last_name, email, created_by) values ($1, 'Wes', 'Worker', 'wes@example.test', auth.uid()) returning id",
      [org],
    )) as { id: string }[];
    const [{ id: job }] = await q(
      "insert into public.jobs (organization_id, company_id, title, status, created_by) values ($1, $2, 'Network Engineer', 'published', auth.uid()) returning id",
      [org, company],
    );
    [{ id: application }] = (await q(
      "insert into public.applications (organization_id, candidate_id, job_id, source, created_by) values ($1, $2, $3, 'recruiter', auth.uid()) returning id",
      [org, worker, job],
    )) as { id: string }[];
  });
  await db.asUser(admin, async (q) => {
    const [row] = await q(
      `select public.save_assignment(null, $1, $2, null, 'Network Technician', '1099', current_date + 20, null,
         75, 50, 1.5, 1.5, 20, 30, 'weekly', null) as id`,
      [worker, company],
    );
    assignment = row.id as string;
  });
});

describe("issuing", () => {
  it("is admin-only and nobody reads documents directly except admins", async () => {
    await db.asUser(recruiter, async (q) => {
      await expect(issue(q, "contractor_agreement", assignment, newToken())).rejects.toThrow(/Only administrators/);
    });
    await db.asUser(candidateUser, async (q) => {
      await expect(issue(q, "contractor_agreement", assignment, newToken())).rejects.toThrow();
    });
    await db.asAnon(async (q) => {
      await expect(q("select * from public.offer_documents")).rejects.toThrow(/permission denied/);
      await expect(q("select * from public.offer_for_signing($1)", [newToken()])).rejects.toThrow(/permission denied/);
    });
    for (const user of [recruiter, candidateUser]) {
      await db.asUser(user, async (q) => {
        await expect(q("select * from public.offer_for_signing($1)", [newToken()])).rejects.toThrow(/permission denied/);
        await expect(q("select public.sign_offer_document($1, 'X Y', true, $2, null, null)", [newToken(), sha(BODY)])).rejects.toThrow(/permission denied/);
      });
    }
  });

  it("hashes the frozen text, ticks 'Offer sent' and allows only one live document per assignment", async () => {
    const token = newToken();
    await db.asUser(admin, async (q) => {
      const id = await issue(q, "contractor_agreement", assignment, token);
      const [doc] = await q("select body_sha256, recipient_email, status from public.offer_documents where id = $1", [id]);
      expect(doc).toMatchObject({ body_sha256: sha(BODY), recipient_email: "wes@example.test", status: "sent" });
      await expect(q("select token_hash from public.offer_documents where id = $1", [id])).rejects.toThrow(/permission denied/);
      const [offer] = await onboarding(q);
      expect(offer).toMatchObject({ item_key: "offer_sent", status: "done" });
      await expect(issue(q, "contractor_agreement", assignment, newToken())).rejects.toThrow(/already out for signature/);
      await q("select public.withdraw_offer_document($1, 'Wrong rate')", [id]);
    });
    await db.asService(async (q) => {
      const [row] = await q("select status from public.offer_for_signing($1)", [token]);
      expect(row.status).toBe("withdrawn");
      await expect(q("select public.sign_offer_document($1, 'Wes Worker', true, $2, null, null)", [token, sha(BODY)])).rejects.toThrow(/already withdrawn/);
    });
  });

  it("sends direct-hire offers only from the Offer stage and needs an email address", async () => {
    await db.asUser(admin, async (q) => {
      await expect(issue(q, "direct_hire_offer", application, newToken())).rejects.toThrow(/Offer stage/);
      await q("select public.move_application_stage($1, 'offer', null)", [application]);
      await db.admin("update public.candidates set email = null where id = $1", [worker]);
      await expect(issue(q, "direct_hire_offer", application, newToken())).rejects.toThrow(/email address/);
      await db.admin("update public.candidates set email = 'wes@example.test' where id = $1", [worker]);
    });
  });
});

describe("signing by link", () => {
  it("records the signature, refuses changed text and missing consent, and ticks 'Contract signed'", async () => {
    const token = newToken();
    let id = "";
    await db.asUser(admin, async (q) => {
      id = await issue(q, "contractor_agreement", assignment, token);
    });
    await db.asService(async (q) => {
      const [view] = await q("select title, status, candidate_name, company_name, body_sha256 from public.offer_for_signing($1)", [token]);
      expect(view).toMatchObject({ status: "sent", candidate_name: "Wes Worker", company_name: "Client A", body_sha256: sha(BODY) });
      expect(await q("select * from public.offer_for_signing($1)", [newToken()])).toHaveLength(0);
      await expect(q("select public.sign_offer_document($1, 'Wes Worker', false, $2, null, null)", [token, sha(BODY)])).rejects.toThrow(/Agree to sign/);
      await expect(q("select public.sign_offer_document($1, 'W', true, $2, null, null)", [token, sha(BODY)])).rejects.toThrow(/full legal name/);
      await expect(q("select public.sign_offer_document($1, 'Wes Worker', true, $2, null, null)", [token, sha("other text")])).rejects.toThrow(/changed/);
      await q("select public.sign_offer_document($1, '  Wes   Worker ', true, $2, '203.0.113.9', 'Test browser')", [token, sha(BODY)]);
      await expect(q("select public.sign_offer_document($1, 'Wes Worker', true, $2, null, null)", [token, sha(BODY)])).rejects.toThrow(/already signed/);
      await expect(q("select public.decline_offer_document($1, 'no')", [token])).rejects.toThrow(/already signed/);
    });
    await db.asUser(admin, async (q) => {
      const [doc] = await q("select status, signer_name, signer_ip, signed_at, first_viewed_at from public.offer_documents where id = $1", [id]);
      expect(doc).toMatchObject({ status: "signed", signer_name: "Wes Worker", signer_ip: "203.0.113.9" });
      expect(doc.signed_at).not.toBeNull();
      expect(doc.first_viewed_at).not.toBeNull();
      const [, signed] = await onboarding(q);
      expect(signed).toMatchObject({ item_key: "contract_signed", status: "done" });
      expect(signed.reference).toMatch(/^Signed electronically by Wes Worker/);
      await expect(q("select public.withdraw_offer_document($1, null)", [id])).rejects.toThrow(/still waiting/);
      const [audit] = await q("select count(*)::int as n from public.audit_log where entity_id = $1 and action = 'offer_document.signed'", [id]);
      expect(audit.n).toBe(1);
    });
  });

  it("lets the candidate decline a direct-hire offer, and refuses expired links", async () => {
    const token = newToken();
    let id = "";
    await db.asUser(admin, async (q) => {
      id = await issue(q, "direct_hire_offer", application, token, "OFFER SUMMARY (Demo)\n\nBase salary $120,000 per year, start date to be confirmed. ".repeat(2));
    });
    await db.asService(async (q) => {
      await q("select public.decline_offer_document($1, 'Accepted another offer')", [token]);
    });
    const token2 = newToken();
    let id2 = "";
    await db.asUser(admin, async (q) => {
      const [doc] = await q("select status, decline_reason from public.offer_documents where id = $1", [id]);
      expect(doc).toMatchObject({ status: "declined", decline_reason: "Accepted another offer" });
      id2 = await issue(q, "direct_hire_offer", application, token2);
    });
    await db.admin("update public.offer_documents set issued_at = now() - interval '20 days', expires_at = now() - interval '1 day' where id = $1", [id2]);
    await db.asService(async (s) => {
      const [view] = await s("select status from public.offer_for_signing($1)", [token2]);
      expect(view.status).toBe("expired");
      await expect(s("select public.sign_offer_document($1, 'Wes Worker', true, $2, null, null)", [token2, sha(BODY)])).rejects.toThrow(/expired/);
    });
    // An expired link doesn't block a fresh document: it is retired automatically.
    await db.asUser(admin, async (q) => {
      await issue(q, "direct_hire_offer", application, newToken());
      const [old] = await q("select status, withdraw_reason from public.offer_documents where id = $1", [id2]);
      expect(old).toMatchObject({ status: "withdrawn", withdraw_reason: expect.stringMatching(/expired/) });
    });
  });

  it("logs email attempts only for administrators", async () => {
    let id = "";
    await db.asUser(admin, async (q) => {
      [{ id }] = (await q("select id from public.offer_documents limit 1")) as { id: string }[];
      await q("select public.log_offer_email($1, 'wes@example.test', 'Your offer', 'sent', 'msg_1', null)", [id]);
      const [row] = await q("select count(*)::int as n from public.notification_deliveries where related_type = 'offer_document'");
      expect(row.n).toBe(1);
    });
    await db.asUser(recruiter, async (q) => {
      await expect(q("select public.log_offer_email($1, 'x@example.test', 'x', 'sent', null, null)", [id])).rejects.toThrow(/not found/);
    });
  });
});
