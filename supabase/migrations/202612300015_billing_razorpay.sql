-- ============================================================
-- AgentX Migration 0015 (Phase 14): Razorpay Test-Mode Billing
-- LOCAL ONLY — DO NOT EXECUTE AGAINST PRODUCTION WITHOUT APPROVAL
-- Uses integer smallest-unit currency (paise). No invented prices!
-- ============================================================

begin;

-- 1. Plans catalog (paid plans DISABLED with NULL price_paise until owner approves pricing)
create table if not exists public.plans (
  code text primary key check (code in ('free', 'pro', 'team')),
  name text not null,
  description text not null,
  currency text not null default 'INR' check (currency = 'INR'),
  price_paise integer check (price_paise is null or price_paise >= 0),
  billing_interval text not null default 'none' check (billing_interval in ('none', 'monthly', 'yearly')),
  enabled boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

drop trigger if exists trg_plans_updated_at on public.plans;
create trigger trg_plans_updated_at
  before update on public.plans
  for each row execute function public.set_updated_at();

alter table public.plans enable row level security;
revoke all on public.plans from public, anon, authenticated;
grant select on public.plans to authenticated;
grant all on public.plans to service_role;

drop policy if exists "plans_select_auth" on public.plans;
create policy "plans_select_auth" on public.plans
  for select to authenticated using (true);

insert into public.plans (code, name, description, currency, price_paise, billing_interval, enabled)
values
  ('free', 'Community Free', 'Active free tier within platform quotas.', 'INR', 0, 'none', true),
  ('pro', 'Pro (Pending Approval)', 'Disabled until pricing is approved by the product owner.', 'INR', null, 'monthly', false),
  ('team', 'Team (Pending Approval)', 'Disabled until pricing is approved by the product owner.', 'INR', null, 'monthly', false)
on conflict (code) do update set
  name = excluded.name,
  description = excluded.description;

-- 2. Plan entitlements (server-enforced quotas)
create table if not exists public.plan_entitlements (
  id uuid primary key default gen_random_uuid(),
  plan_code text not null references public.plans(code) on delete cascade,
  entitlement_key text not null,
  limit_value integer,
  unique (plan_code, entitlement_key)
);

alter table public.plan_entitlements enable row level security;
revoke all on public.plan_entitlements from public, anon, authenticated;
grant select on public.plan_entitlements to authenticated;
grant all on public.plan_entitlements to service_role;

drop policy if exists "entitlements_select_auth" on public.plan_entitlements;
create policy "entitlements_select_auth" on public.plan_entitlements
  for select to authenticated using (true);

insert into public.plan_entitlements (plan_code, entitlement_key, limit_value)
values
  ('free', 'daily_commands', 100),
  ('free', 'max_upload_mb', 25),
  ('free', 'max_automations', 10)
on conflict (plan_code, entitlement_key) do nothing;

-- 3. billing_orders (integer smallest-unit paise, strictly server-written)
create table if not exists public.billing_orders (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_code text not null references public.plans(code),
  provider text not null default 'razorpay' check (provider = 'razorpay'),
  mode text not null default 'test' check (mode in ('test', 'live')),
  external_order_id text unique,
  external_payment_id text unique,
  receipt text not null unique,
  amount_paise integer not null check (amount_paise > 0),
  currency text not null default 'INR' check (currency = 'INR'),
  status text not null default 'created' check (status in (
    'created', 'attempted', 'authorized', 'captured', 'failed', 'refunded', 'cancelled'
  )),
  signature_verified boolean not null default false,
  created_at timestamptz not null default timezone('utc', now()),
  updated_at timestamptz not null default timezone('utc', now())
);

create index if not exists idx_billing_orders_user_created
  on public.billing_orders(user_id, created_at desc);

drop trigger if exists trg_billing_orders_updated_at on public.billing_orders;
create trigger trg_billing_orders_updated_at
  before update on public.billing_orders
  for each row execute function public.set_updated_at();

alter table public.billing_orders enable row level security;
revoke all on public.billing_orders from public, anon, authenticated;
grant select on public.billing_orders to authenticated;
grant all on public.billing_orders to service_role;

drop policy if exists "billing_orders_select_own" on public.billing_orders;
create policy "billing_orders_select_own" on public.billing_orders
  for select using (auth.uid() = user_id);

-- 4. Ensure subscriptions supports upsert on user_id safely (unique index if missing)
create unique index if not exists idx_subscriptions_user_unique
  on public.subscriptions(user_id);

-- 5. Keep payment_events strictly server-only
revoke all on public.payment_events from public, anon, authenticated;
grant all on public.payment_events to service_role;

commit;
