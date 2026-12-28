// Descuentos en pedidos guardados: detalle por línea y resumen para reportes.
// Pura e idéntica en la web (src/utils/discountReport.js) y la app (lib/discountReport.js). Pruebas en ambos repos.
//
// Convención de order_items (web, app y WhatsApp):
// - unit_price / total_price: lo cobrado (ya rebajado).
// - discount_amount: descuento total de la línea (por todas sus unidades).
// - discount_source: 'product' | 'category' | null.
// orders.discount_amount es el cupón del pedido.

const money = value => Math.max(0, Math.round(Number(value) || 0));

/** Precio original de la línea (para tacharlo) o null si no tuvo descuento. */
export function lineOriginalTotal(item) {
  const off = money(item?.discount_amount);
  if (!off) return null;
  const charged = item?.total_price != null
    ? money(item.total_price)
    : money(item?.unit_price) * Math.max(1, Number(item?.quantity) || 1);
  return charged + off;
}

/** Descuento por ofertas de un pedido (sin contar componentes de combos). */
export function orderProductDiscount(order) {
  return (order?.order_items || [])
    .filter(item => !item.parent_item_id)
    .reduce((sum, item) => sum + money(item.discount_amount), 0);
}

/**
 * Resumen de descuentos de un conjunto de pedidos (ya filtrados como venta válida).
 * Devuelve totales por tipo, pedidos con algún descuento y los productos con más descuento.
 */
export function summarizeDiscounts(orders = [], top = 5) {
  let products = 0;
  let coupons = 0;
  let ordersWithDiscount = 0;
  const byProduct = new Map();
  for (const order of orders || []) {
    const productOff = orderProductDiscount(order);
    const couponOff = money(order?.discount_amount);
    products += productOff;
    coupons += couponOff;
    if (productOff || couponOff) ordersWithDiscount += 1;
    for (const item of order?.order_items || []) {
      const off = money(item.discount_amount);
      if (item.parent_item_id || !off) continue;
      const name = item.product_name || 'Sin nombre';
      const row = byProduct.get(name) || { name, qty: 0, discount: 0 };
      row.qty += Math.max(1, Number(item.quantity) || 1);
      row.discount += off;
      byProduct.set(name, row);
    }
  }
  const topProducts = [...byProduct.values()].sort((a, b) => b.discount - a.discount || b.qty - a.qty).slice(0, top);
  return { products, coupons, total: products + coupons, ordersWithDiscount, topProducts };
}
