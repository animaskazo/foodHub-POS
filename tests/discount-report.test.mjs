import test from 'node:test';
import assert from 'node:assert/strict';
import { lineOriginalTotal, orderProductDiscount, summarizeDiscounts } from '../src/utils/discountReport.js';

test('precio original de una línea rebajada', () => {
  assert.equal(lineOriginalTotal({ quantity: 2, unit_price: 9600, total_price: 19200, discount_amount: 4800 }), 24000);
  assert.equal(lineOriginalTotal({ quantity: 2, unit_price: 9600, discount_amount: 4800 }), 24000);
  assert.equal(lineOriginalTotal({ quantity: 1, total_price: 5000, discount_amount: 0 }), null);
  assert.equal(lineOriginalTotal({ quantity: 1, total_price: 5000 }), null);
});

test('el descuento del pedido no cuenta los componentes de combos', () => {
  assert.equal(orderProductDiscount({ order_items: [{ id: 'a', discount_amount: 1000 }, { parent_item_id: 'a', discount_amount: 300 }] }), 1000);
});

test('resumen separa ofertas y cupones y ordena productos por descuento', () => {
  const summary = summarizeDiscounts([
    { discount_amount: 500, order_items: [{ product_name: 'Pizza', quantity: 2, discount_amount: 4800 }, { product_name: 'Bebida', quantity: 1, discount_amount: 0 }] },
    { discount_amount: 0, order_items: [{ product_name: 'Empanada', quantity: 3, discount_amount: 900 }, { product_name: 'Pizza', quantity: 1, discount_amount: 2400 }] },
    { discount_amount: 0, order_items: [{ product_name: 'Bebida', quantity: 1 }] },
  ]);
  assert.equal(summary.products, 8100);
  assert.equal(summary.coupons, 500);
  assert.equal(summary.total, 8600);
  assert.equal(summary.ordersWithDiscount, 2);
  assert.deepEqual(summary.topProducts, [{ name: 'Pizza', qty: 3, discount: 7200 }, { name: 'Empanada', qty: 3, discount: 900 }]);
});

test('sin pedidos el resumen queda en cero', () => {
  assert.deepEqual(summarizeDiscounts([]), { products: 0, coupons: 0, total: 0, ordersWithDiscount: 0, topProducts: [] });
});
