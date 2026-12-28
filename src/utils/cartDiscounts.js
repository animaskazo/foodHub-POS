// Aplica los descuentos de producto/categoría al carrito (POS web: 'pos'; tienda/QR: 'online').
// Idempotente: `price` sigue siendo el precio de lista y el descuento va aparte en `discountUnit`,
// así cualquier flujo que arme o edite una línea (variantes, combos, cantidades) se recalcula solo.
import { resolveDiscount, discountInfoOf } from './discounts.js';
import { getCartItemDiscount, getCartItemListUnitPrice, getCartItemUnitPrice } from './cartTotals.js';

// Base del descuento: precio con variante (sin extras). En combos, el precio base del combo.
function discountBaseOf(item) {
  if (item.type === 'bundle') return Math.round(Number(item.discountBase ?? 0));
  return Math.round(Number(item.price) || 0);
}

export function priceCartItem(item, channel, now = new Date()) {
  if (!item || (!item.discount && !item.discountCategories?.length)) {
    return item?.discountUnit ? { ...item, discountUnit: 0, discountSource: null } : item;
  }
  const { discountAmount, source } = resolveDiscount({
    product: item.discount, categories: item.discountCategories || [],
    unitPrice: discountBaseOf(item), channel, now,
  });
  if ((item.discountUnit || 0) === discountAmount && (item.discountSource || null) === source) return item;
  return { ...item, discountUnit: discountAmount, discountSource: source };
}

export function priceCartItems(items, channel, now = new Date()) {
  if (!Array.isArray(items)) return items;
  let changed = false;
  const next = items.map(item => {
    const priced = priceCartItem(item, channel, now);
    if (priced !== item) changed = true;
    return priced;
  });
  return changed ? next : items;
}

/**
 * Descuento por unidad de un producto del catálogo sobre `listPrice` (precio con variante; en combos,
 * el base del combo). Para mostrar «antes / ahora» antes de agregarlo al carrito.
 */
export function unitDiscountFor(product, listPrice, channel, now = new Date()) {
  const base = product?.type === 'bundle' ? Math.round(Number(product?.discountBase) || 0) : Math.round(Number(listPrice) || 0);
  return resolveDiscount({ product: product?.discount, categories: product?.discountCategories || [], unitPrice: base, channel, now }).discountAmount;
}

/** { price, originalPrice }: originalPrice es null si no hay descuento. */
export function discountedPrice(product, listPrice, channel, now = new Date()) {
  const list = Math.round(Number(listPrice) || 0);
  const off = unitDiscountFor(product, list, channel, now);
  return off ? { price: Math.max(0, list - off), originalPrice: list } : { price: list, originalPrice: null };
}

/** Columnas de registro para order_items. */
export function orderItemDiscountColumns(item) {
  const unitDiscount = getCartItemDiscount(item);
  if (!unitDiscount) return { original_unit_price: null, discount_amount: 0, discount_source: null };
  return {
    original_unit_price: getCartItemListUnitPrice(item),
    discount_amount: unitDiscount * (item.quantity || 1),
    discount_source: item.discountSource || null,
  };
}

/** Líneas para couponEligibleTotal: el cupón solo descuenta lo que no tiene rebaja. */
export function couponLines(items = []) {
  return items.map(item => ({ lineTotal: getCartItemUnitPrice(item) * (item.quantity || 1), discountAmount: getCartItemDiscount(item) }));
}

/** Campos de descuento que el catálogo agrega a cada producto. */
export function catalogDiscountFields(product) {
  return {
    discount: discountInfoOf(product),
    discountCategories: (product.product_categories || []).map(pc => discountInfoOf(pc.categories)).filter(Boolean),
    discountBase: Math.round(Number(product.base_price) || 0),
  };
}

/** Porcentaje de rebaja para la etiqueta de oferta (hacia abajo: nunca exagera el ahorro). */
export function offerPercent(price, originalPrice) {
  const original = Math.round(Number(originalPrice) || 0);
  const final = Math.round(Number(price) || 0);
  return original > final && original > 0 ? Math.floor(((original - final) / original) * 100) : 0;
}

/** Ahorro total del carrito por descuentos de producto/categoría. */
export function cartSavings(items = []) {
  return items.reduce((sum, item) => sum + getCartItemDiscount(item) * (item.quantity || 1), 0);
}

/** Ahorro de un pedido guardado (order_items.discount_amount ya es el total de la línea). */
export function orderSavings(items = []) {
  return items.filter(item => !item.parent_item_id).reduce((sum, item) => sum + Math.max(0, Math.round(Number(item.discount_amount) || 0)), 0);
}
