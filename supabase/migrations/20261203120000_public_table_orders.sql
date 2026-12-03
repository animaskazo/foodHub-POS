-- Pedidos QR por mesa desde la tienda pública (order_type = 'table').
-- Solo se aceptan si la mesa existe y pertenece a la sucursal del pedido.

DROP POLICY IF EXISTS "Public insert orders" ON orders;
CREATE POLICY "Public insert orders"
  ON orders FOR INSERT
  WITH CHECK (
    order_type = 'online'
    OR (
      order_type = 'table'
      AND table_id IS NOT NULL
      AND EXISTS (
        SELECT 1 FROM restaurant_tables t
        WHERE t.id = orders.table_id
          AND t.branch_id = orders.branch_id
      )
    )
  );

DROP POLICY IF EXISTS "Public read own order" ON orders;
CREATE POLICY "Public read own order"
  ON orders FOR SELECT
  USING (
    order_type = 'online'
    OR (order_type = 'table' AND table_id IS NOT NULL)
  );

DROP POLICY IF EXISTS "Public update own online order" ON orders;
CREATE POLICY "Public update own online order"
  ON orders FOR UPDATE
  USING (
    order_type IN ('online', 'whatsapp')
    OR (order_type = 'table' AND table_id IS NOT NULL)
  )
  WITH CHECK (
    order_type IN ('online', 'whatsapp')
    OR (order_type = 'table' AND table_id IS NOT NULL)
  );
