-- Super admin can disable or delete a company.
-- Delete only works while the company has no cases, so case history, invoices and expert
-- payouts are never lost. A company with cases can be Disabled instead: its people are
-- suspended (they cannot sign in to work) and everything is kept; Approve brings them back.

alter table public.companies drop constraint if exists companies_status_check;
alter table public.companies add constraint companies_status_check
  check (status in ('Pending', 'Approved', 'Rejected', 'Disabled'));

create or replace function public.set_company_status(p_company uuid, p_status text) returns void
language plpgsql security definer set search_path = public as $$
declare old text;
begin
  if not public.is_sa() then raise exception 'Super admin only' using errcode = '42501'; end if;
  select status into old from public.companies where id = p_company;
  if not found then raise exception 'Company not found' using errcode = 'P0001'; end if;
  update public.companies set status = p_status where id = p_company;
  if p_status = 'Disabled' then
    update public.profiles set status = 'suspended'
     where company_id = p_company and role in ('manager', 'ship') and status = 'active';
  elsif old = 'Disabled' and p_status = 'Approved' then
    update public.profiles set status = 'active'
     where company_id = p_company and role in ('manager', 'ship') and status = 'suspended';
  end if;
  insert into public.notifications (recipient_id, text)
    select p.id, case p_status when 'Approved' then 'Your company is approved. You can now add vessels.'
                               when 'Disabled' then 'Your company account has been disabled by MarineFix Control.'
                               else 'Your company registration was not approved.' end
      from public.profiles p where p.company_id = p_company and p.role = 'manager';
end $$;

-- Permanently delete a company with no cases: its vessels go too, and its managers and crew
-- lose their company link (their logins stay; they see the registration page again).
create or replace function public.delete_company(p_company uuid) returns void
language plpgsql security definer set search_path = public as $$
declare n int; nm text;
begin
  if not public.is_sa() then raise exception 'Super admin only' using errcode = '42501'; end if;
  select name into nm from public.companies where id = p_company;
  if not found then raise exception 'Company not found' using errcode = 'P0001'; end if;
  select count(*) into n from public.cases where company_id = p_company
     or vessel_id in (select id from public.vessels where company_id = p_company);
  if n > 0 then
    raise exception '% has % case(s). To keep their history and invoices it cannot be deleted. Use Disable instead.', nm, n
      using errcode = 'P0001';
  end if;
  delete from public.profiles
   where role in ('manager', 'ship')
     and (company_id = p_company or vessel_id in (select id from public.vessels where company_id = p_company));
  delete from public.vessels where company_id = p_company;
  delete from public.companies where id = p_company;
end $$;

grant execute on function public.delete_company(uuid) to authenticated;
grant execute on function public.set_company_status(uuid, text) to authenticated;
