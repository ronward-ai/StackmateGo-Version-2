import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, act } from '@testing-library/react';

/**
 * While a director's leagues load, useLeague hands out a placeholder league id.
 * useSeasons used to take it for a real league: it listened for that league's
 * seasons, found none, and tried to CREATE `seasons/pending-season-1` on every
 * load. The rules refused it, so nothing landed — but it was a failing write
 * each time. Firestore is mocked; this tests what the hook asks of it.
 */
const h = vi.hoisted(() => ({
  setDoc: vi.fn(() => Promise.resolve()),
  auth: { isAuthenticated: true, isAnonymous: false },
  onSnapshot: vi.fn(),
  updateDoc: vi.fn((..._a: unknown[]) => Promise.resolve()),
  fromServer: vi.fn(async (..._a: unknown[]): Promise<{ exists: () => boolean }> => ({ exists: () => true })),
  where: vi.fn((field: string, _op: string, value: unknown) => ({ field, value })),
}));

vi.mock('@/lib/firebase', () => ({ db: {}, collections: { seasons: { path: 'seasons' } } }));
vi.mock('firebase/firestore', () => ({
  collection: vi.fn(), getDocs: vi.fn(async () => ({ docs: [] })), addDoc: vi.fn(), updateDoc: h.updateDoc, deleteDoc: vi.fn(),
  serverTimestamp: vi.fn(() => 'ts'),
  getDocFromServer: (...a: unknown[]) => h.fromServer(...a),
  doc: vi.fn((_db: unknown, coll: string, id: string) => ({ path: `${coll}/${id}` })),
  query: vi.fn((_c: unknown, ...clauses: unknown[]) => ({ clauses })),
  where: h.where, setDoc: h.setDoc, onSnapshot: h.onSnapshot,
}));
vi.mock('./useLeagueSettings', () => ({ useLeagueSettings: () => ({ settings: null }) }));
vi.mock('./useAuth', () => ({ useAuth: () => h.auth }));
vi.mock('@tanstack/react-query', () => ({
  useQueryClient: () => ({ invalidateQueries: vi.fn() }),
  useMutation: () => ({ mutateAsync: vi.fn(), isPending: false }),
}));

import { useSeasons } from './useSeasons';

/** Every query or document the hook listened to, answered with nothing. */
const listened = () => h.onSnapshot.mock.calls.map(([ref]: any[]) => ref.path ?? JSON.stringify(ref.clauses));

beforeEach(() => {
  h.setDoc.mockClear();
  h.where.mockClear();
  h.onSnapshot.mockReset().mockImplementation((ref: any, ...rest: any[]) => {
    const next = rest.find(a => typeof a === 'function') as (s: any) => void;
    // A query answers with no documents; a document answers "does not exist".
    next(ref.clauses ? { docs: [] } : { exists: () => false, data: () => undefined });
    return () => {};
  });
});

describe('useSeasons', () => {
  /** THE MUTANT: drop the guard and the placeholder is a league again. */
  it('neither reads nor writes anything for the loading placeholder', () => {
    renderHook(() => useSeasons({ leagueId: 'pending' }));
    expect(h.setDoc).not.toHaveBeenCalled();
    expect(listened()).toEqual([]);
  });

  // The guard must not be broader than the placeholder: a real league with no
  // seasons still gets its first one, as it always has.
  it('still creates the first season for a real league that has none', () => {
    renderHook(() => useSeasons({ leagueId: 'L1' }));
    expect(h.setDoc).toHaveBeenCalledTimes(1);
    expect((h.setDoc.mock.calls[0] as any[])[0]).toEqual({ path: 'seasons/L1-season-1' });
  });
});

/** December audit, D6. */
describe('seasons deleted, and seasons sharing a name', () => {
  const season = (id: string, over: any = {}) => ({ id, name: 'Season 1', startDate: '2026-01-01', status: 'active', ...over });
  const serve = (league: string, activeSeasonId: string, seasons: any[]) => {
    h.updateDoc.mockClear();
    h.onSnapshot.mockImplementation((ref: any, ...rest: any[]) => {
    const next = rest.find(a => typeof a === 'function') as (s: any) => void;
      if (ref.path === `leagues/${league}`) next({ exists: () => true, data: () => ({ activeSeasonId }) });
      else next({ docs: seasons.map(s => ({ id: s.id, data: () => s })) });
      return () => {};
    });
    return renderHook(() => useSeasons({ leagueId: league }));
  };

  it('lists two seasons of the same name, and the current one is the one pointed at', () => {
    const r = serve('L2', 'old', [season('new', { startDate: '2026-06-01' }), season('old')]);
    expect(r.result.current.seasons.map(s => s.id).sort()).toEqual(['new', 'old']);
    expect(r.result.current.currentSeason.id).toBe('old');
    expect(r.result.current.currentSeasonConfirmed).toBe(true);
  });

  // Dropped by the mapping at first, so opening a removed game recorded it again.
  it('says which games were removed from a season', () => {
    const { result } = serve('L-ex', 'a', [season('a', { excludedGames: ['g'] })]);
    expect((result.current.seasons[0] as any).excludedGames).toEqual(['g']);
  });

  it('deleting the current season makes the newest unfinished one current', async () => {
    const r = serve('L3', 'gone', [season('gone', { startDate: '2026-09-01' }), season('done', { status: 'completed', startDate: '2026-06-01' }), season('next')]);
    await act(async () => { await r.result.current.deleteSeason('gone'); });
    expect(h.updateDoc.mock.calls.map(c => c[1])).toEqual([{ activeSeasonId: 'next' }]);
  });

  it('heals a league left pointing at a deleted season, but only on the server\u2019s word', async () => {
    h.fromServer.mockResolvedValueOnce({ exists: () => true });
    serve('L4', 'ghost', [season('s1')]);
    await act(async () => {});
    expect(h.updateDoc).not.toHaveBeenCalled();

    h.fromServer.mockResolvedValueOnce({ exists: () => false });
    serve('L5', 'ghost', [season('s1')]);
    await act(async () => {});
    expect(h.updateDoc.mock.calls.map(c => c[1])).toEqual([{ activeSeasonId: 's1' }]);
  });
});

describe('the first season is made only on the server\u2019s word, by the director', () => {
  const empty = (league: string, metadata: any, auth: any) => {
    h.setDoc.mockClear();
    h.auth = auth;
    h.onSnapshot.mockImplementation((ref: any, ...rest: any[]) => {
      const next = rest.find(a => typeof a === 'function');
      next(ref.clauses ? { docs: [], metadata } : { exists: () => false, data: () => undefined });
      return () => {};
    });
    renderHook(() => useSeasons({ leagueId: league }));
    h.auth = { isAuthenticated: true, isAnonymous: false };
    return h.setDoc.mock.calls.length;
  };
  const director = { isAuthenticated: true, isAnonymous: false };
  it('not from an empty offline cache', () => { expect(empty('M1', { fromCache: true }, director)).toBe(0); });
  it('not from a player\u2019s phone, or before the session arrives', () => {
    expect(empty('M2', { fromCache: false }, { isAuthenticated: true, isAnonymous: true })).toBe(0);
    expect(empty('M3', { fromCache: false }, { isAuthenticated: false, isAnonymous: false })).toBe(0);
  });
  it('but yes for a new league', () => { expect(empty('M4', { fromCache: false }, director)).toBe(1); });
});
