import { describe, it, expect, vi, beforeEach } from 'vitest';
import { renderHook, waitFor } from '@testing-library/react';
import { QueryClientProvider } from '@tanstack/react-query';

/**
 * Not knowing a director's leagues is not the same as them having none. On a bad
 * connection the app created a "Main League" from every component that asked, and
 * the night then recorded nothing (rehearsal, 22 December).
 */
const h = vi.hoisted(() => ({ answer: (async () => ({ docs: [] })) as () => Promise<any>, created: 0 }));
const auth = { user: { id: 'u' }, isAnonymous: false, isAuthenticated: true };
vi.mock('@/lib/firebase', () => ({ db: {}, collections: { leagues: {}, leaguePlayers: {}, tournamentResults: {} } }));
vi.mock('./useAuth', () => ({ useAuth: () => auth }));
vi.mock('./useLeagueSettings', () => ({ useLeagueSettings: () => ({ calculatePoints: () => 0, isReady: true }) }));
vi.mock('firebase/firestore', () => ({
  query: () => ({}), where: () => ({}), doc: () => ({ id: 'x' }), serverTimestamp: () => 0, arrayUnion: () => 0,
  getDocs: async () => ({ docs: [] }), getDocsFromServer: () => h.answer(), onSnapshot: () => () => {},
  addDoc: async () => { h.created += 1; return { id: 'new' }; },
  setDoc: async () => {}, updateDoc: async () => {}, deleteDoc: async () => {}, writeBatch: () => ({ set() {}, delete() {}, commit: async () => {} }),
}));

import { queryClient } from '@/lib/queryClient';
import { useLeague } from './useLeague';

const three = () => renderHook(() => [useLeague(), useLeague(), useLeague()], {
  wrapper: ({ children }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>,
});
beforeEach(() => { queryClient.clear(); h.created = 0; localStorage.clear(); });

describe("a director's leagues", () => {
  it('that could not be read are still loading, and none is invented', async () => {
    auth.user = { id: 'offline' };
    h.answer = async () => { throw new Error('unavailable'); };
    const r = three();
    await new Promise(res => setTimeout(res, 60));
    expect(h.created).toBe(0);
    expect(r.result.current[0].isLoading).toBe(true);
    r.unmount();
  });

  it('that really are none get one, not one per component', async () => {
    auth.user = { id: 'brand-new' };
    h.answer = async () => ({ docs: [] });
    three();
    await waitFor(() => expect(h.created).toBe(1));
    await new Promise(res => setTimeout(res, 60));
    expect(h.created).toBe(1);
  });
});
