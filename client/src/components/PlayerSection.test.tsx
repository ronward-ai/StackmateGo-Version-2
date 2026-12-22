import { render, screen, fireEvent } from '@testing-library/react';
import { describe, it, expect, vi } from 'vitest';

// Stable values: a fresh array per render re-runs PlayerSection's effects for
// ever, which is a fault of the mock, not of the component.
const recent = {
  recentPlayers: [] as { name: string; lastUsed: number }[], add: () => {}, remove: () => {},
  hiddenLeagueNames: [] as string[], hideLeagueName: vi.fn(),
};
const scoring = { calculatePoints: () => 0 };
vi.mock('@/hooks/useRecentPlayers', () => ({ useRecentPlayers: () => recent }));
vi.mock('@/hooks/useLeagueSettings', () => ({ useLeagueSettings: () => scoring }));
vi.mock('@/components/export/captureSheet', () => ({ captureSheet: vi.fn(), sheetFilename: () => 'x.png' }));
const toasts = vi.hoisted(() => [] as any[]);
vi.mock('@/hooks/use-toast', () => ({
  useToast: () => ({ toast: (t: any) => { toasts.push(t); return { id: '1', dismiss: () => {}, update: () => {} }; } }),
  toast: (t: any) => { toasts.push(t); },
}));

import PlayerSection from './PlayerSection';

/**
 * The Players tab's add and seat paths (October audit, coverage): one gate for
 * adding a player, a finished game that takes no entries, and a seating that
 * asks rather than inventing chairs.
 */
const p = (id: string, over: Record<string, unknown> = {}) => ({ id, name: id.toUpperCase(), isActive: true, knockouts: 0, ...over });

function harness(players: any[], prizeStructure: any = { buyIn: 10, manualPayouts: [] }, currentLevel = 0, failsafeFor: string | null = null, league: { isLeagueMode?: boolean; leaguePlayers?: any[] } = {}) {
  const addPlayer = vi.fn();
  const updatePlayers = vi.fn();
  const updateSettings = vi.fn();
  const tournament: any = {
    state: {
      players, prizeStructure, currentLevel,
      levels: Array.from({ length: 10 }, () => ({ small: 1, big: 2, duration: 600 })),
      settings: { tables: { numberOfTables: 1, seatsPerTable: 2, tableNames: ['Table 1'] } },
      details: {},
    },
    addPlayer, updatePlayers, updateSettings,
    removePlayer: vi.fn(), eliminatePlayer: vi.fn(), processRebuy: vi.fn(), processReEntry: vi.fn(),
    processAddon: vi.fn(), undoBustOut: vi.fn(), undoPlayerReturn: vi.fn(),
  };
  render(<PlayerSection tournament={tournament} failsafeFor={failsafeFor} {...league} />);
  return { addPlayer, updatePlayers, updateSettings, processRebuy: tournament.processRebuy };
}

const typeAndAdd = (name: string) => {
  fireEvent.change(screen.getByPlaceholderText('Enter player name...'), { target: { value: name } });
  fireEvent.click(screen.getByRole('button', { name: /^Add$/ }));
};

describe('PlayerSection', () => {
  it('adds a player, and ignores a name already in the game', () => {
    const h = harness([p('amy')]);
    typeAndAdd('Bob');
    typeAndAdd('  amy ');
    expect(h.addPlayer).toHaveBeenCalledTimes(1);
    expect(h.addPlayer.mock.calls[0][0]).toBe('Bob');
  });

  // December audit, D10: an old name may be a habit or a new person.
  it('asks who an old name means, and tells the game when it is somebody new', () => {
    const league = { isLeagueMode: true, leaguePlayers: [{ name: 'Dave Smith', aliases: ['Dave'], tournamentResults: [{}] }] };
    const h = harness([p('amy')], undefined, 0, null, league);
    typeAndAdd('Dave');
    expect(h.addPlayer).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'No, someone new' }));
    expect(h.addPlayer).toHaveBeenCalledWith('Dave', ['Dave Smith']);
    typeAndAdd('Dave');
    fireEvent.click(screen.getByRole('button', { name: 'Yes, add Dave Smith' }));
    expect(h.addPlayer).toHaveBeenLastCalledWith('Dave Smith');
  });

  it('warns once late entry has closed, and adds only on confirm', () => {
    const h = harness([p('amy')], { buyIn: 10, lateEntryLevels: 2, manualPayouts: [] }, 5);
    typeAndAdd('Late');
    expect(h.addPlayer).not.toHaveBeenCalled();
    expect(screen.getByText('Late entry has closed')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: /add anyway|add them|add/i, hidden: false }));
    expect(h.addPlayer).toHaveBeenCalledWith('Late');
  });

  it('offers no way to add a player to a finished game', () => {
    harness([p('amy', { isActive: false, position: 1 }), p('bob', { isActive: false, position: 2 })]);
    expect(screen.queryByPlaceholderText('Enter player name...')).toBeNull();
    expect(screen.getByText(/This game is over/)).toBeTruthy();
  });

  it('asks rather than seating more players than there are chairs', () => {
    const h = harness([p('a'), p('b'), p('c')]);
    fireEvent.click(screen.getByRole('button', { name: 'Seat Players' }));
    expect(screen.getByText('More players than seats')).toBeTruthy();
    expect(h.updatePlayers).not.toHaveBeenCalled();
  });

  // Reported from a live night: rebuys missing from the standings. This button
  // used to call the action — which refuses silently — and then say
  // "bought back in" regardless.
  it('says a rebuy was NOT taken when the rules refuse it, rather than claiming it was', () => {
    toasts.length = 0;
    const h = harness(
      [p('amy', { isActive: false, position: 3, bustLevel: 4 }), p('bob'), p('cat')],
      { buyIn: 10, allowRebuys: true, rebuyAmount: 10, rebuyPeriodLevels: 1, manualPayouts: [] },
      5,
      'amy',
    );
    fireEvent.click(screen.getAllByRole('button', { name: /^Rebuy$/ })[0]);
    fireEvent.click(screen.getByRole('button', { name: 'Confirm Re-buy' }));
    expect(h.processRebuy).not.toHaveBeenCalled();
    expect(toasts.at(-1)).toMatchObject({ title: 'AMY has NOT bought back in', variant: 'destructive' });
    expect(toasts.some(t => /bought back in/.test(t.title) && !/NOT/.test(t.title))).toBe(false);
  });
});

