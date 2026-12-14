-- End-to-end test of the case workflow and of who can see what.
-- Run with: npm run test:db
\set ON_ERROR_STOP 1
\set sa      '''00000000-0000-0000-0000-00000000000a'''
\set mgr     '''00000000-0000-0000-0000-00000000000b'''
\set ship    '''00000000-0000-0000-0000-00000000000c'''
\set expert  '''00000000-0000-0000-0000-00000000000d'''
\set other   '''00000000-0000-0000-0000-00000000000e'''
\set case1   '''11111111-1111-1111-1111-111111111111'''

-- expect(sql, should_fail): run a statement as the current role and check the outcome
create or replace function public.t_expect_fail(p_sql text) returns void language plpgsql as $$
begin
  begin execute p_sql; exception when others then return; end;
  raise exception 'Expected failure but it worked: %', p_sql;
end $$;
create or replace function public.t_assert(p_ok boolean, p_msg text) returns void language plpgsql as $$
begin if not coalesce(p_ok, false) then raise exception 'ASSERT FAILED: %', p_msg; end if; end $$;
grant execute on function public.t_expect_fail(text), public.t_assert(boolean, text) to authenticated;

insert into auth.users (id, email) values
  (:sa, 'captain@example.com'), (:mgr, 'mgr@example.com'), (:ship, 'master@example.com'),
  (:expert, 'expert@example.com'), (:other, 'other@example.com');
select public.make_super_admin('captain@example.com', 'MarineFix Control');
select public.create_expert_profile(:expert, 'Ch. Eng. K. Nair', 'Technical', 'expert@example.com', '+91 1');

-- ---------- onboarding: manager registers, SA approves, manager adds vessel, crew join
select set_config('request.jwt.claim.sub', :mgr, false); set role authenticated;
select public.register_company('R. Mehta', 'Technical Superintendent', '+91 2', 'ABC Ship Management', 'Line 1', 'Mumbai', '27AAA', 'Maharashtra / 27');
select public.t_expect_fail($$ select public.add_vessel('9876543', 'MV Ocean Star', 'Panama') $$);  -- not approved yet
reset role;

select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.set_company_status((select id from public.companies limit 1), 'Approved');
reset role;

select set_config('request.jwt.claim.sub', :mgr, false); set role authenticated;
select public.add_vessel('9876543', 'MV Ocean Star', 'Panama');
create temp table code as select join_code from public.vessels;
reset role;
grant select on code to authenticated;

select set_config('request.jwt.claim.sub', :ship, false); set role authenticated;
select public.t_expect_fail($$ select public.join_vessel('ZZZZZZ', 'Master', 'Master', '') $$);
select public.join_vessel((select join_code from code), 'Capt. A. Master', 'Master', '+870 1');

-- ---------- ship raises a case (twice: offline replay must not duplicate)
select public.create_case(:case1, 'Technical', 'Main engine', 'Main engine', 'JCW temperature high');
select public.create_case(:case1, 'Technical', 'Main engine', 'Main engine', 'JCW temperature high');
select public.t_assert((select count(*) = 1 from public.cases), 'one case after replay');
select public.t_assert((select status = 'New' from public.cases), 'status New');
-- ship cannot change a case directly or skip steps
select public.t_expect_fail($$ update public.cases set status = 'Paid' $$);
select public.t_assert((select status = 'New' from public.cases), 'direct update blocked by RLS');
select public.t_expect_fail($$ select public.approve_po('11111111-1111-1111-1111-111111111111') $$);
select public.t_expect_fail($$ insert into public.notifications (recipient_id, text) values ('00000000-0000-0000-0000-00000000000a', 'spam') $$);
reset role;

-- ---------- SA assigns, expert quotes
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.t_assert((select count(*) > 0 from public.notifications where text like 'New Technical case%'), 'SA notified of new case');
select public.assign_expert(:case1, :expert);
reset role;

