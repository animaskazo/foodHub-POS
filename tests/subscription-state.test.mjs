import test from 'node:test';
import assert from 'node:assert/strict';
import {
  chileDate,
  flowDate,
  flowStatusToLocal,
  isLiveFlowStatus,
  resolveResumeStart,
  resumeAccessEndsAt,
  flowStartInstant,
  isPendingStartFlowSubscription,
  RESUME_GRACE_DAYS,
  startOfChileDay,
} from '../supabase/functions/_shared/subscription-state.js';

test('estados 1 y 2 de Flow están vigentes, el resto está terminado', () => {
  assert.equal(isLiveFlowStatus(1), true);
  assert.equal(isLiveFlowStatus('2'), true);
  assert.equal(isLiveFlowStatus(0), false);
  assert.equal(isLiveFlowStatus(4), false);
});

test('una suscripción en prueba o con inicio futuro no se marca como cancelada', () => {
  assert.equal(flowStatusToLocal({ remoteStatus: 2, morose: false, localStatus: 'trialing' }), undefined);
  assert.equal(flowStatusToLocal({ remoteStatus: 4, morose: false, localStatus: 'active' }), 'cancelled');
  assert.equal(flowStatusToLocal({ remoteStatus: 0, morose: false, localStatus: 'active' }), 'cancelled');
});

test('la morosidad pasa a past_due y se recupera a pending_payment', () => {
  assert.equal(flowStatusToLocal({ remoteStatus: 1, morose: true, localStatus: 'active' }), 'past_due');
  assert.equal(flowStatusToLocal({ remoteStatus: 1, morose: false, localStatus: 'past_due' }), 'pending_payment');
  assert.equal(flowStatusToLocal({ remoteStatus: 1, morose: false, localStatus: 'active' }), undefined);
});

test('flowDate interpreta las fechas sin zona como hora de Chile', () => {
  assert.equal(flowDate('2026-12-12 10:50:29'), '2026-12-12T13:50:29.000Z');
  assert.equal(flowDate(null), null);
  assert.equal(flowDate('no es una fecha'), null);
});

test('chileDate usa el día calendario de Chile, no el de UTC', () => {
  assert.equal(chileDate('2026-12-31T03:00:00Z'), '2026-12-31');
  assert.equal(chileDate('2027-01-01T02:59:59Z'), '2026-12-31');
  assert.equal(chileDate('2027-01-01T03:00:00Z'), '2027-01-01');
});

test('startOfChileDay devuelve la medianoche local en verano e invierno', () => {
  assert.equal(startOfChileDay('2027-01-01'), '2027-01-01T03:00:00.000Z');
  assert.equal(startOfChileDay('2026-07-01'), '2026-07-01T04:00:00.000Z');
  assert.equal(startOfChileDay('2027-02-30'), null);
});

test('retomar empieza al terminar el período pagado', () => {
  const result = resolveResumeStart({ periodEnd: '2026-12-31T03:00:00Z', now: new Date('2026-12-14T13:00:00Z') });
  assert.deepEqual(result, { immediate: false, startDate: '2026-12-31', today: '2026-12-14' });
});

test('retomar acepta una fecha de inicio explícita', () => {
  const result = resolveResumeStart({
    periodEnd: '2026-12-31T03:00:00Z', override: '2027-01-01', now: new Date('2026-12-14T13:00:00Z'),
  });
  assert.equal(result.startDate, '2027-01-01');
  assert.equal(result.immediate, false);
});

test('sin período pagado vigente el cobro es inmediato', () => {
  const now = new Date('2026-12-14T13:00:00Z');
  assert.equal(resolveResumeStart({ periodEnd: null, now }).immediate, true);
  assert.equal(resolveResumeStart({ periodEnd: '2026-12-01T03:00:00Z', now }).immediate, true);
  assert.equal(resolveResumeStart({ periodEnd: '2026-12-31T03:00:00Z', override: '2026-12-14', now }).immediate, true);
});

test('retomar rechaza fechas inválidas o demasiado lejanas', () => {
  const now = new Date('2026-12-14T13:00:00Z');
  assert.match(resolveResumeStart({ override: '31-12-2026', now }).error, /no es válida/);
  assert.match(resolveResumeStart({ override: '2027-02-30', now }).error, /no es válida/);
  assert.match(resolveResumeStart({ override: '2028-01-01', now }).error, /no puede superar/);
});

test('una suscripción retomada mantiene el acceso 3 días después del primer cobro', () => {
  assert.equal(RESUME_GRACE_DAYS, 3);
  assert.equal(resumeAccessEndsAt('2026-12-31T03:00:00.000Z'), '2027-01-03T03:00:00.000Z');
  assert.equal(resumeAccessEndsAt('no es fecha'), null);
});

test('flowStartInstant acepta un día o una fecha y hora de Flow, en hora de Chile', () => {
  assert.equal(flowStartInstant('2026-12-31'), '2026-12-31T03:00:00.000Z');
  assert.equal(flowStartInstant('2026-12-31 00:00:00'), '2026-12-31T03:00:00.000Z');
  assert.equal(flowStartInstant(''), null);
  assert.equal(flowStartInstant(null), null);
});

test('estado 0 con inicio futuro es una suscripción vigente que todavía no empieza', () => {
  const now = new Date('2026-12-14T15:00:00Z');
  const startsAt = '2027-01-01T03:00:00.000Z';
  assert.equal(isPendingStartFlowSubscription({ remoteStatus: 0, startsAt, now }), true);
  assert.equal(flowStatusToLocal({ remoteStatus: 0, morose: false, localStatus: 'trialing', startsAt, now }), undefined);
  assert.equal(isPendingStartFlowSubscription({ remoteStatus: 0, startsAt: null, now }), true);
});
test('estado 0 con inicio ya pasado (más la gracia) se considera terminado', () => {
  const now = new Date('2027-01-10T15:00:00Z');
  assert.equal(flowStatusToLocal({ remoteStatus: 0, morose: false, localStatus: 'trialing', startsAt: '2027-01-01T03:00:00.000Z', now }), 'cancelled');
  assert.equal(flowStatusToLocal({ remoteStatus: 4, morose: false, localStatus: 'active', startsAt: '2027-01-01T03:00:00.000Z', now: new Date('2026-12-14T15:00:00Z') }), 'cancelled');
});
