import { createHash } from "node:crypto";

import { beforeAll, describe, expect, it } from "vitest";

import { createTestDb, type Query, type TestDb } from "./harness";

let db: TestDb;
let org: string;
let admin: string;
let recruiter: string;
let workerUser: string;
let otherUser: string;
let company: string;
let worker: string;
let assignment: string;

const sha = (s: string) => createHash("sha256").update(s, "utf8").digest("hex");
let tokenCount = 0;
const newToken = () => sha(`invite-${++tokenCount}`);

/** Monday of the week `weeksAgo` weeks before this one, as YYYY-MM-DD. */
function monday(weeksAgo: number) {
  const d = new Date();
  d.setUTCHours(0, 0, 0, 0);
  d.setUTCDate(d.getUTCDate() - ((d.getUTCDay() + 6) % 7) - 7 * weeksAgo);
  return d.toISOString().slice(0, 10);
}

const invite = (q: Query, token: string, candidate = worker) =>
  q("select * from public.invite_candidate_to_portal($1, $2, 14)", [candidate, token]);

/** Superuser fixture query. Clears the JWT claims first: triggers that call auth.uid() fail on the empty string the harness leaves behind. */
async function raw(sql: string, params: unknown[] = []) {
  await db.admin("select set_config('request.jwt.claims', '{}', false)");
  return db.admin(sql, params);
}

const submit = (q: Query, week: string, reg: number | null, ot: number | null = 0, notes: string | null = null) =>
  q("select public.submit_my_timesheet($1, $2::date, $3, $4, $5) as id", [assignment, week, reg, ot, notes]);

beforeAll(async () => {
  db = await createTestDb();
  [{ id: org }] = (await db.admin("select id from public.organizations where is_default")) as { id: string }[];
  admin = await db.createUser("admin@coretech.test");
  await db.grantRole(admin, "admin");
  recruiter = await db.createUser("r@coretech.test", { appMeta: { invited: true } });
  workerUser = await db.createUser("Wes@Example.test", { userMeta: { full_name: "Wes Worker" } });
  otherUser = await db.createUser("someone@example.test", { userMeta: { full_name: "Some One" } });
  await db.asUser(admin, (q) => q("select public.assign_role($1, 'recruiter')", [recruiter]));
  await db.asUser(recruiter, async (q) => {
    [{ id: company }] = (await q("insert into public.companies (organization_id, name, created_by) values ($1, 'Client A', auth.uid()) returning id", [org])) as {
      id: string;
    }[];
    [{ id: worker }] = (await q(
      "insert into public.candidates (organization_id, first_name, last_name, email, created_by) values ($1, 'Wes', 'Worker', 'wes@example.test', auth.uid()) returning id",
      [org],
    )) as { id: string }[];
  });
  await db.asUser(admin, async (q) => {
    const [row] = await q(
      `select public.save_assignment(null, $1, $2, null, 'Network Technician', '1099', current_date - 60, null,
         75, 50, 1.5, 1.5, 20, 30, 'weekly', null) as id`,
      [worker, company],
    );
    assignment = row.id as string;
  });
  await raw("update public.contract_assignments set status = 'active' where id = $1", [assignment]);
});

