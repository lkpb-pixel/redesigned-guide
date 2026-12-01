-- Additive migration: existing transactions and legacy settings remain intact.
create table public.financial_accounts (
 id uuid primary key default gen_random_uuid(), household_id uuid not null references public.households(id),
 name text not null check(char_length(trim(name)) between 1 and 80),
 kind text not null check(kind in ('bank','card','cash')), owner_user_id uuid,
 active boolean not null default true, created_at timestamptz not null default now(),
 unique(household_id,id), foreign key(household_id,owner_user_id) references public.household_members(household_id,user_id)
);
create table public.monthly_plans (
 household_id uuid not null references public.households(id), month date not null check(extract(day from month)=1),
 monthly_income numeric(14,2) not null default 0 check(monthly_income>=0),
 monthly_budget numeric(14,2) not null default 0 check(monthly_budget>=0),
 protected_reserve numeric(14,2) not null default 0 check(protected_reserve>=0),
 large_purchase_alert numeric(14,2) not null default 300 check(large_purchase_alert>=0),
 updated_at timestamptz not null default now(), primary key(household_id,month)
);
insert into public.monthly_plans(household_id,month,monthly_income,monthly_budget,protected_reserve,large_purchase_alert)
select household_id,date_trunc('month',now() at time zone 'America/Sao_Paulo')::date,monthly_income,monthly_budget,protected_reserve,large_purchase_alert from public.household_settings;
create table public.recurring_bills (
 id uuid primary key default gen_random_uuid(), household_id uuid not null references public.households(id),
 name text not null check(char_length(trim(name)) between 1 and 80), amount numeric(14,2) not null check(amount>0),
 category text not null default 'Casa' check(char_length(category) between 1 and 80),
 starts_on date not null check(starts_on between date '2000-01-01' and date '2100-12-31'), ends_on date, interval_months integer not null default 1 check(interval_months in (0,1,3,12)),
 responsible_user_id uuid not null, account_id uuid, active boolean not null default true,
 created_at timestamptz not null default now(), unique(household_id,id),
 check(ends_on is null or ends_on>=starts_on),
 foreign key(household_id,responsible_user_id) references public.household_members(household_id,user_id),
 foreign key(household_id,account_id) references public.financial_accounts(household_id,id)
);
alter table public.transactions
 add column account_id uuid,
 add column recurring_bill_id uuid,
 add column recurrence_month date,
 add column responsible_user_id uuid,
 add column payment_status text not null default 'paid' check(payment_status in ('pending','paid')),
 add column paid_on date,
 add constraint transaction_account_household foreign key(household_id,account_id) references public.financial_accounts(household_id,id),
 add constraint transaction_bill_household foreign key(household_id,recurring_bill_id) references public.recurring_bills(household_id,id),
 add constraint transaction_responsible_household foreign key(household_id,responsible_user_id) references public.household_members(household_id,user_id),
 add constraint recurrence_link check((recurring_bill_id is null and recurrence_month is null) or (recurring_bill_id is not null and recurrence_month is not null and extract(day from recurrence_month)=1)),
 add constraint recurrence_unique unique(recurring_bill_id,recurrence_month);
create index transactions_account_idx on public.transactions(household_id,account_id);
create index transactions_responsible_idx on public.transactions(household_id,responsible_user_id);
create index accounts_owner_idx on public.financial_accounts(household_id,owner_user_id);
create index bills_responsible_idx on public.recurring_bills(household_id,responsible_user_id);
create index bills_account_idx on public.recurring_bills(household_id,account_id);
alter table public.financial_accounts enable row level security;
alter table public.monthly_plans enable row level security;
alter table public.recurring_bills enable row level security;
create policy accounts_read on public.financial_accounts for select to authenticated using(private.is_household_member(household_id));
create policy accounts_insert on public.financial_accounts for insert to authenticated with check(private.is_household_member(household_id));
create policy accounts_update on public.financial_accounts for update to authenticated using(private.is_household_member(household_id)) with check(private.is_household_member(household_id));
create policy plans_read on public.monthly_plans for select to authenticated using(private.is_household_member(household_id));
create policy plans_insert on public.monthly_plans for insert to authenticated with check(private.is_household_member(household_id));
create policy plans_update on public.monthly_plans for update to authenticated using(private.is_household_member(household_id)) with check(private.is_household_member(household_id));
create policy bills_read on public.recurring_bills for select to authenticated using(private.is_household_member(household_id));
create policy bills_insert on public.recurring_bills for insert to authenticated with check(private.is_household_member(household_id));
create policy bills_update on public.recurring_bills for update to authenticated using(private.is_household_member(household_id)) with check(private.is_household_member(household_id));
revoke all on public.financial_accounts,public.monthly_plans,public.recurring_bills from anon;
grant select,insert,update on public.financial_accounts,public.monthly_plans,public.recurring_bills to authenticated;
-- Either partner can settle a shared obligation. Existing manual transaction rules remain unchanged.
create policy recurring_payment_member on public.transactions for update to authenticated
 using(recurring_bill_id is not null and private.is_household_member(household_id))
 with check(recurring_bill_id is not null and private.is_household_member(household_id));
create function private.guard_recurring_transaction() returns trigger language plpgsql set search_path='' as $$
begin
 if tg_op='DELETE' then
  if old.recurring_bill_id is not null then raise exception 'Recurring obligations cannot be deleted; settle or cancel the recurrence'; end if;
  return old;
 end if;
 if old.recurring_bill_id is not null or new.recurring_bill_id is not null then
  if (to_jsonb(new)-array['payment_status','paid_on','updated_at']) is distinct from (to_jsonb(old)-array['payment_status','paid_on','updated_at']) then
   raise exception 'Existing recurring obligations preserve their original amount and due date';
  end if;
  if new.payment_status='paid' and new.paid_on is null then raise exception 'Payment date required'; end if;
  if new.payment_status='pending' and new.paid_on is not null then raise exception 'Pending obligations cannot have payment date'; end if;
 end if;
 return new;
end $$;
create trigger guard_recurring before update or delete on public.transactions for each row execute function private.guard_recurring_transaction();
create function public.generate_bill_month(p_household_id uuid,p_month date) returns integer
 language plpgsql security invoker set search_path='' as $$
declare inserted integer;
begin
 if auth.uid() is null or not private.is_household_member(p_household_id) then raise exception 'Access denied'; end if;
 if p_month is null or extract(day from p_month)<>1 or p_month < date '2000-01-01' or p_month > date '2100-12-01' then raise exception 'Invalid month'; end if;
 insert into public.transactions(household_id,created_by,created_by_name,kind,amount,category,description,occurred_on,account,account_id,recurring_bill_id,recurrence_month,responsible_user_id,payment_status)
 select b.household_id,auth.uid(),m.display_name,'expense',b.amount,b.category,b.name,
 (g.month + (least(extract(day from b.starts_on)::int,extract(day from (g.month+interval '1 month -1 day'))::int)-1)*interval '1 day')::date,
 coalesce(a.name,'Não informado'),b.account_id,b.id,g.month::date,b.responsible_user_id,'pending'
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
revoke all on function public.generate_bill_month(uuid,date) from public,anon;
grant execute on function public.generate_bill_month(uuid,date) to authenticated;
alter publication supabase_realtime add table public.financial_accounts,public.monthly_plans,public.recurring_bills;
