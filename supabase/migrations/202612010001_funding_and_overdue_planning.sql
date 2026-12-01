-- Additive funding and debt planning; preserve existing values and due dates.
alter table public.monthly_plans add column other_income numeric(14,2) not null default 0 check(other_income>=0);
alter table public.recurring_bills add column funding_source text not null default 'salary' check(funding_source in ('salary','other'));
alter table public.transactions add column funding_source text not null default 'salary' check(funding_source in ('salary','other')),
 add column planned_payment_month date,
 add constraint valid_planned_payment_month check(planned_payment_month is null or (kind='expense' and extract(day from planned_payment_month)=1 and planned_payment_month>=date_trunc('month',occurred_on)::date and planned_payment_month between date '2000-01-01' and date '2100-12-01'));
create or replace function private.guard_recurring_transaction() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then
  if old.recurring_bill_id is not null then raise exception 'Recurring obligations cannot be deleted; settle or cancel the recurrence'; end if;
  return old;
 end if;
 if old.recurring_bill_id is not null or new.recurring_bill_id is not null then
  if (to_jsonb(new)-array['payment_status','paid_on','updated_at','funding_source','planned_payment_month']) is distinct from (to_jsonb(old)-array['payment_status','paid_on','updated_at','funding_source','planned_payment_month']) then
   raise exception 'Existing recurring obligations preserve their original amount and due date';
  end if;
  if new.payment_status='paid' and new.paid_on is null then raise exception 'Payment date required'; end if;
  if new.payment_status='pending' and new.paid_on is not null then raise exception 'Pending obligations cannot have payment date'; end if;
 end if;
 return new;
end $$;
create or replace function public.generate_bill_month(p_household_id uuid,p_month date) returns integer
 language plpgsql security invoker set search_path='' as $$
declare inserted integer;
begin
 if auth.uid() is null or not exists(select 1 from public.household_members where household_id=p_household_id and user_id=auth.uid()) then raise exception 'Access denied'; end if;
 if p_month is null or extract(day from p_month)<>1 or p_month < date '2000-01-01' or p_month > date '2100-12-01' then raise exception 'Invalid month'; end if;
 insert into public.transactions(household_id,created_by,created_by_name,kind,amount,category,description,occurred_on,account,account_id,recurring_bill_id,recurrence_month,responsible_user_id,payment_status,funding_source)
 select b.household_id,auth.uid(),m.display_name,'expense',b.amount,b.category,b.name,
 (g.month + (least(extract(day from b.starts_on)::int,extract(day from (g.month+interval '1 month -1 day'))::int)-1)*interval '1 day')::date,
 coalesce(a.name,'Não informado'),b.account_id,b.id,g.month::date,b.responsible_user_id,'pending',b.funding_source
 from public.recurring_bills b
 join public.household_members m on m.household_id=b.household_id and m.user_id=auth.uid()
 left join public.financial_accounts a on a.id=b.account_id and a.household_id=b.household_id
 cross join lateral generate_series(date_trunc('month',b.starts_on),p_month::timestamp,interval '1 month') g(month)
 where b.household_id=p_household_id and b.active
 and ((b.interval_months=0 and g.month=date_trunc('month',b.starts_on)) or (b.interval_months>0 and mod((extract(year from g.month)::int-extract(year from b.starts_on)::int)*12+extract(month from g.month)::int-extract(month from b.starts_on)::int,nullif(b.interval_months,0))=0))
 and (b.ends_on is null or (g.month+(least(extract(day from b.starts_on)::int,extract(day from (g.month+interval '1 month -1 day'))::int)-1)*interval '1 day')::date<=b.ends_on)
 on conflict(recurring_bill_id,recurrence_month) do nothing;
 get diagnostics inserted=row_count;
 return inserted;
end $$;
