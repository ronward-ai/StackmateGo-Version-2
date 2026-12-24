import { useState, useCallback, useEffect, useRef } from 'react';
import { standingsFromDocs } from '@/lib/leagueStandings';
import { onceConfirmed } from '@/lib/onceConfirmed';
import { DeadlineExceeded, WRITE_DEADLINE_MS } from '@/lib/deadline';
import { nameKey, findPlayerByName, alreadyRecorded, playerIdsForName, resultsToWithdraw, type OtherNames } from '@/lib/leagueRecorder';
import { buyInOf, investedIn } from '@/lib/resultStats';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useLeagueSettings } from '@/hooks/useLeagueSettings';
import { useAuth } from '@/hooks/useAuth';
import { lastSignedInUid, readScoped, writeScoped } from '@/lib/scopedStorage';
import { db, collections } from '@/lib/firebase';
import { query, where, getDocs, getDocsFromServer, setDoc, writeBatch, addDoc, updateDoc, deleteDoc, doc, serverTimestamp, onSnapshot, arrayUnion } from 'firebase/firestore';
import { duplicateResultsOnMerge } from '@/lib/leaguePlayerRename';
import { PLACEHOLDER_LEAGUE_ID } from '@/lib/seasonProgress';
import { sanitizeForFirestore } from '@/lib/utils';
import { useSharedSnapshot } from '@/lib/sharedSnapshot';

/** Stable empty reference — required by useSharedSnapshot. */
const EMPTY_DOCS: any[] = [];

// Legacy interface for backwards compatibility
export interface TournamentResult {
  id: string;
  position: number;
  totalPlayers: number;
  points: number;
  playersEliminatedCount?: number;
  cashWon?: number;
  buyIn?: number;
  date: string;
  prizeMoney?: number;
  winnings?: number;
  prizeAmount?: number;
  totalWinnings?: number;
  buyInAmount?: number;
  rebuys?: number;
  rebuyAmount?: number;
  addons?: number;
  addonAmount?: number;
  reEntries?: number;
  bountyWinnings?: number;
  /** Bounty figures under older names, tolerated on read. */
  bountyWon?: number;
  bountiesWon?: number;
  knockouts?: number;
  tournamentId?: string | number;
  tournamentDate?: { seconds: number; nanoseconds: number } | number | null;
  seasonId?: string | null;
}

// Legacy interface for backwards compatibility  
export interface LeaguePlayer {
  id: string;
  name: string;
  totalPoints: number;
  tournamentResults: TournamentResult[];
  seasonId?: number | string;
}

const NO_LEAGUES: any[] = [];

/** Accounts whose first league is being, or has been, created by this page. */
const creatingFirstLeague = new Set<string>();

/** One result per player per game — see addResultMutation. */
export const resultDocId = (gameId: string, leaguePlayerId: string) => `${gameId}_${leaguePlayerId}`;

/** A read worth waiting a moment for, and no longer: null when it is late or fails. */
const soon = <T,>(read: Promise<T>, ms = 3000): Promise<T | null> =>
  Promise.race([read, new Promise<null>(resolve => setTimeout(() => resolve(null), ms))]).catch(() => null);

// Default league setup - ensures users always have a league to work with
const DEFAULT_LEAGUE_NAME = 'Main League';

/**
 * What `recordResultByName` did. Only `'written'` means this call put a result
 * in the league; `'already'` means it found one (possibly a local copy not yet
 * saved) and wrote nothing, and `'no-league'` means there was nowhere to write.
 */
export type RecordOutcome = 'written' | 'already' | 'no-league';

