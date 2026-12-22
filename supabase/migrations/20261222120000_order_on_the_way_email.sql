-- Correo "Tu pedido va en camino": cuando un repartidor propio toma un pedido de
-- delivery (driver_id pasa de vacío a un repartidor) se avisa al cliente por email.
-- Usa la misma cola (pos_receipts.mail) y el mismo envío (pos_receipts.dispatch)
-- que los demás correos del pedido, y respeta organizations.settings->emails
-- (order_on_the_way_channels; por omisión, activo para delivery).

alter table pos_receipts.mail drop constraint if exists mail_kind_check;
alter table pos_receipts.mail add constraint mail_kind_check
  check (kind = any (array['sale_notification', 'order_confirmed', 'order_ready', 'order_on_the_way']));

-- Envío: agrega el tipo nuevo, datos del reparto en el payload y, para correos al
-- cliente, usa el email del cliente registrado si la venta no tiene uno propio.
create or replace function pos_receipts.dispatch(due_order uuid default null)
returns void
language plpgsql
security definer
set search_path to ''
as $function$
declare job record; payload jsonb; recipient text; destination text; org_id uuid; channel text; req bigint; endpoint text; api_key text;
  pref text;
begin
  select decrypted_secret into endpoint from vault.decrypted_secrets where name='foodhub_pos_mail_url';
  select decrypted_secret into api_key from vault.decrypted_secrets where name='foodhub_pos_mail_public_key';
  if endpoint is null or api_key is null then return; end if;
  for job in select * from pos_receipts.mail where request_id is null and due_at <= now()
    and (due_order is null or order_id=due_order) order by due_at limit 50 for update skip locked
  loop
    select o.organization_id, pos_receipts.order_channel(o.delivery_type, o.order_type),
        nullif(trim(org.settings -> 'emails' ->> 'sale_notification_to'), '')
      into org_id, channel, destination
      from public.orders o join public.organizations org on org.id=o.organization_id where o.id=job.order_id;
    pref := case job.kind when 'sale_notification' then 'sale_notification'
      when 'order_confirmed' then 'customer_receipt'
      when 'order_on_the_way' then 'order_on_the_way' else 'order_ready' end;
    if not pos_receipts.email_enabled(org_id, pref, channel) then
      update pos_receipts.mail set request_id=0 where order_id=job.order_id and kind=job.kind;
      continue;
    end if;

    select jsonb_build_object('order_id',o.id,'order_number',o.order_number,'total',o.total,'subtotal',o.subtotal,
      'discount_amount',o.discount_amount,'delivery_fee',o.delivery_fee,'delivery_type',o.delivery_type,
      'order_type',o.order_type,
      'channel','POS','customer_name',o.customer_name,'customer_phone',o.customer_phone,
      'delivery_address',o.delivery_address,'picked_up_at',o.picked_up_at,
      'driver_name',(select d.full_name from public.staff d where d.id=o.driver_id),
      'amount_due',greatest(0, coalesce(o.total,0) - coalesce((select sum(p.amount) from public.payments p
        where p.order_id=o.id and p.status::text in ('paid','completed')),0)),
      'payment_method',(select p.method from public.payments p where p.order_id=o.id and p.status='paid' limit 1),
      -- Sin id del negocio, send-email no reemplaza el destino configurado por el correo del dueño.
      'organization',jsonb_build_object('id',case when job.kind='sale_notification' and destination is not null then null else org.id end,
        'name',org.name,'email',to_jsonb(org)->>'email','logo_url',to_jsonb(org)->>'logo_url'),
      'branch',jsonb_build_object('name',b.name,'address',to_jsonb(b)->>'address'),
      'items',(select jsonb_agg(jsonb_build_object('product_name',i.product_name,'quantity',i.quantity,'total_price',i.total_price)) from public.order_items i where i.order_id=o.id)),
      case when job.kind='sale_notification' then coalesce(destination, to_jsonb(org)->>'email')
        else coalesce(nullif(trim(s.customer_email),''), nullif(trim(c.email),'')) end
    into payload,recipient from public.orders o join pos_receipts.sales s on s.order_id=o.id
      join public.organizations org on org.id=o.organization_id join public.branches b on b.id=o.branch_id
      left join public.customers c on c.id=o.customer_id
      where o.id=job.order_id;
    if recipient is null and job.kind <> 'sale_notification' then
      update pos_receipts.mail set request_id=0 where order_id=job.order_id and kind=job.kind;
      continue;
    end if;
    select net.http_post(url:=endpoint, headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||api_key,'apikey',api_key),
      body:=jsonb_build_object('type',job.kind,'email',recipient,'data',payload),timeout_milliseconds:=20000) into req;
    update pos_receipts.mail set request_id=req where order_id=job.order_id and kind=job.kind;
  end loop;
