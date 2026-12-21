-- Tickets de soporte: cualquier perfil de un negocio crea tickets y conversa con FoodHub.
-- El superadministrador los ve y responde desde el perfil de cada negocio.
-- Reemplaza el buzón app_feedback (que se conserva; sus filas se copian como tickets cerrados).

create table if not exists public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  number bigint generated always as identity unique,
  organization_id uuid not null references public.organizations(id) on delete cascade,
  created_by uuid references auth.users(id) on delete set null,
  created_by_name text,
  created_by_role text,
  subject text not null check (char_length(subject) between 1 and 140),
  category text not null default 'error' check (category in ('error', 'question', 'suggestion')),
  status text not null default 'open' check (status in ('open', 'in_review', 'waiting_customer', 'resolved', 'closed')),
  priority text not null default 'normal' check (priority in ('low', 'normal', 'high', 'urgent')),
  -- Contexto técnico que se adjunta solo al crear el ticket.
  page_path text,
  user_agent text,
  app_version text,
  client_errors jsonb not null default '[]'::jsonb,
  screenshot_path text,          -- ruta en el bucket privado support-screenshots
  legacy_image_url text,         -- captura pública de los reportes antiguos (app_feedback)
  resolution_commit text,
  last_reply_by text check (last_reply_by in ('customer', 'support')),
  last_message_at timestamptz not null default now(),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists support_tickets_org_idx on public.support_tickets (organization_id, last_message_at desc);
create index if not exists support_tickets_status_idx on public.support_tickets (status);

create table if not exists public.support_ticket_messages (
  id uuid primary key default gen_random_uuid(),
  ticket_id uuid not null references public.support_tickets(id) on delete cascade,
  author_id uuid references auth.users(id) on delete set null,
  author_name text,
  author_kind text not null check (author_kind in ('customer', 'support')),
  body text not null check (char_length(body) between 1 and 5000),
  is_internal boolean not null default false,
  created_at timestamptz not null default now()
);

create index if not exists support_ticket_messages_ticket_idx on public.support_ticket_messages (ticket_id, created_at);

-- ¿El usuario actual pertenece (activo) al negocio?
create or replace function public.is_org_member(p_org uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.staff s
    where s.id = auth.uid() and s.organization_id = p_org and s.is_active is not false
  );
$$;

grant execute on function public.is_org_member(uuid) to authenticated;

-- Al crear un ticket: autor, nombre y rol desde staff; un cliente no fija estado ni prioridad.
create or replace function public.support_ticket_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
  v_role text;
begin
  select full_name, role into v_name, v_role from public.staff where id = auth.uid();
  new.created_by := auth.uid();
  new.created_by_name := coalesce(v_name, new.created_by_name);
  new.created_by_role := coalesce(v_role, new.created_by_role);
  if not public.is_super_admin() then
    new.status := 'open';
    new.priority := 'normal';
    new.resolution_commit := null;
    new.resolved_at := null;
  end if;
  new.last_message_at := now();
  new.created_at := now();
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists support_ticket_before_insert on public.support_tickets;
create trigger support_ticket_before_insert
  before insert on public.support_tickets
  for each row execute function public.support_ticket_before_insert();

-- Al actualizar (solo superadmin): marca de tiempo y fecha de resolución.
create or replace function public.support_ticket_before_update()
returns trigger
language plpgsql
as $$
begin
  new.updated_at := now();
  if new.status in ('resolved', 'closed') and old.status not in ('resolved', 'closed') then
    new.resolved_at := now();
  elsif new.status not in ('resolved', 'closed') then
    new.resolved_at := null;
  end if;
  return new;
end;
$$;

drop trigger if exists support_ticket_before_update on public.support_tickets;
create trigger support_ticket_before_update
  before update on public.support_tickets
  for each row execute function public.support_ticket_before_update();

-- Al escribir un mensaje: autor desde staff, y el ticket se actualiza.
-- Si responde el cliente a un ticket esperando respuesta o resuelto, se reabre.
create or replace function public.support_message_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_name text;
begin
  select full_name into v_name from public.staff where id = auth.uid();
  new.author_id := auth.uid();
  new.author_name := case when new.author_kind = 'support' then 'Soporte FoodHub' else coalesce(v_name, new.author_name, 'Cliente') end;
  if new.author_kind = 'customer' then
    new.is_internal := false;
  end if;
  new.created_at := now();
  return new;
end;
$$;

drop trigger if exists support_message_before_insert on public.support_ticket_messages;
create trigger support_message_before_insert
  before insert on public.support_ticket_messages
  for each row execute function public.support_message_before_insert();

