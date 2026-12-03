-- Cobro de la cuenta completa de una mesa desde el QR.
-- Un solo cobro en Klap por el total de los pedidos abiertos de la mesa.

CREATE TABLE IF NOT EXISTS table_account_payments (
  id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  table_id    UUID NOT NULL REFERENCES restaurant_tables(id) ON DELETE CASCADE,
  order_ids   UUID[] NOT NULL,
  amount      NUMERIC(12,2) NOT NULL,
  status      TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'paid', 'failed')),
  klap_order_id TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  paid_at     TIMESTAMPTZ
);

-- Sin políticas: solo el service role (edge functions) la lee o escribe.
ALTER TABLE table_account_payments ENABLE ROW LEVEL SECURITY;

-- Cuenta de una mesa para el cliente. Devuelve solo lo necesario:
-- pedidos abiertos sin pagos, productos, estados y total. Sin datos personales.
-- can_pay_account es false si algún pedido de la mesa ya tiene un pago registrado.
CREATE OR REPLACE FUNCTION public.get_table_account(p_token UUID)
RETURNS jsonb
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_table  restaurant_tables%ROWTYPE;
  v_orders jsonb;
  v_total  NUMERIC := 0;
  v_paid   BOOLEAN;
BEGIN
  SELECT * INTO v_table FROM restaurant_tables WHERE qr_token = p_token;
  IF NOT FOUND THEN
    RETURN NULL;
  END IF;

  SELECT
    COALESCE(jsonb_agg(
      jsonb_build_object(
        'id', o.id,
        'order_number', o.order_number,
        'status', o.status,
        'total', o.total,
        'created_at', o.created_at,
        'items', (
          SELECT COALESCE(jsonb_agg(
            jsonb_build_object(
              'name', oi.product_name,
              'quantity', oi.quantity,
              'total', oi.total_price,
              'description', pr.description,
              'image', (SELECT pi.url FROM product_images pi WHERE pi.product_id = oi.product_id LIMIT 1)
            ) ORDER BY oi.product_name
          ), '[]'::jsonb)
          FROM order_items oi
          LEFT JOIN products pr ON pr.id = oi.product_id
          WHERE oi.order_id = o.id
        )
      ) ORDER BY o.created_at
    ), '[]'::jsonb),
    COALESCE(SUM(o.total), 0)
  INTO v_orders, v_total
  FROM orders o
  WHERE o.table_id = v_table.id
    AND o.order_type = 'table'
    AND o.status IN ('pending', 'confirmed', 'preparing', 'ready')
    AND NOT EXISTS (
      SELECT 1 FROM payments p
      WHERE p.order_id = o.id AND p.status::text IN ('paid', 'completed')
    );

  -- Hay pagos registrados en pedidos activos de la mesa (ej. cobrado en caja)
  SELECT EXISTS (
    SELECT 1 FROM orders o
    JOIN payments p ON p.order_id = o.id
    WHERE o.table_id = v_table.id
      AND o.order_type = 'table'
      AND o.status IN ('pending', 'confirmed', 'preparing', 'ready')
      AND p.status::text IN ('paid', 'completed')
  ) INTO v_paid;

  RETURN jsonb_build_object(
    'table_name', v_table.name,
    'orders', v_orders,
    'total', v_total,
    'can_pay_account', (NOT v_paid AND v_total > 0)
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_table_account(UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_table_account(UUID) TO anon, authenticated;
