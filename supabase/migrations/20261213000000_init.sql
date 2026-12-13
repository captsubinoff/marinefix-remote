-- MarineFix Remote: initial schema
-- Roles, onboarding, cases, chat, billing, payouts, solved-case memory.
--
-- Security model (enforced here in the database, not only in the app):
--   * Every table has row level security (RLS) switched on.
--   * Case workflow changes go through the SECURITY DEFINER functions at the
--     bottom of this file. Clients cannot UPDATE cases directly, so nobody can
--     skip a step (for example approve their own PO) or forge a notification.
--   * Experts (role 'expert') can never read vessels, companies, PO/billing,
--     invoices, or the names/contacts of ship and manager users. They only see
--     an opaque vessel reference such as "V-7F3A".

create extension if not exists pgcrypto;

-- ---------------------------------------------------------------- types
create type public.app_role as enum ('ship', 'manager', 'expert', 'sa');
create type public.case_category as enum ('Technical', 'Electrical', 'IT', 'Marine');

-- ---------------------------------------------------------------- tables
create table public.settings (
  id          int primary key default 1 check (id = 1),
  rate        numeric(12,2) not null default 60,      -- hourly rate
  share       numeric(5,2)  not null default 60,      -- expert share in %
  currency    text not null default 'USD',
  gst         numeric(5,2) not null default 18,
  inv_prefix  text not null default 'MU',
  seller      jsonb not null default '{}'::jsonb,     -- invoice header, bank details
  updated_at  timestamptz not null default now()
);
insert into public.settings (id, seller) values (1, jsonb_build_object(
  'name', 'MARINER''S UPDATE', 'a1', '[Office address line 1]', 'a2', '[City, State - PIN], India',
  'gstin', '[15-digit GSTIN]', 'pan', '[PAN]', 'tel', '[+91 phone]', 'email', '[email@domain]',
  'bank', '[Bank name, Branch]', 'acno', '[Account number]', 'ifsc', '[IFSC code]', 'swift', '[SWIFT code]',
  'upi', '[UPI ID]', 'acname', 'Mariner''s Update', 'sign', '[Authorised signatory]', 'lut', '[ARN no.]',
  'city', '[City]', 'tagline', 'Remote troubleshooting • Technical • Electrical • IT • Marine'));

create table public.companies (
  id          uuid primary key default gen_random_uuid(),
  name        text not null,
  billing_a1  text not null default '',
  billing_a2  text not null default '',
  gstin       text not null default '',
  state_code  text not null default '',
  email       text not null default '',
  phone       text not null default '',
  status      text not null default 'Pending' check (status in ('Pending', 'Approved', 'Rejected')),
  created_by  uuid,
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);
create unique index companies_name_uq on public.companies (lower(name));

create table public.vessels (
  id          uuid primary key default gen_random_uuid(),
  imo         text not null unique check (imo ~ '^[0-9]{7}$'),   -- records are keyed by IMO
  name        text not null,
  flag        text not null default '',
  company_id  uuid not null references public.companies(id),
  join_code   text not null unique check (join_code ~ '^[A-Z0-9]{6}$'),
  created_at  timestamptz not null default now(),
  updated_at  timestamptz not null default now()
);

create table public.profiles (
  id            uuid primary key,              -- = auth.users.id
  role          public.app_role not null,
  full_name     text not null,
  title         text not null default '',      -- rank or job title
  company_id    uuid references public.companies(id),
  vessel_id     uuid references public.vessels(id),
  category      public.case_category,          -- experts only
  availability  text not null default 'Active' check (availability in ('Active', 'Not available')),
  status        text not null default 'active' check (status in ('active', 'suspended', 'disabled')),
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now(),
  check (role <> 'expert' or category is not null)
);

-- Contact details live apart so they can be hidden from experts and crews.
create table public.profile_contacts (
  id     uuid primary key references public.profiles(id) on delete cascade,
  email  text not null default '',
  phone  text not null default ''
);

create table public.cases (
  id                uuid primary key,          -- created on the device (works offline)
  no                bigint generated always as identity (start with 1001) unique,
  category          public.case_category not null,
  equipment         text not null,
  eq_type           text not null default 'Other',
  description       text not null,
  status            text not null default 'New' check (status in (
                      'New', 'Assigned', 'Quoted', 'Quote sent', 'PO submitted', 'Approved',
                      'Connect requested', 'In chat', 'Resolved', 'Invoiced', 'Paid')),
  vessel_id         uuid not null references public.vessels(id),
  company_id        uuid not null references public.companies(id),
  vessel_ref        text not null,             -- masked label shown to experts
  raised_by         uuid not null references public.profiles(id),
  raised_by_role    public.app_role not null,
  expert_id         uuid references public.profiles(id),
  quote             jsonb,                     -- {mode:'hour'|'task', hours, amount, note}
  timer_total_ms    bigint not null default 0,
  timer_started_at  timestamptz,               -- not null while the timer runs
  report            jsonb,                     -- final report
  feedback_asked    boolean not null default false,
  feedback          jsonb,                     -- {stars, text}
  created_at        timestamptz not null default now(),
  updated_at        timestamptz not null default now()
);
create index cases_vessel_idx on public.cases (vessel_id);
create index cases_company_idx on public.cases (company_id);
create index cases_expert_idx on public.cases (expert_id);
create index cases_updated_idx on public.cases (updated_at);

-- PO, billing and invoice: never visible to experts.
create table public.case_billing (
  case_id     uuid primary key references public.cases(id) on delete cascade,
  po          jsonb,
  invoice     jsonb,
  invoice_no  text unique,
  paid_at     timestamptz,
  updated_at  timestamptz not null default now()
);

create table public.case_log (
  id              bigint generated always as identity primary key,
  case_id         uuid not null references public.cases(id) on delete cascade,
  text            text not null,
  expert_visible  boolean not null default true,
  created_at      timestamptz not null default now()
);
create index case_log_case_idx on public.case_log (case_id);

