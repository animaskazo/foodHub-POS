import test from 'node:test';
import assert from 'node:assert/strict';
import { buildScheduleDays, isAllowedScheduledDate } from '../src/utils/scheduling.js';

const open = { open: '10:00', close: '20:00', closed: false };
const closed = { closed: true };
const week = (overrides = {}) => ({ mon: open, tue: open, wed: open, thu: open, fri: open, sat: open, sun: closed, ...overrides });
// Lunes 21 de diciembre de 2026, 15:00
const monday = new Date(2026, 11, 21, 15, 0);

test('sin la opción: 7 días seguidos desde hoy, incluidos los cerrados', () => {
  const days = buildScheduleDays(week(), { now: monday });
  assert.equal(days.length, 7);
  assert.equal(days[0].iso, '2026-12-21');
  assert.equal(days[0].label, 'Hoy');
  assert.equal(days[1].label, 'Mañana');
  assert.ok(days.some((d) => d.iso === '2026-12-27'), 'incluye el domingo cerrado');
});

test('desde el próximo día abierto: lunes → martes, sin hoy y sin días cerrados', () => {
  const days = buildScheduleDays(week(), { now: monday, fromNextOpenDay: true });
  assert.equal(days[0].iso, '2026-12-22');
  assert.equal(days[0].label, 'Mañana');
  assert.equal(days.length, 7);
  assert.ok(!days.some((d) => d.iso === '2026-12-21'), 'no incluye hoy');
  assert.ok(!days.some((d) => d.iso === '2026-12-27'), 'no incluye el domingo cerrado');
});

test('si mañana está cerrado, empieza en el siguiente día abierto', () => {
  const days = buildScheduleDays(week({ tue: closed }), { now: monday, fromNextOpenDay: true });
  assert.equal(days[0].iso, '2026-12-23');
});

test('sábado con domingo cerrado empieza el lunes', () => {
  const saturday = new Date(2026, 11, 26, 12, 0);
  const days = buildScheduleDays(week(), { now: saturday, fromNextOpenDay: true });
  assert.equal(days[0].iso, '2026-12-28');
});

test('sin días abiertos no ofrece ninguno; sin horario configurado, todos abiertos', () => {
  const allClosed = Object.fromEntries(['mon', 'tue', 'wed', 'thu', 'fri', 'sat', 'sun'].map((k) => [k, closed]));
  assert.equal(buildScheduleDays(allClosed, { now: monday, fromNextOpenDay: true }).length, 0);
  assert.equal(buildScheduleDays(null, { now: monday, fromNextOpenDay: true })[0].iso, '2026-12-22');
});

test('valida que la fecha programada no sea hoy cuando la opción está activa', () => {
  const todayLater = new Date(2026, 11, 21, 19, 0).toISOString();
  const tomorrow = new Date(2026, 11, 22, 11, 0).toISOString();
  assert.equal(isAllowedScheduledDate(todayLater, { now: monday, fromNextOpenDay: true }), false);
  assert.equal(isAllowedScheduledDate(tomorrow, { now: monday, fromNextOpenDay: true }), true);
  assert.equal(isAllowedScheduledDate(todayLater, { now: monday, fromNextOpenDay: false }), true);
});
