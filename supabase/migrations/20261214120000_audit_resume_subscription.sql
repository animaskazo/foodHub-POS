-- La auditoría de acciones de administración debe aceptar "resume" (retomar una
-- suscripción cancelada o vencida creando una nueva sobre la tarjeta ya registrada).
alter table public.subscription_admin_events
  drop constraint if exists subscription_admin_events_action_check,
  drop constraint if exists subscription_admin_events_previous_status_check;

alter table public.subscription_admin_events
  add constraint subscription_admin_events_action_check
    check (action in ('cancel_incomplete', 'resume')),
  add constraint subscription_admin_events_previous_status_check
    check (previous_status in ('pending_card', 'pending_payment', 'cancelled', 'expired'));