create table public.attachments (
  id              uuid primary key,
  case_id         uuid not null references public.cases(id) on delete cascade,
  n               int not null,                -- the high-contrast number shown in chat
  kind            text not null check (kind in ('img', 'video', 'audio', 'file', 'report', 'final', 'invoice', 'history')),
  name            text not null default '',
  storage_path    text,                        -- object in the case-files bucket
  mime            text not null default '',
  expert_visible  boolean not null default true,
  created_by      uuid not null references public.profiles(id),
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now(),
  unique (case_id, n)
);

create table public.messages (
  id            uuid primary key,              -- created on the device (safe to resend)
  case_id       uuid not null references public.cases(id) on delete cascade,
  channel       text not null default 'main' check (channel in ('main', 'mgr', 'sa')),
  sender_id     uuid references public.profiles(id),
  sender_role   public.app_role,
  kind          text not null default 'text' check (kind in ('text', 'sys', 'fb')),
  body          text not null default '',
  attachment_n  int,
  voice         boolean not null default false,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index messages_case_idx on public.messages (case_id, created_at);
create index messages_updated_idx on public.messages (updated_at);

create table public.notifications (
  id            uuid primary key default gen_random_uuid(),
  recipient_id  uuid not null references public.profiles(id) on delete cascade,
  case_id       uuid references public.cases(id) on delete cascade,
  case_no       bigint,
  text          text not null,
  read_at       timestamptz,
  created_at    timestamptz not null default now(),
  updated_at    timestamptz not null default now()
);
create index notifications_recipient_idx on public.notifications (recipient_id, created_at desc);

create table public.payouts (
  case_id         uuid primary key references public.cases(id) on delete cascade,
  expert_id       uuid not null references public.profiles(id),
  amount          numeric(12,2) not null,
  share           numeric(5,2) not null,
  currency        text not null,
  status          text not null default 'Pending' check (status in ('Pending', 'Sent', 'Settled')),
  signed_name     text,
  signature_path  text,
  signed_at       timestamptz,
  updated_at      timestamptz not null default now()
);

-- Solved-case memory: masked, so experts and the AI assistant can learn from it.
create table public.case_memory (
  case_id     uuid primary key references public.cases(id) on delete cascade,
  case_no     bigint not null,
  category    public.case_category not null,
  eq_type     text not null,
  equipment   text not null,
  problem     text not null default '',
  cause       text not null default '',
  action      text not null default '',
  keywords    text[] not null default '{}',
  expert_id   uuid,
  updated_at  timestamptz not null default now()
);

create table public.push_subscriptions (
  endpoint    text primary key,
  user_id     uuid not null references public.profiles(id) on delete cascade,
  p256dh      text not null,
  auth        text not null,
  created_at  timestamptz not null default now()
);

-- ---------------------------------------------------------------- updated_at
create or replace function public.touch_updated_at() returns trigger
language plpgsql as $$ begin new.updated_at := now(); return new; end $$;

do $$ declare t text; begin
  foreach t in array array['settings','companies','vessels','profiles','cases','case_billing',
                           'attachments','messages','notifications','payouts','case_memory'] loop
    execute format('create trigger %I before update on public.%I for each row execute function public.touch_updated_at()', t || '_touch', t);
  end loop;
end $$;

-- ---------------------------------------------------------------- helpers
create or replace function public.me() returns public.profiles
language sql stable security definer set search_path = public as $$
  select * from public.profiles where id = auth.uid() and status = 'active'
$$;

create or replace function public.my_role() returns public.app_role
language sql stable security definer set search_path = public as $$
  select role from public.profiles where id = auth.uid() and status = 'active'
$$;

create or replace function public.is_sa() returns boolean
language sql stable security definer set search_path = public as $$
  select coalesce(public.my_role() = 'sa', false)
$$;

create or replace function public.can_see_case(p_case uuid) returns boolean
language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.cases c, public.profiles p
    where c.id = p_case and p.id = auth.uid() and p.status = 'active' and (
         p.role = 'sa'
      or (p.role = 'expert'  and c.expert_id = p.id)
      or (p.role = 'ship'    and c.vessel_id = p.vessel_id)
      or (p.role = 'manager' and c.company_id = p.company_id)))
$$;

-- Which chat channels a role may use: main = everyone on the case,
-- mgr = ship <-> manager (private), sa = ship <-> super admin (private).
create or replace function public.can_use_channel(p_channel text) returns boolean
language sql stable security definer set search_path = public as $$
  select case public.my_role()
    when 'ship'    then p_channel in ('main', 'mgr', 'sa')
    when 'manager' then p_channel in ('main', 'mgr')
    when 'sa'      then p_channel in ('main', 'sa')
    when 'expert'  then p_channel = 'main'
    else false end
$$;

create or replace function public.step_idx(p_status text) returns int
language sql immutable as $$
  select array_position(array['New','Assigned','Quoted','Quote sent','PO submitted','Approved',
    'Connect requested','In chat','Resolved','Invoiced','Paid'], p_status) - 1
$$;

