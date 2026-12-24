import { describe, it, expect, beforeEach } from 'vitest';
import {
  LOCAL_PROGRESS_KEY,
  clearLocalProgress,
  loadLocalProgress,
  recoverableProgress,
  saveLocalProgress,
  type LocalProgress,
  readLocalProgress,
  restorableAtHome,
  peekLocalProgress,
  wouldClobberMirror,
  mirrorIsAhead,
  changesMissing,
} from './localProgress';
import type { Player } from '@/types';

const player = (id: string): Player => ({ id, name: id, knockouts: 0 } as Player);

const progress = (over: Partial<LocalProgress> = {}): LocalProgress => ({
  localGameId: 'game_1',
  players: [player('a'), player('b')],
  currentLevel: 2,
  secondsLeft: 300,
  isRunning: false,
  ...over,
});

beforeEach(() => localStorage.clear());

describe('loadLocalProgress', () => {
  it('returns what was saved for the same game', () => {
    saveLocalProgress(progress());
    expect(loadLocalProgress('game_1')?.players).toHaveLength(2);
  });

  it('refuses a different game, so a new tournament never inherits a roster', () => {
    saveLocalProgress(progress());
    expect(loadLocalProgress('game_2')).toBeNull();
  });

  it('survives junk in storage', () => {
    localStorage.setItem(LOCAL_PROGRESS_KEY, 'not json');
    expect(loadLocalProgress('game_1')).toBeNull();
  });
});

describe('recoverableProgress', () => {
  it('offers the mirror when the saved game has no players', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1' }));
    expect(recoverableProgress('game_1', 0)?.players).toHaveLength(2);
  });

  it('NEVER offers it when the saved game has players — Firestore wins', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1' }));
    expect(recoverableProgress('game_1', 5)).toBeNull();
    expect(recoverableProgress('game_1', 1)).toBeNull();
  });

  it('NEVER offers a mirror of a different tournament', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1' }));
    expect(recoverableProgress('game_2', 0)).toBeNull();
  });

  it('does not offer a mirror of a game that never went live', () => {
    saveLocalProgress(progress()); // no dbTournamentId
    expect(recoverableProgress('game_1', 0)).toBeNull();
  });

  it('has nothing to offer when the mirror is empty', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1', players: [] }));
    expect(recoverableProgress('game_1', 0)).toBeNull();
  });

  it('has nothing to offer once cleared', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1' }));
    clearLocalProgress();
    expect(recoverableProgress('game_1', 0)).toBeNull();
  });
});

describe('readLocalProgress', () => {
  it('separates a corrupt mirror from never having had one', () => {
    // Both used to return null and read identically, so a backup that existed
    // but could not be parsed looked exactly like no backup — the one case a
    // director would actually want to know about.
    expect(readLocalProgress('game_1')).toEqual({ miss: 'absent' });

    localStorage.setItem('tournamentLocalProgress::local', 'not json at all');
    expect(readLocalProgress('game_1')).toEqual({ miss: 'corrupt' });
  });

  it('calls a mirror of the right shape but the wrong game a mismatch', () => {
    saveLocalProgress(progress({ localGameId: 'game_2' }));
    expect(readLocalProgress('game_1')).toEqual({ miss: 'mismatch' });
  });

  it('treats a blob missing its players array as corrupt, not absent', () => {
    localStorage.setItem('tournamentLocalProgress::local', JSON.stringify({ localGameId: 'game_1' }));
    expect(readLocalProgress('game_1')).toEqual({ miss: 'corrupt' });
  });

  it('returns the mirror when it is the right game', () => {
    saveLocalProgress(progress());
    const result = readLocalProgress('game_1');
    expect('progress' in result && result.progress.players).toHaveLength(2);
  });
});

describe('the home route and the mirror (Oct C1)', () => {
  const mirror = (over: Partial<LocalProgress>): LocalProgress => ({
    localGameId: 'G', players: [{ id: 'a', name: 'Amy' } as Player],
    currentLevel: 3, secondsLeft: 100, isRunning: false, ...over,
  });

  it('restores a local game that never went live', () => {
    const m = mirror({ localGameId: 'L', dbTournamentId: undefined });
    expect(restorableAtHome(m)).toBe(m);
  });

  // A game created on THIS device and saved from the home route: the document
  // id IS the local id. A refresh of /?home=1 restores it and the auto-save
  // adopts the same document — the way that game survives a refresh.
  it('restores a game this device saved from home, where the two ids are one', () => {
    const m = mirror({ localGameId: 'G', dbTournamentId: 'G' });
    expect(restorableAtHome(m)).toBe(m);
  });

  // THE regression: a live game filed under some other local id. Restoring it
  // made a new local game of somebody else's roster, saved as a duplicate.
  it('refuses a live game filed under another id', () => {
    expect(restorableAtHome(mirror({ localGameId: 'L', dbTournamentId: 'G' }))).toBeNull();
  });

  it('has nothing to say about no mirror', () => {
    expect(restorableAtHome(null)).toBeNull();
  });
});