select set_config('request.jwt.claim.sub', :expert, false); set role authenticated;
-- the expert sees the case but never the vessel, company, billing or ship/manager people
select public.t_assert((select count(*) = 1 from public.cases), 'expert sees assigned case');
select public.t_assert((select vessel_ref like 'V-%' from public.cases), 'masked vessel ref');
select public.t_assert((select count(*) = 0 from public.vessels), 'expert cannot read vessels');
select public.t_assert((select count(*) = 0 from public.companies), 'expert cannot read companies');
select public.t_assert((select count(*) = 0 from public.case_billing), 'expert cannot read billing');
select public.t_assert((select count(*) = 0 from public.profiles where role in ('ship', 'manager')), 'expert cannot read ship/manager profiles');
select public.t_assert((select count(*) = 0 from public.profile_contacts where id <> auth.uid()), 'expert cannot read contacts');
select public.t_assert((select count(*) = 0 from public.case_log where text like '%Capt.%' or text like '%Mehta%'), 'no names in expert log');
select public.submit_quote(:case1, 'hour', 2, null, 'Includes drawings review');
reset role;

-- ---------- SA sends quote, manager submits PO, SA approves, ship connects, expert accepts
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.send_quote(:case1);
reset role;
select set_config('request.jwt.claim.sub', :mgr, false); set role authenticated;
select public.t_assert((select count(*) = 1 from public.cases), 'manager sees company case');
select public.submit_po(:case1, '{"no":"PO-77","client":"ABC Ship Management","a1":"Line 1","a2":"Mumbai","gstin":"27AAA","state":"Maharashtra / 27","attn":"TSI"}');
reset role;
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.approve_po(:case1);
reset role;
select set_config('request.jwt.claim.sub', :ship, false); set role authenticated;
-- chat is not open yet
select public.t_expect_fail($$ insert into public.messages (id, case_id, channel, sender_id, sender_role, body)
  values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'main', auth.uid(), 'ship', 'hello') $$);
select public.request_connect(:case1);
reset role;
select set_config('request.jwt.claim.sub', :expert, false); set role authenticated;
select public.accept_connect(:case1);
select public.t_assert((select timer_started_at is not null from public.cases), 'timer running');
reset role;

-- ---------- chat and private channels
select set_config('request.jwt.claim.sub', :ship, false); set role authenticated;
insert into public.messages (id, case_id, channel, sender_id, sender_role, body)
  values (gen_random_uuid(), :case1, 'main', auth.uid(), 'ship', 'Temperature 92 C, readings attached');
insert into public.messages (id, case_id, channel, sender_id, sender_role, body)
  values (gen_random_uuid(), :case1, 'mgr', auth.uid(), 'ship', 'Private to manager');
-- cannot pretend to be someone else
select public.t_expect_fail($$ insert into public.messages (id, case_id, channel, sender_id, sender_role, body)
  values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'main', '00000000-0000-0000-0000-00000000000d', 'expert', 'fake') $$);
reset role;
select set_config('request.jwt.claim.sub', :expert, false); set role authenticated;
select public.t_assert((select count(*) = 0 from public.messages where channel <> 'main'), 'expert cannot read private chats');
select public.t_assert((select count(*) >= 1 from public.messages where body like 'Temperature%'), 'expert reads main chat');
select public.t_assert((select count(*) > 0 from public.notifications where text like 'New message%'), 'expert notified of message');
select public.t_expect_fail($$ insert into public.messages (id, case_id, channel, sender_id, sender_role, body)
  values (gen_random_uuid(), '11111111-1111-1111-1111-111111111111', 'mgr', auth.uid(), 'expert', 'sneaky') $$);
select public.set_timer(:case1, false);
select public.set_timer(:case1, true);
select public.resolve_case(:case1);
select public.submit_report(:case1, '{"problem":"JCW temp high","cause":"Thermostatic valve stuck","action":"Overhauled valve"}');
select public.ask_feedback(:case1);
select public.t_assert((select count(*) = 1 from public.case_memory), 'solved-case memory written');
reset role;

select set_config('request.jwt.claim.sub', :ship, false); set role authenticated;
select public.submit_feedback(:case1, 5, 'Very helpful');
reset role;

-- ---------- invoice, payment, payout
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.save_invoice(:case1, '{"date":"2026-12-13","currency":"USD","gst":18,"supply":"Export of services (LUT)","discount":0,
  "lines":[{"d":"Remote technical troubleshooting","sac":"998399","q":2,"u":"Hour","r":60}]}');
