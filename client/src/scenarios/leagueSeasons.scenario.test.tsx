import { renderHook, act, render, screen, cleanup } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * WHOLE NIGHTS, IN SEQUENCE (October 2026).
 *
 * Every bug below a single function's reach shows up only across a sequence:
 * a season that has ended and one that has begun, a reload between two
 * bust-outs, a rebuy after a result was already written. These play nights
 * through the REAL useTournament hook and feed each roster change through the
 * recorder's real decisions into an in-memory league (./leagueHarness.ts), then
 * assert on what the standings — and the screen that draws them — say.
 */

vi.mock('@/lib/firebase', () => ({ db: {}, auth: {}, projectId: 'p', databaseId: 'd' }));
vi.mock('firebase/firestore', () => ({ doc: () => ({}), getDoc: async () => ({ exists: () => false }), onSnapshot: () => () => {} }));
const authState = { user: { id: 'u1' }, isAnonymous: false, isLoading: false, isAuthenticated: true };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authState }));

// What the league screens read: the in-memory league, as the hooks would serve it.
const screens = vi.hoisted(() => ({ league: null as any, current: 'spring', seasons: [] as any[] }));
vi.mock('@/hooks/useLeague', () => ({
  useLeague: () => ({ league: { id: 'L1', name: 'Test League' }, leaguePlayers: screens.league.standings(), isLoading: false }),
}));
vi.mock('@/hooks/useLeagueSettings', () => {
  const s = { settings: { statsToDisplay: {}, displaySettings: {} }, calculatePoints: () => 0 };
  return { useLeagueSettings: () => s };
});
vi.mock('@/hooks/useSeasons', () => ({
  useSeasons: () => ({
    currentSeason: screens.seasons.find((s: any) => s.id === screens.current),
    seasons: screens.seasons,
    formatSeasonDateRange: () => '',
  }),
}));
vi.mock('@/components/export/captureSheet', () => ({ captureSheet: vi.fn(), sheetFilename: () => 'x.png' }));

import { useTournament } from '@/hooks/useTournament';
import RealTimeLeagueTable from '@/components/RealTimeLeagueTable';
import { gameNumberFor, nextGameNumber, countGamesPlayed } from '@/lib/seasonProgress';
import { createLeague } from './leagueHarness';
import { editRowsFrom } from '@/lib/resultsEdit';

beforeEach(() => {
  localStorage.clear();
  localStorage.setItem('lastSignedInUid', 'u1');
});

/** A night at the table, played through the real hook. */
function night(league: ReturnType<typeof createLeague>, gameId: string, seasonId: string, names: string[], prize: any = { buyIn: 10, manualPayouts: [] }) {
  const h = renderHook(() => useTournament(undefined));
  // Every night starts the way a director starts one: New Tournament. Without
  // it the local mirror restores last night's finished roster — correctly — and
  // tonight's players are refused on a game that is over.
  act(() => { h.result.current.resetTournament({ keepStructure: true }); });
  act(() => {
    h.result.current.updatePrizeStructure(prize);
    for (const n of names) h.result.current.addPlayer(n);
  });
  const s = () => h.result.current.state;
  const id = (name: string) => s().players.find(p => p.name === name)!.id;
  const sync = () => league.sync(s(), gameId, seasonId);
  return {
    h, s, id, sync,
    bust(name: string, by?: string) { act(() => { h.result.current.eliminatePlayer(id(name), by ? id(by) : undefined); }); sync(); },
    rebuy(name: string) { act(() => { h.result.current.processRebuy(id(name)); }); sync(); },
    reEnter(name: string) { act(() => { h.result.current.processReEntry(id(name)); }); sync(); },
    undo(name: string) { act(() => { h.result.current.undoBustOut(id(name)); }); sync(); },
    done() { h.unmount(); },
  };
}

/** One result per player for this game, places a run from 1 to the field. */
function expectCleanGame(league: ReturnType<typeof createLeague>, gameId: string, field: number) {
  const rows = league.results.filter(r => r.tournamentId === gameId);
  expect(rows).toHaveLength(field);
  expect(new Set(rows.map(r => r.leaguePlayerId)).size).toBe(field);
  expect(rows.map(r => r.position).sort((a, b) => a - b)).toEqual(Array.from({ length: field }, (_, i) => i + 1));
}

