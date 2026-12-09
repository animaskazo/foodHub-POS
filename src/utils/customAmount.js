// Monto libre en el POS: una línea del carrito sin producto del catálogo.
// Se guarda en order_items con product_id = null, item_type = 'custom' y status = 'ready'
// (no pasa por cocina ni descuenta stock).

export const CUSTOM_AMOUNT_NAME = 'Monto libre';

export const isCustomCartItem = (item) => item?.type === 'custom';

export const createCustomCartItem = ({ amount, description }) => ({
  cartItemId: `custom-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
  productId: null,
  type: 'custom',
  name: description?.trim() || CUSTOM_AMOUNT_NAME,
  price: Math.round(amount),
  quantity: 1,
  selectedIngredients: [],
});

// Campos de order_items según el tipo de línea.
export const orderItemTypeFields = (item) => (isCustomCartItem(item)
  ? { product_id: null, item_type: 'custom', status: 'ready' }
  : { product_id: item.productId || item.id });
