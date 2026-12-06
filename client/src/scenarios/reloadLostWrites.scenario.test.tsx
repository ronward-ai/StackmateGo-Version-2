import { renderHook, act } from '@testing-library/react';
import { describe, it, expect, vi, beforeEach } from 'vitest';

/**
 * A RELOAD ON A PATCHY CONNECTION MUST NOT LOSE WHAT NEVER LEFT THE TAB.
 *
 * Firestore runs with a memory cache, so a write still waiting for the network
 * exists only in the open tab. Reload (or an iPad evicting the tab) and it is
 * gone, and the console loads the saved game as the server last heard it — with
 * players, so the old "offer the mirror only when the saved roster is empty"
 * rule never fired and the last bust-outs silently vanished from the night and
 * the league.
 *
 * Played through the real useTournament: two bust-outs, the second never
 * written; reload; the device's mirror survives the reload (wouldClobberMirror),
 * is offered (recoverableProgress, by the night's Summary), and Restore brings
 * the bust-out back for the players sync to write.
 */

const fs = vi.hoisted(() => ({
  docs: {} as Record<string, any>,
  listeners: [] as Array<{ id: string; cb: (snap: any) => void }>,
  holdReads: false,
  heldReads: [] as Array<() => void>,
}));
const clone = (v: any) => JSON.parse(JSON.stringify(v));
vi.mock('@/lib/firebase', () => ({ db: {}, auth: {}, projectId: 'p', databaseId: 'd' }));
vi.mock('firebase/firestore', () => ({
  doc: (_d: unknown, _c: string, id: string) => id,
  getDoc: (id: string) => new Promise(resolve => {
    const answer = () => resolve({ exists: () => !!fs.docs[id], data: () => clone(fs.docs[id]) });
    if (fs.holdReads) fs.heldReads.push(answer); else answer();
  }),
  onSnapshot: (id: string, cb: (snap: any) => void) => {
    const entry = { id, cb };
    fs.listeners.push(entry);
    return () => { fs.listeners = fs.listeners.filter(l => l !== entry); };
  },
}));
vi.mock('@/lib/consoleId', () => ({ getConsoleId: () => 'dev#tab', subscribeConsoleId: () => () => {} }));
const authState = { user: { id: 'u1' }, isAnonymous: false, isLoading: false, isAuthenticated: true };
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authState }));

import { useTournament } from '@/hooks/useTournament';
import { rosterPayload, markRosterWritten, markRosterIssued, mayWriteRoster, forgetRosters } from '@/lib/pendingRoster';
import { recoverableProgress, peekLocalProgress } from '@/lib/localProgress';

const emit = (id: string) => {
  for (const l of fs.listeners.filter(x => x.id === id)) {
    act(() => { l.cb({ exists: () => true, data: () => clone(fs.docs[id]) }); });
  }
};

function game(names: string[]) {
  return {
    ownerId: 'u1', currentLevel: 0, secondsLeft: 900, isRunning: false, controllingDeviceId: null,
    blindLevels: [{ small: 25, big: 50, duration: 900 }],
    settings: { isSeasonTournament: true },
    prizeStructure: { buyIn: 10, manualPayouts: [] },
    players: names.map((n, i) => ({ id: `${n}-${i}`, name: n, isActive: true, knockouts: 0, rebuys: 0 })),
  };
}

/** One console on one game, with PokerTimer's players sync mirrored. */
function openConsole(id: string) {
  const h = renderHook(() => useTournament(id));
  let lastSynced = '';
  return {
    h,
    get t() { return h.result.current; },
    /** The players sync: through the same guards PokerTimer uses. */
    writePlayers() {
      const s = h.result.current.state;
      if (!h.result.current.hasLoadedRemoteState) return;
      const ser = rosterPayload({ players: s.players, isFinalTable: s.isFinalTable });
      if (ser === lastSynced) return;
      if (!mayWriteRoster(s.players, lastSynced)) return;
      markRosterIssued(id);
      fs.docs[id].players = clone(s.players);
      fs.docs[id].nightLog = clone(s.nightLog);
      lastSynced = ser;
      markRosterWritten(id, ser);
      emit(id);
    },
  };
}


