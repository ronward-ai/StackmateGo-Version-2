import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

/**
 * October audit, M11, through the REAL useTournament and its one-second tick:
 * a clock that was not ticking while a level ended must catch up from the end
 * time, not restart the next level from whenever it woke.
 */

vi.mock('@/lib/firebase', () => ({ db: {}, auth: {}, projectId: 'p', databaseId: 'd' }));
vi.mock('@/hooks/useAuth', () => ({
  useAuth: () => ({ user: { id: 'u1' }, isAnonymous: false, isLoading: false, isAuthenticated: true }),
}));
vi.mock('firebase/firestore', () => ({ doc: () => ({}), getDoc: async () => ({ exists: () => false }), onSnapshot: () => () => {} }));
vi.mock('@/lib/chimes', () => ({ playLevelComplete: () => {}, playThirtySecondWarning: () => {} }));

import { useTournament } from '@/hooks/useTournament';

const LEVELS = [
  { level: 1, small: 25, big: 50, ante: 0, duration: 600 },
  { level: 2, small: 50, big: 100, ante: 0, duration: 600 },
  { level: 3, small: 100, big: 200, ante: 0, duration: 600 },
];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setInterval', 'clearInterval', 'Date'] });
  vi.setSystemTime(new Date('2026-10-07T20:00:00Z'));
  localStorage.clear();
  localStorage.setItem('lastSignedInUid', 'u1');
  localStorage.setItem('tournamentBlindLevels::u1', JSON.stringify(LEVELS));
});
afterEach(() => { vi.useRealTimers(); });

describe('a clock that slept through the end of a level', () => {
  it('resumes the next level part-way through, on schedule', () => {
    const h = renderHook(() => useTournament(undefined));
    act(() => { h.result.current.startTimer(); });

    // The page is suspended: no ticks, while 13 minutes pass (level 1 is ten).
    vi.setSystemTime(new Date('2026-10-07T20:13:00Z'));
    act(() => { vi.advanceTimersByTime(1000); });

    const s = h.result.current.state;
    expect(s.currentLevel).toBe(1);
    // Level 2 started at 20:10, so at 20:13:01 it has 6:59 left — not 10:00.
    expect(s.secondsLeft).toBe(419);
  });

  it('passes through a whole level that elapsed while away', () => {
    const h = renderHook(() => useTournament(undefined));
    act(() => { h.result.current.startTimer(); });
    vi.setSystemTime(new Date('2026-10-07T20:25:00Z'));
    act(() => { vi.advanceTimersByTime(1000); });
    expect(h.result.current.state.currentLevel).toBe(2);
  });
});

// October audit, M16: the tick asked "all but one eliminated" while the rest of
// the app asks gameIsOver. Since the H7 fix an undo puts the champion back in
// play, so the state where the two disagreed is no longer reached this way — this
// guards the undo-and-resume path itself; the unification is what stops the
// three spellings drifting again.
describe('the clock and the end of the game agree', () => {
  it('runs again once the final bust-out is undone', () => {
    const h = renderHook(() => useTournament(undefined));
    act(() => { for (const n of ['A', 'B', 'C']) h.result.current.addPlayer(n); });
    const id = (n: string) => h.result.current.state.players.find(p => p.name === n)!.id;
    act(() => { h.result.current.eliminatePlayer(id('C')); });
    act(() => { h.result.current.eliminatePlayer(id('B')); });
    act(() => { h.result.current.undoBustOut(id('B')); });

    act(() => { h.result.current.startTimer(); });
    act(() => { vi.advanceTimersByTime(3000); });
    expect(h.result.current.state.isRunning).toBe(true);
    expect(h.result.current.getCurrentBlinds()).not.toBe('Finished');
  });
});

// December audit, D27, D28 and D29: what editing the structure does to the clock.
describe('editing the structure', () => {
  const L = (n: number, d: number) => Array.from({ length: n }, (_, i) => ({ small: 10 * (i + 1), big: 20 * (i + 1), ante: 0, duration: d }));
  const running = (minutes: number) => {
    const h = renderHook(() => useTournament(undefined));
    act(() => { h.result.current.startTimer(); });
    act(() => { vi.advanceTimersByTime(minutes * 60_000); });
    return h;
  };

  it('keeps the time already played when the current level gets longer', () => {
    const h = running(4);
    act(() => { h.result.current.updateBlindLevel(0, { duration: 1200 }); });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(h.result.current.state.secondsLeft).toBe(1200 - 241);
    expect(h.result.current.state.currentLevel).toBe(0);
  });

  it('the same length again does not restart the level', () => {
    const h = running(4);
    act(() => { h.result.current.updateBlindLevel(0, { duration: 600 }); });
    expect(h.result.current.state.secondsLeft).toBe(360);
  });

  it('a structure loaded before the start sets the clock', () => {
    const h = renderHook(() => useTournament(undefined));
    act(() => { h.result.current.setBlindLevels(L(5, 1200) as any); });
    expect(h.result.current.state.secondsLeft).toBe(1200);
  });

  it('a structure shorter than the level being played lands on its last level', () => {
    const h = running(21);
    expect(h.result.current.state.currentLevel).toBe(2);
    act(() => { h.result.current.setBlindLevels(L(2, 900) as any); });
    act(() => { vi.advanceTimersByTime(1000); });
    expect(h.result.current.state.currentLevel).toBe(1);
    expect(h.result.current.state.secondsLeft).toBe(899);
    expect(h.result.current.state.isRunning).toBe(true);
  });

  it('deleting the level being played moves on, not back', () => {
    const h = running(11);
    act(() => { h.result.current.removeLevel(1); });
    const s = h.result.current.state;
    expect(s.levels[s.currentLevel].big).toBe(200);
  });

  it('a free game is still free after a reload', () => {
    const h = renderHook(() => useTournament(undefined));
    act(() => { h.result.current.updatePrizeStructure({ buyIn: 0 }); });
    h.unmount();
    expect(renderHook(() => useTournament(undefined)).result.current.state.prizeStructure?.buyIn).toBe(0);
  });
});