describe("portal invitations", () => {
  it("are staff-only, need an email, and hide the token hash", async () => {
    await db.asUser(otherUser, async (q) => {
      await expect(invite(q, newToken())).rejects.toThrow(/not found/);
      expect(await q("select id from public.candidate_portal_invites")).toHaveLength(0);
    });
    await db.asAnon(async (q) => {
      await expect(q("select * from public.candidate_portal_invites")).rejects.toThrow(/permission denied/);
      await expect(q("select public.claim_candidate_invite($1)", [newToken()])).rejects.toThrow(/permission denied/);
    });
    await raw("update public.candidates set email = null where id = $1", [worker]);
    await db.asUser(recruiter, async (q) => {
      await expect(invite(q, newToken())).rejects.toThrow(/email address/);
    });
    await raw("update public.candidates set email = 'Wes@Example.test' where id = $1", [worker]);
    await db.asUser(recruiter, async (q) => {
      const [row] = await invite(q, newToken());
      expect(row.email).toBe("wes@example.test");
      await expect(q("select token_hash from public.candidate_portal_invites")).rejects.toThrow(/permission denied/);
    });
    const [audit] = await raw("select count(*)::int as n from public.audit_log where action = 'candidate.portal_invited'");
    expect(audit.n).toBe(1);
  });

  it("links the existing record only for the invited email, once, with the newest link", async () => {
    const old = newToken();
    const current = newToken();
    await db.asUser(recruiter, async (q) => {
      await invite(q, old);
      await invite(q, current);
    });
    await db.asUser(workerUser, async (q) => {
      await expect(q("select public.claim_candidate_invite($1)", [old])).rejects.toThrow(/replaced by a newer one/);
      await expect(q("select public.claim_candidate_invite($1)", [newToken()])).rejects.toThrow(/not valid/);
    });
    await db.asUser(otherUser, async (q) => {
      await expect(q("select public.claim_candidate_invite($1)", [current])).rejects.toThrow(/email address this invitation was sent to/);
    });
    await db.asUser(recruiter, async (q) => {
      await expect(q("select public.claim_candidate_invite($1)", [current])).rejects.toThrow(/candidate account/);
    });
    await db.asUser(workerUser, async (q) => {
      const [row] = await q("select public.claim_candidate_invite($1) as id", [current]);
      expect(row.id).toBe(worker);
      // Accepting twice from the same account is harmless.
      const [again] = await q("select public.claim_candidate_invite($1) as id", [current]);
      expect(again.id).toBe(worker);
      const [profile] = await q("select id from public.my_candidate_profile()");
      expect(profile.id).toBe(worker);
    });
    const [{ n }] = await raw("select count(*)::int as n from public.candidates where lower(email) = 'wes@example.test'");
    expect(n).toBe(1);
    await db.asUser(recruiter, async (q) => {
      await expect(invite(q, newToken())).rejects.toThrow(/already has a portal account/);
    });
  });

  it("refuses expired links and accounts already linked to another record", async () => {
    let second = "";
    await db.asUser(recruiter, async (q) => {
      [{ id: second }] = (await q(
        "insert into public.candidates (organization_id, first_name, last_name, email, created_by) values ($1, 'Sam', 'Second', 'someone@example.test', auth.uid()) returning id",
        [org],
      )) as { id: string }[];
    });
    const expired = newToken();
    await db.asUser(recruiter, (q) => invite(q, expired, second));
    await raw("update public.candidate_portal_invites set expires_at = now() - interval '1 minute' where candidate_id = $1", [second]);
    await db.asUser(otherUser, async (q) => {
      await expect(q("select public.claim_candidate_invite($1)", [expired])).rejects.toThrow(/expired/);
    });
    // The portal already created a record for this account (self sign-up), so the invite can't link a second one.
    await raw(
      "insert into public.candidates (organization_id, user_id, first_name, last_name, email, source, created_by) values ($1, $2, 'Some', 'One', 'someone@example.test', 'Candidate portal', $2)",
      [org, otherUser],
    );
    const fresh = newToken();
    await db.asUser(recruiter, (q) => invite(q, fresh, second));
    await db.asUser(otherUser, async (q) => {
      await expect(q("select public.claim_candidate_invite($1)", [fresh])).rejects.toThrow(/already linked to another candidate profile/);
    });
  });
});

