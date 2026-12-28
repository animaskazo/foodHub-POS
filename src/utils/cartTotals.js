// Fuente única de verdad para totales del carrito (POS + online).
//
// Modelo de datos:
// - Producto estándar: `item.price` es SOLO la base (+ variante ya incluida en
//   `addToCart`). Los ingredientes extra van en `item.selectedIngredients` y
//   SE SUMAN al total.
// - Combo/bundle: `item.price` YA es el total del combo (base + modificadores
//   de opciones + modificadores de variante + ingredientes extra de cada opción,
//   calculado en BundleSelectionModal / ProductDetailView). Por lo tanto NO se
//   deben sumar `selectedOptions` de nuevo (eso duplicaría el cobro en pantalla).

export const sumExtraIngredients = (ingredients) =>
  (ingredients || []).reduce((s, ing) => s + Math.round(ing.price || 0), 0);

export const getBundleOptionUnitPrice = (sel) => {
  let unit = Math.round(sel.priceModifier ?? sel.price ?? 0);
  if (sel.variant) {
    unit += Math.round(sel.variant.price_modifier || 0);
  }
  (sel.selectedIngredients || []).forEach((ing) => {
    if (ing.isExtra !== false) {
      unit += Math.round(ing.price || 0);
    }
  });
  return unit;
};

// Descuento de producto/categoría por unidad (lo calcula priceCartItems en cartDiscounts.js).
export const getCartItemDiscount = (item) => Math.max(0, Math.round(Number(item?.discountUnit) || 0));

/** Precio unitario sin el descuento de producto/categoría. */
export const getCartItemListUnitPrice = (item) => {
  const base = Math.round(item.price || 0);
  // Los combos ya traen el total calculado en `price`. No sumar opciones de nuevo.
  if (item.type === 'bundle') {
    return base;
  }
  return base + sumExtraIngredients(item.selectedIngredients);
};

/** Precio unitario cobrado (con el descuento de producto/categoría). */
export const getCartItemUnitPrice = (item) =>
  Math.max(0, getCartItemListUnitPrice(item) - getCartItemDiscount(item));

export const getCartItemLineTotal = (item) =>
  getCartItemUnitPrice(item) * (item.quantity || 1);

export const getCartTotal = (items = []) =>
  items.reduce((acc, i) => acc + getCartItemLineTotal(i), 0);

export const getCartTotalsWithTax = (items = [], taxRate = 0.19, discountAmount = 0) => {
  const total = getCartTotal(items);
  const discountedTotal = Math.max(0, total - discountAmount);
  const subtotal = Math.round(discountedTotal / (1 + taxRate));
  const tax = discountedTotal - subtotal;
  return { total: discountedTotal, subtotal, tax, originalTotal: total };
};

// ── Cupones ───────────────────────────────────────────────

export const calculateDiscount = (coupon, cartTotal) => {
  if (!coupon) return 0;
  if (coupon.type === 'percentage') {
    return Math.round(cartTotal * (coupon.value / 100));
  }
  return Math.min(Math.round(coupon.value), cartTotal);
};

export const getCartTotalsWithCoupon = (items = [], coupon = null, taxRate = 0.19) => {
  const cartTotal = getCartTotal(items);
  const discountAmount = coupon ? calculateDiscount(coupon, cartTotal) : 0;
  return getCartTotalsWithTax(items, taxRate, discountAmount);
};