select public.t_assert((select invoice_no = 'MU/2026-27/001' from public.case_billing), 'invoice number follows FY format');
select public.t_assert((select status = 'Invoiced' from public.cases), 'status Invoiced');
select public.mark_paid(:case1);
select public.t_assert((select amount = 72.00 from public.payouts), '60% of 120 = 72');
select public.payout_sent(:case1);
reset role;

select set_config('request.jwt.claim.sub', :expert, false); set role authenticated;
select public.t_assert((select count(*) = 0 from public.attachments where kind = 'invoice'), 'expert cannot see invoice attachment');
select public.t_assert((select count(*) = 1 from public.payouts), 'expert sees own payout');
select public.sign_payout(:case1, 'K. Nair', null);
select public.t_assert((select status = 'Settled' from public.payouts), 'payout settled');
reset role;

-- ---------- an unrelated signed-up user without a profile sees nothing
select set_config('request.jwt.claim.sub', :other, false); set role authenticated;
select public.t_assert((select count(*) = 0 from public.cases), 'stranger sees no cases');
select public.t_assert((select count(*) = 0 from public.messages), 'stranger sees no messages');
select public.t_assert((select count(*) = 0 from public.vessels), 'stranger sees no vessels');
select public.t_expect_fail($$ select public.assign_expert('11111111-1111-1111-1111-111111111111', '00000000-0000-0000-0000-00000000000d') $$);
reset role;

-- ---------- suspended expert loses access
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.set_account_status(:expert, 'suspended');
reset role;
select set_config('request.jwt.claim.sub', :expert, false); set role authenticated;
select public.t_assert((select count(*) = 0 from public.cases), 'suspended expert sees nothing');
reset role;

-- ---------- internal helpers stay closed to app users
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.t_expect_fail($$ select public.make_super_admin('other@example.com', 'x') $$);
select public.t_expect_fail($$ select public.create_expert_profile('00000000-0000-0000-0000-00000000000e', 'x', 'IT', '', '') $$);
reset role;

-- ---------- companies: disable keeps history, delete only without cases
select set_config('request.jwt.claim.sub', :mgr, false); set role authenticated;
select public.t_expect_fail($$ select public.delete_company((select id from public.companies limit 1)) $$);  -- not SA
reset role;
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.t_expect_fail($$ select public.delete_company((select id from public.companies where name = 'ABC Ship Management')) $$);  -- has cases
select public.set_company_status((select id from public.companies where name = 'ABC Ship Management'), 'Disabled');
select public.t_assert((select status = 'suspended' from public.profiles where id = :mgr), 'disable suspends manager');
select public.set_company_status((select id from public.companies where name = 'ABC Ship Management'), 'Approved');
select public.t_assert((select status = 'active' from public.profiles where id = :mgr), 'approve reactivates manager');
reset role;
select set_config('request.jwt.claim.sub', :other, false); set role authenticated;
select public.register_company('Temp Manager', 'Supt', '', 'Empty Co', 'a', 'b', '', '');
reset role;
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.set_company_status((select id from public.companies where name = 'Empty Co'), 'Approved');
reset role;
select set_config('request.jwt.claim.sub', :other, false); set role authenticated;
select public.add_vessel('9000001', 'MV Empty', 'India');
reset role;
select set_config('request.jwt.claim.sub', :sa, false); set role authenticated;
select public.delete_company((select id from public.companies where name = 'Empty Co'));
select public.t_assert((select count(*) = 0 from public.companies where name = 'Empty Co'), 'empty company deleted');
select public.t_assert((select count(*) = 0 from public.vessels where imo = '9000001'), 'its vessel deleted');
select public.t_assert((select count(*) = 0 from public.profiles where id = :other), 'its manager unlinked');
select public.t_assert((select count(*) = 1 from public.companies where name = 'ABC Ship Management'), 'other company kept');
reset role;

-- ---------- fifth category
select public.create_expert_profile(:other, 'Radio Officer', 'Nav & Radio', 'r@example.com', '');
select public.t_assert((select category::text = 'Nav & Radio' from public.profiles where id = :other), 'Nav & Radio expert');
select public.t_assert((select seller->>'tagline' like '%Nav & Radio' from public.settings), 'tagline updated');
