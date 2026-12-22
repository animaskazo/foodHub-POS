-- Repartidor propio: rol 'driver' y datos de la entrega en el pedido.
--
-- El repartidor es un miembro del equipo con rol driver. En la app móvil ve solo
-- los pedidos de reparto propio (delivery_provider = 'own'), toma uno (driver_id +
-- picked_up_at) y lo marca entregado con una foto (delivery_photo_url).
-- El acceso a orders ya lo da tenant_isolation (organization_id = current_org_id()),
-- así que no hacen falta políticas nuevas.

alter type staff_role add value if not exists 'driver';

alter table public.orders
  add column if not exists driver_id uuid references public.staff(id) on delete set null,
  add column if not exists picked_up_at timestamptz,
  add column if not exists delivery_photo_url text;

create index if not exists idx_orders_driver_id on public.orders(driver_id) where driver_id is not null;

comment on column public.orders.driver_id is 'Repartidor propio (staff con rol driver) que lleva el pedido.';
comment on column public.orders.picked_up_at is 'Cuándo el repartidor tomó el pedido.';
comment on column public.orders.delivery_photo_url is 'Foto de la entrega tomada por el repartidor.';