describe("worker timesheets", () => {
  it("shows the worker only worker-safe assignment fields, and nothing to others", async () => {
    await db.asUser(workerUser, async (q) => {
      const rows = await q("select * from public.my_contract_assignments()");
      expect(rows).toHaveLength(1);
      expect(rows[0]).toMatchObject({ id: assignment, title: "Network Technician", client_name: "Client A", status: "active" });
      expect(Number(rows[0].pay_rate)).toBe(50);
      expect(Object.keys(rows[0])).not.toEqual(expect.arrayContaining(["bill_rate"]));
      expect(Object.keys(rows[0]).some((k) => /bill|burden|margin/.test(k))).toBe(false);
      expect(await q("select id from public.timesheets")).toHaveLength(0);
    });
    await db.asUser(otherUser, async (q) => {
      expect(await q("select * from public.my_contract_assignments()")).toHaveLength(0);
      expect(await q("select * from public.my_timesheets($1)", [assignment])).toHaveLength(0);
      await expect(submit(q, monday(1), 40)).rejects.toThrow(/not found/);
    });
  });

  it("validates the week and the hours", async () => {
    await db.asUser(workerUser, async (q) => {
      const tuesday = new Date(`${monday(1)}T00:00:00Z`);
      tuesday.setUTCDate(tuesday.getUTCDate() + 1);
      await expect(submit(q, tuesday.toISOString().slice(0, 10), 40)).rejects.toThrow(/Monday/);
      await expect(submit(q, monday(-1), 40)).rejects.toThrow(/hasn't started/);
      await expect(submit(q, monday(20), 40)).rejects.toThrow(/outside your assignment/);
      await expect(submit(q, monday(1), 0, 0)).rejects.toThrow(/Enter the hours/);
      await expect(submit(q, monday(1), 81)).rejects.toThrow(/between 0 and 80/);
      await expect(submit(q, monday(1), 80, 30)).rejects.toThrow(/100 hours/);
      await expect(submit(q, monday(1), -1)).rejects.toThrow(/between 0 and 80/);
    });
  });

  it("submits for client approval, locks the week, and allows resubmitting after a rejection", async () => {
    const week = monday(1);
    let id = "";
    await db.asUser(workerUser, async (q) => {
      [{ id }] = (await submit(q, week, 40, 2.5, "On site Mon–Fri")) as { id: string }[];
      const [row] = await q("select * from public.my_timesheets($1)", [assignment]);
      expect(row).toMatchObject({ id, status: "submitted", notes: "On site Mon–Fri" });
      expect(Number(row.gross_pay)).toBe(40 * 50 + 2.5 * 50 * 1.5);
      expect(Object.keys(row).some((k) => /bill|burden|invoice|payroll/.test(k))).toBe(false);
      await expect(submit(q, week, 38)).rejects.toThrow(/already submitted/);
    });
    await db.asUser(admin, async (q) => {
      await q("select public.review_timesheet($1, false, 'Overtime was not approved')", [id]);
    });
    await db.asUser(workerUser, async (q) => {
      const [rejected] = await q("select status, rejection_reason from public.my_timesheets($1)", [assignment]);
      expect(rejected).toMatchObject({ status: "rejected", rejection_reason: "Overtime was not approved" });
      await submit(q, week, 40, 0);
      const [resubmitted] = await q("select status, rejection_reason, overtime_hours from public.my_timesheets($1)", [assignment]);
      expect(resubmitted).toMatchObject({ status: "submitted", rejection_reason: null });
      expect(Number(resubmitted.overtime_hours)).toBe(0);
    });
    await db.asUser(admin, async (q) => {
      await q("select public.review_timesheet($1, true, 'Approved by client manager by email')", [id]);
      const [t] = await q("select status, bill_rate, created_by from public.timesheets where id = $1", [id]);
      expect(t).toMatchObject({ status: "approved", created_by: workerUser });
      expect(Number(t.bill_rate)).toBe(75);
      const [audit] = await q("select count(*)::int as n from public.audit_log where action = 'timesheet.submitted_by_worker' and entity_id = $1", [id]);
      expect(audit.n).toBe(2);
    });
    await db.asUser(workerUser, async (q) => {
      await expect(submit(q, week, 40)).rejects.toThrow(/already approved/);
    });
  });

  it("closes timesheets when the assignment is cancelled", async () => {
    await raw("update public.contract_assignments set status = 'cancelled' where id = $1", [assignment]);
    await db.asUser(workerUser, async (q) => {
      expect(await q("select * from public.my_contract_assignments()")).toHaveLength(0);
      await expect(submit(q, monday(2), 40)).rejects.toThrow(/active/);
    });
    await raw("update public.contract_assignments set status = 'active' where id = $1", [assignment]);
  });
});