describe('wouldClobberMirror — one slot, never emptied by another game', () => {
  const live: LocalProgress = {
    localGameId: 'G', dbTournamentId: 'G', players: [{ id: 'a', name: 'Amy' } as Player],
    currentLevel: 3, secondsLeft: 100, isRunning: false,
  };

  it('keeps a live game\'s roster when an EMPTY new game arrives', () => {
    expect(wouldClobberMirror(live, 'L', 0)).toBe(true);
  });

  it('lets the new game take the slot once it has a player', () => {
    expect(wouldClobberMirror(live, 'L', 1)).toBe(false);
  });

  it('lets a game empty its OWN mirror', () => {
    expect(wouldClobberMirror(live, 'G', 0)).toBe(false);
  });

  it('writes freely over nothing, or over an empty mirror', () => {
    expect(wouldClobberMirror(null, 'L', 0)).toBe(false);
    expect(wouldClobberMirror({ ...live, players: [] }, 'L', 0)).toBe(false);
  });

  it('peeks at whatever the slot holds, or null for junk', () => {
    localStorage.clear();
    expect(peekLocalProgress()).toBeNull();
    saveLocalProgress(live);
    expect(peekLocalProgress()?.localGameId).toBe('G');
    localStorage.setItem(LOCAL_PROGRESS_KEY + '::local', '{not json');
    expect(peekLocalProgress()).toBeNull();
  });
});

const ev = (id: string, at = 1) => ({ id, at, level: 1, kind: 'bust' });

describe('mirrorIsAhead', () => {
  it('is ahead when it has events the saved game lacks and lacks none of its', () => {
    expect(mirrorIsAhead([ev('a'), ev('b'), ev('c')], [ev('a')])).toBe(true);
    expect(mirrorIsAhead([ev('a')], [])).toBe(true);
  });
  it('is not ahead when the two agree', () => {
    expect(mirrorIsAhead([ev('a'), ev('b')], [ev('b'), ev('a')])).toBe(false);
    expect(mirrorIsAhead([], [])).toBe(false);
    expect(mirrorIsAhead(undefined, undefined)).toBe(false);
  });
  it('is not ahead when the saved game is ahead', () => {
    expect(mirrorIsAhead([ev('a')], [ev('a'), ev('b')])).toBe(false);
  });
  it('is not ahead when the two have forked — another console moved on', () => {
    expect(mirrorIsAhead([ev('a'), ev('b'), ev('c')], [ev('a'), ev('x')])).toBe(false);
  });
  it('counts what is missing', () => {
    expect(changesMissing(progress({ nightLog: [ev('a'), ev('b'), ev('c')] as any }), [ev('a')])).toBe(2);
  });
});

describe('recoverableProgress — a saved game that is BEHIND', () => {
  it('offers the mirror when it is ahead of a saved game with players', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1', nightLog: [ev('a'), ev('b')] as any }));
    expect(recoverableProgress('game_1', 5, null, [ev('a')])?.players).toHaveLength(2);
  });
  it('does not offer it when they agree', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1', nightLog: [ev('a')] as any }));
    expect(recoverableProgress('game_1', 5, null, [ev('a')])).toBeNull();
  });
  it('does not offer it when the saved game has moved on', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1', nightLog: [ev('a'), ev('b')] as any }));
    expect(recoverableProgress('game_1', 5, null, [ev('a'), ev('x')])).toBeNull();
  });
  it('NEVER offers an ahead mirror of a different tournament', () => {
    saveLocalProgress(progress({ dbTournamentId: 'game_1', nightLog: [ev('a'), ev('b')] as any }));
    expect(recoverableProgress('game_2', 5, null, [])).toBeNull();
  });
});

describe('wouldClobberMirror — a tab behind its own mirror', () => {
  it('refuses to overwrite the same game\'s mirror with an older copy', () => {
    const mirror = progress({ nightLog: [ev('a'), ev('b')] as any });
    expect(wouldClobberMirror(mirror, 'game_1', 2, [ev('a')])).toBe(true);
  });
  it('writes once this tab has caught up or recorded something of its own', () => {
    const mirror = progress({ nightLog: [ev('a'), ev('b')] as any });
    expect(wouldClobberMirror(mirror, 'game_1', 2, [ev('a'), ev('b')])).toBe(false);
    expect(wouldClobberMirror(mirror, 'game_1', 2, [ev('a'), ev('x')])).toBe(false);
  });
});

describe('a game nobody has touched for days (23 December)', () => {
  const now = Date.UTC(2026, 11, 23, 19);
  const day = 86400000;
  const m = (over: Partial<LocalProgress>): LocalProgress => ({
    localGameId: `game_${now - 200 * day}_abc`, players: [{ id: 'a', name: 'Amy' } as Player],
    currentLevel: 0, secondsLeft: 1, isRunning: false, ...over,
  });
  it('is not brought back in place of a blank one', () => {
    expect(restorableAtHome(m({ updatedAt: new Date(now - 200 * day).toISOString() }), now)).toBeNull();
    expect(restorableAtHome(m({}), now)).toBeNull(); // written before the date was kept: its id says when
    expect(restorableAtHome(m({ updatedAt: new Date(now - 7 * day + 4 * 3600000).toISOString() }), now)).toBeNull();
  });
  it('but one set up two days ahead is', () => {
    const early = m({ updatedAt: new Date(now - 2 * day).toISOString() });
    expect(restorableAtHome(early, now)).toBe(early);
  });
});