/**
 * Reported from game 3 of 13: the account's list held first names from testing,
 * a regular was typed from memory, misspelt, and showed up in the standings as a
 * stranger. In a league game the list is the LEAGUE's players.
 */
describe('the names Add Player offers', () => {
  const league = [
    { name: 'Dave Smith', tournamentResults: [{ tournamentDate: '2026-10-08T19:00:00Z' }] },
    { name: 'Amy Jones', tournamentResults: [{ tournamentDate: '2026-10-15T19:00:00Z' }] },
  ];

  it('in a league game, offers the league players by their full names', () => {
    recent.recentPlayers = [{ name: 'Dave', lastUsed: 1 }];
    harness([p('bob')], undefined, 0, null, { isLeagueMode: true, leaguePlayers: league });
    fireEvent.click(screen.getByRole('button', { name: 'League players (2)' }));
    expect(screen.getByRole('button', { name: 'Dave Smith' })).toBeTruthy();
    expect(screen.queryByRole('button', { name: 'Dave' })).toBeNull();
    recent.recentPlayers = [];
  });

  // Requested after game 3: a name can be taken off the list. In a league it is
  // HIDDEN from the suggestions — the league player and their results stay.
  it('the × on a league name hides it from the suggestions, and does not remove a recent player', () => {
    recent.hideLeagueName.mockClear();
    const remove = vi.fn(); const before = recent.remove; recent.remove = remove;
    harness([p('bob')], undefined, 0, null, { isLeagueMode: true, leaguePlayers: league });
    fireEvent.click(screen.getByRole('button', { name: 'League players (2)' }));
    fireEvent.click(screen.getByLabelText('Hide Dave Smith from league player suggestions'));
    expect(recent.hideLeagueName).toHaveBeenCalledWith('Dave Smith');
    expect(remove).not.toHaveBeenCalled();
    recent.remove = before;
  });

  it('a hidden name is not offered', () => {
    recent.hiddenLeagueNames = ['dave smith'];
    harness([p('bob')], undefined, 0, null, { isLeagueMode: true, leaguePlayers: league });
    fireEvent.click(screen.getByRole('button', { name: 'League players (1)' }));
    expect(screen.queryByRole('button', { name: 'Dave Smith' })).toBeNull();
    recent.hiddenLeagueNames = [];
  });

  it('suggests the league spelling as the director types', () => {
    harness([p('bob')], undefined, 0, null, { isLeagueMode: true, leaguePlayers: league });
    fireEvent.change(screen.getByPlaceholderText('Enter player name...'), { target: { value: 'dav' } });
    expect(screen.getByText('Dave Smith')).toBeTruthy();
  });

  it('a standalone game keeps the account\'s Recent Players', () => {
    recent.recentPlayers = [{ name: 'Dave', lastUsed: 1 }];
    harness([p('bob')], undefined, 0, null, { isLeagueMode: false, leaguePlayers: league });
    fireEvent.click(screen.getByRole('button', { name: 'Recent Players (1)' }));
    expect(screen.getByRole('button', { name: 'Dave' })).toBeTruthy();
    expect(screen.getByLabelText('Remove Dave from recent players')).toBeTruthy();
    recent.recentPlayers = [];
  });

  // December audit: the remove control on every row was an unnamed icon, so a
  // screen reader heard "button" once per player with nothing to tell them apart.
  it('names each remove control after its player', () => {
    harness([p('amy'), p('bob')]);
    expect(screen.getByRole('button', { name: 'Remove AMY' })).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Remove BOB' })).toBeTruthy();
  });
});
