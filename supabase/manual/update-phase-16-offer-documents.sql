-- Run ONCE in the Supabase SQL editor (live project): adds offer letters / contractor agreements with e-signing.
-- Paste this whole file (not all-migrations.sql). Expected result: "Success. No rows returned".

-- Offer letters and contractor agreements with built-in electronic signing.
--
-- An administrator generates a document from a contract assignment (contractor offer + agreement) or
-- from an application at the Offer stage (direct-hire offer summary), reviews/edits the text, and
-- sends it. CoreTech's authorized signer is recorded when it is issued. The candidate gets an emailed
-- link with a one-time random token (only its SHA-256 is stored), reads the document, types their full
-- name, agrees to sign electronically and clicks "Accept and sign" — or declines with a reason.
--
-- What is recorded as signing evidence (ESIGN Act / Texas UETA style click-to-sign): the exact text
-- (frozen at issue, with its SHA-256 computed here), the typed name, consent, time, and the IP address
-- and browser reported by the app server. The text can never change after it is sent: to change
-- terms, withdraw it and send a new one.
--
-- Contractor documents tick the onboarding checklist automatically: "Offer sent" when issued and
-- "Contract signed" when the worker signs. Direct-hire acceptance never moves the pipeline or creates a
-- placement by itself — an administrator records the placement (pre-filled from the signed offer).
--
-- Access: administrators read and issue/withdraw. Signers have no account requirement; the public
-- signing page runs on the server with the secret key and calls the *_by_token functions, which only
-- service_role may execute. Nothing here is reachable by anonymous visitors.

create type public.offer_document_kind as enum ('contractor_agreement', 'direct_hire_offer');
create type public.offer_document_status as enum ('sent', 'signed', 'declined', 'withdrawn');

create table public.offer_documents (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  kind public.offer_document_kind not null,
  candidate_id uuid not null,
  assignment_id uuid references public.contract_assignments (id) on delete restrict,
  application_id uuid,
  company_id uuid not null references public.companies (id),
  title text not null check (char_length(title) between 2 and 200),
  body text not null check (char_length(body) between 50 and 60000),
  body_sha256 text not null check (body_sha256 ~ '^[0-9a-f]{64}$'),
  -- The structured terms the text was generated from (pay, dates…), for reference and pre-filling.
  terms jsonb not null default '{}'::jsonb check (jsonb_typeof(terms) = 'object' and pg_column_size(terms) <= 8000),
  recipient_email text not null check (char_length(recipient_email) <= 254 and recipient_email ~ '^[^@\s]+@[^@\s]+\.[^@\s]+$'),
  token_hash text not null unique check (token_hash ~ '^[0-9a-f]{64}$'),
  status public.offer_document_status not null default 'sent',
  issuer_name text not null check (char_length(issuer_name) between 2 and 120),
  issuer_title text not null check (char_length(issuer_title) between 2 and 120),
  issued_by uuid references public.profiles (id) on delete set null,
  issued_at timestamptz not null default now(),
  expires_at timestamptz not null,
  first_viewed_at timestamptz,
  signer_name text check (signer_name is null or char_length(signer_name) between 2 and 120),
  signed_at timestamptz,
  signer_ip text check (signer_ip is null or char_length(signer_ip) <= 64),
  signer_user_agent text check (signer_user_agent is null or char_length(signer_user_agent) <= 400),
  declined_at timestamptz,
  decline_reason text check (decline_reason is null or char_length(decline_reason) <= 1000),
  withdrawn_at timestamptz,
  withdrawn_by uuid references public.profiles (id) on delete set null,
  withdraw_reason text check (withdraw_reason is null or char_length(withdraw_reason) <= 1000),
  check (expires_at > issued_at),
  check ((kind = 'contractor_agreement') = (assignment_id is not null)),
  check ((kind = 'direct_hire_offer') = (application_id is not null)),
  check ((status = 'signed') = (signed_at is not null and signer_name is not null)),
  check ((status = 'declined') = (declined_at is not null)),
  check ((status = 'withdrawn') = (withdrawn_at is not null)),
  foreign key (candidate_id, organization_id) references public.candidates (id, organization_id),
  foreign key (application_id, organization_id) references public.applications (id, organization_id)
);

-- At most one live (sent or signed) document per assignment / application.
create unique index offer_documents_one_live_assignment on public.offer_documents (assignment_id)
  where assignment_id is not null and status in ('sent', 'signed');
