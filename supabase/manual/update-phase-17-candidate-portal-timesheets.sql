-- Run ONCE in the Supabase SQL editor (live project): adds candidate-portal invitations and worker timesheets.
-- Paste this whole file (not all-migrations.sql). Expected result: "Success. No rows returned".

-- Portal invitations for existing candidates, and self-service timesheets for contract workers.
--
-- 1. Invitations. Staff invite an existing candidate record to the candidate portal. The candidate gets
--    an emailed link with a one-time random token (only its SHA-256 is stored). After signing up or
--    signing in — with the same email address the invitation was sent to — they accept it and their
--    account is linked to the EXISTING record (candidates.user_id) instead of the portal creating a new,
--    duplicate one. A newer invitation replaces older open ones; links expire (default 14 days).
--
-- 2. Worker timesheets. A linked contract worker sees only their own active/ended assignments and their
--    own weeks, with worker-safe fields: client, role, dates, PAY rate, overtime multiplier, hours,
--    estimated gross pay and status. Never the bill rate, billing, burden, margin or invoice. They submit
--    a week (Monday start, inside the assignment dates, already started, at most 100 hours in total);
--    it then goes to the client for approval through the existing review_timesheet flow. Workers can
--    change a week only while it is a draft or after it was rejected — never once it is submitted or
--    approved (staff can still correct it with save_timesheet). Every invitation, acceptance and
--    submission is written to the audit log.
--
-- Access: no direct table writes. Staff read invitations (without the token hash); everything else goes
-- through the functions below. Nothing is reachable by anonymous visitors.

create table public.candidate_portal_invites (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  candidate_id uuid not null,
  email text not null check (char_length(email) between 3 and 320),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  expires_at timestamptz not null,
  created_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  claimed_at timestamptz,
  claimed_by uuid references public.profiles (id) on delete set null,
  revoked_at timestamptz,
  foreign key (candidate_id, organization_id) references public.candidates (id, organization_id) on delete cascade
);

create index candidate_portal_invites_candidate_idx on public.candidate_portal_invites (candidate_id, created_at desc);

alter table public.candidate_portal_invites enable row level security;

create policy "Staff read portal invitations"
  on public.candidate_portal_invites for select to authenticated
  using (private.is_staff(organization_id));

revoke all on public.candidate_portal_invites from anon, authenticated;
grant select (id, organization_id, candidate_id, email, expires_at, created_by, created_at, claimed_at, claimed_by, revoked_at)
  on public.candidate_portal_invites to authenticated;

-- ---------------------------------------------------------------------------
-- Invitations
-- ---------------------------------------------------------------------------

create function public.invite_candidate_to_portal(p_candidate_id uuid, p_token_hash text, p_expires_in_days integer default 14)
returns table (invite_id uuid, email text, expires_at timestamptz)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_c public.candidates;
  v_id uuid;
  v_email text;
  v_expires timestamptz;
begin
  select * into v_c from public.candidates c where c.id = p_candidate_id for update;
  if not found or not private.is_staff(v_c.organization_id) then
    raise exception 'Candidate not found' using errcode = 'P0002';
  end if;
  if v_c.user_id is not null then
    raise exception 'This candidate already has a portal account' using errcode = '22023';
  end if;
  v_email := lower(btrim(coalesce(v_c.email, '')));
  if v_email = '' or position('@' in v_email) = 0 then
    raise exception 'Add an email address to the candidate first' using errcode = '22023';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid invitation token' using errcode = '22023';
  end if;
  if p_expires_in_days is null or p_expires_in_days not between 1 and 30 then
    raise exception 'Invitations last 1 to 30 days' using errcode = '22023';
  end if;

  -- A new invitation replaces any open one.
  update public.candidate_portal_invites i
     set revoked_at = now()
   where i.candidate_id = p_candidate_id and i.claimed_at is null and i.revoked_at is null;

  v_expires := now() + make_interval(days => p_expires_in_days);
  insert into public.candidate_portal_invites (organization_id, candidate_id, email, token_hash, expires_at, created_by)
  values (v_c.organization_id, p_candidate_id, v_email, p_token_hash, v_expires, (select auth.uid()))
  returning id into v_id;

  perform private.write_audit(v_c.organization_id, 'candidate.portal_invited', 'candidate', p_candidate_id::text,
    jsonb_build_object('invite_id', v_id, 'expires_at', v_expires));
  return query select v_id, v_email, v_expires;
end;
$$;

