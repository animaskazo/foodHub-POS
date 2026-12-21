import test from 'node:test';
import assert from 'node:assert/strict';
import { describeUserAgent, relativeTime, summarizeTickets, ticketStatusLabel, isTicketOpen } from '../src/utils/support.js';

test('describe navegador y equipo', () => {
  assert.equal(describeUserAgent('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36'), 'Chrome en Windows');
  assert.equal(describeUserAgent('Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1'), 'Safari en iPhone');
  assert.equal(describeUserAgent('Mozilla/5.0 (Windows NT 10.0) AppleWebKit/537.36 Chrome/131.0 Safari/537.36 Edg/131.0'), 'Edge en Windows');
  assert.equal(describeUserAgent(''), 'Desconocido');
});

test('estados según quién lee y tickets abiertos', () => {
  assert.equal(ticketStatusLabel('waiting_customer'), 'Esperando tu respuesta');
  assert.equal(ticketStatusLabel('waiting_customer', 'support'), 'Esperando al cliente');
  assert.equal(isTicketOpen('in_review'), true);
  assert.equal(isTicketOpen('resolved'), false);
  assert.deepEqual(summarizeTickets([{ status: 'open' }, { status: 'waiting_customer' }, { status: 'closed' }]), { total: 3, open: 2, awaitingSupport: 1 });
});

test('tiempo relativo', () => {
  const now = new Date(2026, 11, 21, 12, 0);
  assert.equal(relativeTime(new Date(2026, 11, 21, 11, 55).toISOString(), now), 'hace 5 min');
  assert.equal(relativeTime(new Date(2026, 11, 21, 9, 0).toISOString(), now), 'hace 3 h');
  assert.equal(relativeTime(new Date(2026, 11, 20, 18, 0).toISOString(), now), 'ayer');
  assert.equal(relativeTime(new Date(2026, 11, 2, 18, 0).toISOString(), now), '2 dic');
});
