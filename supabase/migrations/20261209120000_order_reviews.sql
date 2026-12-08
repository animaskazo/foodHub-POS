-- Reseñas de pedidos: configuración por negocio, solicitudes programadas y reseñas guardadas con snapshot del pedido.

alter table public.organizations
  add column if not exists review_request_enabled boolean not null default true,
  add column if not exists review_request_delay_minutes integer not null default 60
    check (review_request_delay_minutes between 5 and 1440);

grant update (review_request_enabled, review_request_delay_minutes) on public.organizations to authenticated;

-- Una solicitud por pedido. Solo la usan las funciones del servidor.
create table if not exists public.order_review_requests (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  token text not null unique default (replace(gen_random_uuid()::text, '-', '') || replace(gen_random_uuid()::text, '-', '')),
  status text not null default 'scheduled' check (status in ('scheduled', 'sent', 'skipped', 'failed', 'completed')),
  scheduled_for timestamptz not null,
  attempts integer not null default 0,
  sent_at timestamptz,
  completed_at timestamptz,
  skip_reason text,
  last_error text,
  created_at timestamptz not null default now()
);

create index if not exists order_review_requests_due_idx on public.order_review_requests(status, scheduled_for);

alter table public.order_review_requests enable row level security;
revoke all on public.order_review_requests from public, anon, authenticated;

-- Reseña guardada con todo lo necesario para consultarla después.
create table if not exists public.order_reviews (
  id uuid primary key default gen_random_uuid(),
  order_id uuid not null unique references public.orders(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  review_request_id uuid references public.order_review_requests(id) on delete set null,
  rating smallint not null check (rating between 1 and 5),
  comment text check (char_length(comment) <= 1000),
  order_number text,
  customer_id uuid,
  customer_name text,
  customer_email text,
  customer_phone text,
  order_snapshot jsonb not null default '{}'::jsonb,
  items jsonb not null default '[]'::jsonb,
  submitted_at timestamptz not null default now()
);

create index if not exists order_reviews_org_idx on public.order_reviews(organization_id, submitted_at desc);

alter table public.order_reviews enable row level security;
revoke all on public.order_reviews from public, anon;
grant select on public.order_reviews to authenticated;

create policy "staff_read_order_reviews" on public.order_reviews
  for select to authenticated
  using (organization_id in (select s.organization_id from public.staff s where s.id = auth.uid() and s.is_active is not false));

-- Al crear un pedido se programa su solicitud de reseña, según la configuración del negocio.
create or replace function public.schedule_order_review_request()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_enabled boolean;
  v_delay integer;
begin
  select review_request_enabled, review_request_delay_minutes
    into v_enabled, v_delay
    from public.organizations
    where id = new.organization_id;

  if coalesce(v_enabled, false) then
    insert into public.order_review_requests (order_id, organization_id, scheduled_for)
    values (new.id, new.organization_id, now() + make_interval(mins => coalesce(v_delay, 60)))
    on conflict (order_id) do nothing;
  end if;
  return new;
end;
$$;

drop trigger if exists orders_schedule_review_request on public.orders;
create trigger orders_schedule_review_request
  after insert on public.orders
  for each row execute function public.schedule_order_review_request();

-- Revisa cada 5 minutos las solicitudes vencidas y envía los correos.
do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    if exists (select 1 from cron.job where jobname = 'send-review-requests') then
      perform cron.unschedule('send-review-requests');
    end if;
    perform cron.schedule(
      'send-review-requests',
      '*/5 * * * *',
      $cron$
        select net.http_post(
          url := 'https://fgvhbniauzjvzeuespmf.supabase.co/functions/v1/send-review-requests',
          headers := jsonb_build_object(
            'Content-Type', 'application/json',
            'Authorization', concat('Bearer ', (select decrypted_secret from vault.decrypted_secrets where name = 'service_role_key' limit 1))
          ),
          body := '{}'::jsonb
        );
      $cron$
    );
  end if;
end $$;