create or replace function public.support_message_after_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.is_internal then
    update public.support_tickets set updated_at = now() where id = new.ticket_id;
    return new;
  end if;
  update public.support_tickets
     set last_message_at = new.created_at,
         last_reply_by = new.author_kind,
         status = case
           when new.author_kind = 'customer' and status in ('waiting_customer', 'resolved') then 'open'
           else status
         end
   where id = new.ticket_id;
  return new;
end;
$$;

drop trigger if exists support_message_after_insert on public.support_ticket_messages;
create trigger support_message_after_insert
  after insert on public.support_ticket_messages
  for each row execute function public.support_message_after_insert();

-- Permisos
alter table public.support_tickets enable row level security;
alter table public.support_ticket_messages enable row level security;

grant select, insert on public.support_tickets to authenticated;
grant update (status, priority, resolution_commit) on public.support_tickets to authenticated;
grant select, insert on public.support_ticket_messages to authenticated;

drop policy if exists support_tickets_select on public.support_tickets;
create policy support_tickets_select on public.support_tickets
  for select to authenticated
  using (public.is_org_member(organization_id) or public.is_super_admin());

drop policy if exists support_tickets_insert on public.support_tickets;
create policy support_tickets_insert on public.support_tickets
  for insert to authenticated
  with check (public.is_org_member(organization_id) or public.is_super_admin());

drop policy if exists support_tickets_update on public.support_tickets;
create policy support_tickets_update on public.support_tickets
  for update to authenticated
  using (public.is_super_admin())
  with check (public.is_super_admin());

-- El negocio no ve las notas internas.
drop policy if exists support_messages_select on public.support_ticket_messages;
create policy support_messages_select on public.support_ticket_messages
  for select to authenticated
  using (
    public.is_super_admin()
    or (not is_internal and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and public.is_org_member(t.organization_id)
    ))
  );

drop policy if exists support_messages_insert on public.support_ticket_messages;
create policy support_messages_insert on public.support_ticket_messages
  for insert to authenticated
  with check (
    (author_kind = 'support' and public.is_super_admin())
    or (author_kind = 'customer' and not is_internal and exists (
      select 1 from public.support_tickets t
      where t.id = ticket_id and public.is_org_member(t.organization_id)
    ))
  );

-- Capturas privadas: <organization_id>/<archivo>.png
insert into storage.buckets (id, name, public)
values ('support-screenshots', 'support-screenshots', false)
on conflict (id) do update set public = false;

drop policy if exists support_screenshots_insert on storage.objects;
create policy support_screenshots_insert on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'support-screenshots'
    and (public.is_super_admin() or public.is_org_member(((storage.foldername(name))[1])::uuid))
  );

drop policy if exists support_screenshots_select on storage.objects;
create policy support_screenshots_select on storage.objects
  for select to authenticated
  using (
    bucket_id = 'support-screenshots'
    and (public.is_super_admin() or public.is_org_member(((storage.foldername(name))[1])::uuid))
  );

-- Reportes antiguos (app_feedback) como tickets cerrados, con su mensaje original.
do $$
declare
  r record;
  v_ticket uuid;
begin
  if to_regclass('public.app_feedback') is null then return; end if;
  for r in
    select f.* from public.app_feedback f
    where f.organization_id is not null
      and not exists (select 1 from public.support_tickets t where t.legacy_image_url is not distinct from f.image_url and t.created_at = f.created_at)
    order by f.created_at
  loop
    insert into public.support_tickets (organization_id, subject, category, legacy_image_url)
    values (r.organization_id, left(regexp_replace(r.description, '\s+', ' ', 'g'), 120), 'error', r.image_url)
    returning id into v_ticket;
    insert into public.support_ticket_messages (ticket_id, author_kind, body)
    values (v_ticket, 'customer', r.description);
    -- Los triggers usan auth.uid() y now(): se restauran autor y fechas originales.
    update public.support_ticket_messages
       set author_id = r.created_by,
           author_name = coalesce((select full_name from public.staff where id = r.created_by), 'Cliente'),
           created_at = r.created_at
     where ticket_id = v_ticket;
    update public.support_tickets
       set status = 'closed',
           created_by = r.created_by,
           created_by_name = (select full_name from public.staff where id = r.created_by),
           created_by_role = (select role from public.staff where id = r.created_by),
           last_reply_by = 'customer',
           created_at = r.created_at,
           last_message_at = r.created_at
     where id = v_ticket;
    update public.support_tickets set resolved_at = r.created_at where id = v_ticket;
  end loop;
end $$;