describe('a season ends and the next begins', () => {
  it('the new season starts empty, then lists only those who played it — and the old one keeps its table', () => {
    const league = createLeague();

    // Spring, night 1.
    const n1 = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan']);
    n1.bust('Dan', 'Amy'); n1.bust('Cat', 'Amy'); n1.bust('Bob', 'Amy');
    n1.done();
    expectCleanGame(league, 'g1', 4);

    // Spring, night 2 — "amy" typed in lower case is still Amy.
    const n2 = night(league, 'g2', 'spring', ['amy', 'Bob', 'Eve']);
    n2.bust('Eve', 'Bob'); n2.bust('amy', 'Bob');
    n2.done();
    expectCleanGame(league, 'g2', 3);
    expect(league.playerDocs.map(p => p.name).sort()).toEqual(['Amy', 'Bob', 'Cat', 'Dan', 'Eve']);

    const spring = league.table('spring');
    expect(spring.map(r => [r.name, r.games])).toEqual([
      ['Amy', 2], ['Bob', 2], ['Cat', 1], ['Eve', 1], ['Dan', 1],
    ]);
    expect(countGamesPlayed('spring', league.standings())).toBe(2);
    expect(nextGameNumber('spring', league.standings())).toBe(3);

    // Summer begins. Nobody has played it: no rows at all, and it is game 1.
    expect(league.table('summer')).toEqual([]);
    expect(gameNumberFor('summer', league.standings())).toBe(1);
    expect(nextGameNumber('summer', league.standings())).toBe(1);

    // Summer, night 1 — two regulars and a newcomer.
    const n3 = night(league, 'g3', 'summer', ['Bob', 'Eve', 'Finn']);
    n3.bust('Finn', 'Eve'); n3.bust('Bob', 'Eve');
    n3.done();
    expect(league.table('summer').map(r => [r.name, r.games])).toEqual([['Eve', 1], ['Bob', 1], ['Finn', 1]]);
    expect(gameNumberFor('summer', league.standings(), 'g3')).toBe(1);
    expect(nextGameNumber('summer', league.standings())).toBe(2);

    // Spring is exactly as it was.
    expect(league.table('spring')).toEqual(spring);
  });

  it('the SCREEN says the same: "starts tonight" on a fresh season, then only its players', () => {
    const league = createLeague();
    screens.league = league;
    screens.seasons = [{ id: 'spring', name: 'Spring', numberOfGames: 10 }, { id: 'summer', name: 'Summer', numberOfGames: 10 }];
    const tournament = { ownerId: 'u1', settings: { isSeasonTournament: true, leagueId: 'L1' } };

    const n1 = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat']);
    n1.bust('Cat', 'Amy'); n1.bust('Bob', 'Amy');
    n1.done();

    screens.current = 'summer';
    render(<RealTimeLeagueTable tournament={tournament} />);
    expect(screen.getByText(/starts tonight/)).toBeTruthy();
    for (const name of ['Amy', 'Bob', 'Cat']) expect(screen.queryByText(name)).toBeNull();
    cleanup();

    const n2 = night(league, 'g2', 'summer', ['Bob', 'Dan']);
    n2.bust('Dan', 'Bob');
    n2.done();
    render(<RealTimeLeagueTable tournament={tournament} />);
    expect(screen.getAllByText('Bob').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Dan').length).toBeGreaterThan(0);
    expect(screen.queryByText('Amy')).toBeNull();
    expect(screen.queryByText('Cat')).toBeNull();
    cleanup();

    // The old season, picked from the list, still shows its own.
    render(<RealTimeLeagueTable tournament={tournament} seasonIdOverride="spring" />);
    for (const name of ['Amy', 'Bob', 'Cat']) expect(screen.getAllByText(name).length).toBeGreaterThan(0);
    expect(screen.queryByText('Dan')).toBeNull();
  });
});

describe('a night with rebuys, a re-entry, a reload and an undo', () => {
  const prize = { buyIn: 10, allowRebuys: true, rebuyAmount: 10, allowReEntry: true, manualPayouts: [] };

  it('ends with one result per player at the right place, and the money counted once', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan', 'Eve'], prize);

    n.bust('Eve', 'Amy');
    expect(league.results.filter(r => r.tournamentId === 'g1')).toHaveLength(1);

    n.rebuy('Eve'); // straight back in: her 5th-place result must go
    expect(league.results.filter(r => r.tournamentId === 'g1')).toHaveLength(0);

    n.bust('Dan', 'Bob');
    league.forgetTab(); // an iPad evicts the tab: this console's memory is gone
    n.sync();
    expect(league.results.filter(r => r.tournamentId === 'g1')).toHaveLength(1); // not recorded twice

    n.bust('Eve', 'Cat');
    n.bust('Cat', 'Amy');
    n.bust('Bob', 'Amy');
    expectCleanGame(league, 'g1', 5);

    const eve = league.results.find(r => r.tournamentId === 'g1' && league.playerDocs.find(p => p.id === r.leaguePlayerId)!.name === 'Eve')!;
    expect(eve.rebuys).toBe(1);
    expect(eve.position).toBe(4);
    n.done();
  });

  // October audit H6, as a sequence: the console's memory is per tab, so a
  // reload between a bust-out and a re-entry left the old result in place for
  // good — the recorder must read what is ALREADY recorded from the league.
  it('a reload between a bust-out and a re-entry still withdraws the old result', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan'], prize);
    n.bust('Dan', 'Amy');
    league.forgetTab();
    n.reEnter('Dan');
    expect(league.results.filter(r => r.tournamentId === 'g1')).toHaveLength(0);
    n.bust('Dan', 'Bob'); n.bust('Cat', 'Bob'); n.bust('Bob', 'Amy');
    expectCleanGame(league, 'g1', 4);
    n.done();
  });

  it('a re-entry renumbers those already out, and the league follows', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan', 'Eve'], prize);
    n.bust('Eve', 'Amy'); // 5th
    n.bust('Dan', 'Amy'); // 4th
    n.reEnter('Eve');     // Eve back in: Dan, who finished after her, moves to 5th
    const placeOf = (name: string) => league.results.find(r =>
      r.tournamentId === 'g1' && league.playerDocs.find(p => p.id === r.leaguePlayerId)!.name === name)?.position;
    expect(placeOf('Eve')).toBeUndefined();
    expect(placeOf('Dan')).toBe(n.s().players.find(p => p.name === 'Dan')!.position);
    n.bust('Eve', 'Bob'); n.bust('Cat', 'Bob'); n.bust('Bob', 'Amy');
    expectCleanGame(league, 'g1', 5);
    n.done();
  });

  it('undoing the final bust-out takes the winner back out of the league until it is played again', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat'], prize);
    n.bust('Cat', 'Amy'); n.bust('Bob', 'Amy');
    expectCleanGame(league, 'g1', 3);

    n.undo('Bob'); // the last hand was misrecorded
    const rows = league.results.filter(r => r.tournamentId === 'g1');
    expect(rows.map(r => r.position)).toEqual([3]); // only Cat stands; nobody holds 1st

    n.bust('Amy', 'Bob'); // replayed: Bob wins this time
    expectCleanGame(league, 'g1', 3);
    const winner = league.results.find(r => r.tournamentId === 'g1' && r.position === 1)!;
    expect(league.playerDocs.find(p => p.id === winner.leaguePlayerId)!.name).toBe('Bob');
    n.done();
  });
});