-- Server-side notification (clients cannot insert notifications themselves).
create or replace function public._notify(p_to uuid, p_case public.cases, p_text text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (recipient_id, case_id, case_no, text)
  select p_to, p_case.id, p_case.no, p_text where p_to is not null
$$;

create or replace function public._notify_role(p_role public.app_role, p_case public.cases, p_text text) returns void
language sql security definer set search_path = public as $$
  insert into public.notifications (recipient_id, case_id, case_no, text)
  select p.id, p_case.id, p_case.no, p_text from public.profiles p
  where p.status = 'active' and p.role = p_role and (
       p_role = 'sa'
    or (p_role = 'ship'    and p.vessel_id  = p_case.vessel_id)
    or (p_role = 'manager' and p.company_id = p_case.company_id))
$$;

create or replace function public._log(p_case uuid, p_text text, p_expert_visible boolean default true) returns void
language sql security definer set search_path = public as $$
  insert into public.case_log (case_id, text, expert_visible) values (p_case, p_text, p_expert_visible)
$$;

create or replace function public._sys(p_case uuid, p_text text) returns void
language sql security definer set search_path = public as $$
  insert into public.messages (id, case_id, channel, kind, body) values (gen_random_uuid(), p_case, 'main', 'sys', p_text)
$$;

-- Lock a case row and check the caller may act on it.
create or replace function public._case_for(p_case uuid, p_roles public.app_role[], p_status text[]) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases; r public.app_role := public.my_role();
begin
  if r is null then raise exception 'Not signed in or account not active' using errcode = '42501'; end if;
  if not (r = any(p_roles)) then raise exception 'Your role cannot do this' using errcode = '42501'; end if;
  if not public.can_see_case(p_case) then raise exception 'Case not found' using errcode = '42501'; end if;
  select * into c from public.cases where id = p_case for update;
  if p_status is not null and not (c.status = any(p_status)) then
    raise exception 'Case #% is %, so this step is not possible now', c.no, c.status using errcode = 'P0001';
  end if;
  return c;
end $$;

-- ---------------------------------------------------------------- RLS
alter table public.settings           enable row level security;
alter table public.companies          enable row level security;
alter table public.vessels            enable row level security;
alter table public.profiles           enable row level security;
alter table public.profile_contacts   enable row level security;
alter table public.cases              enable row level security;
alter table public.case_billing       enable row level security;
alter table public.case_log           enable row level security;
alter table public.attachments        enable row level security;
alter table public.messages           enable row level security;
alter table public.notifications      enable row level security;
alter table public.payouts            enable row level security;
alter table public.case_memory        enable row level security;
alter table public.push_subscriptions enable row level security;

-- settings: everyone signed in reads (rates and invoice header); only SA writes.
create policy settings_read on public.settings for select to authenticated using (true);
create policy settings_sa   on public.settings for update to authenticated using (public.is_sa()) with check (public.is_sa());

-- companies: SA all; managers and crew their own. Experts: nothing.
create policy companies_read on public.companies for select to authenticated using (
  public.is_sa() or id = (public.me()).company_id);
create policy companies_sa on public.companies for update to authenticated using (public.is_sa()) with check (public.is_sa());

-- vessels: SA all; manager their company's; ship their own. Experts: nothing.
create policy vessels_read on public.vessels for select to authenticated using (
  public.is_sa()
  or (public.my_role() = 'manager' and company_id = (public.me()).company_id)
  or (public.my_role() = 'ship' and id = (public.me()).vessel_id));
create policy vessels_sa on public.vessels for update to authenticated using (public.is_sa()) with check (public.is_sa());

-- profiles: self; SA all; managers see their company; ship sees own vessel crew;
-- everyone sees SA profiles; ship and manager see the expert assigned to their cases.
-- Experts never see ship or manager profiles.
create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.is_sa()
  or role = 'sa'
  or (public.my_role() = 'manager' and company_id = (public.me()).company_id and role in ('manager', 'ship'))
  or (public.my_role() = 'ship' and vessel_id = (public.me()).vessel_id and role = 'ship')
  or (role = 'expert' and public.my_role() in ('ship', 'manager') and exists (
        select 1 from public.cases c where c.expert_id = profiles.id and public.can_see_case(c.id))));
create policy profiles_sa on public.profiles for update to authenticated using (public.is_sa()) with check (public.is_sa());

-- contacts: self, SA, and a manager for people in their own company.
create policy contacts_read on public.profile_contacts for select to authenticated using (
  id = auth.uid() or public.is_sa()
  or (public.my_role() = 'manager' and exists (
        select 1 from public.profiles p where p.id = profile_contacts.id and p.company_id = (public.me()).company_id)));
create policy contacts_self on public.profile_contacts for update to authenticated
  using (id = auth.uid() or public.is_sa()) with check (id = auth.uid() or public.is_sa());

-- cases: read only (all writes go through the functions below).
create policy cases_read on public.cases for select to authenticated using (public.can_see_case(id));

create policy billing_read on public.case_billing for select to authenticated using (
  public.my_role() in ('sa', 'ship', 'manager') and public.can_see_case(case_id));

create policy log_read on public.case_log for select to authenticated using (
  public.can_see_case(case_id) and (expert_visible or public.my_role() <> 'expert'));

create policy att_read on public.attachments for select to authenticated using (
  public.can_see_case(case_id) and (expert_visible or public.my_role() <> 'expert'));

create policy msg_read on public.messages for select to authenticated using (
  public.can_see_case(case_id) and public.can_use_channel(channel));
-- Messages are inserted directly (so they can be queued offline), but only as
-- yourself, on a case you can see, in a channel you may use, once chat is open.
create policy msg_insert on public.messages for insert to authenticated with check (
  sender_id = auth.uid()
  and sender_role = public.my_role()
  and kind = 'text'
  and public.can_see_case(case_id)
  and public.can_use_channel(channel)
  and exists (select 1 from public.cases c where c.id = case_id and public.step_idx(c.status) >= public.step_idx('In chat')));

create policy notif_read on public.notifications for select to authenticated using (recipient_id = auth.uid());
create policy notif_mark on public.notifications for update to authenticated
  using (recipient_id = auth.uid()) with check (recipient_id = auth.uid());

create policy payouts_read on public.payouts for select to authenticated using (
  expert_id = auth.uid() or public.is_sa());

create policy memory_read on public.case_memory for select to authenticated using (
  public.my_role() in ('sa', 'expert'));

create policy push_own on public.push_subscriptions for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Only allow the columns a recipient may change on a notification.
revoke update on public.notifications from authenticated;
grant update (read_at) on public.notifications to authenticated;
revoke update on public.profile_contacts from authenticated;
grant update (email, phone) on public.profile_contacts to authenticated;

