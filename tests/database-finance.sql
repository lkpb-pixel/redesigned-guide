-- All fixtures and changes are rolled back; no test financial data persists.
begin;
create temporary table finance_test_ids as select gen_random_uuid() u1,gen_random_uuid() u2,gen_random_uuid() outsider,gen_random_uuid() h1,gen_random_uuid() h2,gen_random_uuid() a1,gen_random_uuid() b1;
grant select on finance_test_ids to authenticated;
insert into auth.users(id) select u1 from finance_test_ids union all select u2 from finance_test_ids union all select outsider from finance_test_ids;
insert into public.households(id,name,owner_user_id,invite_code_hash) select h1,'Transient test',u1,gen_random_uuid()::text from finance_test_ids union all select h2,'Other transient test',outsider,gen_random_uuid()::text from finance_test_ids;
insert into public.household_members(household_id,user_id,display_name,role) select h1,u1,'Lucas Kaique','owner' from finance_test_ids union all select h1,u2,'Mayra','member' from finance_test_ids union all select h2,outsider,'Lucas Kaique','owner' from finance_test_ids;
select set_config('request.jwt.claim.sub',(select u1::text from finance_test_ids),true);
set local role authenticated;
insert into public.financial_accounts(id,household_id,name,kind,owner_user_id) select a1,h1,'Test account','bank',u1 from finance_test_ids;
insert into public.recurring_bills(id,household_id,name,amount,starts_on,interval_months,responsible_user_id,account_id) select b1,h1,'Test recurring',100,'2026-01-31',1,u2,a1 from finance_test_ids;
select public.generate_bill_month((select h1 from finance_test_ids),'2026-03-01');
select public.generate_bill_month((select h1 from finance_test_ids),'2026-03-01');
do $$begin
 if (select count(*) from public.transactions where household_id=(select h1 from finance_test_ids))<>3 then raise exception 'duplicate or missing monthly obligation'; end if;
 if not exists(select 1 from public.transactions where recurring_bill_id=(select b1 from finance_test_ids) and occurred_on='2026-02-28') then raise exception 'month end not clamped'; end if;
 if (select count(*) from public.transactions where recurring_bill_id=(select b1 from finance_test_ids) and payment_status='pending' and occurred_on<'2026-03-01')<>2 then raise exception 'prior overdue lost'; end if;
end $$;
insert into public.monthly_plans(household_id,month,monthly_income) select h1,'2026-01-01',1000 from finance_test_ids;
insert into public.monthly_plans(household_id,month,monthly_income) select h1,'2026-02-01',2000 from finance_test_ids;
update public.monthly_plans set monthly_income=1500 where household_id=(select h1 from finance_test_ids) and month='2026-01-01';
do $$begin
 if (select monthly_income from public.monthly_plans where household_id=(select h1 from finance_test_ids) and month='2026-02-01')<>2000 then raise exception 'months leaked'; end if;
 begin
  insert into public.financial_accounts(household_id,name,kind) select h2,'forbidden','bank' from finance_test_ids;
  raise exception 'RLS accepted another household';
 exception when insufficient_privilege then null; end;
 begin
  insert into public.recurring_bills(household_id,name,amount,starts_on,responsible_user_id) select h1,'invalid owner',100,'2026-01-01',outsider from finance_test_ids;
  raise exception 'cross household responsible accepted';
 exception when foreign_key_violation then null; end;
end $$;
select set_config('request.jwt.claim.sub',(select u2::text from finance_test_ids),true);
update public.transactions set payment_status='paid',paid_on='2026-03-05' where recurring_bill_id=(select b1 from finance_test_ids) and recurrence_month='2026-01-01';
update public.transactions set payment_status='paid',paid_on='2026-03-05' where recurring_bill_id=(select b1 from finance_test_ids) and recurrence_month='2026-01-01';
select public.generate_bill_month((select h1 from finance_test_ids),'2026-03-01');
do $$begin
 if (select count(*) from public.transactions where recurring_bill_id=(select b1 from finance_test_ids))<>3 then raise exception 'settlement duplicated transaction'; end if;
 if not exists(select 1 from public.transactions where recurring_bill_id=(select b1 from finance_test_ids) and recurrence_month='2026-01-01' and payment_status='paid' and occurred_on='2026-01-31') then raise exception 'partner payment or original due date failed'; end if;
 begin
  update public.transactions set amount=999 where recurring_bill_id=(select b1 from finance_test_ids);
  raise exception 'immutable obligation changed';
 exception when raise_exception then if sqlerrm='immutable obligation changed' then raise; end if; end;
end $$;
select set_config('request.jwt.claim.sub',(select outsider::text from finance_test_ids),true);
do $$begin
 if exists(select 1 from public.transactions where household_id=(select h1 from finance_test_ids)) then raise exception 'transaction RLS leak'; end if;
 if exists(select 1 from public.financial_accounts where household_id=(select h1 from finance_test_ids)) then raise exception 'account RLS leak'; end if;
 if exists(select 1 from public.monthly_plans where household_id=(select h1 from finance_test_ids)) then raise exception 'plan RLS leak'; end if;
 if exists(select 1 from public.recurring_bills where household_id=(select h1 from finance_test_ids)) then raise exception 'bill RLS leak'; end if;
 begin
  perform public.generate_bill_month((select h1 from finance_test_ids),'2026-03-01');
  raise exception 'cross household generation allowed';
 exception when raise_exception then if sqlerrm='cross household generation allowed' then raise; end if; end;
end $$;
reset role;
rollback;
select 'PASS: recurrence, month end, duplicate generation, carry-over, partner payment, monthly isolation, foreign household RLS; fixtures rolled back' as result;