create unique index offer_documents_one_live_application on public.offer_documents (application_id)
  where application_id is not null and status in ('sent', 'signed');
create index offer_documents_org_idx on public.offer_documents (organization_id, issued_at desc);
create index offer_documents_candidate_idx on public.offer_documents (candidate_id);

create function private.offer_body_sha256(p_body text)
returns text
language sql
immutable
set search_path = ''
as $$
  select encode(pg_catalog.sha256(convert_to(p_body, 'UTF8')), 'hex');
$$;

-- Marks one onboarding step done (used when a document is sent or signed). Leaves items an admin
-- already finished or marked not needed alone.
create function private.complete_onboarding_step(p_assignment_id uuid, p_item_key text, p_reference text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.contractor_onboarding_items
  set status = 'done',
      completed_at = now(),
      completed_by = (select auth.uid()),
      updated_by = (select auth.uid()),
      updated_at = now(),
      reference = left(p_reference, 300)
  where assignment_id = p_assignment_id
    and item_key = p_item_key
    and status not in ('done', 'not_needed');
$$;

-- ---------------------------------------------------------------------------
-- Administrators: issue and withdraw
-- ---------------------------------------------------------------------------

create function public.issue_offer_document(
  p_kind public.offer_document_kind,
  p_source_id uuid,
  p_title text,
  p_body text,
  p_terms jsonb,
  p_issuer_name text,
  p_issuer_title text,
  p_expires_in_days integer,
  p_token_hash text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
  v_candidate uuid;
  v_company uuid;
  v_email text;
  v_id uuid;
  v_assignment public.contract_assignments;
  v_stage public.application_stage;
  v_app_status public.application_status;
begin
  if p_kind = 'contractor_agreement' then
    select * into v_assignment from public.contract_assignments where id = p_source_id;
    if not found then
      raise exception 'Assignment not found' using errcode = 'P0002';
    end if;
    perform private.require_admin(v_assignment.organization_id);
    if v_assignment.status not in ('pending', 'active') then
      raise exception 'This assignment is %, so no agreement can be sent', v_assignment.status using errcode = '22023';
    end if;
    v_org := v_assignment.organization_id;
    v_candidate := v_assignment.candidate_id;
    v_company := v_assignment.company_id;
  else
    select a.organization_id, a.candidate_id, j.company_id, a.stage, a.status
      into v_org, v_candidate, v_company, v_stage, v_app_status
    from public.applications a
    join public.jobs j on j.id = a.job_id
    where a.id = p_source_id;
    if v_org is null then
      raise exception 'Application not found' using errcode = 'P0002';
    end if;
    perform private.require_admin(v_org);
    if v_stage <> 'offer' or v_app_status <> 'active' then
      raise exception 'Move the application to the Offer stage before sending an offer letter' using errcode = '22023';
    end if;
  end if;

  select nullif(btrim(email), '') into v_email from public.candidates where id = v_candidate;
  if v_email is null then
    raise exception 'Add the candidate''s email address before sending a document to sign' using errcode = '22023';
  end if;
  if p_expires_in_days is null or p_expires_in_days not between 1 and 60 then
    raise exception 'The signing link must expire within 1 to 60 days' using errcode = '22023';
  end if;
  if p_token_hash is null or p_token_hash !~ '^[0-9a-f]{64}$' then
    raise exception 'Invalid signing token' using errcode = '22023';
  end if;

  -- An expired link no longer counts: retire it so a fresh document can be sent.
  update public.offer_documents
  set status = 'withdrawn', withdrawn_at = now(), withdrawn_by = (select auth.uid()),
      withdraw_reason = 'Signing link expired; replaced by a new document'
  where status = 'sent' and expires_at <= now()
    and (assignment_id = p_source_id or application_id = p_source_id);

  begin
    insert into public.offer_documents (
      organization_id, kind, candidate_id, assignment_id, application_id, company_id, title, body, body_sha256,
      terms, recipient_email, token_hash, issuer_name, issuer_title, issued_by, expires_at
    ) values (
      v_org, p_kind, v_candidate,
      case when p_kind = 'contractor_agreement' then p_source_id end,
      case when p_kind = 'direct_hire_offer' then p_source_id end,
      v_company, btrim(p_title), p_body, private.offer_body_sha256(p_body),
      coalesce(p_terms, '{}'::jsonb), v_email, p_token_hash, btrim(p_issuer_name), btrim(p_issuer_title),
      (select auth.uid()), now() + make_interval(days => p_expires_in_days)
    )
    returning id into v_id;
  exception when unique_violation then
    raise exception 'A document is already out for signature (or signed) for this %. Withdraw it first to send a new one.',
      case when p_kind = 'contractor_agreement' then 'assignment' else 'application' end using errcode = '23505';
  end;

  if p_kind = 'contractor_agreement' then
    perform private.complete_onboarding_step(p_source_id, 'offer_sent',
      'Sent for e-signature on ' || to_char(now() at time zone 'America/Chicago', 'Mon DD, YYYY'));
  end if;

  perform private.write_audit(v_org, 'offer_document.issued', 'offer_document', v_id::text,
    jsonb_build_object('kind', p_kind, 'source_id', p_source_id, 'expires_in_days', p_expires_in_days));
  return v_id;
end;
$$;

create function public.withdraw_offer_document(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.offer_documents;
begin
  select * into v_doc from public.offer_documents where id = p_id for update;
  if not found then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;
  perform private.require_admin(v_doc.organization_id);
  if v_doc.status <> 'sent' then
    raise exception 'Only a document that is still waiting for a signature can be withdrawn (this one is %)', v_doc.status using errcode = '22023';
  end if;
  update public.offer_documents
  set status = 'withdrawn', withdrawn_at = now(), withdrawn_by = (select auth.uid()),
      withdraw_reason = nullif(left(btrim(coalesce(p_reason, '')), 1000), '')
  where id = p_id;
  perform private.write_audit(v_doc.organization_id, 'offer_document.withdrawn', 'offer_document', p_id::text, '{}'::jsonb);
end;
$$;

-- Email attempts for a document, logged by the administrator who sent it.
create function public.log_offer_email(
  p_id uuid,
  p_recipient text,
  p_subject text,
  p_status text,
  p_provider_message_id text,
  p_error text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_org uuid;
begin
  select organization_id into v_org from public.offer_documents where id = p_id;
  if v_org is null or not private.is_admin(v_org) then
    raise exception 'Document not found' using errcode = 'P0002';
  end if;
  insert into public.notification_deliveries (organization_id, channel, recipient, subject, related_type, related_id, status, provider_message_id, error)
  values (v_org, 'email', left(p_recipient, 320), left(p_subject, 300), 'offer_document', p_id::text, p_status,
          left(p_provider_message_id, 200), left(p_error, 1000));
end;
$$;

-- ---------------------------------------------------------------------------
-- Signing (service_role only: called by the app server after it hashes the link's token)
-- ---------------------------------------------------------------------------

create function public.offer_for_signing(p_token_hash text)
returns table (
  id uuid, organization_id uuid, kind public.offer_document_kind, title text, body text, body_sha256 text,
  status text, issuer_name text, issuer_title text, issued_at timestamptz, expires_at timestamptz,
  signer_name text, signed_at timestamptz, declined_at timestamptz, candidate_name text, recipient_email text,
  company_name text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.offer_documents d
  set first_viewed_at = now()
  where d.token_hash = p_token_hash and d.first_viewed_at is null and d.status = 'sent' and d.expires_at > now();

  return query
  select d.id, d.organization_id, d.kind, d.title, d.body, d.body_sha256,
         case when d.status = 'sent' and d.expires_at <= now() then 'expired' else d.status::text end,
         d.issuer_name, d.issuer_title, d.issued_at, d.expires_at, d.signer_name, d.signed_at, d.declined_at,
         btrim(c.first_name || ' ' || c.last_name), d.recipient_email, co.name
  from public.offer_documents d
  join public.candidates c on c.id = d.candidate_id
  join public.companies co on co.id = d.company_id
  where d.token_hash = p_token_hash;
end;
$$;

create function public.sign_offer_document(
  p_token_hash text,
  p_signer_name text,
  p_consent boolean,
  p_body_sha256 text,
  p_ip text,
  p_user_agent text
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.offer_documents;
  v_name text := btrim(regexp_replace(coalesce(p_signer_name, ''), '\s+', ' ', 'g'));
begin
  select * into v_doc from public.offer_documents where token_hash = p_token_hash for update;
  if not found then
    raise exception 'This signing link is not valid' using errcode = 'P0002';
  end if;
  if v_doc.status <> 'sent' then
    raise exception 'This document was already %', v_doc.status using errcode = '22023';
  end if;
  if v_doc.expires_at <= now() then
    raise exception 'This signing link has expired. Ask your recruiter to send a new one.' using errcode = '22023';
  end if;
  if p_consent is not true then
    raise exception 'Agree to sign electronically to continue' using errcode = '22023';
  end if;
  if char_length(v_name) not between 2 and 120 then
    raise exception 'Type your full legal name to sign' using errcode = '22023';
  end if;
  if p_body_sha256 is distinct from v_doc.body_sha256 then
    raise exception 'The document changed while you were reading it. Reload the page and review it again.' using errcode = '22023';
  end if;

  update public.offer_documents
  set status = 'signed', signer_name = v_name, signed_at = now(),
      signer_ip = left(nullif(btrim(coalesce(p_ip, '')), ''), 64),
      signer_user_agent = left(nullif(btrim(coalesce(p_user_agent, '')), ''), 400)
  where id = v_doc.id;

  if v_doc.kind = 'contractor_agreement' then
    perform private.complete_onboarding_step(v_doc.assignment_id, 'offer_sent', 'Sent for e-signature');
    perform private.complete_onboarding_step(v_doc.assignment_id, 'contract_signed',
      'Signed electronically by ' || v_name || ' on ' || to_char(now() at time zone 'America/Chicago', 'Mon DD, YYYY'));
  end if;

  perform private.write_audit(v_doc.organization_id, 'offer_document.signed', 'offer_document', v_doc.id::text,
    jsonb_build_object('kind', v_doc.kind));
  return v_doc.id;
end;
$$;

create function public.decline_offer_document(p_token_hash text, p_reason text)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_doc public.offer_documents;
begin
  select * into v_doc from public.offer_documents where token_hash = p_token_hash for update;
  if not found then
    raise exception 'This signing link is not valid' using errcode = 'P0002';
  end if;
  if v_doc.status <> 'sent' then
    raise exception 'This document was already %', v_doc.status using errcode = '22023';
  end if;
  if v_doc.expires_at <= now() then
    raise exception 'This signing link has expired.' using errcode = '22023';
  end if;
  update public.offer_documents
  set status = 'declined', declined_at = now(), decline_reason = nullif(left(btrim(coalesce(p_reason, '')), 1000), '')
  where id = v_doc.id;
  perform private.write_audit(v_doc.organization_id, 'offer_document.declined', 'offer_document', v_doc.id::text,
    jsonb_build_object('kind', v_doc.kind));
  return v_doc.id;
end;
$$;

-- ---------------------------------------------------------------------------
-- RLS and privileges
-- ---------------------------------------------------------------------------

alter table public.offer_documents enable row level security;

create policy "Admins can view offer documents" on public.offer_documents for select to authenticated
  using ((select private.is_admin(organization_id)));

revoke all on public.offer_documents from anon, authenticated;
-- Every column except the token hash.
grant select (
  id, organization_id, kind, candidate_id, assignment_id, application_id, company_id, title, body, body_sha256, terms,
  recipient_email, status, issuer_name, issuer_title, issued_by, issued_at, expires_at, first_viewed_at, signer_name,
  signed_at, signer_ip, signer_user_agent, declined_at, decline_reason, withdrawn_at, withdrawn_by, withdraw_reason
) on public.offer_documents to authenticated;

revoke all on function
  private.offer_body_sha256(text),
  private.complete_onboarding_step(uuid, text, text),
  public.issue_offer_document(public.offer_document_kind, uuid, text, text, jsonb, text, text, integer, text),
  public.withdraw_offer_document(uuid, text),
  public.log_offer_email(uuid, text, text, text, text, text),
  public.offer_for_signing(text),
  public.sign_offer_document(text, text, boolean, text, text, text),
  public.decline_offer_document(text, text)
  from public, anon, authenticated;

grant execute on function
  public.issue_offer_document(public.offer_document_kind, uuid, text, text, jsonb, text, text, integer, text),
  public.withdraw_offer_document(uuid, text),
  public.log_offer_email(uuid, text, text, text, text, text)
  to authenticated;

grant execute on function
  public.offer_for_signing(text),
  public.sign_offer_document(text, text, boolean, text, text, text),
  public.decline_offer_document(text, text)
  to service_role;
