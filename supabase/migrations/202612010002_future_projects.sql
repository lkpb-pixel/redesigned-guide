create table public.future_projects (
 id uuid primary key default gen_random_uuid(),
 household_id uuid not null references public.households(id),
 name text not null check(char_length(trim(name)) between 1 and 160),
 amount numeric(14,2) check(amount>0),
 category text not null default '' check(char_length(category)<=80),
 funding_source text not null default 'other' check(funding_source in ('salary','other','undecided')),
 target_month date check(target_month is null or (extract(day from target_month)=1 and target_month between date '2000-01-01' and date '2100-12-01')),
 status text not null default 'pending' check(status in ('pending','approved','in_progress','completed','cancelled')),
 next_action text not null default '' check(char_length(next_action)<=1000),
 created_at timestamptz not null default now(),updated_at timestamptz not null default now()
);
create index future_projects_household_idx on public.future_projects(household_id);
alter table public.future_projects enable row level security;
revoke all on public.future_projects from anon,public;
grant select,insert,update on public.future_projects to authenticated;
create policy future_projects_read on public.future_projects for select to authenticated using(private.is_household_member(household_id));
create policy future_projects_insert on public.future_projects for insert to authenticated with check(private.is_household_member(household_id));
create policy future_projects_update on public.future_projects for update to authenticated using(private.is_household_member(household_id)) with check(private.is_household_member(household_id));
alter publication supabase_realtime add table public.future_projects;
