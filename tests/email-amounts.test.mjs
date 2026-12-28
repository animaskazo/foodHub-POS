import test from 'node:test';
import assert from 'node:assert/strict';
import { emailLine, emailSummary } from '../supabase/functions/_shared/emailAmounts.js';

test('línea con descuento: desde el carrito o desde order_items', () => {
  assert.deepEqual(emailLine({ quantity: 2, total_price: 19200, original_total_price: 24000 }), { total: 19200, original: 24000 });
  assert.deepEqual(emailLine({ quantity: 2, total_price: 19200, discount_amount: 4800 }), { total: 19200, original: 24000 });
  assert.deepEqual(emailLine({ quantity: 2, total_price: 19200, original_unit_price: 12000 }), { total: 19200, original: 24000 });
  assert.deepEqual(emailLine({ quantity: 1, total_price: 5000, discount_amount: 0 }), { total: 5000, original: null });
});

test('el subtotal sale de las líneas aunque el remitente mande un neto', () => {
  const summary = emailSummary({
    total: 23200, subtotal: 19496, discount_amount: 1000, delivery_fee: 2000,
    items: [{ quantity: 2, total_price: 19200, discount_amount: 4800 }, { quantity: 1, total_price: 3000 }],
  });
  assert.deepEqual(summary, { subtotal: 22200, savings: 4800, coupon: 1000, deliveryFee: 2000, total: 23200 });
  assert.equal(summary.subtotal - summary.coupon + summary.deliveryFee, summary.total);
});

test('sin líneas con precio usa el subtotal recibido o lo deduce del total', () => {
  assert.equal(emailSummary({ total: 10000, subtotal: 9000, items: [] }).subtotal, 9000);
  assert.equal(emailSummary({ total: 10000, delivery_fee: 2000, discount_amount: 500 }).subtotal, 8500);
});

test('los componentes de un combo no se suman dos veces', () => {
  const summary = emailSummary({ total: 8000, items: [{ id: 'a', quantity: 1, total_price: 8000 }, { parent_item_id: 'a', quantity: 1, total_price: 3000 }] });
  assert.equal(summary.subtotal, 8000);
});
