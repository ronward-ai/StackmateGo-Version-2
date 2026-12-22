import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

/**
 * December audit, D1 and D2, through the REAL useLeagueSettings.
 *
 * The points system was saved whenever `settings` changed: over the league's real
 * scheme if it had not loaded yet, and then for ever, because every save comes
 * back as a new object. Firestore here echoes each save, as the SDK does.
 */
const fs = vi.hoisted(() => ({ next: null as any, docs: [] as any[], writes: [] as any[] }));
vi.mock('@/lib/firebase', () => ({ db: {}, collections: { leagueSettings: {} } }));
const auth = { user: { id: 'u1' }, isAnonymous: false };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => auth }));
vi.mock('firebase/firestore', () => ({
  addDoc: async () => ({ id: 'x' }), deleteDoc: async () => {}, serverTimestamp: () => Math.random(),
  query: () => ({}), where: () => ({}), doc: (_d: unknown, _c: string, id: string) => ({ id }),
  setDoc: async (ref: any, data: any) => {
    fs.writes.push({ id: ref.id, ...JSON.parse(JSON.stringify(data)) });
    fs.docs = [...fs.docs.filter(d => d.id !== ref.id), { id: ref.id, ...data }];
    fs.next(snap());
  },
  onSnapshot: (_r: any, _o: any, next: any) => { fs.next = next; return () => {}; },
}));
const snap = (fromCache = false) => ({
  docs: fs.docs.map(d => ({ id: d.id, data: () => JSON.parse(JSON.stringify(d)) })), metadata: { fromCache },
});

let uid = 0;
let league = '';
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear();
  auth.user = { id: `u${++uid}` }; league = `L${uid}`; // a fresh shared listener each time
  fs.docs = []; fs.writes = [];
});
afterEach(() => { vi.useRealTimers(); });

import { useLeagueSettings } from '@/hooks/useLeagueSettings';
import { DEFAULT_LEAGUE_SETTINGS } from '@/types/leagueSettings';

const saved = (multiplier: number) => ({
  id: `${auth.user.id}_${league}`, userId: auth.user.id, leagueId: league, isDefault: true, name: 'n',
  settings: { ...DEFAULT_LEAGUE_SETTINGS, pointsSystem: { ...DEFAULT_LEAGUE_SETTINGS.pointsSystem, formula: { type: 'linear', baseMultiplier: multiplier } } },
});
const open = () => renderHook(() => useLeagueSettings(undefined, league));
const mult = (h: any) => h.result.current.settings.pointsSystem.formula.baseMultiplier;
const tick = (ms: number) => act(async () => { await vi.advanceTimersByTimeAsync(ms); });

describe('saving the points system', () => {
  it('writes nothing while the saved copy is still loading, and then adopts it', async () => {
    const h = open();
    await tick(5000);
    expect(fs.writes).toEqual([]);
    fs.docs = [saved(77)];
    act(() => fs.next(snap()));
    await tick(5000);
    expect(mult(h)).toBe(77);
    expect(fs.writes).toEqual([]);
  });

  it('does not take an empty offline cache for an answer', async () => {
    open();
    act(() => fs.next(snap(true)));
    await tick(5000);
    expect(fs.writes).toEqual([]);
  });

  it('saves one edit once, and never again', async () => {
    fs.docs = [saved(77)];
    const h = open();
    act(() => fs.next(snap()));
    act(() => { h.result.current.updatePointsSystem({ ...h.result.current.settings.pointsSystem, formula: { type: 'linear', baseMultiplier: 5 } } as any); });
    await tick(60_000);
    expect(fs.writes).toHaveLength(1);
    expect(fs.writes[0].settings.pointsSystem.formula.baseMultiplier).toBe(5);
    expect(mult(h)).toBe(5);
  });

  it('an edit made before the saved copy arrived loses to it', async () => {
    const h = open();
    act(() => { h.result.current.resetToDefaults(); });
    fs.docs = [saved(77)];
    act(() => fs.next(snap()));
    await tick(5000);
    expect(mult(h)).toBe(77);
    expect(fs.writes).toEqual([]);
  });

  it('an echo does not undo an edit still being typed', async () => {
    fs.docs = [saved(77)];
    const h = open();
    act(() => fs.next(snap()));
    act(() => { h.result.current.updatePointsSystem({ ...h.result.current.settings.pointsSystem, formula: { type: 'linear', baseMultiplier: 5 } } as any); });
    act(() => fs.next(snap()));
    expect(mult(h)).toBe(5);
  });

  it('gives a league with nothing saved one document, once', async () => {
    open();
    act(() => fs.next(snap()));
    await tick(60_000);
    expect(fs.writes).toHaveLength(1);
  });
});