-- ---------------------------------------------------------------- triggers
-- New chat message: notify the other people on the case.
create or replace function public._on_message() returns trigger
language plpgsql security definer set search_path = public as $$
declare c public.cases; r public.app_role := new.sender_role;
begin
  if new.kind <> 'text' then return new; end if;
  select * into c from public.cases where id = new.case_id;
  update public.cases set updated_at = now() where id = new.case_id;
  if new.channel = 'main' then
    if r <> 'ship'   then perform public._notify_role('ship', c, format('New message on case #%s', c.no)); end if;
    if r <> 'expert' then perform public._notify(c.expert_id, c, format('New message on case #%s', c.no)); end if;
  elsif new.channel = 'mgr' then
    perform public._notify_role(case when r = 'ship' then 'manager'::public.app_role else 'ship' end, c,
                                format('Private message on case #%s', c.no));
  elsif new.channel = 'sa' then
    perform public._notify_role(case when r = 'ship' then 'sa'::public.app_role else 'ship' end, c,
                                format('Private message on case #%s', c.no));
  end if;
  return new;
end $$;
create trigger messages_notify after insert on public.messages for each row execute function public._on_message();

-- ---------------------------------------------------------------- onboarding
create or replace function public.gen_join_code() returns text
language plpgsql as $$
declare chars text := 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; c text;
begin
  loop
    c := '';
    for i in 1..6 loop c := c || substr(chars, 1 + floor(random() * length(chars))::int, 1); end loop;
    exit when not exists (select 1 from public.vessels where join_code = c);
  end loop;
  return c;
end $$;

-- A newly signed-up manager registers their company (waits for SA approval).
create or replace function public.register_company(
  p_full_name text, p_title text, p_phone text,
  p_company text, p_a1 text, p_a2 text, p_gstin text, p_state text) returns uuid
language plpgsql security definer set search_path = public as $$
declare co uuid; em text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  if exists (select 1 from public.profiles where id = auth.uid()) then
    raise exception 'This account is already registered' using errcode = 'P0001'; end if;
  if coalesce(trim(p_full_name), '') = '' or coalesce(trim(p_company), '') = '' or coalesce(trim(p_a1), '') = '' then
    raise exception 'Name, company and address are required' using errcode = 'P0001'; end if;
  if exists (select 1 from public.companies where lower(name) = lower(trim(p_company))) then
    raise exception 'That company is already registered. Ask its manager or MarineFix Control to add you.' using errcode = 'P0001'; end if;
  select email into em from auth.users where id = auth.uid();
  insert into public.companies (name, billing_a1, billing_a2, gstin, state_code, email, phone, created_by)
    values (trim(p_company), p_a1, coalesce(p_a2, ''), coalesce(p_gstin, ''), coalesce(p_state, ''), coalesce(em, ''), coalesce(p_phone, ''), auth.uid())
    returning id into co;
  insert into public.profiles (id, role, full_name, title, company_id) values (auth.uid(), 'manager', trim(p_full_name), coalesce(p_title, ''), co);
  insert into public.profile_contacts (id, email, phone) values (auth.uid(), coalesce(em, ''), coalesce(p_phone, ''));
  insert into public.notifications (recipient_id, text)
    select id, format('New company registration: %s', trim(p_company)) from public.profiles where role = 'sa' and status = 'active';
  return co;
end $$;

-- Crew join a vessel with the 6-character code from their manager.
create or replace function public.join_vessel(p_code text, p_full_name text, p_rank text, p_phone text) returns uuid
language plpgsql security definer set search_path = public as $$
declare v public.vessels; em text;
begin
  if auth.uid() is null then raise exception 'Sign in first' using errcode = '42501'; end if;
  select v2.* into v from public.vessels v2 join public.companies co on co.id = v2.company_id
   where v2.join_code = upper(trim(p_code)) and co.status = 'Approved';
  if v.id is null then raise exception 'Code not recognised. Check with your manager.' using errcode = 'P0001'; end if;
  select email into em from auth.users where id = auth.uid();
  if exists (select 1 from public.profiles where id = auth.uid()) then
    -- an existing ship user moving to another vessel
    update public.profiles set vessel_id = v.id, company_id = v.company_id
     where id = auth.uid() and role = 'ship';
    if not found then raise exception 'Only crew accounts can join a vessel' using errcode = 'P0001'; end if;
  else
    if coalesce(trim(p_full_name), '') = '' then raise exception 'Name is required' using errcode = 'P0001'; end if;
    insert into public.profiles (id, role, full_name, title, company_id, vessel_id)
      values (auth.uid(), 'ship', trim(p_full_name), coalesce(p_rank, ''), v.company_id, v.id);
    insert into public.profile_contacts (id, email, phone) values (auth.uid(), coalesce(em, ''), coalesce(p_phone, ''));
  end if;
  insert into public.notifications (recipient_id, text)
    select id, format('%s joined %s', trim(p_full_name), v.name) from public.profiles
     where role = 'manager' and company_id = v.company_id and status = 'active';
  return v.id;
end $$;

create or replace function public.add_vessel(p_imo text, p_name text, p_flag text) returns public.vessels
language plpgsql security definer set search_path = public as $$
declare m public.profiles := public.me(); v public.vessels;
begin
  if m.role is distinct from 'manager' then raise exception 'Only managers add vessels' using errcode = '42501'; end if;
  if not exists (select 1 from public.companies where id = m.company_id and status = 'Approved') then
    raise exception 'Your company is waiting for approval' using errcode = 'P0001'; end if;
  if exists (select 1 from public.vessels where imo = trim(p_imo)) then
    raise exception 'A vessel with IMO % is already registered. Ask MarineFix Control to transfer it.', trim(p_imo) using errcode = 'P0001'; end if;
  insert into public.vessels (imo, name, flag, company_id, join_code)
    values (trim(p_imo), trim(p_name), coalesce(p_flag, ''), m.company_id, public.gen_join_code()) returning * into v;
  return v;
end $$;

create or replace function public.new_join_code(p_vessel uuid) returns text
language plpgsql security definer set search_path = public as $$
declare code text := public.gen_join_code();
begin
  update public.vessels set join_code = code
   where id = p_vessel and (public.is_sa() or (public.my_role() = 'manager' and company_id = (public.me()).company_id));
  if not found then raise exception 'Vessel not found' using errcode = '42501'; end if;
  return code;
end $$;

