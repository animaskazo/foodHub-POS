import test from 'node:test';
import assert from 'node:assert/strict';
import { priceCartItems, discountedPrice, orderItemDiscountColumns, couponLines, catalogDiscountFields, offerPercent, cartSavings, orderSavings } from '../src/utils/cartDiscounts.js';
import { getCartItemUnitPrice, getCartTotal, getCartItemListUnitPrice } from '../src/utils/cartTotals.js';
import { couponEligibleTotal } from '../src/utils/discounts.js';

const NOW = new Date('2026-12-28T15:00:00Z');
const pct = (value, extra = {}) => ({ discount_active: true, discount_type: 'percentage', discount_value: value, discount_channels: ['pos', 'online', 'whatsapp'], ...extra });

test('el descuento se aplica al precio con variante; los extras se cobran completos', () => {
  const [item] = priceCartItems([{ id: 'p', price: 12000, quantity: 2, selectedIngredients: [{ price: 1000 }], discount: pct(20) }], 'pos', NOW);
  assert.equal(item.discountUnit, 2400);
  assert.equal(getCartItemListUnitPrice(item), 13000);
  assert.equal(getCartItemUnitPrice(item), 10600);
  assert.equal(getCartTotal([item]), 21200);
});

test('es idempotente y se recalcula si cambia la línea', () => {
  const once = priceCartItems([{ id: 'p', price: 10000, quantity: 1, discount: pct(10) }], 'pos', NOW);
  assert.equal(priceCartItems(once, 'pos', NOW), once, 'sin cambios devuelve el mismo arreglo');
  const changed = priceCartItems([{ ...once[0], price: 20000 }], 'pos', NOW);
  assert.equal(changed[0].discountUnit, 2000);
});

test('respeta el canal', () => {
  const [item] = priceCartItems([{ id: 'p', price: 10000, quantity: 1, discount: pct(10, { discount_channels: ['online'] }) }], 'pos', NOW);
  assert.equal(item.discountUnit || 0, 0);
});

test('combo: el descuento se calcula sobre el precio base del combo', () => {
  const [item] = priceCartItems([{ id: 'c', type: 'bundle', price: 15000, discountBase: 10000, quantity: 1, discount: pct(10) }], 'online', NOW);
  assert.equal(item.discountUnit, 1000);
  assert.equal(getCartItemUnitPrice(item), 14000);
});

test('líneas sin datos de descuento (monto libre, pedidos guardados) no cambian', () => {
  const items = [{ cartItemId: 'custom-1', price: 5000, quantity: 1 }];
  assert.equal(priceCartItems(items, 'pos', NOW), items);
});

test('categoría del catálogo aplica si el producto no tiene descuento propio', () => {
  const product = { base_price: 8000, product_categories: [{ categories: { is_active: true, ...pct(25) } }] };
  const fields = catalogDiscountFields(product);
  assert.deepEqual(discountedPrice({ price: 8000, ...fields }, 8000, 'online', NOW), { price: 6000, originalPrice: 8000 });
});

test('registro en order_items y base del cupón', () => {
  const [discounted, normal] = priceCartItems([
    { id: 'a', price: 10000, quantity: 3, discount: pct(10) },
    { id: 'b', price: 4000, quantity: 1 },
  ], 'pos', NOW);
  assert.deepEqual(orderItemDiscountColumns(discounted), { original_unit_price: 10000, discount_amount: 3000, discount_source: 'product' });
  assert.deepEqual(orderItemDiscountColumns(normal), { original_unit_price: null, discount_amount: 0, discount_source: null });
  assert.equal(couponEligibleTotal(couponLines([discounted, normal])), 4000);
});

test('etiqueta de oferta y ahorro para el cliente', () => {
  assert.equal(offerPercent(9600, 12000), 20);
  assert.equal(offerPercent(4500, 4990), 9); // 9,8 % se muestra como 9 %: nunca exagera
  assert.equal(offerPercent(5000, null), 0);
  assert.equal(cartSavings([{ price: 10000, quantity: 2, discountUnit: 2000 }, { price: 3000, quantity: 1 }]), 4000);
  assert.equal(orderSavings([{ id: 'a', discount_amount: 4000 }, { parent_item_id: 'a', discount_amount: 999 }, { discount_amount: null }]), 4000);
});
