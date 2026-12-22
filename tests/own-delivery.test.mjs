import test from 'node:test';
import assert from 'node:assert/strict';
import { durationLabel, ownDeliveryState, ownDeliverySteps, ownDeliveryTotalMinutes } from '../src/utils/ownDelivery.js';

const order = {
  status: 'delivered', driver_id: 'd1',
  ready_at: '2026-12-22T12:00:00Z', picked_up_at: '2026-12-22T12:05:00Z', delivered_at: '2026-12-22T12:27:00Z',
};

test('estado del reparto propio', () => {
  assert.equal(ownDeliveryState(order), 'delivered');
  assert.equal(ownDeliveryState({ status: 'ready', driver_id: 'd1' }), 'on_the_way');
  assert.equal(ownDeliveryState({ status: 'ready' }), 'waiting');
});

test('pasos con hora y minutos desde el anterior', () => {
  const steps = ownDeliverySteps(order);
  assert.deepEqual(steps.map(s => s.done), [true, true, true]);
  assert.deepEqual(steps.map(s => s.minutes), [null, 5, 22]);
  const onTheWay = ownDeliverySteps({ ...order, status: 'ready', delivered_at: null });
  assert.equal(onTheWay[2].done, false);
});

test('tiempo total y etiqueta', () => {
  assert.equal(ownDeliveryTotalMinutes(order), 27);
  assert.equal(ownDeliveryTotalMinutes({ status: 'ready' }), null);
  assert.equal(durationLabel(27), '27 min');
  assert.equal(durationLabel(75), '1 h 15 min');
  assert.equal(durationLabel(120), '2 h');
});
