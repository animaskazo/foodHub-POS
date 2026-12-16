-- Email marketing: campañas que cada negocio escribe y envía a sus clientes.
-- El navegador solo crea y edita borradores. El envío (destinatarios, estados y contadores)
-- lo hace la Edge Function send-marketing-campaign con la service role.

-- Baja de correos promocionales (Ley 19.496, art. 28 B): una vez dada de baja, la dirección no recibe más campañas del negocio.
alter table public.customers
  add column if not exists email_marketing_unsubscribed_at timestamptz;

-- Quién puede gestionar campañas: dueño, administrador o encargado activo del negocio.
create or replace function public.marketing_can_manage(p_organization_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select exists (
    select 1 from public.staff s
    where s.id = auth.uid()
      and s.organization_id = p_organization_id
      and s.is_active
      and s.role::text in ('owner', 'admin', 'manager')
  );
$$;

revoke all on function public.marketing_can_manage(uuid) from public, anon;
grant execute on function public.marketing_can_manage(uuid) to authenticated;

create table if not exists public.marketing_campaigns (
  id uuid primary key default gen_random_uuid(),
  organization_id uuid not null references public.organizations(id) on delete cascade,
  name text not null default 'Campaña sin título' check (char_length(name) between 1 and 120),
  subject text not null default '' check (char_length(subject) <= 150),
  preheader text not null default '' check (char_length(preheader) <= 200),
  content jsonb not null default '{"type":"doc","content":[]}'::jsonb check (jsonb_typeof(content) = 'object'),
  audience jsonb not null default '{"mode":"all"}'::jsonb check (jsonb_typeof(audience) = 'object'),
  status text not null default 'draft' check (status in ('draft', 'sending', 'sent', 'partial_failed', 'failed')),
  recipient_count integer not null default 0 check (recipient_count >= 0),
  sent_count integer not null default 0 check (sent_count >= 0),
  failed_count integer not null default 0 check (failed_count >= 0),
  created_by uuid references auth.users(id) on delete set null,
  sending_started_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists marketing_campaigns_org_created_idx
  on public.marketing_campaigns (organization_id, created_at desc);

create table if not exists public.marketing_campaign_recipients (
  id uuid primary key default gen_random_uuid(),
  campaign_id uuid not null references public.marketing_campaigns(id) on delete cascade,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  customer_id uuid references public.customers(id) on delete set null,
  email text not null,
  recipient_name text,
  unsubscribe_token uuid not null default gen_random_uuid() unique,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'failed')),
  attempts integer not null default 0,
  provider_message_id text,
  last_error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (campaign_id, email)
);

create index if not exists marketing_recipients_campaign_status_idx
  on public.marketing_campaign_recipients (campaign_id, status);

create or replace function public.marketing_touch_updated_at()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists marketing_campaigns_touch on public.marketing_campaigns;
create trigger marketing_campaigns_touch before update on public.marketing_campaigns
  for each row execute function public.marketing_touch_updated_at();

drop trigger if exists marketing_recipients_touch on public.marketing_campaign_recipients;
create trigger marketing_recipients_touch before update on public.marketing_campaign_recipients
  for each row execute function public.marketing_touch_updated_at();

-- Un borrador solo puede quedar como borrador desde el navegador: el estado y los contadores los mueve el servidor.
create or replace function public.marketing_guard_campaign_update()
returns trigger
language plpgsql
set search_path = public, pg_temp
as $$
begin
  if current_user in ('authenticated', 'anon') then
    if old.status <> 'draft' then
      raise exception 'Esta campaña ya se envió y no se puede editar.' using errcode = '42501';
    end if;
    if new.organization_id <> old.organization_id
      or new.status <> old.status
      or new.recipient_count <> old.recipient_count
      or new.sent_count <> old.sent_count
      or new.failed_count <> old.failed_count
      or new.sending_started_at is distinct from old.sending_started_at
      or new.sent_at is distinct from old.sent_at
      or new.created_by is distinct from old.created_by then
      raise exception 'Solo se pueden editar el nombre, el asunto, el contenido y los destinatarios.' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists marketing_campaigns_guard on public.marketing_campaigns;
create trigger marketing_campaigns_guard before update on public.marketing_campaigns
  for each row execute function public.marketing_guard_campaign_update();

alter table public.marketing_campaigns enable row level security;
alter table public.marketing_campaign_recipients enable row level security;

drop policy if exists marketing_campaigns_select on public.marketing_campaigns;
create policy marketing_campaigns_select on public.marketing_campaigns
  for select to authenticated using (public.marketing_can_manage(organization_id));

drop policy if exists marketing_campaigns_insert on public.marketing_campaigns;
create policy marketing_campaigns_insert on public.marketing_campaigns
  for insert to authenticated
  with check (public.marketing_can_manage(organization_id) and status = 'draft'
    and recipient_count = 0 and sent_count = 0 and failed_count = 0
    and sending_started_at is null and sent_at is null);

drop policy if exists marketing_campaigns_update on public.marketing_campaigns;
create policy marketing_campaigns_update on public.marketing_campaigns
  for update to authenticated
  using (public.marketing_can_manage(organization_id) and status = 'draft')
  with check (public.marketing_can_manage(organization_id) and status = 'draft');

drop policy if exists marketing_campaigns_delete on public.marketing_campaigns;
create policy marketing_campaigns_delete on public.marketing_campaigns
  for delete to authenticated using (public.marketing_can_manage(organization_id) and status = 'draft');

drop policy if exists marketing_recipients_select on public.marketing_campaign_recipients;
create policy marketing_recipients_select on public.marketing_campaign_recipients
  for select to authenticated using (public.marketing_can_manage(organization_id));

revoke all on public.marketing_campaigns from anon;
revoke all on public.marketing_campaign_recipients from anon, authenticated;
grant select, insert, update, delete on public.marketing_campaigns to authenticated;
grant select on public.marketing_campaign_recipients to authenticated;

-- Baja desde el enlace del correo. Sin p_confirm solo informa; con p_confirm da de baja
-- todas las fichas del negocio con esa dirección. Devuelve lo mínimo para mostrar la página.
create or replace function public.marketing_unsubscribe(p_token uuid, p_confirm boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_recipient record;
  v_business text;
  v_unsubscribed boolean;
begin
  select r.organization_id, lower(r.email) as email
    into v_recipient
    from public.marketing_campaign_recipients r
   where r.unsubscribe_token = p_token;

  if not found then
    return jsonb_build_object('status', 'not_found');
  end if;

  select o.name into v_business from public.organizations o where o.id = v_recipient.organization_id;

  if p_confirm then
    update public.customers c
       set email_marketing_unsubscribed_at = coalesce(c.email_marketing_unsubscribed_at, now())
     where c.organization_id = v_recipient.organization_id
       and lower(trim(c.email)) = v_recipient.email;
    return jsonb_build_object('status', 'unsubscribed', 'business_name', v_business);
  end if;

  select exists (
    select 1 from public.customers c
     where c.organization_id = v_recipient.organization_id
       and lower(trim(c.email)) = v_recipient.email
       and c.email_marketing_unsubscribed_at is not null
  ) into v_unsubscribed;

  return jsonb_build_object('status', case when v_unsubscribed then 'unsubscribed' else 'subscribed' end, 'business_name', v_business);
end;
$$;

revoke all on function public.marketing_unsubscribe(uuid, boolean) from public;
grant execute on function public.marketing_unsubscribe(uuid, boolean) to anon, authenticated;