describe('a finished game reopened from History to correct it', () => {
  const prize = { buyIn: 10, allowRebuys: true, rebuyAmount: 10, manualPayouts: [] };

  // Reported: a rebuy taken at the table never reached the game. Reopening the
  // game the next week is a fresh console — no recorder memory, the league is
  // the record — and the correction must replace the stale results, not sit
  // beside them, and must not touch the night played since.
  it('corrects that night\'s results and leaves the next night alone', () => {
    const league = createLeague();
    const g1 = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan'], prize);
    g1.bust('Dan', 'Amy'); g1.bust('Cat', 'Amy'); g1.bust('Bob', 'Amy');
    expectCleanGame(league, 'g1', 4);

    const g2 = night(league, 'g2', 'spring', ['Amy', 'Bob', 'Eve'], prize);
    g2.bust('Eve', 'Bob'); g2.bust('Amy', 'Bob');
    const nightTwo = JSON.stringify(league.results.filter(r => r.tournamentId === 'g2'));
    g2.done();

    // Reopen g1: a new console, so nothing in memory.
    league.forgetTab();
    g1.sync();
    expectCleanGame(league, 'g1', 4); // opening it recorded nothing twice

    // Cat really rebought after her bust and went out later, in 2nd.
    g1.undo('Bob'); g1.undo('Cat');
    g1.bust('Cat', 'Amy'); g1.rebuy('Cat');
    g1.bust('Bob', 'Cat'); g1.bust('Cat', 'Amy');

    expectCleanGame(league, 'g1', 4);
    const row = (name: string) => league.results.find(r =>
      r.tournamentId === 'g1' && league.playerDocs.find(p => p.id === r.leaguePlayerId)!.name === name)!;
    expect(row('Cat').rebuys).toBe(1);
    expect(row('Cat').position).toBe(2);
    expect(row('Bob').position).toBe(3);
    expect(row('Amy').position).toBe(1);
    expect(JSON.stringify(league.results.filter(r => r.tournamentId === 'g2'))).toBe(nightTwo);
    g1.done();
  });
});

