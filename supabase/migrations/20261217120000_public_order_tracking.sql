-- "Seguir mi pedido" en la tienda online: el cliente busca su pedido con el número y su teléfono.
-- Devuelve solo el id y el número, y solo si el teléfono coincide (últimos 8 dígitos),
-- para pedidos online de los últimos 30 días. El detalle se carga después como en la confirmación.

create or replace function public.public_find_order(
  p_organization_id uuid,
  p_order_number text,
  p_phone text
)
returns table (id uuid, order_number text)
language sql
stable
security definer
set search_path = public
as $$
  with input as (
    select
      nullif(ltrim(regexp_replace(coalesce(p_order_number, ''), '\D', '', 'g'), '0'), '') as num,
      right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 8) as phone
  )
  select o.id, o.order_number
  from orders o
  cross join input i
  where o.organization_id = p_organization_id
    and o.order_type = 'online'
    and i.num is not null
    and length(i.phone) = 8
    and ltrim(o.order_number, '0') = i.num
    and right(regexp_replace(coalesce(o.customer_phone, ''), '\D', '', 'g'), 8) = i.phone
    and o.created_at > now() - interval '30 days'
  order by o.created_at desc
  limit 1;
$$;

revoke all on function public.public_find_order(uuid, text, text) from public;
grant execute on function public.public_find_order(uuid, text, text) to anon, authenticated;