-- Manager removes a crew member from a vessel (they can rejoin with a new code).
create or replace function public.remove_crew(p_user uuid) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set vessel_id = null
   where id = p_user and role = 'ship'
     and (public.is_sa() or (public.my_role() = 'manager' and company_id = (public.me()).company_id));
  if not found then raise exception 'Crew member not found' using errcode = '42501'; end if;
end $$;

create or replace function public.set_company_status(p_company uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_sa() then raise exception 'Super admin only' using errcode = '42501'; end if;
  update public.companies set status = p_status where id = p_company;
  insert into public.notifications (recipient_id, text)
    select p.id, case p_status when 'Approved' then 'Your company is approved. You can now add vessels.'
                                else 'Your company registration was not approved.' end
      from public.profiles p where p.company_id = p_company and p.role = 'manager';
end $$;

-- SA moves a vessel (by IMO) to another company; history stays with the IMO.
create or replace function public.transfer_vessel(p_vessel uuid, p_company uuid, p_name text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_sa() then raise exception 'Super admin only' using errcode = '42501'; end if;
  update public.vessels set company_id = p_company, name = coalesce(nullif(trim(p_name), ''), name),
         join_code = public.gen_join_code() where id = p_vessel;
  update public.profiles set vessel_id = null where vessel_id = p_vessel and role = 'ship';
end $$;

-- Experts are created by the invite-expert edge function (service role) which
-- calls this after the auth user exists.
create or replace function public.create_expert_profile(p_user uuid, p_name text, p_category public.case_category, p_email text, p_phone text) returns void
language plpgsql security definer set search_path = public as $$
begin
  insert into public.profiles (id, role, full_name, category) values (p_user, 'expert', p_name, p_category)
    on conflict (id) do update set full_name = excluded.full_name, category = excluded.category;
  insert into public.profile_contacts (id, email, phone) values (p_user, coalesce(p_email, ''), coalesce(p_phone, ''))
    on conflict (id) do update set email = excluded.email, phone = excluded.phone;
end $$;

-- Suspend or disable an account. Re-activating needs the super admin.
create or replace function public.set_account_status(p_user uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_sa() then raise exception 'Super admin only' using errcode = '42501'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own account' using errcode = 'P0001'; end if;
  update public.profiles set status = p_status where id = p_user;
end $$;

create or replace function public.set_availability(p_availability text) returns void
language plpgsql security definer set search_path = public as $$
begin
  update public.profiles set availability = p_availability where id = auth.uid() and role = 'expert';
end $$;

-- One-off bootstrap, run once in the Supabase SQL editor after Captain signs up:
--   select public.make_super_admin('captain@example.com', 'Captain');
create or replace function public.make_super_admin(p_email text, p_name text) returns void
language plpgsql security definer set search_path = public as $$
declare u uuid;
begin
  select id into u from auth.users where lower(email) = lower(p_email);
  if u is null then raise exception 'No signed-up user with email %', p_email; end if;
  insert into public.profiles (id, role, full_name) values (u, 'sa', p_name)
    on conflict (id) do update set role = 'sa', status = 'active';
  insert into public.profile_contacts (id, email) values (u, p_email) on conflict (id) do nothing;
end $$;
revoke execute on function public.make_super_admin(text, text) from public, anon, authenticated;
-- Only the invite-expert edge function (service role) may create experts.
revoke execute on function public.create_expert_profile(uuid, text, public.case_category, text, text) from public, anon, authenticated;
grant execute on function public.create_expert_profile(uuid, text, public.case_category, text, text) to service_role;

-- ---------------------------------------------------------------- case workflow
-- Every function below is safe to call twice (offline replay): it either
-- does the step or fails because the case has already moved on.

create or replace function public.create_case(
  p_id uuid, p_category public.case_category, p_equipment text, p_eq_type text,
  p_description text, p_vessel uuid default null) returns public.cases
language plpgsql security definer set search_path = public as $$
declare m public.profiles := public.me(); v public.vessels; c public.cases;
begin
  select * into c from public.cases where id = p_id;
  if c.id is not null then
    if c.raised_by <> auth.uid() then raise exception 'Case id already used' using errcode = '42501'; end if;
    return c;                                                -- replayed from the offline queue
  end if;
  if m.role = 'ship' then
    select * into v from public.vessels where id = m.vessel_id;
  elsif m.role = 'manager' then
    select * into v from public.vessels where id = p_vessel and company_id = m.company_id;
  else
    raise exception 'Only ship and manager users raise cases' using errcode = '42501';
  end if;
  if v.id is null then raise exception 'Choose one of your vessels' using errcode = 'P0001'; end if;
  if coalesce(trim(p_description), '') = '' or coalesce(trim(p_equipment), '') = '' then
    raise exception 'Describe the equipment and the problem' using errcode = 'P0001'; end if;
  insert into public.cases (id, category, equipment, eq_type, description, vessel_id, company_id, vessel_ref, raised_by, raised_by_role)
    values (p_id, p_category, trim(p_equipment), coalesce(nullif(p_eq_type, ''), 'Other'), trim(p_description),
            v.id, v.company_id, 'V-' || upper(substr(md5(v.id::text), 1, 4)), m.id, m.role)
    returning * into c;
  insert into public.case_billing (case_id) values (c.id);
  -- the trouble report itself is attachment no. 1 in the chat
  insert into public.attachments (id, case_id, n, kind, name, created_by)
    values (gen_random_uuid(), c.id, 1, 'report', 'Trouble report', m.id);
  perform public._log(c.id, format('Case raised by %s', m.full_name), false);
  perform public._log(c.id, 'Case raised', true);
  perform public._notify_role('sa', c, format('New %s case #%s: %s', c.category, c.no, c.equipment));
  if m.role = 'ship' then
    perform public._notify_role('manager', c, format('%s raised case #%s: %s', v.name, c.no, c.equipment));
  end if;
  return c;
end $$;

create or replace function public.assign_expert(p_case uuid, p_expert uuid) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['sa']::public.app_role[],
          array['New','Assigned','Quoted','Quote sent','PO submitted','Approved','Connect requested','In chat']);
        e public.profiles; first boolean := c.expert_id is null;
begin
  select * into e from public.profiles where id = p_expert and role = 'expert' and status = 'active';
  if e.id is null then raise exception 'Expert not found or suspended' using errcode = 'P0001'; end if;
  update public.cases set expert_id = e.id, status = case when status = 'New' then 'Assigned' else status end
    where id = c.id returning * into c;
  perform public._log(c.id, format('%s to %s', case when first then 'Assigned' else 'Reassigned' end, e.full_name), false);
  perform public._notify(e.id, c, format('%s %s case #%s: please %s', case when first then 'New' else 'Reassigned' end,
          c.category, c.no, case when c.status = 'Assigned' then 'send a quote' else 'pick up the case' end));
  if not first then perform public._sys(c.id, format('Expert changed to another %s expert', c.category)); end if;
  return c;
end $$;

create or replace function public.submit_quote(p_case uuid, p_mode text, p_hours numeric, p_amount numeric, p_note text) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['expert']::public.app_role[], array['Assigned']);
        rate numeric := (select rate from public.settings where id = 1); q jsonb;
begin
  if p_mode = 'hour' and coalesce(p_hours, 0) <= 0 then raise exception 'Enter estimated hours' using errcode = 'P0001'; end if;
  if p_mode = 'task' and coalesce(p_amount, 0) <= 0 then raise exception 'Enter the task price' using errcode = 'P0001'; end if;
  if p_mode not in ('hour', 'task') then raise exception 'Unknown quote type' using errcode = 'P0001'; end if;
  q := jsonb_build_object('mode', p_mode, 'hours', p_hours, 'rate', rate,
        'amount', case when p_mode = 'task' then p_amount else round(rate * p_hours, 2) end, 'note', coalesce(p_note, ''));
  update public.cases set quote = q, status = 'Quoted' where id = c.id returning * into c;
  perform public._log(c.id, 'Quote submitted by expert');
  perform public._notify_role('sa', c, format('Quote received for case #%s', c.no));
  return c;
end $$;

create or replace function public.send_quote(p_case uuid) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['sa']::public.app_role[], array['Quoted']);
begin
  update public.cases set status = 'Quote sent' where id = c.id returning * into c;
  perform public._log(c.id, 'Quote sent to vessel and manager');
  perform public._notify_role('ship', c, format('Quote ready for case #%s: enter PO to proceed', c.no));
  perform public._notify_role('manager', c, format('Quote ready for case #%s', c.no));
  return c;
