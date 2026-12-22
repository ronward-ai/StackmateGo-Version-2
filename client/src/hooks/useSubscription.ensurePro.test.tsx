import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

// Reported from a pub on a patchy hotspot: Go Live asked the director to
// subscribe while payments were switched off, because isPro sat at its initial
// false while /api/payments-status went unanswered.

const fs = vi.hoisted(() => ({ next: null as any }));
vi.mock('@/lib/firebase', () => ({ db: {} }));
vi.mock('firebase/firestore', () => ({ doc: () => ({}), onSnapshot: (_r: unknown, next: any) => { fs.next = next; return () => {}; } }));
vi.mock('./useAuth', () => ({ useAuth: () => ({ user: { id: 'u1' }, isAnonymous: false }) }));

import { useSubscription, resetPaymentsStatusForTest, PAYMENTS_STATUS_TIMEOUT_MS } from './useSubscription';

describe('ensurePro — asked at the press, never read off a value still loading', () => {
  beforeEach(() => { resetPaymentsStatusForTest(); vi.useFakeTimers(); });
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });

  it('a payments answer that never arrives counts as payments off: Pro, after the timeout', async () => {
    vi.stubGlobal('fetch', vi.fn(() => new Promise(() => {})));
    const { result } = renderHook(() => useSubscription());
    expect(result.current.isPro).toBe(false); // still loading — the bug read this
    let answer: boolean | undefined;
    const pending = result.current.ensurePro().then(v => { answer = v; });
    await act(async () => { await vi.advanceTimersByTimeAsync(PAYMENTS_STATUS_TIMEOUT_MS); });
    await pending;
    expect(answer).toBe(true);
  });

  it('payments switched on and no Pro status: not Pro', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ enabled: true }) })));
    const { result } = renderHook(() => useSubscription());
    let answer: boolean | undefined;
    await act(async () => {
      const pending = result.current.ensurePro().then(v => { answer = v; });
      await vi.advanceTimersByTimeAsync(10);
      fs.next({ data: () => undefined });
      await pending;
    });
    expect(answer).toBe(false);
  });

  // December audit, D15.
  it('a Pro customer whose record is slow to arrive is waited for, not asked to pay again', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ enabled: true }) })));
    const { result } = renderHook(() => useSubscription());
    let answer: boolean | undefined;
    await act(async () => {
      const pending = result.current.ensurePro().then(v => { answer = v; });
      await vi.advanceTimersByTimeAsync(2000);
      expect(answer).toBeUndefined();
      fs.next({ data: () => ({ subscriptionStatus: 'pro' }) });
      await pending;
    });
    expect(answer).toBe(true);
  });

  it('a record that never arrives refuses nobody', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => ({ ok: true, json: async () => ({ enabled: true }) })));
    const { result } = renderHook(() => useSubscription());
    let answer: boolean | undefined;
    await act(async () => {
      const pending = result.current.ensurePro().then(v => { answer = v; });
      await vi.advanceTimersByTimeAsync(PAYMENTS_STATUS_TIMEOUT_MS + 10);
      await pending;
    });
    expect(answer).toBe(true);
  });
});
