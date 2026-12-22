/**
 * The REAL PokerTimer page and the REAL Firestore SDK with the network off
 * (December audit, D26). The SDK echoes every unsent write straight back, so a
 * sync that remembered only ACKNOWLEDGED writes sent the same bust-out 514 times
 * in three seconds. `writeStorm.scenario.test.tsx` could not see it: its fake
 * Firestore acknowledges at once.
 */
import React from 'react';
import { render, act, cleanup } from '@testing-library/react';
import { it, expect, vi } from 'vitest';
// The real lib/firebase, with only Auth stubbed (it refuses to start without a
// real key). Not mocked itself: several writes import it at once, and vitest lets
// the real module through a mock in that case.
vi.mock('firebase/auth', async (orig) => ({
  ...(await orig<any>()),
  getAuth: () => ({ currentUser: null, onAuthStateChanged: () => () => {} }),
}));
const authState = vi.hoisted(() => ({ user: { id: 'u1', email: 'a@b.c' }, isAnonymous: false, isLoading: false, isAuthenticated: true, logout: async () => {}, login: async () => {}, signInAnonymously: async () => {} }));
vi.mock('@/hooks/useAuth', () => ({ useAuth: () => authState }));
vi.mock('@/hooks/../hooks/useAuth', () => ({ useAuth: () => authState }));
const counter = vi.hoisted(() => ({ fields: {} as Record<string, number>, t: null as any }));
vi.mock('@/lib/liveGameWrite', async (orig) => {
  const m: any = await orig();
  return {
    ...m,
    writeLiveGame: (id: any, fields: any) => {
      const k = Object.keys(fields)[0];
      counter.fields[k] = (counter.fields[k] ?? 0) + 1;
      return m.writeLiveGame(id, fields);
    },
  };
});
vi.mock('@/hooks/useWakeLock', () => ({ useWakeLock: () => {} }));
vi.mock('@/hooks/useDirectorSetupSync', () => ({ useDirectorSetupSync: () => {} }));
vi.mock('@/components/SettingsSection', () => ({ default: () => null }));
vi.mock('@/components/TimerCard', () => ({ default: ({ tournament }: any) => { counter.t = tournament; return null; } }));
import PokerTimer from '@/pages/PokerTimer';
import { db } from '@/lib/firebase';
import { disableNetwork, doc, setDoc } from 'firebase/firestore';
import { getConsoleId } from '@/lib/consoleId';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

(globalThis as any).__BUILD_ID__ = 'x';
class RO { observe() {} unobserve() {} disconnect() {} }
(globalThis as any).ResizeObserver = RO; (globalThis as any).IntersectionObserver = RO;
(globalThis as any).fetch = async () => ({ ok: true, json: async () => ({ enabled: false }) });
window.matchMedia = window.matchMedia || ((() => ({ matches: false, addEventListener() {}, removeEventListener() {}, addListener() {}, removeListener() {} })) as any);
const wait = (ms: number) => new Promise(r => setTimeout(r, ms));

it('one bust-out on a dead connection is written once, not hundreds of times', async () => {
  await disableNetwork(db as any);
  void setDoc(doc(db as any, 'activeTournaments', 'G'), {
    ownerId: 'u1', currentLevel: 0, secondsLeft: 900, isRunning: false, controllingDeviceId: getConsoleId(), isPublished: true,
    blindLevels: [{ small: 25, big: 50, ante: 0, duration: 900 }, { small: 50, big: 100, ante: 0, duration: 900 }],
    settings: { isSeasonTournament: false, tables: { numberOfTables: 2, seatsPerTable: 8 } }, prizeStructure: { buyIn: 10, allowRebuys: false, manualPayouts: [{ position: 1, percentage: 100 }] },
    players: ['Amy', 'Bob', 'Cat', 'Dan'].map((n, i) => ({ id: `p${i}`, name: n, isActive: true, knockouts: 0, rebuys: 0 })),
  });
  (globalThis as any).IS_REACT_ACT_ENVIRONMENT = false;
  render(<QueryClientProvider client={new QueryClient()}><PokerTimer params={{ tournamentId: 'G' }} /></QueryClientProvider>);
  await wait(300);
  await wait(500);
  expect(counter.t.state.players.length).toBe(4);
  // Opening a game writes each sync at most a couple of times, not without end.
  for (const n of Object.values(counter.fields)) expect(n).toBeLessThanOrEqual(3);

  const before = { ...counter.fields };
  const since = (k: string) => (counter.fields[k] ?? 0) - (before[k] ?? 0);
  counter.t.eliminatePlayer('p3', 'p0');
  counter.t.updateSettings({ enableVoice: true });
  await wait(1200);
  expect(since('players')).toBeGreaterThanOrEqual(1);
  expect(since('nightLog')).toBe(1);
  expect(since('prizeStructure')).toBe(1);
  expect(since('players')).toBeLessThanOrEqual(2);
  cleanup();
}, 30000);