end $$;

create or replace function public.submit_po(p_case uuid, p_po jsonb) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['ship','manager']::public.app_role[], array['Quote sent']);
begin
  if coalesce(p_po->>'no', '') = '' or coalesce(p_po->>'client', '') = '' or coalesce(p_po->>'a1', '') = '' then
    raise exception 'PO number, company and address are required' using errcode = 'P0001'; end if;
  update public.case_billing set po = p_po || jsonb_build_object('by', auth.uid(), 'at', now()) where case_id = c.id;
  update public.cases set status = 'PO submitted' where id = c.id returning * into c;
  perform public._log(c.id, format('PO %s submitted by %s', p_po->>'no', (public.me()).full_name), false);
  perform public._log(c.id, 'Client accepted the quote', true);
  perform public._notify_role('sa', c, format('PO %s submitted for case #%s', p_po->>'no', c.no));
  return c;
end $$;

create or replace function public.approve_po(p_case uuid) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['sa']::public.app_role[], array['PO submitted']);
begin
  update public.cases set status = 'Approved' where id = c.id returning * into c;
  perform public._log(c.id, 'PO approved, Connect enabled');
  perform public._notify_role('ship', c, format('Case #%s approved. Press Connect to start', c.no));
  perform public._notify(c.expert_id, c, format('Case #%s approved. Ship will connect soon', c.no));
  return c;
end $$;

create or replace function public.request_connect(p_case uuid) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['ship']::public.app_role[], array['Approved']);
        e public.profiles;
begin
  select * into e from public.profiles where id = c.expert_id;
  update public.cases set status = 'Connect requested' where id = c.id returning * into c;
  perform public._log(c.id, 'Ship pressed Connect');
  perform public._notify(c.expert_id, c, format('Ship wants to connect on case #%s', c.no));
  if e.availability <> 'Active' or e.status <> 'active' then
    perform public._notify_role('sa', c, format('Ship pressed Connect on #%s but %s is not available. Please reassign.', c.no, e.full_name));
  end if;
  return c;
end $$;

create or replace function public.accept_connect(p_case uuid) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['expert']::public.app_role[], array['Connect requested']);
begin
  update public.cases set status = 'In chat', timer_started_at = now() where id = c.id returning * into c;
  perform public._log(c.id, 'Expert accepted, chat opened, timer started');
  perform public._sys(c.id, 'Chat opened. Trouble report attached as no. 1. Timer started.');
  perform public._notify_role('ship', c, format('Expert connected on case #%s', c.no));
  perform public._notify_role('manager', c, format('Expert connected on case #%s', c.no));
  return c;
end $$;

create or replace function public.set_timer(p_case uuid, p_run boolean) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['expert','sa']::public.app_role[], array['In chat']);
begin
  if p_run and c.timer_started_at is null then
    update public.cases set timer_started_at = now() where id = c.id returning * into c;
    perform public._sys(c.id, 'Timer resumed');
  elsif not p_run and c.timer_started_at is not null then
    update public.cases set timer_total_ms = timer_total_ms + (extract(epoch from now() - timer_started_at) * 1000)::bigint,
           timer_started_at = null where id = c.id returning * into c;
    perform public._sys(c.id, 'Timer paused');
  end if;
  return c;
end $$;

create or replace function public.resolve_case(p_case uuid) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['expert','ship','sa']::public.app_role[], array['In chat']);
        r public.app_role := public.my_role();
