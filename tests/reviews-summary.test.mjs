import test from 'node:test';
import assert from 'node:assert/strict';
import { summarizeReviews, summarizeReviewRequests, reviewsToCsv, reviewRequestsToCsv, itemsSummary } from '../src/utils/reviews.js';

test('resumen de reseñas: promedio, distribución y últimos 30 días', () => {
  const now = new Date('2026-12-18T12:00:00Z');
  const summary = summarizeReviews([
    { rating: 5, comment: 'Excelente', submitted_at: '2026-12-17T10:00:00Z' },
    { rating: 4, comment: '', submitted_at: '2026-12-01T10:00:00Z' },
    { rating: 2, comment: 'Llegó frío', submitted_at: '2026-11-10T10:00:00Z' },
    { rating: 1, submitted_at: '2026-06-01T10:00:00Z' },
  ], now);
  assert.equal(summary.count, 4);
  assert.equal(summary.average, 3);
  assert.deepEqual(summary.distribution, { 5: 1, 4: 1, 3: 0, 2: 1, 1: 1 });
  assert.equal(summary.withComment, 2);
  assert.equal(summary.low, 2);
  assert.deepEqual(summary.last30, { count: 2, average: 4.5 });
  assert.deepEqual(summary.prev30, { count: 1, average: 2 });
  assert.equal(summary.lastAt, '2026-12-17T10:00:00Z');
  assert.equal(summarizeReviews([]).average, null);
});

test('resumen de solicitudes: estados, tasa de respuesta y motivos de omisión', () => {
  const summary = summarizeReviewRequests([
    { status: 'completed' }, { status: 'sent' }, { status: 'sent' }, { status: 'sent' },
    { status: 'skipped', skip_reason: 'no_email' }, { status: 'skipped', skip_reason: 'no_email' }, { status: 'skipped', skip_reason: 'order_cancelled' },
    { status: 'scheduled' }, { status: 'failed' },
  ]);
  assert.deepEqual(summary, {
    total: 9, scheduled: 1, sent: 3, completed: 1, skipped: 3, failed: 1, delivered: 4, responseRate: 0.25,
    skipReasons: { no_email: 2, order_cancelled: 1 },
  });
  assert.equal(summarizeReviewRequests([]).responseRate, null);
});

test('CSV de reseñas y solicitudes', () => {
  const items = [{ quantity: 2, product_name: 'Sushi' }, { quantity: 1, product_name: 'Salsa', parent_item_id: 'x' }];
  assert.equal(itemsSummary(items), '2× Sushi');
  const reviews = reviewsToCsv([{ submitted_at: 'd', rating: 5, comment: 'Rico, "muy"', order_number: 'online#1', customer_name: 'Ana', items, order_snapshot: { total: 9990 } }]);
  assert.equal(reviews.split('\n')[1], 'd,5,"Rico, ""muy""",online#1,Ana,,,2× Sushi,9990');
  const requests = reviewRequestsToCsv([{ created_at: 'c', status: 'skipped', skip_reason: 'no_email', attempts: 0, orders: { order_number: 'online#2', customer_id: 'k1' } }], { k1: { full_name: 'Beto', email: 'b@x.cl' } });
  assert.equal(requests.split('\n')[1], 'c,online#2,Beto,b@x.cl,skipped,,,,0,no_email,');
});
