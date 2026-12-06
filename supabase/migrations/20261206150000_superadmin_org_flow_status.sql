-- Lectura de estado de Flow para superadmin. Las columnas de Flow no están
-- concedidas a authenticated, así que se expone una función restringida.
create or replace function public.get_org_flow_status(p_organization_id uuid)
returns table (
  status text,
  flow_customer_id text,
  flow_subscription_id text,
  flow_status integer,
  flow_morose boolean,
  flow_plan_name text,
  next_payment_at timestamptz,
  current_period_end timestamptz,
  last_flow_sync_at timestamptz,
  payment_failure_reason text
)
language sql
stable
security definer
set search_path = ''
as $$
  select s.status::text, s.flow_customer_id::text, s.flow_subscription_id::text, s.flow_status,
         s.flow_morose, s.flow_plan_name::text, s.next_payment_at, s.current_period_end,
         s.last_flow_sync_at, s.payment_failure_reason::text
  from public.organization_subscriptions s
  where s.organization_id = p_organization_id
    and exists (select 1 from public.super_admins sa where sa.user_id = (select auth.uid()));
$$;

revoke all on function public.get_org_flow_status(uuid) from public, anon;
grant execute on function public.get_org_flow_status(uuid) to authenticated;
