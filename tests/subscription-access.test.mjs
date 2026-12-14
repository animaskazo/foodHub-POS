import test from 'node:test';
import assert from 'node:assert/strict';
import { getSubscriptionStatus } from '../src/services/subscription.js';

test('free access survives an expired trial and is not shown as a trial', () => {
  const result = getSubscriptionStatus({ status: 'trialing', trial_ends_at: '2020-01-01', free_access: true });
  assert.equal(result.isActive, true);
  assert.equal(result.isTrial, false);
  assert.equal(result.isFree, true);
});
test('removing free access restores the existing expired trial', () => {
  assert.equal(getSubscriptionStatus({ status: 'trialing', trial_ends_at: '2020-01-01', free_access: false }).isActive, false);
});
test('legacy access is blocked after migration while paid access remains active', () => {
  assert.equal(getSubscriptionStatus({ status: 'legacy_active', free_access: false }).isActive, false);
  assert.equal(getSubscriptionStatus({ status: 'active', free_access: false }).isActive, true);
});
test('cancelled business may receive complimentary access', () => {
  assert.equal(getSubscriptionStatus({ status: 'cancelled', free_access: true }).isActive, true);
  assert.equal(getSubscriptionStatus({ status: 'cancelled', free_access: false }).isActive, false);
});

const DAY = 86400000;
const resumed = (overrides = {}) => ({
  status: 'trialing',
  free_access: false,
  resumed_first_charge_at: new Date(Date.now() + 5 * DAY).toISOString(),
  trial_ends_at: new Date(Date.now() + 8 * DAY).toISOString(),
  ...overrides,
});

test('a resumed subscription waiting for its first charge is active, not a trial', () => {
  const result = getSubscriptionStatus(resumed());
  assert.equal(result.isActive, true);
  assert.equal(result.isTrial, false);
  assert.equal(result.isResumed, true);
});
test('a resumed subscription keeps access during the grace days after the first charge date', () => {
  const result = getSubscriptionStatus(resumed({
    resumed_first_charge_at: new Date(Date.now() - DAY).toISOString(),
    trial_ends_at: new Date(Date.now() + 2 * DAY).toISOString(),
  }));
  assert.equal(result.isActive, true);
});
test('a resumed subscription expires when the grace days end without a confirmed payment', () => {
  const result = getSubscriptionStatus(resumed({
    resumed_first_charge_at: new Date(Date.now() - 4 * DAY).toISOString(),
    trial_ends_at: new Date(Date.now() - DAY).toISOString(),
  }));
  assert.equal(result.isActive, false);
  assert.equal(result.status, 'expired');
});
test('an immediate resume waiting for payment is active during the grace days', () => {
  assert.equal(getSubscriptionStatus(resumed({ status: 'pending_payment' })).isActive, true);
});
test('courtesy still wins over a resumed subscription', () => {
  const result = getSubscriptionStatus(resumed({ free_access: true }));
  assert.equal(result.isFree, true);
  assert.equal(result.isActive, true);
});
test('once the first payment is confirmed the subscription is simply active', () => {
  const result = getSubscriptionStatus(resumed({ status: 'active' }));
  assert.equal(result.isActive, true);
  assert.equal(result.isResumed, undefined);
});