beforeEach(() => {
  localStorage.clear(); localStorage.setItem('lastSignedInUid', 'u1');
  forgetRosters();
  fs.listeners = []; fs.heldReads = []; fs.holdReads = false;
  fs.docs = { A: game(['Amy', 'Bob', 'Cat', 'Dan']) };
});

const settle = () => act(async () => { await Promise.resolve(); await Promise.resolve(); });
const out = (players: any[]) => players.filter(p => p.isActive === false).map(p => p.name).sort();

describe('a reload that dropped unsent changes', () => {
  it('offers them back, and Restore puts the lost bust-out into the saved game', async () => {
    const a = openConsole('A');
    await settle();
    emit('A');
    const id = (n: string) => a.t.state.players.find(p => p.name === n)!.id;

    act(() => { a.t.eliminatePlayer(id('Dan'), id('Amy')); });
    a.writePlayers();                      // reached the server
    act(() => { a.t.eliminatePlayer(id('Cat'), id('Amy')); });
    // ...and this one never did: the connection dropped, then the page reloaded.
    expect(out(fs.docs.A.players)).toEqual(['Dan']);
    a.h.unmount();

    const b = openConsole('A');
    await settle();
    emit('A');
    expect(out(b.t.state.players)).toEqual(['Dan']);   // the saved game, behind

    // The reload must not have replaced the only copy of Cat's bust-out.
    expect(out(peekLocalProgress('u1')?.players ?? [])).toEqual(['Cat', 'Dan']);

    const offer = recoverableProgress('A', b.t.state.players.length, 'u1', b.t.state.nightLog);
    expect(offer).not.toBeNull();

    act(() => { b.t.restoreLocalProgress(offer!); });
    expect(out(b.t.state.players)).toEqual(['Cat', 'Dan']);
    expect(b.t.state.isRunning).toBe(false);
    // Nothing more to offer once restored.
    expect(recoverableProgress('A', b.t.state.players.length, 'u1', b.t.state.nightLog)).toBeNull();

    b.writePlayers();
    expect(out(fs.docs.A.players)).toEqual(['Cat', 'Dan']);
    b.h.unmount();
  });

  it('offers nothing when everything reached the server', async () => {
    const a = openConsole('A');
    await settle();
    emit('A');
    const id = (n: string) => a.t.state.players.find(p => p.name === n)!.id;
    act(() => { a.t.eliminatePlayer(id('Dan'), id('Amy')); });
    a.writePlayers();
    a.h.unmount();

    const b = openConsole('A');
    await settle();
    emit('A');
    expect(recoverableProgress('A', b.t.state.players.length, 'u1', b.t.state.nightLog)).toBeNull();
    b.h.unmount();
  });

  it('offers nothing when another console moved the game on meanwhile', async () => {
    const a = openConsole('A');
    await settle();
    emit('A');
    const id = (n: string) => a.t.state.players.find(p => p.name === n)!.id;
    act(() => { a.t.eliminatePlayer(id('Dan'), id('Amy')); });
    a.writePlayers();
    act(() => { a.t.eliminatePlayer(id('Cat'), id('Amy')); }); // never sent
    a.h.unmount();

    // The phone took over and recorded something of its own.
    fs.docs.A.nightLog = [...fs.docs.A.nightLog, { id: 'phone#t:1', at: Date.now(), level: 1, kind: 'bust', player: 'Bob' }];

    const b = openConsole('A');
    await settle();
    emit('A');
    expect(recoverableProgress('A', b.t.state.players.length, 'u1', b.t.state.nightLog)).toBeNull();
    b.h.unmount();
  });
});
