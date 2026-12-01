create table public.resource_items (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id),
 kind text not null check(kind in ('debt','receivable')),
 name text not null check(char_length(trim(name)) between 1 and 160),
 amount numeric(14,2) check(amount>0),
 settled_amount numeric(14,2) not null default 0 check(settled_amount>=0),
 target_month date check(target_month is null or (extract(day from target_month)=1 and target_month between date '2000-01-01' and date '2100-12-01')),
 note text not null default '' check(char_length(note)<=1000),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now(),
 check((amount is null and settled_amount=0) or (amount is not null and settled_amount<=amount))
);
create index resource_items_household_idx on public.resource_items(household_id);
alter table public.resource_items enable row level security;
revoke all on public.resource_items from anon,public;
grant select,insert,update on public.resource_items to authenticated;
create policy resource_items_read on public.resource_items for select to authenticated using(private.is_household_member(household_id));
create policy resource_items_insert on public.resource_items for insert to authenticated with check(private.is_household_member(household_id));
create policy resource_items_update on public.resource_items for update to authenticated using(private.is_household_member(household_id)) with check(private.is_household_member(household_id));
alter publication supabase_realtime add table public.resource_items;
