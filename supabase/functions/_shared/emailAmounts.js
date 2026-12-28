// Montos de los correos de pedido (confirmación, pedido listo, aviso de venta).
// Una sola regla para todos los remitentes (web, app, WhatsApp) para que el correo
// siempre cuadre: líneas con su precio cobrado → subtotal − cupón + envío = total.
// Pura: se prueba con node --test (tests/email-amounts.test.mjs).

const round = value => Math.round(Number(value) || 0);
const hasValue = value => value !== null && value !== undefined && value !== '';

/**
 * Precio cobrado de la línea y, si tuvo descuento de producto/categoría, su precio original.
 * Acepta líneas de carrito (original_total_price) y filas de order_items (discount_amount
 * = descuento total de la línea, original_unit_price = precio de lista por unidad).
 */
export function emailLine(item) {
  const total = round(item?.total_price);
  const qty = Math.max(1, round(item?.quantity) || 1);
  let original = round(item?.original_total_price);
  if (!original && round(item?.discount_amount) > 0) original = total + round(item.discount_amount);
  if (!original && round(item?.original_unit_price) > 0) original = round(item.original_unit_price) * qty;
  return { total, original: original > total ? original : null };
}

/**
 * Resumen del pedido para el correo. El subtotal sale de las líneas (precios ya rebajados),
 * así cuadra con lo que se ve arriba aunque el remitente mande un subtotal neto o sin cupón.
 */
export function emailSummary(data) {
  const items = (data?.items || []).filter(item => !item?.parent_item_id);
  const priced = items.filter(item => hasValue(item?.total_price));
  const lines = priced.map(emailLine);
  const coupon = Math.max(0, round(data?.discount_amount));
  const deliveryFee = Math.max(0, round(data?.delivery_fee));
  const total = round(data?.total);
  const subtotal = priced.length
    ? lines.reduce((sum, line) => sum + line.total, 0)
    : hasValue(data?.subtotal) ? round(data.subtotal) : total + coupon - deliveryFee;
  const savings = lines.reduce((sum, line) => sum + (line.original ? line.original - line.total : 0), 0);
  return { subtotal, savings, coupon, deliveryFee, total };
}

export const emailMoney = value => `$${round(value).toLocaleString('es-CL')}`;