begin
  update public.cases set status = 'Resolved',
         timer_total_ms = timer_total_ms + coalesce((extract(epoch from now() - timer_started_at) * 1000)::bigint, 0),
         timer_started_at = null
   where id = c.id returning * into c;
  perform public._log(c.id, format('Marked resolved by %s', case r when 'expert' then 'expert' when 'ship' then 'ship' else 'MarineFix Control' end));
  perform public._sys(c.id, 'Case marked resolved. Timer stopped.');
  perform public._notify_role('sa', c, format('Case #%s resolved', c.no));
  if r <> 'expert' then perform public._notify(c.expert_id, c, format('Case #%s marked resolved', c.no)); end if;
  return c;
end $$;

-- Final report by the expert (SA may edit). Also writes the solved-case memory.
create or replace function public.submit_report(p_case uuid, p_report jsonb) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['expert','sa']::public.app_role[], array['Resolved','Invoiced','Paid']);
        words text[]; was_new boolean := c.report is null;
begin
  if coalesce(p_report->>'problem', '') = '' or coalesce(p_report->>'action', '') = '' then
    raise exception 'Fill in the problem and the action taken' using errcode = 'P0001'; end if;
  update public.cases set report = p_report where id = c.id returning * into c;
  perform public._log(c.id, case when was_new then 'Final report submitted' else 'Final report updated' end);
  select coalesce(array_agg(distinct w), '{}') into words from regexp_split_to_table(
    lower(concat_ws(' ', c.equipment, c.eq_type, c.description, p_report->>'problem', p_report->>'cause', p_report->>'action')), '[^a-z0-9]+') w
    where length(w) > 2;
  insert into public.case_memory (case_id, case_no, category, eq_type, equipment, problem, cause, action, keywords, expert_id)
    values (c.id, c.no, c.category, c.eq_type, c.equipment, p_report->>'problem', coalesce(p_report->>'cause', ''), p_report->>'action', words, c.expert_id)
    on conflict (case_id) do update set problem = excluded.problem, cause = excluded.cause, action = excluded.action, keywords = excluded.keywords;
  perform public._notify_role('sa', c, format('Final report ready for case #%s', c.no));
  return c;
end $$;

create or replace function public.ask_feedback(p_case uuid) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['expert','sa']::public.app_role[], array['Resolved','Invoiced','Paid']);
begin
  if c.feedback_asked then return c; end if;
  update public.cases set feedback_asked = true where id = c.id returning * into c;
  insert into public.messages (id, case_id, channel, kind, body, sender_id, sender_role)
    values (gen_random_uuid(), c.id, 'main', 'fb', 'Feedback form', auth.uid(), public.my_role());
  perform public._notify_role('ship', c, format('Please give feedback on case #%s', c.no));
  return c;
end $$;

create or replace function public.submit_feedback(p_case uuid, p_stars int, p_text text) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['ship']::public.app_role[], array['Resolved','Invoiced','Paid']);
begin
  if p_stars not between 1 and 5 then raise exception 'Choose 1 to 5 stars' using errcode = 'P0001'; end if;
  update public.cases set feedback = jsonb_build_object('stars', p_stars, 'text', coalesce(p_text, ''), 'at', now())
   where id = c.id returning * into c;
  perform public._log(c.id, format('Feedback received: %s stars', p_stars));
  perform public._notify_role('sa', c, format('Feedback on case #%s: %s stars', c.no, p_stars));
  perform public._notify(c.expert_id, c, format('Feedback on case #%s: %s stars', c.no, p_stars));
  return c;
end $$;

-- Invoice totals, same rules as the prototype and model-invoice.xlsx.
create or replace function public.invoice_taxable(p_inv jsonb) returns numeric
language sql immutable as $$
  select coalesce(sum(coalesce((l->>'q')::numeric, 0) * coalesce((l->>'r')::numeric, 0)), 0)
         - coalesce((p_inv->>'discount')::numeric, 0)
  from jsonb_array_elements(coalesce(p_inv->'lines', '[]'::jsonb)) l
$$;

-- Indian financial year label, e.g. 2026-27 (April to March).
create or replace function public.fy_label(d date) returns text
language sql immutable as $$
  select case when extract(month from d) >= 4
    then extract(year from d)::int || '-' || right((extract(year from d)::int + 1)::text, 2)
    else (extract(year from d)::int - 1) || '-' || right(extract(year from d)::text, 2) end
$$;

create or replace function public.save_invoice(p_case uuid, p_invoice jsonb) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['sa']::public.app_role[], array['Resolved','Invoiced','Paid']);
        b public.case_billing; inv jsonb := p_invoice; no text; fy text; n int; an int;
begin
  if jsonb_array_length(coalesce(p_invoice->'lines', '[]'::jsonb)) = 0 then
    raise exception 'Add at least one service line' using errcode = 'P0001'; end if;
  select * into b from public.case_billing where case_id = c.id for update;
  if b.invoice_no is null then
    fy := public.fy_label(coalesce((p_invoice->>'date')::date, current_date));
    select count(*) + 1 into n from public.case_billing where invoice_no like '%/' || fy || '/%';
    no := coalesce(nullif(p_invoice->>'no', ''),
                   (select inv_prefix from public.settings where id = 1) || '/' || fy || '/' || lpad(n::text, 3, '0'));
    inv := inv || jsonb_build_object('no', no);
    update public.case_billing set invoice = inv, invoice_no = no where case_id = c.id;
    if c.status = 'Resolved' then
      update public.cases set status = 'Invoiced' where id = c.id returning * into c;
    end if;
    select coalesce(max(a.n), 0) + 1 into an from public.attachments a where a.case_id = c.id;
    insert into public.attachments (id, case_id, n, kind, name, expert_visible, created_by)
      values (gen_random_uuid(), c.id, an, 'invoice', no, false, auth.uid());
    perform public._log(c.id, format('Invoice %s issued', no), false);
    perform public._notify_role('ship', c, format('Invoice %s issued for case #%s', no, c.no));
    perform public._notify_role('manager', c, format('Invoice %s issued for case #%s', no, c.no));
  else
    inv := inv || jsonb_build_object('no', b.invoice_no);
    update public.case_billing set invoice = inv where case_id = c.id;
    perform public._log(c.id, format('Invoice %s edited', b.invoice_no), false);
  end if;
  return c;
