import { useCallback, useMemo, useEffect, useRef } from 'react';
import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useLeagueSettings } from './useLeagueSettings';
import { useAuth } from './useAuth';
import { db, collections } from '@/lib/firebase';
import { reportWriteFailure } from '@/lib/syncReporter';
import { query, where, getDocs, addDoc, updateDoc, deleteDoc, doc, setDoc, serverTimestamp, onSnapshot } from 'firebase/firestore';
import { sanitizeForFirestore } from '@/lib/utils';
import { useSharedSnapshot } from '@/lib/sharedSnapshot';
import { onceConfirmed } from '@/lib/onceConfirmed';
import { isRealLeagueId, nextCurrentSeason } from '@/lib/seasonProgress';
import { seasonIsGone } from './useSeasonGone';

/** Stable empty references — required by useSharedSnapshot. */
const EMPTY_SEASONS: Season[] = [];
const NO_LEAGUE_DOC: { activeSeasonId?: string } | null = null;

/** One migration attempt per league per page load. */
const backfilledLeagues = new Set<string>();

// Season interface matching database schema
interface Season {
  id: string | number;
  leagueId: string | number;
  name: string;
  startDate: string;
  endDate: string;
  numberOfGames: number;
  /** Only 'active' and 'completed' are reachable. 'draft' and 'archived' were
   *  declared but never meaningfully set: 'archived' was never written at all,
   *  and 'draft' was produced solely by the demote-every-other-season loop that
   *  season switching used to run — which is why finished seasons could display
   *  "Draft". That loop is gone; the league's activeSeasonId decides which
   *  season is current. */
  status: 'active' | 'completed';
  /** Games the director removed from this season; never recorded again. */
  excludedGames?: string[];
  pointsSystemConfig?: any;
  settings?: any;
  createdAt?: any;
  updatedAt?: any;
}

// Minimal season interface for backward compatibility
interface MinimalSeason {
  excludedGames?: string[];
  id: string | number;
  name: string;
  startDate: string;
  endDate: string;
  isActive: boolean;
  /** True once the director has ended the season. */
  isEnded?: boolean;
  status?: 'active' | 'completed';
  numberOfGames?: number;
  settings?: any;
}

interface UseSeasonsOptions {
  leagueId?: string | number;
}


