-- Credenciales de Flow propias de cada negocio. Solo el servicio puede leerlas o escribirlas.
create table if not exists public.organization_flow_credentials (
  organization_id uuid primary key references public.organizations(id) on delete cascade,
  api_key text not null,
  secret_key text not null,
  environment text not null default 'sandbox' check (environment in ('sandbox', 'production')),
  updated_at timestamptz not null default now()
);

alter table public.organization_flow_credentials enable row level security;
revoke all on public.organization_flow_credentials from public, anon, authenticated;