describe('a night rewritten in the results editor', () => {
  const prize = { buyIn: 10, allowRebuys: true, rebuyAmount: 10, manualPayouts: [] };

  // Reported: undoing every bust-out to replay a night left two players with a
  // knockout — earned before a rebuy, which undo cannot reach. The editor sets
  // the night right directly, and the league must follow: hits, rebuys and
  // places, with nothing recorded twice and the other nights untouched.
  it('the standings take the corrected hits and rebuys', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan'], prize);
    n.bust('Dan', 'Amy'); n.bust('Cat', 'Bob'); n.bust('Bob', 'Amy');
    expectCleanGame(league, 'g1', 4);
    const row = (name: string) => league.results.find(r =>
      r.tournamentId === 'g1' && league.playerDocs.find(p => p.id === r.leaguePlayerId)!.name === name)! as any;
    expect(row('Cat').rebuys ?? 0).toBe(0);

    // What really happened: Cat rebought after Dan busted her, then went out to Bob.
    league.forgetTab(); // the editor is used on a reopened game — a fresh console
    act(() => {
      n.h.result.current.applyResultsEdit([
        { id: n.id('Amy'), name: 'Amy', place: 1, busts: [] },
        { id: n.id('Bob'), name: 'Bob', place: 2, busts: [{ by: n.id('Amy'), then: 'out' }] },
        { id: n.id('Cat'), name: 'Cat', place: 3, busts: [{ by: n.id('Dan'), then: 'rebuy' }, { by: n.id('Bob'), then: 'out' }] },
        { id: n.id('Dan'), name: 'Dan', place: 4, busts: [{ by: n.id('Amy'), then: 'out' }] },
      ]);
    });
    n.sync();
    n.sync(); // a second pass, as the page would run, must change nothing more

    expectCleanGame(league, 'g1', 4);
    expect(row('Cat').rebuys).toBe(1);
    expect(row('Dan').knockouts ?? row('Dan').playersEliminatedCount).toBe(1);
    expect(row('Amy').knockouts ?? row('Amy').playersEliminatedCount).toBe(2);
    expect(row('Bob').knockouts ?? row('Bob').playersEliminatedCount).toBe(1);
    n.done();
  });
});

