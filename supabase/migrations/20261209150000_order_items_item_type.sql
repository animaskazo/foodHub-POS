-- Monto libre en el POS: ítems de pedido que no corresponden a un producto del catálogo.
-- item_type = 'product' (por defecto) o 'custom' (monto libre, sin product_id).
-- Los ítems 'custom' se insertan con status = 'ready' para que la cocina no los muestre.

ALTER TABLE order_items
  ADD COLUMN IF NOT EXISTS item_type text NOT NULL DEFAULT 'product';

ALTER TABLE order_items
  DROP CONSTRAINT IF EXISTS order_items_item_type_check;

ALTER TABLE order_items
  ADD CONSTRAINT order_items_item_type_check
  CHECK (item_type IN ('product', 'custom'));

-- Un monto libre nunca apunta a un producto.
ALTER TABLE order_items
  DROP CONSTRAINT IF EXISTS order_items_custom_without_product;

ALTER TABLE order_items
  ADD CONSTRAINT order_items_custom_without_product
  CHECK (item_type <> 'custom' OR product_id IS NULL);