export function useSeasons(options: UseSeasonsOptions = {}) {
  // The loading placeholder is no league at all. Treating it as one queried
  // seasons for it and then tried to create `seasons/pending-season-1`.
  const leagueId = isRealLeagueId(options.leagueId) ? options.leagueId : undefined;
  const { settings } = useLeagueSettings(undefined, leagueId ? String(leagueId) : null);
  const { isAuthenticated: isUserAuthenticated, isAnonymous } = useAuth();
  const queryClient = useQueryClient();

  // One shared listener per league, regardless of how many components call this
  // hook. See lib/sharedSnapshot.ts.
  //
  // Gated on isUserAuthenticated: the rule requires SOME session for `list`
  // now (get: if true stayed public) — one unauthenticated REST call used to
  // be able to paginate out every league's season structure across the whole
  // app. The participant view signs every visitor in anonymously, and that
  // sign-in is a fire-and-forget effect elsewhere with no guarantee it has
  // finished by the time this hook mounts — attaching before it has would hit
  // permission-denied instead of data, which is exactly the race an earlier
  // version of this app hit once and fixed by making reads fully public.
  // Idling the key (null) until a session exists sidesteps that: the listener
  // starts the moment auth is ready rather than failing and never retrying.
  const { data: dbSeasons, isLoading } = useSharedSnapshot<Season[]>(
    (leagueId && isUserAuthenticated) ? `seasons:${leagueId}` : null,
    (emit, fail) => onSnapshot(
      query(collections.seasons, where('leagueId', '==', String(leagueId))),
      { includeMetadataChanges: true },
      // "No seasons" from an empty offline cache is not an answer: the effect
      // below would create "Season 1", over the real one if it has that id.
      onceConfirmed(snapshot => emit(snapshot.docs.map(d => ({ id: d.id, ...d.data() } as Season)))),
      error => { console.error('Error fetching seasons:', error); fail(error); },
    ),
    EMPTY_SEASONS,
  );

  // Which season is current is stored once, on the league document, and read
  // from there by every instance. This replaces an earlier localStorage +
  // CustomEvent override which could not work: its reset effect keyed on
  // [leagueId] ran on EVERY instance mount, and six components mount this hook,
  // so any later mount wiped the key and the choice never survived a reload.
  //
  // Shared listener, so all instances see the same value at the same time.
  const { data: leagueDoc } = useSharedSnapshot<{ activeSeasonId?: string } | null>(
    leagueId ? `league:${leagueId}` : null,
    (emit, fail) => onSnapshot(
      doc(db, 'leagues', String(leagueId)),
      snap => emit(snap.exists() ? (snap.data() as any) : null),
      error => { console.error('Error reading league:', error); fail(error); },
    ),
    NO_LEAGUE_DOC,
  );
  const activeSeasonId = leagueDoc?.activeSeasonId ?? null;

  // Create mutation for creating a season
  const createSeasonMutation = useMutation({
    mutationFn: async (seasonData: {
      name: string;
      // Optional: not every league runs on a calendar. A quarterly season is a
      // date range with a schedule inside it; a 12-game season runs until the
      // twelfth game is played, whenever that falls. sanitizeForFirestore turns
      // an absent date into null, and isSeasonComplete only consults endDate
      // when there is one.
      startDate?: string;
      endDate?: string;
      /** Optional: a season with no set number runs until it is ended. */
      numberOfGames?: number;
      status?: 'active' | 'completed';
    }) => {
      if (!leagueId) throw new Error('No active league');
      const newSeason = sanitizeForFirestore({
        ...seasonData,
        leagueId: String(leagueId),
        status: seasonData.status || 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp()
      });
      const docRef = await addDoc(collections.seasons, newSeason);
      return { id: docRef.id, ...newSeason };
    },
    onSuccess: () => {
      if (leagueId) {
        queryClient.invalidateQueries({ queryKey: ['seasons', leagueId] });
      }
    }
  });

  // Update season mutation
  const updateSeasonMutation = useMutation({
    mutationFn: async ({ seasonId, data }: { seasonId: string | number; data: Partial<Season> }) => {
      const docRef = doc(db, 'seasons', String(seasonId));
      await updateDoc(docRef, sanitizeForFirestore({
        ...data,
        updatedAt: serverTimestamp()
      }));
      return { id: seasonId, ...data };
    },
    onSuccess: () => {
      if (leagueId) {
        queryClient.invalidateQueries({ queryKey: ['seasons', leagueId] });
      }
    }
  });

  // Delete season mutation
  const deleteSeasonMutation = useMutation({
    mutationFn: async (seasonId: string | number) => {
      await deleteDoc(doc(db, 'seasons', String(seasonId)));
      return seasonId;
    },
    onSuccess: () => {
      if (leagueId) {
        queryClient.invalidateQueries({ queryKey: ['seasons', leagueId] });
      }
    }
  });

  // Create fallback season from league settings for backward compatibility
  const fallbackSeason = useMemo<MinimalSeason>(() => {
    const seasonSettings = settings?.seasonSettings;
    
    const now = new Date();
    const threeMonthsLater = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);
    
    return {
      id: 'default-season',
      name: seasonSettings?.seasonName || 'Default Season',
      startDate: seasonSettings?.startDate || now.toISOString(),
      endDate: seasonSettings?.endDate || threeMonthsLater.toISOString(),
      isActive: true,
      numberOfGames: seasonSettings?.numberOfGames || 12
    };
  }, [settings]);

  // Auto-create a default season if none exist. Uses a deterministic document ID
  // so setDoc is idempotent — safe to call on every page load, no duplicates created.
  const creatingRef = useRef(false);
  useEffect(() => {
    // Nor before there is a session to list with, or from a player's phone.
    if (!isUserAuthenticated || isAnonymous) return;
    if (!leagueId || isLoading || dbSeasons.length > 0 || creatingRef.current) return;
    creatingRef.current = true;

    const defaultSeasonId = `${leagueId}-season-1`;
    const now = new Date();
    const threeMonthsLater = new Date(now.getTime() + 90 * 24 * 60 * 60 * 1000);

    const newSeason = sanitizeForFirestore({
      name: 'Season 1',
      leagueId: String(leagueId),
      startDate: now.toISOString(),
      endDate: threeMonthsLater.toISOString(),
      numberOfGames: 12,
      status: 'active',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp()
    });

    setDoc(doc(db, 'seasons', defaultSeasonId), newSeason, { merge: true }).catch(err => {
      console.error('Failed to create default season:', err);
      creatingRef.current = false;
    });
  }, [leagueId, isLoading, dbSeasons.length, isUserAuthenticated, isAnonymous]);

  // Convert database seasons to MinimalSeason format. One row per DOCUMENT: they
  // were deduplicated by name, so a second "Season 1" hid the first, possibly the
  // current one (December audit, D6).
  const seasons: MinimalSeason[] = useMemo(() => {
    if (dbSeasons.length > 0) {
      const unique: MinimalSeason[] = [];
      // Newest first. There is no active-first ordering any more: the league's
      // activeSeasonId decides which season is current, and legacy data can
      // carry several seasons still marked 'active'.
      const sorted = [...dbSeasons].sort(
        (a, b) => new Date(b.startDate).getTime() - new Date(a.startDate).getTime()
      );
      for (const season of sorted) {
        unique.push({
          id: season.id,
          name: season.name,
          startDate: season.startDate,
          endDate: season.endDate,
          // Retained for the pre-pointer fallback in currentSeason only. It is
          // NOT what makes a season current — leagues/{id}.activeSeasonId is.
          isActive: season.status !== 'completed',
          isEnded: season.status === 'completed',
          status: season.status,
          numberOfGames: season.numberOfGames,
          settings: season.settings,
          excludedGames: season.excludedGames,
        });
      }
      return unique;
    }
    return [fallbackSeason];
  }, [dbSeasons, fallbackSeason, leagueId]);

  // The league's activeSeasonId is authoritative. The status fallback exists only
  // for leagues written before the pointer was introduced and is removed once the
  // backfill below has run.
  const currentSeason = useMemo(() => {
    if (activeSeasonId) {
      const pointed = seasons.find(s => String(s.id) === String(activeSeasonId));
      if (pointed) return pointed;
    }
    const legacyActive = seasons.find(s => s.isActive);
    return legacyActive || seasons[0] || fallbackSeason;
  }, [seasons, fallbackSeason, activeSeasonId]);

  // One-time backfill for leagues predating the pointer. Attempted once per
  // league per page load; non-owners are denied by the rules and the error is
  // swallowed, which is correct — only the owner should be setting this.
  useEffect(() => {
    if (!leagueId || !leagueDoc || activeSeasonId) return;
    const key = String(leagueId);
    if (backfilledLeagues.has(key)) return;
    const legacyActive = seasons.find(s => s.isActive && s.id !== 'default-season');
    if (!legacyActive) return;
    backfilledLeagues.add(key);
    updateDoc(doc(db, 'leagues', key), { activeSeasonId: String(legacyActive.id) })
      .catch(err => {
        // Being denied IS correct and expected: only the owner should be
        // setting this, and every participant device runs the same effect.
        // Anything else — offline, blocked — is not harmless, because the
        // league keeps pointing at the old season and results land against it.
        if ((err as { code?: string })?.code === 'permission-denied') return;
        reportWriteFailure('The league\u2019s current season', err);
      });
  }, [leagueId, leagueDoc, activeSeasonId, seasons]);

  // A league already left pointing at a deleted season — healed, but only once the
  // SERVER says the season is not there. The list alone is not enough: a season
  // created on another device can be named by the league before it is listed here.
  useEffect(() => {
    if (!leagueId || !activeSeasonId || isLoading || dbSeasons.length === 0) return;
    if (dbSeasons.some(s => String(s.id) === String(activeSeasonId))) return;
    let cancelled = false;
    void (async () => {
      try {
        if (!(await seasonIsGone(String(activeSeasonId))) || cancelled) return;
        await updateDoc(doc(db, 'leagues', String(leagueId)), {
          activeSeasonId: nextCurrentSeason(dbSeasons, String(activeSeasonId)),
        });
      } catch { /* offline, or not the owner: nothing is known, so nothing changes */ }
    })();
    return () => { cancelled = true; };
  }, [leagueId, activeSeasonId, isLoading, dbSeasons]);

  // Format season date range for display
  /**
   * The date range, or '' for a season that has none.
   *
   * It used to format unconditionally, so a season without dates read
   * `Invalid Date - Invalid Date`. Callers test for a falsy result rather than
   * rendering it blindly.
   */
  const formatSeasonDateRange = useCallback((season: MinimalSeason) => {
    if (!season?.startDate || !season?.endDate) return '';
    const start = new Date(season.startDate);
    const end = new Date(season.endDate);
    if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime())) return '';
    return `${start.toLocaleDateString()} - ${end.toLocaleDateString()}`;
  }, []);

  // Create a new season
  const addSeason = useCallback(async (seasonData: {
    name: string;
    /** Optional — see createSeasonMutation. */
    startDate?: string;
    endDate?: string;
    numberOfGames?: number;
    // Forwarded to createSeasonMutation, which has always accepted it — the
    // omission here was a type-level oversight, not intended behaviour.
    status?: 'active' | 'completed';
  }) => {
    if (!leagueId) {
      console.warn('Cannot create season without league ID');
      return null;
    }
    
    try {
      const newSeason = await createSeasonMutation.mutateAsync(seasonData);
      return {
        id: newSeason.id,
        name: newSeason.name,
        startDate: newSeason.startDate,
        endDate: newSeason.endDate,
        isActive: newSeason.status === 'active',
        numberOfGames: newSeason.numberOfGames
      };
    } catch (error) {
      // NOT the fallback season. Handing back an object that looks like a
      // season but carries the synthetic 'default-season' id means results
      // filed against it match no real season and vanish from every filtered
      // view — the hazard isRealSeasonId() exists to guard. Both callers
      // already test `created?.id`, so null flows through their guards.
      reportWriteFailure('The season', error);
      return null;
    }
  }, [leagueId, createSeasonMutation]);

  // Update an existing season
  const updateSeason = useCallback(async (seasonId: string | number, data: Partial<Season>) => {
    if (!leagueId) {
      console.warn('Cannot update season without league ID');
      return;
    }

    try {
      await updateSeasonMutation.mutateAsync({ seasonId, data });
    } catch (error) {
      console.error('Failed to update season:', error);
    }
  }, [leagueId, updateSeasonMutation]);

  // Delete a season and all its tournament results
  const deleteSeason = useCallback(async (seasonId: string | number) => {
    if (!leagueId) {
      console.warn('Cannot delete season without league ID');
      return;
    }

    try {
      // Cascade: remove all tournament results tied to this season
      const sid = String(seasonId);
      const resultsSnap = await getDocs(query(collections.tournamentResults, where('seasonId', '==', sid)));
      await Promise.all(resultsSnap.docs.map(d => deleteDoc(doc(db, 'tournamentResults', d.id))));

      // The league must not go on pointing at a season that is gone: nothing is
      // then confirmed as current, and a new league game records nothing (D6).
      // Moved BEFORE the season goes, so a failure leaves a season, not a hole.
      if (String(activeSeasonId) === sid) {
        await updateDoc(doc(db, 'leagues', String(leagueId)), {
          activeSeasonId: nextCurrentSeason(dbSeasons, sid),
        });
        backfilledLeagues.delete(String(leagueId));
      }

      await deleteSeasonMutation.mutateAsync(seasonId);

      queryClient.invalidateQueries({ queryKey: ['leaguePlayers', leagueId] });
      queryClient.invalidateQueries({ queryKey: ['leagueResults', leagueId] });
    } catch (error) {
      console.error('Failed to delete season:', error);
      throw error;
    }
  }, [leagueId, deleteSeasonMutation, queryClient, activeSeasonId, dbSeasons]);

  /**
   * True only when `currentSeason` is the league's own pointer, found among the
   * loaded seasons. Before that, `currentSeason` is a guess — the newest season, a
   * legacy 'active' one, or the synthetic default — and nothing may be WRITTEN on
   * the strength of a guess (PokerTimer's season block, the league recorder).
   */
  const currentSeasonConfirmed = !!activeSeasonId
    && seasons.some(s => String(s.id) === String(activeSeasonId));

  return {
    seasons,
    currentSeason,
    currentSeasonConfirmed,
    activeSeasonId,
    /** Season ids the server has actually listed for this league; null until then. */
    knownSeasonIds: isLoading || dbSeasons.length === 0 ? null : dbSeasons.map(s => String(s.id)),
    isLoading,
    formatSeasonDateRange,
    addSeason,
    updateSeason,
    deleteSeason,
  };
}
