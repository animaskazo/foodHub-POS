-- Estado del cobro de cuenta (pending | paid | failed) para mostrar el resultado
-- al volver de Klap. Solo devuelve el estado si el cobro pertenece a la mesa.
DROP FUNCTION IF EXISTS public.get_table_account(UUID);

CREATE OR REPLACE FUNCTION public.get_table_account(p_token UUID, p_account_payment UUID DEFAULT NULL)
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
  v_status TEXT;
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
              'round', oi.round_no,
              'added_at', oi.created_at,
              'description', pr.description,
              'image', (SELECT pi.url FROM product_images pi WHERE pi.product_id = oi.product_id LIMIT 1)
            ) ORDER BY oi.round_no, oi.created_at, oi.id
          ), '[]'::jsonb)
          FROM order_items oi
          LEFT JOIN products pr ON pr.id = oi.product_id
          WHERE oi.order_id = o.id
            AND oi.parent_item_id IS NULL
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

  SELECT EXISTS (
    SELECT 1 FROM orders o
    JOIN payments p ON p.order_id = o.id
    WHERE o.table_id = v_table.id
      AND o.order_type = 'table'
      AND o.status IN ('pending', 'confirmed', 'preparing', 'ready')
      AND p.status::text IN ('paid', 'completed')
  ) INTO v_paid;

  IF p_account_payment IS NOT NULL THEN
    SELECT t.status INTO v_status
    FROM table_account_payments t
    WHERE t.id = p_account_payment AND t.table_id = v_table.id;
  END IF;

  RETURN jsonb_build_object(
    'table_name', v_table.name,
    'orders', v_orders,
    'total', v_total,
    'can_pay_account', (NOT v_paid AND v_total > 0),
    'account_payment_status', v_status
  );
END;
$$;

REVOKE ALL ON FUNCTION public.get_table_account(UUID, UUID) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.get_table_account(UUID, UUID) TO anon, authenticated;