describe('a second console records the same night', () => {
  it('writes nothing twice, even against a duplicate player document', () => {
    const league = createLeague();
    // A duplicate Amy, as concurrent recording once made, with a result for g1 already under it.
    league.playerDocs.push({ id: 'dupe', name: 'amy' });
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat']);
    n.bust('Cat', 'Amy'); n.bust('Bob', 'Amy');
    league.forgetTab(); n.sync(); // the other console's pass, with nothing in memory
    expectCleanGame(league, 'g1', 3);
    // One row for Amy, under whichever of her documents came first.
    expect(league.table('spring').map(r => r.name.toLowerCase())).toEqual(['amy', 'bob', 'cat']);
    n.done();
  });

  it('a withdrawn result goes from EVERY document that is that person', () => {
    const league = createLeague();
    league.playerDocs.push({ id: 'a1', name: 'Amy' }, { id: 'a2', name: 'amy' });
    league.results.push(
      { id: 'x1', leaguePlayerId: 'a1', tournamentId: 'g1', seasonId: 'spring', position: 2 } as any,
      { id: 'x2', leaguePlayerId: 'a2', tournamentId: 'g1', seasonId: 'spring', position: 2 } as any,
    );
    league.removeResultForPlayer('Amy', 'g1');
    expect(league.results).toEqual([]);
  });
});

/**
 * Reported from game 3 of 13: Recent Players offered no full names, a regular was
 * added misspelt, and the standings showed a stranger with one game while the
 * regular showed two. The fix is to correct the name in Edit results — and the
 * league has to follow, on the tab that made the edit AND after a reload, with
 * the night recorded once.
 */
describe('a misspelt regular corrected in the results editor', () => {
  function threeNights(league: ReturnType<typeof createLeague>) {
    for (const g of ['g1', 'g2']) {
      const n = night(league, g, 'spring', ['Amy', 'Dave Smith', 'Cat']);
      n.bust('Cat', 'Amy'); n.bust('Dave Smith', 'Amy');
      n.done();
    }
    const n3 = night(league, 'g3', 'spring', ['Amy', 'Dave Smyth', 'Cat']);
    n3.bust('Cat', 'Dave Smyth'); n3.bust('Dave Smyth', 'Amy');
    return n3;
  }
  const rename = (n: ReturnType<typeof night>, from: string, to: string) => act(() => {
    n.h.result.current.applyResultsEdit(
      editRowsFrom(n.s().players as any).map(r => (r.name === from ? { ...r, name: to } : r)),
    );
  });
  const games = (league: ReturnType<typeof createLeague>, name: string) =>
    league.table('spring').find((r: any) => r.name === name)?.games;

  it('on the same tab: the result moves to the regular, once', () => {
    const league = createLeague();
    const n3 = threeNights(league);
    expect(games(league, 'Dave Smyth')).toBe(1);

    rename(n3, 'Dave Smyth', 'Dave Smith');
    n3.sync();
    n3.sync(); // the page runs again on the next change — nothing more may move

    expect(games(league, 'Dave Smith')).toBe(3);
    expect(games(league, 'Dave Smyth')).toBeUndefined();
    expectCleanGame(league, 'g3', 3);
    expect(n3.s().players.find(p => p.name === 'Dave Smith')!.formerNames).toEqual(['Dave Smyth']);
    n3.done();
  });

  it('after a reload: the old name is withdrawn, not recorded beside', () => {
    const league = createLeague();
    const n3 = threeNights(league);
    rename(n3, 'Dave Smyth', 'Dave Smith');
    league.forgetTab(); // the edit reached the document; this console starts afresh
    n3.sync();
    n3.sync();

    expect(games(league, 'Dave Smith')).toBe(3);
    expect(games(league, 'Dave Smyth')).toBeUndefined();
    expectCleanGame(league, 'g3', 3);
    n3.done();
  });

  it('the Summary says who was renamed', () => {
    const league = createLeague();
    const n3 = threeNights(league);
    rename(n3, 'Dave Smyth', 'Dave Smith');
    const renamed = (n3.s() as any).nightLog.filter((e: any) => e.kind === 'renamed');
    expect(renamed).toHaveLength(1);
    expect(renamed[0]).toMatchObject({ playerName: 'Dave Smith', detail: 'Dave Smyth' });
    n3.done();
  });
});

