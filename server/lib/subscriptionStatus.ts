/**
 * What a Stripe subscription status means for `users/{uid}.subscriptionStatus`.
 *
 * `customer.subscription.updated` fires on every status transition, and was
 * unhandled entirely — only a hard `customer.subscription.deleted` ever took
 * Pro away, so a subscription going `past_due` or `unpaid` kept Pro forever.
 *
 * The policy, confirmed rather than assumed: a failed payment (`past_due`,
 * `unpaid`) loses Pro immediately — it's usually accidental, Stripe keeps
 * retrying the card, and nothing is lost by re-upgrading once it's fixed. A
 * deliberate cancellation is different: the customer already paid for the
 * current period, so Pro should last until it actually ends rather than
 * cutting off mid-period.
 *
 * That second case needs NO special handling here, which is the point of
 * writing it down: Stripe's own `cancel_at_period_end` leaves `status` at
 * `'active'` for the whole remaining period — the subscription doesn't
 * transition to `'canceled'` until the period is actually over, at which
 * point `customer.subscription.deleted` fires (handled separately, unchanged,
 * always `'free'`). So "active" mapping to "pro" already IS "keep Pro until
 * the period ends" — this function only ever sees `status`, and that is
 * deliberate: the cancel-at-period-end flag is not a distinct input to it.
 */
export type SubscriptionStatus =
  | 'active' | 'trialing'
  | 'past_due' | 'unpaid' | 'incomplete' | 'incomplete_expired' | 'paused' | 'canceled'
  | (string & {}); // Stripe adds statuses over time; anything unrecognised is treated as not-pro.

export function statusForSubscription(status: SubscriptionStatus): 'pro' | 'free' {
  return status === 'active' || status === 'trialing' ? 'pro' : 'free';
}

/**
 * What an account is, from every subscription Stripe holds for it: Pro if any one
 * of them is. An old cancelled subscription must not take Pro from somebody who has
 * since subscribed again. A subscription stamped with ANOTHER account's uid (one
 * card, two logins) counts for that account, not this one.
 */
export function statusFromSubscriptions(
  subscriptions: readonly { status: SubscriptionStatus; metadata?: Record<string, string> | null; customer?: string | { id: string } | null }[],
  uid: string,
): { status: 'pro' | 'free'; customer?: string } {
  const paying = subscriptions
    .filter(s => !s.metadata?.uid || s.metadata.uid === uid)
    .find(s => statusForSubscription(s.status) === 'pro');
  const customer = typeof paying?.customer === 'string' ? paying.customer : paying?.customer?.id;
  return { status: paying ? 'pro' : 'free', ...(customer ? { customer } : {}) };
}
