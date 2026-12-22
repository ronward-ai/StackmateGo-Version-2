import { useState, useEffect, useRef, useCallback } from 'react';
import { doc, onSnapshot } from 'firebase/firestore';
import { db } from '@/lib/firebase';
import { useAuth } from './useAuth';

/**
 * Whether payments are configured, asked of the server rather than guessed
 * from a build-time variable.
 *
 * This used to be `!!import.meta.env.VITE_API_BASE_URL` — a variable that
 * answers "where does the API live" (empty is CORRECT on Railway, where the
 * client and server share an origin), not "are payments configured". The two
 * questions got conflated, which is what made turning Stripe on a trap:
 * setting STRIPE_SECRET_KEY etc. on Railway did nothing to the CLIENT,
 * because the client's flag was baked into the build from an unrelated
 * variable nobody was setting either way.
 *
 * `/api/payments-status` is the real signal — server/routes.ts's
 * `paymentsConfigured()` checks the actual Stripe env vars. Fetched once and
 * cached at module scope, since it answers a question about server
 * configuration that does not change within a running session.
 */
let paymentsActivePromise: Promise<boolean> | null = null;

/**
 * How long to wait for the answer before treating it as "payments off" — the
 * same safe default a failed request already gets. Reported from a pub on a
 * patchy hotspot: the request sat unanswered, `isPro` stayed at its initial
 * `false`, and Go Live put up "subscribe, this is a premium feature" while no
 * subscription exists. Exported for the test.
 */
export const PAYMENTS_STATUS_TIMEOUT_MS = 5000;

export function fetchPaymentsActive(): Promise<boolean> {
  if (!paymentsActivePromise) {
    const timeout = new Promise<{ enabled: boolean }>(resolve =>
      setTimeout(() => resolve({ enabled: false }), PAYMENTS_STATUS_TIMEOUT_MS));
    paymentsActivePromise = Promise.race([
      fetch('/api/payments-status').then(res => (res.ok ? res.json() : { enabled: false })),
      timeout,
    ])
      .then(data => !!data.enabled)
      // A network error, or an older deployed server without this route yet,
      // must not be mistaken for "payments are configured and this user is
      // not Pro" — it means the question could not be answered, and the safe
      // default is the same one payments-not-configured already uses.
      .catch(() => false);
  }
  return paymentsActivePromise;
}

export function useSubscription() {
  const { user, isAnonymous } = useAuth();
  const [isPro, setIsPro] = useState(false);
  const [isLoading, setIsLoading] = useState(true);
  const [paymentsActive, setPaymentsActive] = useState(false);
  /** This account's own status, once its document has actually been read. */
  const statusRef = useRef<{ uid: string; pro: boolean } | null>(null);
  const waitersRef = useRef<Array<() => void>>([]);

  useEffect(() => {
    if (!user || isAnonymous) {
      setIsPro(false);
      setIsLoading(false);
      return;
    }

    let cancelled = false;
    let unsub: (() => void) | undefined;

    fetchPaymentsActive().then(paymentsActive => {
      if (cancelled) return;
      setPaymentsActive(paymentsActive);

      if (!paymentsActive) {
        // Payments not yet configured — grant Pro to all registered users,
        // exactly as before, just decided by a real check now.
        setIsPro(true);
        setIsLoading(false);
        return;
      }

      unsub = onSnapshot(doc(db, 'users', user.id), (snap) => {
        const pro = snap.data()?.subscriptionStatus === 'pro';
        setIsPro(pro);
        statusRef.current = { uid: user.id, pro };
        waitersRef.current.splice(0).forEach(go => go());
        setIsLoading(false);
      }, (error) => {
        // Leave the last known value alone rather than demoting a paying
        // customer on a transient blip — this used to call setIsPro(false)
        // here, which flashed Pro features off for anyone mid-session while
        // the listener reconnects. A blip self-heals on the next successful
        // snapshot; this only needs to stop making it worse.
        console.error('Subscription status listener error:', error);
        setIsLoading(false);
      });
    });

    return () => {
      cancelled = true;
      unsub?.();
    };
  }, [user?.id, isAnonymous]);

  /**
   * Whether this account may use a Pro feature RIGHT NOW — for a press, not a
   * render. Waits for the payments answer (bounded, above) instead of reading
   * `isPro` while it is still at its initial false: payments off means yes.
   */
  const ensurePro = useCallback(async (): Promise<boolean> => {
    if (!user || isAnonymous) return false;
    const paymentsActive = await fetchPaymentsActive();
    if (!paymentsActive) return true;
    // Wait for the account's own record as well: on slow Wi-Fi it is still on its
    // way, and a paying customer was asked to pay again (December audit, D15).
    // Never answered is not "no" — nobody is refused on a failed read.
    if (statusRef.current?.uid !== user.id) {
      await new Promise<void>(resolve => {
        waitersRef.current.push(resolve);
        setTimeout(resolve, PAYMENTS_STATUS_TIMEOUT_MS);
      });
    }
    return statusRef.current?.uid === user.id ? statusRef.current.pro : true;
  }, [user?.id, isAnonymous]); // eslint-disable-line react-hooks/exhaustive-deps

  return { isPro, isLoading, paymentsActive, ensurePro };
}

/** Test seam: forget the cached answer. */
export function resetPaymentsStatusForTest() { paymentsActivePromise = null; }
