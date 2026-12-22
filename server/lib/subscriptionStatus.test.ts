import { describe, it, expect } from 'vitest';
import { statusForSubscription, statusFromSubscriptions } from './subscriptionStatus';

describe('statusForSubscription', () => {
  it('active and trialing are pro', () => {
    expect(statusForSubscription('active')).toBe('pro');
    expect(statusForSubscription('trialing')).toBe('pro');
  });

  it('a failed payment loses pro immediately', () => {
    expect(statusForSubscription('past_due')).toBe('free');
    expect(statusForSubscription('unpaid')).toBe('free');
  });

  it('a subscription that never started, or was explicitly paused, is not pro', () => {
    expect(statusForSubscription('incomplete')).toBe('free');
    expect(statusForSubscription('incomplete_expired')).toBe('free');
    expect(statusForSubscription('paused')).toBe('free');
  });

  it('a fully cancelled subscription is not pro', () => {
    expect(statusForSubscription('canceled')).toBe('free');
  });

  // The whole point of this function: cancel-at-period-end needs no special
  // case, because Stripe leaves status at 'active' for the rest of the paid
  // period regardless of whether cancel_at_period_end is set. This function
  // only ever sees `status`, never that flag, on purpose.
  it('does not need to know about cancel_at_period_end — active is active', () => {
    expect(statusForSubscription('active')).toBe('pro');
  });

  it('an unrecognised future Stripe status is treated as not-pro, not as a crash', () => {
    expect(statusForSubscription('some_new_status_stripe_adds_later')).toBe('free');
  });
});

describe('statusFromSubscriptions', () => {
  const sub = (status: string, over: any = {}) => ({ status, metadata: { uid: 'u1' }, customer: 'cus_1', ...over });
  it('is Pro when any one subscription is, whatever happened to the others', () => {
    expect(statusFromSubscriptions([sub('canceled'), sub('active', { customer: 'cus_2' })], 'u1')).toEqual({ status: 'pro', customer: 'cus_2' });
  });
  it('is Free with none, or none paying', () => {
    expect(statusFromSubscriptions([], 'u1').status).toBe('free');
    expect(statusFromSubscriptions([sub('incomplete'), sub('past_due')], 'u1').status).toBe('free');
  });
  it('does not count a subscription that names another account', () => {
    expect(statusFromSubscriptions([sub('active', { metadata: { uid: 'u2' } })], 'u1').status).toBe('free');
  });
});
