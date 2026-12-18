import test from 'node:test';
import assert from 'node:assert/strict';
import { describeOrderStatus, describePayment, ORDER_PROGRESS_STEPS } from '../src/utils/orderStatus.js';
import { projectMomentum, rubberband } from '../src/utils/spring.js';

test('cada estado del pedido tiene título, detalle y tramo de progreso', () => {
  const at = (status, extra = {}) => describeOrderStatus({ status, ...extra }, { storeName: 'Hugo Burgers', prepTime: 20 });
  assert.deepEqual(at('pending'), { title: 'Recibimos tu pedido', detail: 'Hugo Burgers lo confirmará en unos minutos.', step: 0, final: false });
  assert.equal(at('preparing').detail, 'Suele estar listo en unos 20 minutos.');
  assert.equal(at('preparing').step, 1);
  assert.equal(at('ready').title, 'Listo para retirar');
  assert.equal(at('ready', { delivery_type: 'delivery' }).title, 'Listo para despacho');
  assert.equal(at('ready', { delivery_type: 'delivery', uber_status: 'dropoff' }).title, 'Va en camino');
  assert.deepEqual([at('delivered').step, at('delivered').final], [ORDER_PROGRESS_STEPS.length - 1, true]);
  assert.deepEqual([at('cancelled').step, at('cancelled').final], [-1, true]);
  assert.equal(at('algo-nuevo').title, 'Recibimos tu pedido');
});

test('el pago dice si ya se pagó online o se paga al retirar o recibir', () => {
  assert.equal(describePayment({ payments: [{ method: 'online_gateway', payment_details: { provider: 'flow' } }] }), 'Pagado online con Flow');
  assert.equal(describePayment({ payments: [{ method: 'online_gateway' }] }), 'Pagado online con Klap');
  assert.equal(describePayment({ delivery_type: 'delivery', payments: [] }), 'Pagas al recibir');
  assert.equal(describePayment({}), 'Pagas al retirar');
});

test('el gesto proyecta el impulso y resiste en el borde', () => {
  assert.equal(projectMomentum(0), 0);
  assert.ok(projectMomentum(1000) > 90 && projectMomentum(1000) < 110);
  assert.ok(projectMomentum(-1000) < 0);
  const small = rubberband(20, 600);
  const large = rubberband(400, 600);
  assert.ok(small < 20 && large < 400 && large > small);
  assert.ok(large / 400 < small / 20, 'cuanto más se pasa del borde, menos sigue al dedo');
});
