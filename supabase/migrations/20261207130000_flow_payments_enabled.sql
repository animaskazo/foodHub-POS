-- Habilita Flow como medio de pago online por negocio (paralelo a Klap).
alter table public.organizations
  add column if not exists flow_payments_enabled boolean not null default false;
