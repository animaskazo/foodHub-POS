-- Descuentos por producto y por categoría (paso 1: solo datos y regla; ningún canal los usa aún).
--
-- Reglas (espejo exacto de src/utils/discounts.js y de lib/discounts.js en la app móvil):
-- - Un descuento es porcentaje (1–100) o monto fijo en pesos, con interruptor, fechas opcionales
--   y los canales donde rige (pos, online, whatsapp).
-- - Rige si está encendido, tiene valor > 0, la fecha actual está dentro de [inicio, fin) y el
--   canal está incluido.
-- - Manda el del producto. Si el producto no tiene uno vigente, se usa el de su categoría (si
--   tuviera varias categorías con descuento vigente, el que más rebaja).
-- - Se aplica al precio unitario con variante (sin extras). Un monto fijo nunca deja el precio
--   bajo $0. Se redondea a pesos enteros.
--
-- Seguro para lo existente: columnas nuevas con valores por defecto «sin descuento» (los datos
-- actuales no cambian), agregar columnas con default constante no reescribe la tabla, y la
-- función nueva no la llama nadie todavía.

-- ── Productos y categorías ────────────────────────────────────────────────────
do $$
declare t text;
begin
  foreach t in array array['products', 'categories'] loop
    execute format($f$
      alter table public.%1$I
        add column if not exists discount_type text,
        add column if not exists discount_value numeric(12,2) not null default 0,
        add column if not exists discount_active boolean not null default false,
        add column if not exists discount_starts_at timestamptz,
        add column if not exists discount_ends_at timestamptz,
        add column if not exists discount_channels text[] not null default array['pos', 'online', 'whatsapp']
    $f$, t);

    execute format('alter table public.%1$I drop constraint if exists %1$s_discount_check', t);
    execute format($f$
      alter table public.%1$I add constraint %1$s_discount_check check (
        (discount_type is null or discount_type in ('percentage', 'fixed'))
        and discount_value >= 0
        and (discount_type is distinct from 'percentage' or discount_value <= 100)
        and (discount_starts_at is null or discount_ends_at is null or discount_ends_at > discount_starts_at)
        and discount_channels <@ array['pos', 'online', 'whatsapp']
        and (not discount_active or (discount_type is not null and discount_value > 0))
      )
    $f$, t);
  end loop;
end $$;

comment on column public.products.discount_type is 'percentage | fixed. Null = sin descuento.';
comment on column public.products.discount_channels is 'Canales donde rige el descuento: pos, online, whatsapp.';
comment on column public.categories.discount_type is 'percentage | fixed. Aplica a los productos de la categoría sin descuento propio vigente.';

-- ── Líneas de pedido: registro del descuento aplicado ─────────────────────────
-- Las ventas existentes quedan con descuento 0 y sin precio original (= unit_price).
alter table public.order_items
  add column if not exists original_unit_price numeric(12,2),
  add column if not exists discount_amount numeric(12,2) not null default 0,
  add column if not exists discount_source text;

alter table public.order_items drop constraint if exists order_items_discount_check;
alter table public.order_items add constraint order_items_discount_check check (
  discount_amount >= 0 and (discount_source is null or discount_source in ('product', 'category'))
);

comment on column public.order_items.original_unit_price is 'Precio unitario antes del descuento de producto/categoría.';
comment on column public.order_items.discount_amount is 'Descuento total de la línea (unitario × cantidad).';
comment on column public.order_items.discount_source is 'product | category: de dónde vino el descuento.';

-- ── Regla única de precio con descuento ───────────────────────────────────────
create or replace function public.discount_is_live(
  p_type text, p_value numeric, p_active boolean, p_starts timestamptz, p_ends timestamptz,
  p_channels text[], p_channel text, p_at timestamptz
) returns boolean
language sql immutable
set search_path = public, pg_temp
as $$
  select coalesce(p_active, false)
    and p_type in ('percentage', 'fixed')
    and coalesce(p_value, 0) > 0
    and (p_starts is null or p_at >= p_starts)
    and (p_ends is null or p_at < p_ends)
    and p_channel = any(coalesce(p_channels, array[]::text[]));
$$;

create or replace function public.discount_amount_for(p_type text, p_value numeric, p_unit_price numeric)
returns numeric
language sql immutable
set search_path = public, pg_temp
as $$
  select case
    when coalesce(p_unit_price, 0) <= 0 then 0
    when p_type = 'percentage' then least(round(p_unit_price * least(p_value, 100) / 100), round(p_unit_price))
    when p_type = 'fixed' then least(round(p_value), round(p_unit_price))
    else 0
  end;
$$;

-- Precio unitario final de un producto en un canal. p_unit_price = precio con variante, sin extras.
create or replace function public.discounted_unit_price(
  p_product_id uuid, p_unit_price numeric, p_channel text, p_at timestamptz default now()
) returns table (final_unit_price numeric, discount_amount numeric, discount_source text)
language sql stable
set search_path = public, pg_temp
as $$
  with product_discount as (
    select public.discount_amount_for(p.discount_type, p.discount_value, p_unit_price) as amount
    from products p
    where p.id = p_product_id
      and public.discount_is_live(p.discount_type, p.discount_value, p.discount_active,
        p.discount_starts_at, p.discount_ends_at, p.discount_channels, p_channel, p_at)
  ),
  category_discount as (
    select max(public.discount_amount_for(c.discount_type, c.discount_value, p_unit_price)) as amount
    from product_categories pc
    join categories c on c.id = pc.category_id
    where pc.product_id = p_product_id
      and c.is_active
      and public.discount_is_live(c.discount_type, c.discount_value, c.discount_active,
        c.discount_starts_at, c.discount_ends_at, c.discount_channels, p_channel, p_at)
  ),
  chosen as (
    select
      coalesce((select amount from product_discount), (select amount from category_discount), 0) as amount,
      case
        when exists (select 1 from product_discount) then 'product'
        when (select amount from category_discount) > 0 then 'category'
      end as source
  )
  select round(coalesce(p_unit_price, 0)) - amount, amount, case when amount > 0 then source end
  from chosen;
$$;

grant execute on function public.discount_is_live(text, numeric, boolean, timestamptz, timestamptz, text[], text, timestamptz) to anon, authenticated, service_role;
grant execute on function public.discount_amount_for(text, numeric, numeric) to anon, authenticated, service_role;
grant execute on function public.discounted_unit_price(uuid, numeric, text, timestamptz) to anon, authenticated, service_role;