describe('a night on a network that blocked the league (game 5, reported)', () => {
  // Some players had the night counted next day and some did not. Two causes,
  // each depending on WHEN a player busted: a result written with no season
  // (the seasons had not loaded), and a result never written at all (the write
  // never settled). Reopening the game on a good connection must heal both.
  it('reopening the game re-files a seasonless result and records a missing one — every player counted once', () => {
    const league = createLeague();
    const n1 = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan']);
    n1.bust('Dan', 'Amy'); n1.bust('Cat', 'Amy'); n1.bust('Bob', 'Amy');
    n1.done();

    const n2 = night(league, 'g2', 'spring', ['Amy', 'Bob', 'Cat', 'Dan']);
    n2.bust('Dan', 'Amy'); n2.bust('Cat', 'Amy'); n2.bust('Bob', 'Amy');
    const finished = n2.s();
    n2.done();

    // What the blocked night left behind: Dan's result in no season, Cat's never written.
    const id = (name: string) => league.playerDocs.find(p => p.name === name)!.id;
    league.results.find(r => r.tournamentId === 'g2' && r.leaguePlayerId === id('Dan'))!.seasonId = null;
    const cat = league.results.findIndex(r => r.tournamentId === 'g2' && r.leaguePlayerId === id('Cat'));
    league.results.splice(cat, 1);
    expect(league.table('spring').map(r => [r.name, r.games])).toEqual(
      expect.arrayContaining([['Amy', 2], ['Bob', 2], ['Cat', 1], ['Dan', 1]]));

    // Reopened next day: a fresh console, nothing in memory, the game names its season.
    league.forgetTab();
    league.sync(finished, 'g2', 'spring');
    league.sync(finished, 'g2', 'spring'); // the page runs again — nothing more may move

    expectCleanGame(league, 'g2', 4);
    expect(league.table('spring').every(r => r.games === 2)).toBe(true);
    expect(countGamesPlayed('spring', league.standings())).toBe(2);
  });

  it('with no season known yet it writes nothing, then records everyone once the season arrives', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'default-season', ['Amy', 'Bob', 'Cat']);
    n.bust('Cat', 'Amy'); n.bust('Bob', 'Amy');
    expect(league.results).toHaveLength(0);

    league.sync(n.s(), 'g1', null, 'spring'); // the season on screen has loaded
    n.done();
    expectCleanGame(league, 'g1', 3);
    expect(league.results.every(r => r.seasonId === 'spring')).toBe(true);
  });

  it('never moves a result that already has a REAL season — an old night keeps its own', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob']);
    n.bust('Bob', 'Amy');
    const finished = n.s();
    n.done();
    league.forgetTab();
    league.sync(finished, 'g1', 'summer');
    expect(league.results.every(r => r.seasonId === 'spring')).toBe(true);
  });
});

describe('a misspelt player renamed from their season card (reported: a row for each spelling)', () => {
  it('reopening the old game afterwards records nothing new — one row, the night counted once', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Dave Smyth', 'Cat']);
    n.bust('Cat', 'Amy'); n.bust('Dave Smyth', 'Amy');
    const finished = n.s();
    n.done();

    league.renamePlayer('Dave Smyth', 'Dave Smith');

    // The game still says "Dave Smyth". A fresh console opens it.
    league.forgetTab();
    league.sync(finished, 'g1', 'spring');
    league.sync(finished, 'g1', 'spring');

    expectCleanGame(league, 'g1', 3);
    expect(league.playerDocs.map(p => p.name).sort()).toEqual(['Amy', 'Cat', 'Dave Smith']);
    expect(league.table('spring').map(r => r.name).sort()).toEqual(['Amy', 'Cat', 'Dave Smith']);
  });

  it('the damage as it stands — two rows, both carrying the night — merges into one, counted once', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Dave Smyth', 'Cat']);
    n.bust('Cat', 'Amy'); n.bust('Dave Smyth', 'Amy');
    n.done();
    const n2 = night(league, 'g2', 'spring', ['Amy', 'Dave Smith', 'Cat']);
    n2.bust('Cat', 'Amy'); n2.bust('Dave Smith', 'Amy');
    n2.done();
    // What last week left: the misspelling recorded again for g2 under a second player.
    const smyth = league.playerDocs.find(p => p.name === 'Dave Smyth')!.id;
    const dup = { ...league.results.find(r => r.tournamentId === 'g2' && r.leaguePlayerId !== smyth && league.playerDocs.find(p => p.id === r.leaguePlayerId)!.name === 'Dave Smith')!, id: 'dup', leaguePlayerId: smyth };
    league.results.push(dup);
    expect(league.table('spring').map(r => r.name).sort()).toEqual(['Amy', 'Cat', 'Dave Smith', 'Dave Smyth']);

    league.renamePlayer('Dave Smyth', 'Dave Smith');

    const rows = league.table('spring');
    expect(rows.map(r => r.name).sort()).toEqual(['Amy', 'Cat', 'Dave Smith']);
    const dave = rows.find(r => r.name === 'Dave Smith')!;
    expect(dave.games).toBe(2);
    expect(league.results.filter(r => r.tournamentId === 'g2').length).toBe(3);
  });
});