-- Called by the signed-in candidate from the invitation link. Returns the linked candidate record.
create function public.claim_candidate_invite(p_token_hash text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := (select auth.uid());
  v_inv public.candidate_portal_invites;
  v_c public.candidates;
  v_my_email text;
begin
  if v_actor is null then
    raise exception 'Sign in to accept this invitation' using errcode = '42501';
  end if;
  select * into v_inv from public.candidate_portal_invites i where i.token_hash = p_token_hash for update;
  if not found then
    raise exception 'This invitation link is not valid' using errcode = 'P0002';
  end if;
  if v_inv.claimed_at is not null then
    if v_inv.claimed_by = v_actor then
      return v_inv.candidate_id; -- already accepted by this account
    end if;
    raise exception 'This invitation has already been used' using errcode = '22023';
  end if;
  if v_inv.revoked_at is not null then
    raise exception 'This invitation was replaced by a newer one. Use the latest email from your recruiter.' using errcode = '22023';
  end if;
  if v_inv.expires_at <= now() then
    raise exception 'This invitation has expired. Ask your recruiter for a new one.' using errcode = '22023';
  end if;
  if not exists (
    select 1 from public.user_roles ur
     where ur.user_id = v_actor and ur.organization_id = v_inv.organization_id and ur.role = 'candidate'
  ) then
    raise exception 'Sign in with a candidate account to accept this invitation' using errcode = '42501';
  end if;
  select lower(btrim(coalesce(p.email, ''))) into v_my_email from public.profiles p where p.id = v_actor;
  if v_my_email is distinct from v_inv.email then
    raise exception 'Sign in with the email address this invitation was sent to' using errcode = '42501';
  end if;
  if exists (select 1 from public.candidates c where c.user_id = v_actor and c.id <> v_inv.candidate_id) then
    raise exception 'Your account is already linked to another candidate profile. Ask your recruiter to link it for you.' using errcode = '22023';
  end if;

  select * into v_c from public.candidates c where c.id = v_inv.candidate_id for update;
  if v_c.user_id is not null and v_c.user_id <> v_actor then
    raise exception 'This profile is already linked to another account' using errcode = '22023';
  end if;

  update public.candidates set user_id = v_actor where id = v_inv.candidate_id;
  update public.candidate_portal_invites set claimed_at = now(), claimed_by = v_actor where id = v_inv.id;
  update public.candidate_portal_invites i
     set revoked_at = now()
   where i.candidate_id = v_inv.candidate_id and i.id <> v_inv.id and i.claimed_at is null and i.revoked_at is null;

  perform private.write_audit(v_inv.organization_id, 'candidate.portal_linked', 'candidate', v_inv.candidate_id::text,
    jsonb_build_object('invite_id', v_inv.id));
  return v_inv.candidate_id;
end;
$$;

-- ---------------------------------------------------------------------------
-- Worker self-service (worker-safe columns only)
-- ---------------------------------------------------------------------------

create function public.my_contract_assignments()
returns table (
  id uuid,
  title text,
  client_name text,
  status public.assignment_status,
  employment_model public.employment_model,
  start_date date,
  end_date date,
  pay_rate numeric,
  ot_pay_multiplier numeric,
  worker_pay_frequency text
)
language sql
stable
security definer
set search_path = ''
as $$
  select a.id, a.title, co.name, a.status, a.employment_model, a.start_date, a.end_date, a.pay_rate, a.ot_pay_multiplier,
         a.worker_pay_frequency
    from public.contract_assignments a
    join public.companies co on co.id = a.company_id
   where a.status in ('active', 'ended')
     and private.is_own_candidate(a.candidate_id)
   order by (a.status = 'active') desc, a.start_date desc;
$$;

create function public.my_timesheets(p_assignment_id uuid)
returns table (
  id uuid,
  week_start date,
  regular_hours numeric,
  overtime_hours numeric,
  gross_pay numeric,
  status public.timesheet_status,
  notes text,
  rejection_reason text,
  submitted_at timestamptz,
  approved_at timestamptz
)
language sql
stable
security definer
set search_path = ''
as $$
  select t.id, t.week_start, t.regular_hours, t.overtime_hours, t.gross_pay, t.status, t.notes, t.rejection_reason, t.submitted_at,
         t.approved_at
    from public.timesheets t
    join public.contract_assignments a on a.id = t.assignment_id
   where t.assignment_id = p_assignment_id
     and a.status in ('active', 'ended')
     and private.is_own_candidate(a.candidate_id)
   order by t.week_start desc;
$$;

create function public.submit_my_timesheet(
  p_assignment_id uuid,
  p_week_start date,
  p_regular_hours numeric,
  p_overtime_hours numeric,
  p_notes text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.contract_assignments;
  v_existing public.timesheets;
  v_reg numeric := coalesce(p_regular_hours, 0);
  v_ot numeric := coalesce(p_overtime_hours, 0);
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_id uuid;
begin
  select * into v_a from public.contract_assignments where id = p_assignment_id;
  if not found or not private.is_own_candidate(v_a.candidate_id) then
    raise exception 'Assignment not found' using errcode = 'P0002';
  end if;
  if v_a.status not in ('active', 'ended') then
    raise exception 'Timesheets open once your assignment is active' using errcode = '22023';
  end if;
  if p_week_start is null or extract(isodow from p_week_start) <> 1 then
    raise exception 'Weeks start on Monday' using errcode = '22023';
  end if;
  if p_week_start + 6 < v_a.start_date or (v_a.end_date is not null and p_week_start > v_a.end_date) then
    raise exception 'That week is outside your assignment dates' using errcode = '22023';
  end if;
  if p_week_start > current_date then
    raise exception 'That week hasn''t started yet' using errcode = '22023';
  end if;
  if v_reg < 0 or v_reg > 80 then
    raise exception 'Regular hours must be between 0 and 80' using errcode = '22023';
  end if;
  if v_ot < 0 or v_ot > 60 then
    raise exception 'Overtime hours must be between 0 and 60' using errcode = '22023';
  end if;
  if v_reg + v_ot <= 0 then
    raise exception 'Enter the hours you worked' using errcode = '22023';
  end if;
  if v_reg + v_ot > 100 then
    raise exception 'More than 100 hours in one week — please contact your recruiter' using errcode = '22023';
  end if;
  if v_reg <> round(v_reg, 2) or v_ot <> round(v_ot, 2) then
    raise exception 'Use at most two decimal places for hours' using errcode = '22023';
  end if;
  if v_notes is not null and char_length(v_notes) > 1000 then
    raise exception 'Notes can be at most 1000 characters' using errcode = '22023';
  end if;

  select * into v_existing from public.timesheets where assignment_id = p_assignment_id and week_start = p_week_start for update;
  if found and v_existing.status = 'approved' then
    raise exception 'This week is already approved. Contact your recruiter if something is wrong.' using errcode = '22023';
  end if;
  if found and v_existing.status = 'submitted' then
    raise exception 'This week is already submitted and waiting for approval. Contact your recruiter to change it.' using errcode = '22023';
  end if;

  insert into public.timesheets (
    organization_id, assignment_id, company_id, week_start, regular_hours, overtime_hours, bill_rate, pay_rate,
    ot_bill_multiplier, ot_pay_multiplier, burden_percent, status, notes, submitted_at, created_by
  ) values (
    v_a.organization_id, p_assignment_id, v_a.company_id, p_week_start, v_reg, v_ot,
    v_a.bill_rate, v_a.pay_rate, v_a.ot_bill_multiplier, v_a.ot_pay_multiplier, v_a.burden_percent, 'submitted',
    v_notes, now(), (select auth.uid())
  )
  on conflict (assignment_id, week_start) do update
    set regular_hours = excluded.regular_hours, overtime_hours = excluded.overtime_hours,
        bill_rate = excluded.bill_rate, pay_rate = excluded.pay_rate,
        ot_bill_multiplier = excluded.ot_bill_multiplier, ot_pay_multiplier = excluded.ot_pay_multiplier,
        burden_percent = excluded.burden_percent, status = 'submitted', notes = excluded.notes,
        submitted_at = now(), rejection_reason = null, updated_at = now()
  returning id into v_id;

  perform private.write_audit(v_a.organization_id, 'timesheet.submitted_by_worker', 'timesheet', v_id::text,
    jsonb_build_object('assignment_id', p_assignment_id, 'week_start', p_week_start, 'regular_hours', v_reg, 'overtime_hours', v_ot,
      'resubmitted', v_existing.id is not null));
  return v_id;
end;
$$;

revoke all on function
  public.invite_candidate_to_portal(uuid, text, integer),
  public.claim_candidate_invite(text),
  public.my_contract_assignments(),
  public.my_timesheets(uuid),
  public.submit_my_timesheet(uuid, date, numeric, numeric, text)
from public, anon;

grant execute on function
  public.invite_candidate_to_portal(uuid, text, integer),
  public.claim_candidate_invite(text),
  public.my_contract_assignments(),
  public.my_timesheets(uuid),
  public.submit_my_timesheet(uuid, date, numeric, numeric, text)
to authenticated;
