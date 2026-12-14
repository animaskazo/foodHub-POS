-- Una cortesía vigente puede convivir con una suscripción retomada desde SuperAdmin
-- (resume-flow-subscription) mientras espera su primer cobro: la cortesía termina
-- cuando Flow confirma ese pago (record_flow_subscription_payment pasa a 'active' y
-- limpia free_access). Sigue prohibido 'active'/'past_due' con cortesía y cualquier
-- otra suscripción de Flow no cancelada.
alter table public.organization_subscriptions
  drop constraint if exists free_access_requires_no_billing;

alter table public.organization_subscriptions
  add constraint free_access_requires_no_billing check (
    not free_access or (
      status not in ('active', 'past_due')
      and (
        flow_subscription_id is null
        or status = 'cancelled'
        or (resumed_first_charge_at is not null and status in ('trialing', 'pending_payment'))
      )
    )
  );