describe('the first player out on a patchy hotspot (reported: 8 of 9 games, nothing said)', () => {
  it('a result lost after the console believed it written is recorded again once the window passes — once', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat']);
    league.loseNext();
    n.bust('Cat', 'Amy'); // "written" locally, never reaches the league
    expect(league.results.filter(r => r.tournamentId === 'g1')).toHaveLength(0);
    n.sync();               // inside the window: memory is trusted, nothing yet
    expect(league.results).toHaveLength(0);
    league.advance(61_000);
    n.sync();               // past it: the unconfirmed claim is dropped and Cat recorded
    n.sync();
    n.bust('Bob', 'Amy');
    n.done();
    expectCleanGame(league, 'g1', 3);
  });

  it('a second attempt that only FINDS an unsaved local copy keeps no claim — the player is recorded the moment it is lost', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat']);
    league.freezeSnapshot();          // the snapshot lags the writes
    n.bust('Cat', 'Amy');             // written — held locally, the snapshot does not show it
    league.forgetTab();               // the attempt timed out: its claim was released
    n.sync();                         // tries again; finds the local copy: 'already', writes nothing
    const local = league.results.findIndex(r => r.tournamentId === 'g1');
    league.results.splice(local, 1);  // the local copy is dropped — it never reached the server
    league.thawSnapshot();
    n.sync();                         // no clock advance: nothing should still claim Cat
    n.bust('Bob', 'Amy');
    n.done();
    expectCleanGame(league, 'g1', 3);
  });
});