end $function$;

-- El repartidor tomó el pedido: encola y envía el aviso (una sola vez por pedido).
-- Un error aquí nunca impide que el repartidor tome el pedido.
create or replace function pos_receipts.on_order_picked_up()
returns trigger
language plpgsql
security definer
set search_path to ''
as $function$
declare recipient text;
begin
  begin
    if new.delivery_type = 'delivery' and new.uber_delivery_id is null
      and pos_receipts.email_enabled(new.organization_id, 'order_on_the_way', 'delivery') then
      select coalesce(nullif(trim(s.customer_email),''), nullif(trim(c.email),'')) into recipient
        from public.orders o
        left join pos_receipts.sales s on s.order_id=o.id
        left join public.customers c on c.id=o.customer_id
        where o.id=new.id;
      if recipient is not null then
        insert into pos_receipts.sales(order_id) values(new.id) on conflict do nothing;
        insert into pos_receipts.mail values(new.id,'order_on_the_way',now(),null) on conflict do nothing;
        perform pos_receipts.dispatch(new.id);
      end if;
    end if;
  exception when others then
    raise warning 'on_order_picked_up: correo omitido para %: %', new.id, sqlerrm;
  end;
  return new;
end $function$;

drop trigger if exists order_picked_up_email on public.orders;
create trigger order_picked_up_email
  after update of driver_id on public.orders
  for each row
  when (old.driver_id is null and new.driver_id is not null
    and new.status not in ('delivered', 'cancelled', 'refunded'))
  execute function pos_receipts.on_order_picked_up();

-- Configuración: acepta y guarda order_on_the_way_channels (solo aplica a delivery).
create or replace function public.set_email_settings(prefs jsonb)
returns jsonb
language plpgsql
security definer
set search_path to ''
as $function$
declare org uuid; merged jsonb; destination text; clean jsonb;
begin
  select st.organization_id into org from public.staff st
    where st.id = auth.uid() and st.role in ('owner', 'manager', 'admin') limit 1;
  if org is null then raise exception 'Sin permiso para cambiar la configuración'; end if;
  if jsonb_typeof(prefs) is distinct from 'object' then raise exception 'Configuración inválida'; end if;

  select jsonb_build_object(
      'sale_notification_channels', to_jsonb(pos_receipts.email_channels(org, 'sale_notification')),
      'customer_receipt_channels', to_jsonb(pos_receipts.email_channels(org, 'customer_receipt')),
      'order_ready_channels', to_jsonb(pos_receipts.email_channels(org, 'order_ready')),
      'order_on_the_way_channels', to_jsonb(pos_receipts.email_channels(org, 'order_on_the_way')),
      'sale_notification_to', o.settings -> 'emails' -> 'sale_notification_to')
    into merged from public.organizations o where o.id = org for update;
  merged := merged || prefs;

  destination := nullif(trim(merged ->> 'sale_notification_to'), '');
  if destination is not null and (length(destination) > 254
    or destination !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
    raise exception 'Correo inválido';
  end if;

  clean := jsonb_build_object(
    'sale_notification_channels', pos_receipts.clean_channels(merged -> 'sale_notification_channels'),
    'sale_notification_to', destination,
    'customer_receipt_channels', pos_receipts.clean_channels(merged -> 'customer_receipt_channels'),
    'order_ready_channels', pos_receipts.clean_channels(merged -> 'order_ready_channels'),
    'order_on_the_way_channels', pos_receipts.clean_channels(merged -> 'order_on_the_way_channels'));

  update public.organizations
    set settings = coalesce(settings, '{}'::jsonb) || jsonb_build_object('emails', clean)
    where id = org;
  return clean;
end $function$;