end $$;

create or replace function public.mark_paid(p_case uuid) returns public.cases
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['sa']::public.app_role[], array['Invoiced']);
        b public.case_billing; s public.settings; amt numeric;
begin
  select * into b from public.case_billing where case_id = c.id;
  select * into s from public.settings where id = 1;
  amt := round(public.invoice_taxable(b.invoice) * s.share / 100, 2);
  update public.case_billing set paid_at = now() where case_id = c.id;
  update public.cases set status = 'Paid' where id = c.id returning * into c;
  insert into public.payouts (case_id, expert_id, amount, share, currency)
    values (c.id, c.expert_id, amt, s.share, coalesce(b.invoice->>'currency', s.currency))
    on conflict (case_id) do nothing;
  perform public._log(c.id, 'Payment received', false);
  perform public._notify(c.expert_id, c, format('Your earning for case #%s is confirmed: %s %s',
          c.no, coalesce(b.invoice->>'currency', s.currency), to_char(amt, 'FM999,999,990.00')));
  return c;
end $$;

create or replace function public.payout_sent(p_case uuid) returns void
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['sa']::public.app_role[], array['Paid']);
begin
  update public.payouts set status = 'Sent' where case_id = c.id and status = 'Pending';
  perform public._log(c.id, 'Payout sent to expert', false);
  perform public._notify(c.expert_id, c, format('Payout for case #%s sent. Please confirm receipt', c.no));
end $$;

create or replace function public.sign_payout(p_case uuid, p_name text, p_signature_path text) returns void
language plpgsql security definer set search_path = public as $$
declare c public.cases := public._case_for(p_case, array['expert']::public.app_role[], array['Paid']);
begin
  if coalesce(trim(p_name), '') = '' then raise exception 'Type your name to sign' using errcode = 'P0001'; end if;
  update public.payouts set status = 'Settled', signed_name = trim(p_name), signature_path = p_signature_path, signed_at = now()
   where case_id = c.id and expert_id = auth.uid() and status = 'Sent';
  if not found then raise exception 'Payout is not waiting for your signature' using errcode = 'P0001'; end if;
  perform public._notify_role('sa', c, format('Payout for case #%s signed by the expert', c.no));
end $$;

-- Register an uploaded file on a case and give it the next number.
create or replace function public.add_attachment(p_id uuid, p_case uuid, p_kind text, p_name text, p_path text, p_mime text) returns public.attachments
language plpgsql security definer set search_path = public as $$
declare a public.attachments; n int; c public.cases;
begin
  select * into a from public.attachments where id = p_id;
  if a.id is not null then return a; end if;                 -- replayed from the offline queue
  if not public.can_see_case(p_case) then raise exception 'Case not found' using errcode = '42501'; end if;
  if p_kind not in ('img', 'video', 'audio', 'file', 'history') then raise exception 'Unknown attachment type' using errcode = 'P0001'; end if;
  if p_path is null or split_part(p_path, '/', 1) <> p_case::text then raise exception 'File path must start with the case id' using errcode = 'P0001'; end if;
  select * into c from public.cases where id = p_case for update;
  select coalesce(max(x.n), 0) + 1 into n from public.attachments x where x.case_id = p_case;
  insert into public.attachments (id, case_id, n, kind, name, storage_path, mime, created_by)
    values (p_id, p_case, n, p_kind, coalesce(p_name, ''), p_path, coalesce(p_mime, ''), auth.uid()) returning * into a;
  update public.cases set updated_at = now() where id = p_case;
  return a;
end $$;

-- SA settings
create or replace function public.save_settings(p_rate numeric, p_share numeric, p_currency text, p_gst numeric, p_prefix text, p_seller jsonb) returns void
language plpgsql security definer set search_path = public as $$
begin
  if not public.is_sa() then raise exception 'Super admin only' using errcode = '42501'; end if;
  update public.settings set rate = p_rate, share = p_share, currency = p_currency, gst = p_gst, inv_prefix = p_prefix, seller = p_seller where id = 1;
end $$;

-- Internal helpers are not callable from the app.
revoke execute on function public._notify(uuid, public.cases, text) from public, anon, authenticated;
revoke execute on function public._notify_role(public.app_role, public.cases, text) from public, anon, authenticated;
revoke execute on function public._log(uuid, text, boolean) from public, anon, authenticated;
revoke execute on function public._sys(uuid, text) from public, anon, authenticated;
revoke execute on function public._case_for(uuid, public.app_role[], text[]) from public, anon, authenticated;

-- ---------------------------------------------------------------- storage
-- Private bucket; files are stored under "<case id>/<file id>-<name>".
insert into storage.buckets (id, name, public) values ('case-files', 'case-files', false)
  on conflict (id) do nothing;
insert into storage.buckets (id, name, public) values ('signatures', 'signatures', false)
  on conflict (id) do nothing;

create policy case_files_read on storage.objects for select to authenticated using (
  bucket_id = 'case-files' and public.can_see_case(((storage.foldername(name))[1])::uuid));
create policy case_files_write on storage.objects for insert to authenticated with check (
  bucket_id = 'case-files' and public.can_see_case(((storage.foldername(name))[1])::uuid));
-- signatures/<user id>/<case id>.png : the expert writes their own; SA reads all.
create policy sig_write on storage.objects for insert to authenticated with check (
  bucket_id = 'signatures' and (storage.foldername(name))[1] = auth.uid()::text);
create policy sig_read on storage.objects for select to authenticated using (
  bucket_id = 'signatures' and ((storage.foldername(name))[1] = auth.uid()::text or public.is_sa()));

-- ---------------------------------------------------------------- realtime
-- Realtime respects RLS, so each user only receives rows they may read.
alter publication supabase_realtime add table public.cases, public.messages, public.notifications,
  public.attachments, public.case_billing, public.payouts;