// December audit, D7, D8, D10 and D31.
describe('correcting a night, and names that used to be somebody else', () => {
  const PRIZE = { buyIn: 10, allowRebuys: true, rebuyAmount: 10, manualPayouts: [{ position: 1, percentage: 60 }, { position: 2, percentage: 40 }] };
  const of = (league: ReturnType<typeof createLeague>, gameId: string, name: string) => {
    const ids = league.playerDocs.filter(p => p.name === name).map(p => p.id);
    return league.results.filter(r => r.tournamentId === gameId && ids.includes(r.leaguePlayerId));
  };

  it('missed rebuys added in Edit results reach the league as money, without rescoring', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan'], PRIZE);
    n.bust('Dan', 'Amy'); n.bust('Cat', 'Amy'); n.bust('Bob', 'Amy');
    expect(of(league, 'g1', 'Amy')[0].prizeMoney).toBe(24);
    const bob = of(league, 'g1', 'Bob')[0];

    const rows = editRowsFrom(n.s().players);
    const dan = rows.find(r => r.name === 'Dan')!;
    dan.busts = [{ by: null, then: 'rebuy' }, { by: null, then: 'rebuy' }, ...dan.busts] as any;
    act(() => { n.h.result.current.applyResultsEdit(rows); });
    n.sync(); n.sync();
    expect(of(league, 'g1', 'Amy')[0].prizeMoney).toBe(36);
    expect(of(league, 'g1', 'Bob')[0]).toMatchObject({ id: bob.id, points: bob.points, prizeMoney: 24 });
    n.done();
  });

  it('payouts changed after a paid player is out move their money, and the league\u2019s', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat'], { ...PRIZE, manualPayouts: [{ position: 1, percentage: 90 }, { position: 3, percentage: 10 }] });
    n.bust('Cat', 'Amy');
    expect(of(league, 'g1', 'Cat')[0].prizeMoney).toBe(3);
    act(() => { n.h.result.current.updatePrizeStructure({ manualPayouts: [{ position: 1, percentage: 80 }, { position: 3, percentage: 20 }] }); });
    n.sync();
    expect(of(league, 'g1', 'Cat')[0].prizeMoney).toBe(6);
    n.done();
  });

  it('a structure changed once the game is over does not re-price it', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob'], PRIZE);
    n.bust('Bob', 'Amy');
    act(() => { n.h.result.current.updatePrizeStructure({ buyIn: 50 }); });
    n.sync();
    expect(of(league, 'g1', 'Amy')[0].prizeMoney).toBe(12);
    n.done();
  });

  it('an old night corrected keeps its own date, even with every result withdrawn', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat'], PRIZE);
    n.bust('Cat', 'Amy'); n.bust('Bob', 'Amy');
    const played = league.results[0].createdAt.slice(0, 10);
    league.advance(30 * 24 * 60 * 60 * 1000);
    league.forgetTab();
    n.undo('Bob'); n.undo('Cat');
    expect(league.results).toHaveLength(0);
    n.bust('Bob', 'Cat'); n.bust('Amy', 'Cat');
    expect(league.results.map(r => r.createdAt.slice(0, 10))).toEqual([played, played, played]);
    n.done();
  });

  it('a second Dave, playing alongside the renamed one, gets his own row', () => {
    const league = createLeague();
    const n1 = night(league, 'g1', 'spring', ['Dave', 'Bob'], PRIZE);
    n1.bust('Dave', 'Bob'); n1.done();
    league.renamePlayer('Dave', 'Dave Smith');

    const n2 = night(league, 'g2', 'spring', ['Dave', 'Dave Smith', 'Bob'], PRIZE);
    n2.bust('Dave Smith', 'Bob'); n2.sync();
    n2.bust('Dave', 'Bob');
    n2.done();
    expectCleanGame(league, 'g2', 3);
    expect(of(league, 'g2', 'Dave Smith')[0].position).toBe(3);
    expect(of(league, 'g2', 'Dave')[0].position).toBe(2);
    league.forgetTab();
    expect(of(league, 'g1', 'Dave Smith')).toHaveLength(1);
  });

  it('and gets it when the renamed one stays at home, once the director has said so', () => {
    const league = createLeague();
    const n1 = night(league, 'g1', 'spring', ['Dave', 'Bob'], PRIZE);
    n1.bust('Dave', 'Bob'); n1.done();
    league.renamePlayer('Dave', 'Dave Smith');

    const n2 = night(league, 'g2', 'spring', ['Bob', 'Cat'], PRIZE);
    act(() => { n2.h.result.current.addPlayer('Dave', ['Dave Smith']); });
    n2.bust('Dave', 'Bob');
    n2.done();
    expect(of(league, 'g2', 'Dave Smith')).toHaveLength(0);
    expect(of(league, 'g2', 'Dave')).toHaveLength(1);
  });
});

// Found by a rehearsal against the emulator, the night before a league game.
describe('a dead connection', () => {
  it('a rebought player who busts again is recorded once, however long it lasts', () => {
    const league = createLeague();
    const n = night(league, 'g1', 'spring', ['Amy', 'Bob', 'Cat', 'Dan'], { buyIn: 10, allowRebuys: true, rebuyAmount: 10, manualPayouts: [] });
    n.bust('Dan', 'Amy');
    n.rebuy('Dan');
    league.stall(true);
    n.bust('Dan', 'Amy');
    for (let i = 0; i < 5; i++) n.sync();
    league.stall(false);
    n.sync();
    expect(league.results.filter(r => r.tournamentId === 'g1')).toHaveLength(1);
    n.bust('Cat', 'Amy'); n.bust('Bob', 'Amy');
    n.done();
    expectCleanGame(league, 'g1', 4);
  });
});
