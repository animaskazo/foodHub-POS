-- Suscripción retomada (resume-flow-subscription): fecha en que Flow hace el primer
-- cobro de la suscripción nueva. Mientras status sea 'trialing' o 'pending_payment',
-- la app la muestra como activa (no como prueba) y mantiene el acceso hasta
-- trial_ends_at, que incluye unos días de gracia para que llegue la confirmación del pago.
-- Un alta nueva (flow-subscription-start) la deja en null.
alter table public.organization_subscriptions
  add column if not exists resumed_first_charge_at timestamptz;

-- La tabla da lectura columna por columna: sin esto la app no puede leer la
-- suscripción (la consulta completa falla) y trata a todos los negocios como en prueba.
grant select (resumed_first_charge_at) on public.organization_subscriptions to authenticated;
