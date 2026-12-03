-- Run ONCE in the Supabase SQL editor (live project): adds the contractor onboarding checklist.
-- Paste this whole file (not all-migrations.sql). Expected result: "Success. No rows returned" (or a few rows from the backfill select).

-- Contractor onboarding checklist.
--
-- Every contract assignment gets a fixed checklist (offer sent → contract signed → I-9 → tax form →
-- direct deposit → background check → start date confirmed), each item with a status, a due date and
-- where the paperwork lives. The app records STATUS ONLY: SSNs, bank details and ID documents belong
-- in the payroll / employer-of-record provider, never here — a CHECK rejects SSN-shaped and long
-- digit runs in the free-text fields. An assignment can't become active until every item is done or
-- marked not needed.
--
-- Access: administrators only (like the rest of contract staffing). No direct writes.

create table public.contractor_onboarding_items (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null,
  assignment_id uuid not null references public.contract_assignments (id) on delete cascade,
  item_key text not null check (item_key in (
    'offer_sent', 'contract_signed', 'i9_verified', 'tax_form', 'direct_deposit', 'background_check', 'start_confirmed'
  )),
  sort_order smallint not null,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'done', 'not_needed')),
  due_date date,
  stored_in text check (stored_in is null or char_length(stored_in) <= 120),
  reference text check (reference is null or char_length(reference) <= 300),
  completed_at timestamptz,
  completed_by uuid references public.profiles (id) on delete set null,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now(),
  unique (assignment_id, item_key),
  check ((status = 'done') = (completed_at is not null)),
  -- Status, not secrets: no SSN-shaped values and no account/routing-number-length digit runs.
  check ((coalesce(stored_in, '') || ' ' || coalesce(reference, '')) !~ '[0-9]{3}-[0-9]{2}-[0-9]{4}'),
  check ((coalesce(stored_in, '') || ' ' || coalesce(reference, '')) !~ '[0-9]{7,}')
);

create index contractor_onboarding_assignment_idx on public.contractor_onboarding_items (assignment_id, sort_order);
create index contractor_onboarding_due_idx on public.contractor_onboarding_items (organization_id, status, due_date);

-- The standard checklist with due dates relative to the start date. Contractors paid as 1099 or
-- corp-to-corp are not employees, so the I-9 starts as "not needed" (an admin can change it).
create function private.seed_onboarding_items(p_assignment public.contract_assignments)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.contractor_onboarding_items (organization_id, assignment_id, item_key, sort_order, status, due_date)
  select p_assignment.organization_id, p_assignment.id, k.key, k.ord,
         case when k.key = 'i9_verified' and p_assignment.employment_model <> 'w2_payroll_provider' then 'not_needed' else 'not_started' end,
         p_assignment.start_date + k.offset_days
  from (values
    ('offer_sent', 1, -14),
    ('contract_signed', 2, -10),
    ('i9_verified', 3, 0),
    ('tax_form', 4, -3),
    ('direct_deposit', 5, -3),
    ('background_check', 6, -7),
    ('start_confirmed', 7, -1)
  ) as k(key, ord, offset_days)
  on conflict (assignment_id, item_key) do nothing;
$$;

create function private.create_onboarding_items()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform private.seed_onboarding_items(new);
  return null;
end;
$$;

create trigger contract_assignments_onboarding
  after insert on public.contract_assignments
  for each row execute function private.create_onboarding_items();

-- Existing assignments get the checklist too. Ones already active or finished are marked done, so
-- adding the checklist never blocks work that already started.
select private.seed_onboarding_items(a) from public.contract_assignments a;
update public.contractor_onboarding_items i
set status = 'done', completed_at = now(), reference = coalesce(reference, 'Completed before the checklist existed')
from public.contract_assignments a
where a.id = i.assignment_id and a.status in ('active', 'ended') and i.status = 'not_started';

create function public.update_onboarding_item(
  p_item_id uuid,
  p_status text,
  p_due_date date,
  p_stored_in text,
  p_reference text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item public.contractor_onboarding_items;
  v_assignment_status public.assignment_status;
begin
  select * into v_item from public.contractor_onboarding_items where id = p_item_id for update;
  if not found then
    raise exception 'Checklist item not found' using errcode = 'P0002';
  end if;
  perform private.require_admin(v_item.organization_id);
  if p_status not in ('not_started', 'in_progress', 'done', 'not_needed') then
    raise exception 'Choose a valid status' using errcode = '22023';
  end if;
  select status into v_assignment_status from public.contract_assignments where id = v_item.assignment_id;
  if v_assignment_status = 'cancelled' then
    raise exception 'This assignment was cancelled' using errcode = '22023';
  end if;

  update public.contractor_onboarding_items
  set status = p_status,
      due_date = p_due_date,
      stored_in = nullif(btrim(coalesce(p_stored_in, '')), ''),
      reference = nullif(btrim(coalesce(p_reference, '')), ''),
      completed_at = case when p_status = 'done' then coalesce(v_item.completed_at, now()) else null end,
      completed_by = case when p_status = 'done' then coalesce(v_item.completed_by, (select auth.uid())) else null end,
      updated_by = (select auth.uid()),
      updated_at = now()
  where id = p_item_id;

  perform private.write_audit(v_item.organization_id, 'onboarding.updated', 'assignment', v_item.assignment_id::text,
    jsonb_build_object('item', v_item.item_key, 'from', v_item.status, 'to', p_status));
end;
$$;

-- Same transitions as before, plus: an assignment starts only when its checklist is complete.
create or replace function public.set_assignment_status(p_assignment_id uuid, p_status public.assignment_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_a public.contract_assignments;
  v_open integer;
begin
  select * into v_a from public.contract_assignments where id = p_assignment_id for update;
  if not found then
    raise exception 'Assignment not found' using errcode = 'P0002';
  end if;
  perform private.require_admin(v_a.organization_id);
  if not (
    (v_a.status = 'pending' and p_status in ('active', 'cancelled'))
    or (v_a.status = 'active' and p_status = 'ended')
  ) then
    raise exception 'An assignment can''t move from % to %', v_a.status, p_status using errcode = '22023';
  end if;
  if p_status = 'active' then
    select count(*) into v_open
    from public.contractor_onboarding_items
    where assignment_id = p_assignment_id and status not in ('done', 'not_needed');
    if v_open > 0 then
      raise exception 'Finish the onboarding checklist first (% item% still open)', v_open, case when v_open = 1 then '' else 's' end
        using errcode = '22023';
    end if;
  end if;
  update public.contract_assignments
  set status = p_status,
      end_date = case when p_status = 'ended' then coalesce(end_date, current_date) else end_date end,
      updated_at = now()
  where id = p_assignment_id;
  perform private.write_audit(v_a.organization_id, 'assignment.status_changed', 'assignment', p_assignment_id::text,
    jsonb_build_object('from', v_a.status, 'to', p_status));
end;
$$;

alter table public.contractor_onboarding_items enable row level security;

create policy "Admins can view onboarding" on public.contractor_onboarding_items for select to authenticated
  using ((select private.is_admin(organization_id)));

revoke all on public.contractor_onboarding_items from anon, authenticated;
grant select on public.contractor_onboarding_items to authenticated;

revoke all on function
  private.seed_onboarding_items(public.contract_assignments),
  private.create_onboarding_items(),
  public.update_onboarding_item(uuid, text, date, text, text)
  from public, anon, authenticated;
grant execute on function public.update_onboarding_item(uuid, text, date, text, text) to authenticated;