export function useLeague(overrideOwnerId?: string, directLeagueId?: string | null) {
  const { user, isAnonymous, isAuthenticated: isUserAuthenticated } = useAuth();
  const queryClient = useQueryClient();
  const [hasAttemptedCreate, setHasAttemptedCreate] = useState(false);

  // Tracks in-flight player-creation promises keyed by lowercased name.
  // Prevents duplicate Firestore docs when recordResultByName is called
  // concurrently for multiple players before leaguePlayers state has updated.
  const pendingPlayerCreations = useRef(new Map<string, Promise<any>>());

  const targetOwnerId = overrideOwnerId || (isAnonymous ? null : user?.id);

  // Persist the user's chosen league across sessions. All useLeague instances
  // stay in sync via a same-tab custom event — without this, switching leagues
  // in one component (e.g. the header dropdown) wouldn't update tables mounted
  // elsewhere that hold their own useState copy.
  // Per account — see lib/scopedStorage.ts. A stored id belonging to another
  // account was already discarded further down (it is resolved against the
  // signed-in user's own leagues), but it still decided which
  // leagueSettings:<leagueId> cache was read, so the previous director's points
  // system could be shown under your own league's name.
  const storageUid = isAnonymous ? null : (user?.id ?? lastSignedInUid());
  const storageUidRef = useRef(storageUid);
  storageUidRef.current = storageUid;

  const [selectedLeagueId, setSelectedLeagueId] = useState<string | null>(
    () => readScoped('activeLeagueId', storageUid),
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handler = (e: Event) => {
      const id = (e as CustomEvent<string>).detail ?? null;
      setSelectedLeagueId(id);
    };
    window.addEventListener('leagueSwitched', handler);
    return () => window.removeEventListener('leagueSwitched', handler);
  }, []);

  const switchLeague = useCallback((id: string) => {
    setSelectedLeagueId(id);
    writeScoped('activeLeagueId', id, storageUidRef.current);
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('leagueSwitched', { detail: id }));
    }
  }, []);

  // Fetch user's leagues — wait for Firebase auth to complete before querying.
  // Anonymous participants must be signed in before Firestore rules allow reads.
  // Skip entirely when a directLeagueId is provided (participant view shortcut).
  const leaguesEnabled = !!targetOwnerId && isUserAuthenticated && !directLeagueId;
  const { data: userLeagues = NO_LEAGUES, isSuccess: leaguesKnown } = useQuery<any[]>({
    queryKey: ['leagues', targetOwnerId],
    queryFn: async () => {
      if (!targetOwnerId) return [];
      const q = query(collections.leagues, where('ownerId', '==', targetOwnerId));
      // From the SERVER, and retried until it answers. `getDocs` falls back to the
      // cache on a bad connection, and an empty cache read as "this director has
      // no league": five "Main League"s were created in one rehearsed outage, and
      // the console then sat on one of them and recorded nothing.
      const snapshot = await getDocsFromServer(q);
      return snapshot.docs.map(doc => ({ id: doc.id, ...doc.data() }));
    },
    retry: true,
    retryDelay: attempt => Math.min(1000 * 2 ** attempt, 5000),
    networkMode: 'always',
    staleTime: 30000, // Cache for 30 seconds
    enabled: leaguesEnabled,
  });
  const leaguesLoading = leaguesEnabled && !leaguesKnown;

  // When a direct league ID is given (participant view), use it immediately.
  // leaguePlayers/tournamentResults list now needs SOME session (get() stays
  // public) — see the gate on isUserAuthenticated below — but currentLeagueId
  // itself needs no auth check; it is just which league those listeners scope
  // to, decided locally from a leagueId the caller already has.
  const currentLeague = directLeagueId
    ? { id: directLeagueId, name: 'League' }
    : (userLeagues.find((l: any) => l.id === selectedLeagueId) || userLeagues[0] || null);
  const currentLeagueId = currentLeague?.id ?? null;

  // Which season new results belong to is stored on the league document, not in
  // component state. This used to be per-hook-instance useState set only by
  // LeagueSection, so PokerTimer's separate instance always read null and its
  // fallback record paths wrote seasonId: null — orphaning those results from
  // every season-filtered view.
  const [leagueDoc, setLeagueDoc] = useState<{ activeSeasonId?: string } | null>(null);
  useEffect(() => {
    if (!currentLeagueId) { setLeagueDoc(null); return; }
    return onSnapshot(
      doc(db, 'leagues', String(currentLeagueId)),
      snap => setLeagueDoc(snap.exists() ? (snap.data() as any) : null),
      err => console.error('Error reading league:', err),
    );
  }, [currentLeagueId]);
  const activeSeasonId = leagueDoc?.activeSeasonId ?? null;

  /**
   * Rename the league. The Firestore rule requires name to be a non-empty
   * string under 100 characters, so the same bounds are enforced here to fail
   * with a useful message rather than a permission error.
   */
  const renameLeague = useCallback(async (name: string) => {
    if (!currentLeagueId) return;
    const trimmed = name.trim();
    if (!trimmed) throw new Error('League name cannot be empty.');
    if (trimmed.length >= 100) throw new Error('League name must be under 100 characters.');
    await updateDoc(doc(db, 'leagues', String(currentLeagueId)), {
      name: trimmed,
      updatedAt: serverTimestamp(),
    });
    queryClient.invalidateQueries({ queryKey: ['leagues', targetOwnerId] });
  }, [currentLeagueId, queryClient, targetOwnerId]);

  /**
   * Rename a league player — EVERY document under that name, since useLeague
   * merges duplicate-named documents into one row and renaming one would split it
   * back out. Results carry `leaguePlayerId` and no name, so they follow. The
   * refusals (a taken name, a player in tonight's game) are
   * lib/leaguePlayerRename.ts's, asked by the screen before this is called.
   */
  const renameLeaguePlayer = useCallback(async (current: string, next: string) => {
    const trimmed = next.trim();
    if (!trimmed) throw new Error('A name cannot be empty.');
    const docs = cloudPlayersRef.current;
    // The documents CALLED this now — not ones that merely answer to it.
    const ids = docs.filter(p => nameKey(p.name) === nameKey(current)).map(p => String(p.id));
    if (ids.length === 0) throw new Error(`No league player called ${current}.`);
    // A merge: the name is another player's already. A night both carry is
    // deleted from the source first, so the merged row counts it once
    // (lib/leaguePlayerRename.ts).
    const targetIds = docs.filter(p => nameKey(p.name) === nameKey(trimmed) && !ids.includes(String(p.id))).map(p => String(p.id));
    if (targetIds.length > 0) {
      for (const r of duplicateResultsOnMerge(cloudResultsRef.current, ids, targetIds)) {
        await deleteDoc(doc(db, 'tournamentResults', String(r.id)));
      }
    }
    // The old spelling stays behind as an ALIAS, because games already played
    // still list the player under it — and the recorder, matching by name, would
    // otherwise record that night again as a brand-new player (nameKeysOf in
    // lib/leagueRecorder.ts). Reported: a row for each spelling.
    const oldName = docs.find(p => ids.includes(String(p.id)))?.name ?? current;
    await Promise.all(ids.map(id => updateDoc(doc(db, 'leaguePlayers', id), {
      name: trimmed,
      ...(nameKey(oldName) !== nameKey(trimmed) ? { aliases: arrayUnion(oldName) } : {}),
      updatedAt: serverTimestamp(),
    })));
  }, []);

  /** Point the league at a season. One write, replacing the old N+1 status loop. */
  const setActiveSeason = useCallback(async (seasonId: string) => {
    if (!currentLeagueId) return;
    await updateDoc(doc(db, 'leagues', String(currentLeagueId)), {
      activeSeasonId: String(seasonId),
      updatedAt: serverTimestamp(),
    });
  }, [currentLeagueId]);

  // Points calculation uses per-league settings
  const { calculatePoints: calculatePointsFromSettings, isReady: scoringReady } = useLeagueSettings(
    overrideOwnerId,
    currentLeagueId ? String(currentLeagueId) : null
  );

  // When leagues load, ensure selectedLeagueId points to a real league
  useEffect(() => {
    if (userLeagues.length === 0) return;
    const valid = userLeagues.some((l: any) => l.id === selectedLeagueId);
    if (!valid) switchLeague(String(userLeagues[0].id));
  }, [userLeagues, selectedLeagueId, switchLeague]);

  // Create league mutation
  const createLeagueMutation = useMutation({
    mutationFn: async (name?: string) => {
      if (!user || isAnonymous) throw new Error('Not authenticated');
      const newLeague = {
        name: name || DEFAULT_LEAGUE_NAME,
        description: '',
        isPublic: false,
        currentSeasonName: 'Season 1',
        ownerId: user.id,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      const docRef = await addDoc(collections.leagues, newLeague);
      return { id: docRef.id, ...newLeague };
    },
    onSuccess: (newLeague) => {
      queryClient.invalidateQueries({ queryKey: ['leagues', user?.id] });
      // Auto-switch to the newly created league
      if (newLeague?.id) switchLeague(String(newLeague.id));
    },
    onError: (error) => {
      console.error('❌ Failed to create league:', error);
      if (user?.id) creatingFirstLeague.delete(user.id);
      setHasAttemptedCreate(false);
    }
  });

  // Auto-create league when none exists
  useEffect(() => {
    if (user && !isAnonymous && !overrideOwnerId && leaguesKnown && userLeagues.length === 0 && !createLeagueMutation.isPending && !hasAttemptedCreate && !creatingFirstLeague.has(user.id)) {
      // Once per account, not once per component: nine of them call this hook.
      creatingFirstLeague.add(user.id);
      setHasAttemptedCreate(true);
      createLeagueMutation.mutate(undefined);
    }
  }, [user, isAnonymous, overrideOwnerId, leaguesKnown, userLeagues.length, hasAttemptedCreate]);

  const createLeague = useCallback(async (name: string) => {
    await createLeagueMutation.mutateAsync(name);
  }, [createLeagueMutation]);

  const cloudResultsRef = useRef<any[]>([]);

  // Real-time listeners for league players and tournament results. Both are
  // shared per league via lib/sharedSnapshot, so the 9 components calling this
  // hook hold 2 Firestore listeners between them rather than 18.
  //
  // `list` now requires SOME session (get stayed public) — one unauthenticated
  // REST call used to be able to paginate out every player's real name and
  // every result across the whole app. Gated on isUserAuthenticated so the
  // listener idles until the participant view's fire-and-forget anonymous
  // sign-in has actually completed, rather than attaching early and hitting
  // permission-denied — exactly the race an earlier version of this app hit
  // once and fixed by making reads fully public instead of fixing the race.
  const { data: cloudPlayers, isLoading: playersLoading, error: playersError } =
    useSharedSnapshot<any[]>(
      (currentLeagueId && isUserAuthenticated) ? `leaguePlayers:${currentLeagueId}` : null,
      (emit, fail) => onSnapshot(
        query(collections.leaguePlayers, where('leagueId', '==', String(currentLeagueId))),
        { includeMetadataChanges: true },
        onceConfirmed(snap => emit(snap.docs.map(d => ({ id: d.id, ...d.data() })))),
        error => { console.error('Error fetching league players:', error); fail(error); },
      ),
      EMPTY_DOCS,
    );

  const { data: cloudResults, isLoading: resultsLoading } =
    useSharedSnapshot<any[]>(
      (currentLeagueId && isUserAuthenticated) ? `tournamentResults:${currentLeagueId}` : null,
      (emit, fail) => onSnapshot(
        query(collections.tournamentResults, where('leagueId', '==', String(currentLeagueId))),
        // With metadata changes, so a result this device wrote is seen to LAND:
        // Firestore shows a local write at once, and on a blocked network that
        // is all it ever does. `pendingWrite` is how the console says results
        // are still waiting to save (lib/leagueRecorder.ts, pendingLeagueResults).
        { includeMetadataChanges: true },
        onceConfirmed(snap => emit(snap.docs.map(d => ({ id: d.id, ...d.data(), pendingWrite: d.metadata.hasPendingWrites })))),
        error => { console.error('Error fetching tournament results:', error); fail(error); },
      ),
      EMPTY_DOCS,
    );

  // recordResultByName reads this synchronously to dedupe, so it must not wait
  // for a re-render to observe new results.
  useEffect(() => { cloudResultsRef.current = cloudResults; }, [cloudResults]);
  // The raw player documents, duplicates included, for the same reason.
  const cloudPlayersRef = useRef<any[]>([]);
  useEffect(() => { cloudPlayersRef.current = cloudPlayers; }, [cloudPlayers]);

  // Convert cloud data to legacy format, deduplicating players with the same name.
  // Duplicate player docs can arise from concurrent recording — merge them so the
  // table always shows one row per player, with results deduplicated by tournamentId.
  // The merge and the read whitelist — lib/leagueStandings.ts.
  const leaguePlayers: LeaguePlayer[] = standingsFromDocs(cloudPlayers, cloudResults);

  const isLoading = leaguesLoading || playersLoading || resultsLoading || createLeagueMutation.isPending;
  const error = playersError || createLeagueMutation.error;

  // Create league player mutation
  const createPlayerMutation = useMutation({
    mutationFn: async (playerData: { name: string }) => {
      if (!currentLeagueId) throw new Error('No active league');
      const newPlayer = {
        ...playerData,
        leagueId: String(currentLeagueId),
        /**
         * Vestigial, and deliberately left at 0.
         *
         * Nothing reads the stored value — every standings table recomputes
         * points from that player's results — so maintaining it meant a second
         * Firestore write on every result recorded, deleted or corrected, for a
         * number that could only drift away from the truth. Written once so the
         * document shape stays consistent with the ones already out there.
         *
         * If a stored total is ever genuinely wanted, derive it somewhere it can
         * be tested; do not resurrect the increments.
         */
        totalPoints: 0,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      };
      // Not awaited: with no signal it never settles, and the player's result was
      // then not even queued behind it. Firestore sends the two in order.
      const docRef = doc(collections.leaguePlayers);
      setDoc(docRef, newPlayer).catch(err => console.error('Could not save a new league player:', err));
      return { id: docRef.id, ...newPlayer };
    },
    onSuccess: () => {
      if (currentLeagueId) {
        queryClient.invalidateQueries({ queryKey: ['leaguePlayers', currentLeagueId] });
      }
    }
  });

  // Add tournament result mutation
  const addResultMutation = useMutation({
    mutationFn: async (resultData: {
      leaguePlayerId: string | number;
      position: number;
      totalPlayers: number;
      points: number;
      knockouts?: number;
      prizeMoney?: number;
      buyIn?: number;
      rebuys?: number;
      reEntries?: number;
      addons?: number;
      bountyWinnings?: number;
      rebuyAmount?: number;
      addonAmount?: number;
      tournamentDate: Date;
      tournamentName?: string;
      tournamentId?: string;
      seasonId?: string | null; // ← added
      /** This person's other results for the same game, replaced by this one. */
      replaces?: string[];
      /** Only for a corrected old night; otherwise the server's own time. */
      createdAt?: Date;
    }) => {
      if (!currentLeagueId) throw new Error('No active league');
      const { replaces = [], ...fields } = resultData;
      const newResult = sanitizeForFirestore({
        ...fields,
        leagueId: String(currentLeagueId),
        leaguePlayerId: String(resultData.leaguePlayerId),
        seasonId: resultData.seasonId || null, // ← persisted to Firestore
        // Coerced, not spread through: sanitizeForFirestore turns undefined into
        // null, so an unset count would be written as null for every player who
        // never rebought — the same absent-field trap that had these columns
        // reading 0 in the first place. The amounts are what make Invested right;
        // without them the table charges a rebuy at the buy-in.
        rebuys: resultData.rebuys || 0,
        reEntries: resultData.reEntries || 0,
        addons: resultData.addons || 0,
        bountyWinnings: resultData.bountyWinnings || 0,
        rebuyAmount: resultData.rebuyAmount || 0,
        addonAmount: resultData.addonAmount || 0,
        createdAt: resultData.createdAt ?? serverTimestamp()
      });
      // ONE document per player per game, by its id. Results had a random id each,
      // so a retry on a bad connection wrote another, and the player scored twice
      // for one night. Now a retry overwrites, and in the same step takes away any
      // earlier one under another id.
      const docRef = resultData.tournamentId
        ? doc(db, 'tournamentResults', resultDocId(resultData.tournamentId, String(resultData.leaguePlayerId)))
        : doc(collections.tournamentResults);
      const batch = writeBatch(db);
      batch.set(docRef, newResult);
      for (const id of replaces) if (id !== docRef.id) batch.delete(doc(db, 'tournamentResults', id));
      await batch.commit();

      // leaguePlayers.totalPoints is deliberately NOT maintained here — see the
      // note on createPlayerMutation. Every table recomputes points from the
      // results, so this used to be a second Firestore write per result that
      // nothing ever read, and one more thing that could fail mid-game and turn
      // a recorded result into a thrown error.

      return { id: docRef.id, ...newResult };
    },
    onSuccess: () => {
      if (currentLeagueId) {
        queryClient.invalidateQueries({ queryKey: ['leaguePlayers', currentLeagueId] });
        queryClient.invalidateQueries({ queryKey: ['leagueResults', currentLeagueId] });
      }
    }
  });

  // Wait for league to be ready - uses React Query state, not busy-wait
  const waitForLeague = useCallback(async (): Promise<string | null> => {
    // If league already exists, return immediately
    if (currentLeagueId) return String(currentLeagueId);

    // If creation is pending, wait for it to resolve via query cache
    if (createLeagueMutation.isPending) {
      return new Promise((resolve) => {
        const checkInterval = setInterval(() => {
          const leagues = queryClient.getQueryData<any[]>(['leagues', user?.id]);
          if (leagues && leagues.length > 0) {
            clearInterval(checkInterval);
            resolve(String(leagues[0].id));
          }
        }, 200);
        // Timeout after 10 seconds
        setTimeout(() => {
          clearInterval(checkInterval);
          resolve(null);
        }, 10000);
      });
    }

    return null;
  }, [currentLeagueId, createLeagueMutation.isPending, queryClient, user?.id]);

  const recordResultByName = useCallback(async (
    playerName: string,
    position: number,
    totalPlayers: number,
    playersEliminatedCount: number = 0,
    prizeMoney: number = 0,
    buyInAmount?: number,
    tournamentId?: string,
    seasonId?: string,
    allowReplace: boolean = false,
    /**
     * What the player put in again, and what the rebuys and add-ons cost.
     *
     * A trailing object rather than four more positional parameters — this
     * signature is already nine deep, and the next reader should not have to
     * count commas to see which number is the add-on price.
     */
    stats?: {
      rebuys?: number;
      reEntries?: number;
      addons?: number;
      bountyWinnings?: number;
      rebuyAmount?: number;
      addonAmount?: number;
      /** The game's real prize pool, for the formula's `z`. */
      prizePool?: number;
      /** Everyone in the game by name, so an alias is not taken for one of them. */
      others?: OtherNames;
      /** When the game was played, if not tonight (playedAtFor). Null = now. */
      playedAt?: number | null;
    },
  ): Promise<RecordOutcome> => {
    const startedAt = Date.now();
    try {
      const leagueId = await waitForLeague();
      // Said, not swallowed: the recorder keeps its claim only for a result
      // that was actually written (lib/leagueRecorder.ts, unconfirmedClaims).
      if (!leagueId) return 'no-league';

      // Find or create the player.
      // leaguePlayers may be stale when multiple players are recorded concurrently
      // (e.g. tournament end). Use a shared in-flight promise per name so only one
      // Firestore creation fires even if all callers see an empty leaguePlayers.
      let targetPlayer: any = findPlayerByName(leaguePlayers, playerName, stats?.others);

      if (!targetPlayer) {
        const lowerName = nameKey(playerName);
        let inFlight = pendingPlayerCreations.current.get(lowerName);
        if (!inFlight) {
          // Create and store the promise synchronously before any await so
          // concurrent calls can pick it up in the same microtask turn.
          inFlight = (async () => {
            // Every player in the league, matched by nameKey — a `where('name',
            // '==', …)` is case-sensitive, so "amy" missed "Amy" and made a
            // second player (October audit, coverage). A league's roster is
            // small; one read of it costs nothing against a split history.
            const live = findPlayerByName(cloudPlayersRef.current, playerName, stats?.others);
            if (live) return live;
            // Bounded: on a bad connection the live list has to do.
            const roster = await soon(getDocs(
              query(collections.leaguePlayers, where('leagueId', '==', String(leagueId)))
            ));
            const existing = roster && findPlayerByName(
              roster.docs.map(d => ({ id: d.id, ...(d.data() as any) })), playerName, stats?.others,
            );
            if (existing) return existing;
            return createPlayerMutation.mutateAsync({ name: playerName.trim() });
          })();
          pendingPlayerCreations.current.set(lowerName, inFlight);
        }
        try {
          targetPlayer = await inFlight;
        } finally {
          pendingPlayerCreations.current.delete(lowerName);
        }
      }

      // Deduplicate: skip if a result already exists for this player+tournament.
      // Use ref to always read the latest results — cloudResults in closure may be stale.
      //
      // allowReplace bypasses this on the correction path, where the caller has
      // just AWAITED a real deletion of the old result. The ref is fed by an
      // onSnapshot and lags that deletion, so without the bypass a re-entry
      // renumbering would delete the stale result, skip the re-record as a
      // duplicate, and leave the player with no result at all.
      if (tournamentId && !allowReplace) {
        // Under ANY document sharing the name, not just the merged row's
        // primary id — see alreadyRecorded in lib/leagueRecorder.ts.
        if (alreadyRecorded(cloudPlayersRef.current, cloudResultsRef.current, playerName, tournamentId, [targetPlayer.id], stats?.others)) return 'already';
      }

      // Calculate points.
      //
      // The buy-in, what the player actually put in, and the prize pool are
      // passed because the formula editor ADVERTISES them as `b`, `c` and `z`.
      // They were not, so all three were 0 in every result ever recorded: a
      // formula dividing by `c` produced Infinity and one multiplying by `b`
      // produced nothing — so a scheme where rebuying costs a player points
      // could not work at all.
      //
      // Same helpers the league columns use, so "what did this cost" has one
      // answer. `investedIn` never returns 0, which is what makes `p/c` safe.
      const costs = {
        buyIn: buyInAmount,
        rebuys: stats?.rebuys || 0,
        addons: stats?.addons || 0,
        rebuyAmount: stats?.rebuyAmount || 0,
        addonAmount: stats?.addonAmount || 0,
      };
      const points = calculatePointsFromSettings(
        position,
        totalPlayers,
        playersEliminatedCount,
        buyInOf(costs),
        investedIn(costs),
        // `z`, the prize pool: the game's real pool when the console passes it
        // (October audit, correctness debt — both scoring sites passed buy-in ×
        // players, leaving out every rebuy, re-entry and add-on), and that
        // estimate only for a caller that has none.
        stats?.prizePool ?? buyInOf(costs) * totalPlayers,
      );

      // The recorder stopped waiting and has moved on; writing now could put an
      // old answer over a newer one.
      if (Date.now() - startedAt > WRITE_DEADLINE_MS) throw new DeadlineExceeded('The league result was superseded');

      // Add the tournament result
      await addResultMutation.mutateAsync({
        replaces: tournamentId
          ? resultsToWithdraw(cloudPlayersRef.current, cloudResultsRef.current, playerName, tournamentId, stats?.others).map(r => String(r.id))
          : [],
        leaguePlayerId: typeof targetPlayer.id === 'string' ? targetPlayer.id : String(targetPlayer.id),
        position,
        totalPlayers,
        points,
        knockouts: playersEliminatedCount,
        prizeMoney,
        // `??`: a free game is recorded as 0, not as a £10 game (Oct M5).
        buyIn: buyInAmount ?? 10,
        rebuys: stats?.rebuys || 0,
        reEntries: stats?.reEntries || 0,
        addons: stats?.addons || 0,
        bountyWinnings: stats?.bountyWinnings || 0,
        rebuyAmount: stats?.rebuyAmount || 0,
        addonAmount: stats?.addonAmount || 0,
        tournamentDate: stats?.playedAt ? new Date(stats.playedAt) : new Date(),
        ...(stats?.playedAt ? { createdAt: new Date(stats.playedAt) } : {}),
        tournamentName: 'Tournament Result',
        tournamentId,
        seasonId: seasonId ?? activeSeasonId
      });
      return 'written';
    } catch (error) {
      console.error('❌ Error in recordResultByName:', error);
      throw error;
    }
  }, [currentLeagueId, calculatePointsFromSettings, leaguePlayers, createPlayerMutation, addResultMutation, waitForLeague, activeSeasonId]);

  /**
   * Move one result into a season — `seasonId` and nothing else, so nothing is
   * rescored. The recorder's repair for a result written with no season
   * (lib/leagueRecorder.ts, misfiledDue).
   */
  const refileResult = useCallback(async (resultId: string, seasonId: string) => {
    await updateDoc(doc(db, 'tournamentResults', String(resultId)), { seasonId: String(seasonId) });
  }, []);

  /**
   * Take one game out of one season: its results there, and nothing else. In the
   * same step the season remembers the game, or opening it would record it again.
   */
  const removeGameFromSeason = useCallback(async (gameId: string, seasonId: string, resultIds: string[]) => {
    // The stored results too: a duplicate hidden behind the merged row would
    // otherwise appear the moment the one in front of it went.
    const ids = new Set(resultIds);
    for (const r of cloudResultsRef.current as any[]) {
      if (String(r.tournamentId) === String(gameId) && String(r.seasonId) === String(seasonId)) ids.add(String(r.id));
    }
    const batch = writeBatch(db);
    ids.forEach(id => batch.delete(doc(db, 'tournamentResults', id)));
    batch.update(doc(db, 'seasons', String(seasonId)), { excludedGames: arrayUnion(String(gameId)) });
    await batch.commit();
  }, []);

  /** Correct the money on one result, and nothing else, so nothing is rescored (moneyDue). */
  const setResultMoney = useCallback(async (resultId: string, prizeMoney: number) => {
    await updateDoc(doc(db, 'tournamentResults', String(resultId)), { prizeMoney });
  }, []);

  const removeTournamentResultForPlayer = useCallback(async (playerName: string, tournamentId: string, others?: OtherNames) => {
    if (!currentLeagueId) return;
    try {
      // 1. Every player DOCUMENT that is this person — duplicates included.
      // This used to take the merged row's one id, so a result recorded under
      // a duplicate document was never removed and counted twice. See
      // resultsToWithdraw in lib/leagueRecorder.ts.
      //
      // And not from the roster snapshot alone: a player first recorded seconds
      // ago — their bust-out, then an immediate rebuy — may not have reached it
      // yet, and this returned having deleted nothing while the caller marked
      // the result withdrawn. The stale result then stood beside the corrected
      // one. Asked of the server when the snapshot does not know them.
      let playerDocs: Array<{ id: string; name?: string }> = cloudPlayersRef.current;
      if (playerIdsForName(playerDocs, playerName, others).length === 0) {
        const roster = await soon(getDocs(query(collections.leaguePlayers, where('leagueId', '==', String(currentLeagueId)))));
        if (!roster) return;
        playerDocs = roster.docs.map(d => ({ id: d.id, ...(d.data() as any) }));
        if (playerIdsForName(playerDocs, playerName, others).length === 0) return;
      }

      // 2. This game's results, then only this person's.
      const q = query(
        collections.tournamentResults,
        where('leagueId', '==', String(currentLeagueId)),
        where('tournamentId', '==', String(tournamentId))
      );
      // The live list first: it shows this device's own writes at once, and needs
      // no answer from the network. Asked for only when it knows of none, and
      // bounded, so a late answer cannot delete something recorded since.
      let doomed = resultsToWithdraw(playerDocs, cloudResultsRef.current, playerName, tournamentId, others);
      if (doomed.length === 0) {
        const snapshot = await soon(getDocs(q));
        const docs = (snapshot?.docs ?? []).map(d => ({ id: d.id, ...(d.data() as any) }));
        doomed = resultsToWithdraw(playerDocs, docs, playerName, tournamentId, others);
      }

      // 3. Delete them
      await Promise.all(doomed.map(r => deleteDoc(doc(db, 'tournamentResults', r.id))));

      // 4. Invalidate queries
      queryClient.invalidateQueries({ queryKey: ['leaguePlayers', currentLeagueId] });
      queryClient.invalidateQueries({ queryKey: ['leagueResults', currentLeagueId] });
    } catch (error) {
      console.error('Error removing tournament result for rebuy:', error);
      // Rethrown (October audit, M3). This used to swallow every error, which
      // made the recorder's "keep the claim and retry" path unreachable: a
      // failed removal looked like a successful one, the stale result stayed,
      // and a corrected result was then written beside it — two results for
      // one game. The caller decides how to report; it must be TOLD.
      throw error;
    }
  }, [currentLeagueId, queryClient]);

  // Delete the currently active league and all its associated data
  const deleteLeague = useCallback(async (leagueId: string) => {
    if (!user?.id) return;
    try {
      const lid = String(leagueId);

      // 1. Delete all tournament results for this league
      const resultsSnap = await getDocs(query(collections.tournamentResults, where('leagueId', '==', lid)));
      await Promise.all(resultsSnap.docs.map(d => deleteDoc(doc(db, 'tournamentResults', d.id))));

      // 2. Delete all league players
      const playersSnap = await getDocs(query(collections.leaguePlayers, where('leagueId', '==', lid)));
      await Promise.all(playersSnap.docs.map(d => deleteDoc(doc(db, 'leaguePlayers', d.id))));

      // 3. Delete all seasons
      const seasonsSnap = await getDocs(query(collections.seasons, where('leagueId', '==', lid)));
      await Promise.all(seasonsSnap.docs.map(d => deleteDoc(doc(db, 'seasons', d.id))));

      // 4. Delete league settings docs
      const settingsSnap = await getDocs(query(collections.leagueSettings, where('userId', '==', user.id), where('leagueId', '==', lid)));
      await Promise.all(settingsSnap.docs.map(d => deleteDoc(doc(db, 'leagueSettings', d.id))));

      // 5. Delete the league doc itself
      await deleteDoc(doc(db, 'leagues', lid));

      queryClient.invalidateQueries({ queryKey: ['leagues', user.id] });

      // Switch to another league if one exists
      const remaining = userLeagues.filter((l: any) => String(l.id) !== lid);
      if (remaining.length > 0) {
        switchLeague(String(remaining[0].id));
      }
    } catch (error) {
      console.error('Error deleting league:', error);
      throw error;
    }
  }, [user?.id, userLeagues, switchLeague, queryClient]);

  const league = currentLeague ? {
    id: currentLeague.id.toString(),
    name: currentLeague.name,
    currentWeek: 1,
    totalWeeks: 52,
    isActive: true
  } : {
    id: PLACEHOLDER_LEAGUE_ID,
    name: '',
    currentWeek: 1,
    totalWeeks: 52,
    isActive: false
  };

  // Everything this hook hands out is consumed by something. It used to export
  // 26 names of which 8 were used, and the unused half was not inert:
  //
  //  - `recordResult` was a SECOND writer into tournamentResults, contradicting
  //    the one-writer rule this hook exists to keep. It wrote `buyIn: 10`
  //    hard-coded and zeroes for everything else.
  //  - `getLeagueStandings` sorted on leaguePlayers.totalPoints, which is
  //    vestigial and permanently 0, so it returned an arbitrary order.
  //  - a "Legacy compatibility" block of no-op stubs — `addPlayer: () => false`,
  //    `removePlayer: () => {}`, `addPoints: () => {}`, `clearError: () => {}`,
  //    `processTournamentResults: () => {}` — which is the worst shape of all:
  //    a real-looking name that silently does nothing and looks like it worked.
  return {
    league,
    userLeagues,
    switchLeague,
    createLeague,
    renameLeague,
    renameLeaguePlayer,
    deleteLeague,
    leaguePlayers,
    recordResultByName,
    refileResult,
    removeGameFromSeason,
    setResultMoney,
    /** This league's results as stored, each with `pendingWrite` — for the recorder's repairs. */
    leagueResults: cloudResults,
    /** The raw player documents, duplicates and aliases included — for the League check. */
    leaguePlayerDocs: cloudPlayers,
    removeTournamentResultForPlayer,
    calculatePoints: calculatePointsFromSettings,
    isLoading,
    error,
    activeSeasonId,
    setActiveSeason,
    /** The league's own points system has been read, so a result can be scored. */
    scoringReady,
  };
}