import { useState, useEffect, useRef, useMemo, useSyncExternalStore } from 'react';
import { prizePoolFor } from '@/lib/prizePool';
import { isLeagueGame } from '@/lib/tournamentMode';
import { recordingHold, recordedForGame, removalsDue, renamesDue, renameKey, recordsDue, recordedStatsForGame, statsOfPlayer, type RecordedStats, seasonForRecording, misfiledDue, pendingLeagueResults, samePerson, seasonSplitOfGame, resultsToMoveInto, unconfirmedClaims, nameKey, othersIn, moneyDue, playedAtFor, claimAfterFailure } from '@/lib/leagueRecorder';

/** How soon the league recorder looks again while something is unsettled. */
const LEAGUE_FOLLOW_UP_MS = 30_000;
import { withDeadline, isDeadlineExceeded } from '@/lib/deadline';
import { useAccountChangeIsALogout } from '@/hooks/useAccountChangeIsALogout';
import { playerIdsOf } from '@/lib/seatClaims';
import { gameIdOf, isOldGame } from '@/lib/localGameId';
import { useToast } from '@/hooks/use-toast';
import { useWakeLock } from '@/hooks/useWakeLock';
import { useTournament } from '@/hooks/useTournament';
import { useLeague } from '@/hooks/useLeague';
import { useSeasons } from '@/hooks/useSeasons';
import { useSeasonGone } from '@/hooks/useSeasonGone';
import { useCompletedTournaments } from '@/hooks/useCompletedTournaments';
import { gameNumberFor, gameSeasonFor, isRealSeasonId } from '@/lib/seasonProgress';
import { eventNameOf } from '@/lib/eventName';
import { useAuth } from '@/hooks/useAuth';
import { useLocation } from 'wouter';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { AuthModal } from '@/components/AuthModal';
import { User, Settings2, X, Users, LayoutGrid, Coins, Layers, ShieldAlert, History, MonitorSmartphone } from 'lucide-react';
import TimerCard from '@/components/TimerCard';
import TournamentInfoCard from '@/components/TournamentInfoCard';
import NextGameControl from '@/components/NextGameControl';
import TournamentTemplatesDialog from '@/components/TournamentTemplatesDialog';
import TournamentHistoryDialog from '@/components/TournamentHistoryDialog';
import NightSummaryDialog from '@/components/NightSummary';
import LeagueCheckDialog from '@/components/LeagueCheckDialog';
import SeasonGameBar from '@/components/SeasonGameBar';
import { barSeasonFor } from '@/lib/seasonGames';
import ResultsEditor from '@/components/ResultsEditor';
import { currencyOf } from '@/lib/currency';
import PlayerSection from '@/components/PlayerSection';
import TablesSection from '@/components/TablesSection';
import FinalTablePrompt from '@/components/FinalTablePrompt';
import TableBalancePrompt from '@/components/TableBalancePrompt';
import { createWriteGuard } from '@/lib/writeGuard';
import RebuyOffer from '@/components/RebuyOffer';
import { logFingerprint } from '@/lib/nightLog';
import { reportToOverlay } from '@/lib/debugOverlay';
import type { EditRow } from '@/lib/resultsEdit';
import DirectorOnly from '@/components/DirectorOnly';
import PlayerSectionReadOnly from '@/components/PlayerSectionReadOnly';
import { FinishedGameExports } from '@/components/ResultsExport';
import TablesSectionReadOnly from '@/components/TablesSectionReadOnly';
import { useRebuyOffer } from '@/hooks/useRebuyOffer';
import BlindLevelsSection from '@/components/BlindLevelsSection';
import BuyInSection from '@/components/BuyInSection';
import QRCodeSection from '@/components/QRCodeSection';
import { reportWriteFailure, reportWriteSuccess, subscribeSyncHealth, getSyncBlocked } from '@/lib/syncReporter';
import { judgePreflight } from '@/lib/syncHealth';
import { isStorageWritable, subscribeStorageHealth } from '@/lib/scopedStorage';
import { changesMissing, recoverableProgress } from '@/lib/localProgress';
import { lastSignedInUid } from '@/lib/scopedStorage';
import { useDirectorSetupSync } from '@/hooks/useDirectorSetupSync';
import { consoleTournamentId, pinIsDead } from '@/lib/liveTournament';
import ConsoleHeader from '@/components/ConsoleHeader';
import { useIsOffscreen } from '@/hooks/useIsOffscreen';
import { blindLevelNumber } from '@/lib/announcements';
import SettingsSection from '@/components/SettingsSection';
import LeagueSection from '@/components/LeagueSection';
import { LiveBanner } from '@/components/LiveBanner';
import OtherLiveGameBanner from '@/components/OtherLiveGameBanner';
import { useAccountLiveGame } from '@/hooks/useAccountLiveGame';
import { useOpenLiveGame } from '@/hooks/useOpenLiveGame';
import { gameIsOver, shouldReopen, winnerOf, shouldRecordCompletion, storedStatusOf, completionFields } from '@/lib/gameOver';
import { writeLiveGame, setLiveGameControl, claimLiveGameControl } from '@/lib/liveGameWrite';
import { useReleaseControlOnLeave } from '@/hooks/useReleaseControlOnLeave';
import { stableStringify, clockSyncKey } from '@/lib/stableJson';
import { markRosterWritten, markRosterIssued, markRosterSettled, rosterPayload, mayWriteRoster } from '@/lib/pendingRoster';
import { controlOf, mayDrive, shouldClaimNow, controlLockReason, type Control } from '@/lib/directorControl';
import { getConsoleId, subscribeConsoleId } from '@/lib/consoleId';
import { recordedStatsFor } from '@/lib/resultStats';

export default function PokerTimer({ params }: { params?: { tournamentId?: string } }) {
  const tournamentId = params?.tournamentId;
  const [, setLocation] = useLocation();
  const { user, isAnonymous, isLoading: authLoading } = useAuth();

  // An account change this tab did not make is a logout — see the hook. An
  // anonymous session counts as no account, so signing in from one keeps the
  // game built before it, as it always has.
  useAccountChangeIsALogout(isAnonymous ? null : user?.id, authLoading);

  // Did the user sign in during THIS page's lifetime?
  //
  // Distinct from "is signed in": arriving already-signed-in must not count, or
  // the ?home=1 escape would be ignored on every cold load and send the director
  // straight back into the game they were trying to leave. The first resolution
  // of auth records who is there and is deliberately not treated as a sign-in.
  const authSettledRef = useRef(false);
  const previousUserRef = useRef<string | null>(null);
  const justSignedInRef = useRef(false);

  useEffect(() => {
    if (authLoading) return;
    const current = (!user || isAnonymous) ? null : user.id;

    if (!authSettledRef.current) {
      authSettledRef.current = true;
      previousUserRef.current = current;
      return;
    }

    if (previousUserRef.current === null && current !== null) {
      justSignedInRef.current = true;
    }
    previousUserRef.current = current;
  }, [authLoading, user, isAnonymous]);

  // Resume the live game after signing in, on ANY device.
  //
  // This is what replaces transfer codes and the device lock: handing over means
  // logging out so the next director signs in with the same account, and their
  // device then finds the game by itself. Without this they would need the URL.
  //
  // Only fills the pin when it is empty, so it never overrides a game the
  // director is already looking at.
  useEffect(() => {
    if (tournamentId || authLoading) return;
    if (!user || isAnonymous) return;

    // ?home=1 means "do not auto-open a game on arrival" — that is how the home
    // control and New Tournament avoid reopening the one you just left. It must
    // NOT mean "never open again": logging out leaves the device sitting on
    // exactly that URL, so signing back in there would otherwise show a default
    // tournament and look like the live game had been lost.
    const justSignedIn = justSignedInRef.current;

    let cancelled = false;
    const restorePin = async () => {
      try {
        if (localStorage.getItem('activeDirectorTournamentId')) return;
        if (!justSignedIn && new URLSearchParams(window.location.search).has('home')) return;
        justSignedInRef.current = false;

        const { collection, query, where, getDocs } = await import('firebase/firestore');
        const { db } = await import('@/lib/firebase');
        const snap = await getDocs(
          query(collection(db, 'activeTournaments'), where('ownerId', '==', user.id)),
        );
        if (cancelled || snap.empty) return;

        // Only a game that is plausibly the one being run right now — the same
        // question the auto-save asks, answered by the same function so the two
        // cannot disagree about which game tonight's is.
        const { findCurrentLiveTournament } = await import('@/lib/liveTournament');
        const newest = findCurrentLiveTournament(
          snap.docs.map(d => ({ id: d.id, ...d.data() })),
        );
        if (newest) {
          localStorage.setItem('activeDirectorTournamentId', newest.id);
          setLocation(`/tournament/${newest.id}/director`);
        }
      } catch (err) {
        console.error('Could not restore the live tournament:', err);
      }
    };

    restorePin();
    return () => { cancelled = true; };
  }, [tournamentId, authLoading, user, isAnonymous, setLocation]);

  // Reopen the pinned live game when returning to the home page, so Firestore
  // state is restored rather than the app starting from a blank local one.
  // Only for a signed-in director: firing regardless pinned the app to a
  // tournament a signed-out user could not direct, and made the home screen —
  // the only place with a Sign In button — unreachable.
  useEffect(() => {
    if (tournamentId || authLoading) return;

    // ?home=1 is a deliberate "get me out". Every trap in this area has ended
    // with someone unable to reach the home screen, because a plain "/" is
    // redirected straight back to the pinned game. Clearing the pin makes the
    // escape permanent rather than lasting one page load.
    try {
      if (new URLSearchParams(window.location.search).has('home')) {
        localStorage.removeItem('activeDirectorTournamentId');
        return;
      }
    } catch {}

    if (!user || isAnonymous) return;
    try {
      const saved = localStorage.getItem('activeDirectorTournamentId');
      if (saved) setLocation(`/tournament/${saved}/director`);
    } catch {}
  }, [tournamentId, authLoading, user, isAnonymous, setLocation]);

  const tournament = useTournament(tournamentId);

  if (!tournament) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-gradient-to-br from-gray-900 via-gray-800 to-black">
        <div className="flex flex-col items-center space-y-4">
          <div className="text-gray-400">Loading tournament...</div>
        </div>
      </div>
    );
  }

  // A LIVE game needs a signed-in owner to be driven.
  //
  // Belt and braces for the paths a navigation cannot cover — a refresh while
  // signed out, or state restored from localStorage. Without it the console
  // keeps working after a logout: writes are already blocked, so the other
  // director's game is safe, but the local state drifts and would be pushed
  // over theirs on the next sign-in.
  //
  // Only for database tournaments. A standalone local game must stay usable
  // signed out — the timer being offline-first is deliberate.
  const isLiveGame = tournament.state.details?.type === 'database';
  if (!authLoading && isLiveGame && (!user || isAnonymous)) {
    return <SignInToContinue tournamentId={tournament.state.details?.id} />;
  }

  return <PokerTimerInner tournament={tournament} tournamentId={tournamentId} />;
}

/** Shown when a live tournament is loaded but nobody is signed in to run it. */
function SignInToContinue({ tournamentId }: { tournamentId?: string | number }) {
  const [, setLocation] = useLocation();
  const [showAuthModal, setShowAuthModal] = useState(false);

  return (
    <div className="min-h-screen bg-background text-foreground font-sans flex items-center justify-center px-6">
      <div className="text-center max-w-sm w-full">
        <div className="inline-block bg-gradient-to-r from-orange-500 to-orange-600 px-6 py-3 rounded-xl shadow-lg mb-6">
          <h1 className="text-3xl font-bold text-white tracking-tight">StackMate Go</h1>
        </div>
        <div className="space-y-5">
          <div className="space-y-2">
            <p className="text-lg font-medium">Sign in to run this game</p>
            <p className="text-sm text-muted-foreground">
              This tournament is live. Signing in brings it back exactly where it is now — nothing
              has been lost.
            </p>
          </div>
          <div className="flex flex-col gap-2">
            <Button className="gap-2" onClick={() => setShowAuthModal(true)}>
              <User className="h-4 w-4" />
              Sign in
            </Button>
            {tournamentId && (
              <Button variant="outline" onClick={() => setLocation(`/tournament/${tournamentId}`)}>
                View as player
              </Button>
            )}
          </div>
        </div>
        <AuthModal isOpen={showAuthModal} onClose={() => setShowAuthModal(false)} />
      </div>
    </div>
  );
}

function PokerTimerInner({
  tournament,
  tournamentId,
}: {
  tournament: NonNullable<ReturnType<typeof useTournament>>;
  tournamentId?: string;
}) {
  // Keep the screen on while the clock runs. A tournament timer that goes dark
  // ten minutes into a level is the one thing this app must not do.
  useWakeLock(tournament.state.isRunning);

  // ── WHICH DEVICE IS DRIVING ─────────────────────────────────────────────
  //
  // Declared here, above everything that consults it, because the completion
  // effect needs it too: a read-only console must not write this game into
  // history a second time.
  // The CONSOLE — device and tab — not the device: two tabs on one laptop
  // were both "mine" and both drove the game (October audit, Low). It can
  // change once, if this tab turns out to be a duplicate; see lib/consoleId.ts.
  const myDeviceId = useSyncExternalStore(subscribeConsoleId, getConsoleId, getConsoleId);
  const control = controlOf(tournament.controllingDeviceId, myDeviceId);
  const readOnlyConsole = !mayDrive(control);


  const { recordResultByName, removeTournamentResultForPlayer, refileResult, removeGameFromSeason, setResultMoney, leagueResults, leaguePlayerDocs, league, switchLeague, userLeagues, leaguePlayers, isLoading: leagueLoading, scoringReady } = useLeague();
  const { currentSeason, seasons, currentSeasonConfirmed, activeSeasonId, knownSeasonIds, isLoading: seasonsLoading } = useSeasons({ leagueId: league?.id });
  const currentSeasonRef = useRef(currentSeason);
  useEffect(() => { currentSeasonRef.current = currentSeason; }, [currentSeason]);
  // The season the UI displays — settings.seasonId when set, else currentSeason.
  // Held in a ref so the elimination effect reads it without re-subscribing.
  const displaySeasonRef = useRef<any>(null);
  const { user, isAnonymous, isLoading: authLoading } = useAuth();

  // Which account's local mirror this console may be offered — the same
  // resolution useTournament uses, for the same reason: `user` is null until
  // Firebase restores the session, so the last-known uid is the opening guess.
  const storageUid = isAnonymous ? null : (user?.id ?? lastSignedInUid());

  // The setup follows the ACCOUNT, so a director signing in on another device
  // finds their structure, buy-in and payouts already there — see
  // hooks/useDirectorSetupSync.ts. Pulls only onto an empty table; pushes
  // debounced and only after the account has been consulted.
  useDirectorSetupSync({
    settings: tournament.state.settings,
    levels: tournament.state.levels,
    prizeStructure: tournament.state.prizeStructure,
    playerCount: tournament.state.players.length,
    isDatabaseTournament: tournament.state.details?.type === 'database',
    applySettings: tournament.updateSettings,
    applyLevels: tournament.setBlindLevels,
    applyPrizeStructure: tournament.updatePrizeStructure,
  });

  // What an account buys you, said once where it will be read.
  //
  // Signed out, the console works fully and everything persists on this device —
  // so nothing on screen told a visitor whether the app was free, broken, or
  // about to lose their game.
  //
  // Dismissed for the session only, deliberately: it must not nag through
  // tonight's game, but persisting the dismissal would permanently hide the only
  // explanation there is.
  const [signedOutBarDismissed, setSignedOutBarDismissed] = useState(false);
  const [showSignInModal, setShowSignInModal] = useState(false);
  const showSignedOutBar = !authLoading && (!user || isAnonymous) && !signedOutBarDismissed;
  const { toast } = useToast();

  // The game number for the season block this page writes onto settings. The
  // info card derives its own through the same `gameNumberFor`; it was passed
  // this one as props and ignored them, so the props went (October audit).
  const _isLeagueMode = isLeagueGame(tournament.state);
  // A game still being PLAYED in a season that has been deleted takes the current
  // one instead, or it goes on recording into nothing (December audit, D6). Not a
  // finished one: its results went with the season, and must not reappear in another.
  const _seasonOfGame = tournament.state.settings?.seasonId;
  const _sameLeague = !tournament.state.settings?.leagueId || String(tournament.state.settings.leagueId) === String(league?.id);
  const _seasonGone = useSeasonGone(
    _isLeagueMode && _sameLeague && isRealSeasonId(_seasonOfGame) && !gameIsOver(tournament.state.players) ? String(_seasonOfGame) : null,
    knownSeasonIds,
  );
  const _gameIsOld = isOldGame(gameIdOf(tournament.state.details), tournament.state.details?.createdAt);
  const _storedSeasonId = _seasonGone ? undefined : _seasonOfGame;
  // The GAME's season, never a guess — lib/seasonProgress.ts, gameSeasonFor. It
  // fell back to currentSeason whenever the stored one was not in the loaded
  // list, and the season block below then wrote that guess over the game's real
  // season mid-night, splitting one game's results across two seasons.
  const _displaySeason: any = gameSeasonFor({
    storedSeasonId: _storedSeasonId,
    storedSeasonName: tournament.state.settings?.seasonName,
    storedNumberOfGames: tournament.state.settings?.numberOfGames,
    seasons: seasons as any[],
    currentSeason: currentSeason as any,
    currentSeasonConfirmed,
    gameIsOld: _gameIsOld,
  });
  // Why this game must stay out of the league, or null (lib/leagueRecorder.ts).
  const _recordingHold = recordingHold({
    gameId: gameIdOf(tournament.state.details),
    gameIsOld: _gameIsOld,
    gameSeasonId: _storedSeasonId,
    leagueIsGone: !leagueLoading && !!tournament.state.settings?.leagueId
      && !(userLeagues ?? []).some((l: any) => String(l.id) === String(tournament.state.settings.leagueId)),
    seasons: seasons as any[],
  });
  const gameNumber = useMemo(
    () => (_isLeagueMode && _displaySeason
      ? gameNumberFor(_displaySeason.id, leaguePlayers, gameIdOf(tournament.state.details) ?? undefined)
      : null),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [_isLeagueMode, _displaySeason?.id, leaguePlayers, tournament.state.details?.localGameId, tournament.state.details?.id]);
  useEffect(() => { displaySeasonRef.current = _displaySeason; }, [_displaySeason]);

  // The season the League panel's standings are showing: a past season picked in
  // its "Viewing" list, else the league's CURRENT season. The Players tab's game
  // bar follows this, not the open game's own season — reported: after making
  // another season current in Manage League, the table moved and the bar stayed
  // on the season tonight's game was played in, two games long.
  const [viewedSeasonId, setViewedSeasonId] = useState<string | null>(null);
  // A past game opened from the season bar takes the Players tab's place, so
  // one game's results are on screen at a time (reported: game 1 opened with
  // tonight's game 2 underneath read as two results).
  const [pastGameOpen, setPastGameOpen] = useState(false);
  const { season: barSeason, viewedPast: viewedPastSeason, currentGameId: barCurrentGameId } = barSeasonFor({
    viewedSeasonId,
    currentSeason,
    seasons: seasons as any[],
    gameSeasonId: _displaySeason?.id,
    gameId: gameIdOf(tournament.state.details) ?? null,
  });

  // The on-screen event name. Falls back to the league's own name in league mode
  // when no event name is set, so renaming the league is visible here — these
  // are two different fields and previously a rename changed nothing on screen.
  const displayEventName = eventNameOf(tournament.state.settings, league?.name);

  // Single writer for the season block in tournament settings, so the
  // participant (QR) view shows exactly what the director sees. Guarded against
  // redundant writes: _displaySeason is itself derived from settings.seasonId,
  // so writing unconditionally would broadcast on every render.
  useEffect(() => {
    if (!_isLeagueMode || !_displaySeason || gameNumber === null) return;
    const st = tournament.state.settings || ({} as any);
    const next = {
      seasonId: String(_displaySeason.id),
      seasonName: _displaySeason.name,
      numberOfGames: _displaySeason.numberOfGames,
      gameNumber,
    };
    const unchanged =
      st.seasonId === next.seasonId &&
      st.seasonName === next.seasonName &&
      st.numberOfGames === next.numberOfGames &&
      st.gameNumber === next.gameNumber;
    if (unchanged) return;
    tournament.updateSettings(next);
  // The name and the count are deps too: a season edited in Manage League
  // (renamed, or lengthened from 12 games to 13) must reach the game's copy,
  // which is what players' phones and the exported image read. Keyed on the
  // id alone, an edit never arrived (December 2026). The unchanged check above
  // keeps this to one write per real change.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [_isLeagueMode, _displaySeason?.id, _displaySeason?.name, _displaySeason?.numberOfGames, gameNumber]);

  // playerId -> the finishing position we recorded for them. A Map rather than
  // a Set because a re-entry renumbers the players who busted after the
  // returning player, so a result already written can become stale and must
  // be rewritten — see lib/eliminationOrder.ts.
  const processedEliminationsRef = useRef(new Map<string, number>());
  /** Result id -> the winnings this tab has already corrected it to. */
  const moneySentRef = useRef(new Map<string, number>());
  /** The night an old game was played, for results re-recorded into it. */
  const playedAtRef = useRef<{ gameId: string; at: number } | null>(null);
  // When each claim in it was made — a claim the league does not confirm in
  // time is dropped (lib/leagueRecorder.ts, unconfirmedClaims).
  const claimedAtRef = useRef(new Map<string, number>());
  // Why the league recorder last stopped, for the League check (read-only).
  const recorderStatusRef = useRef<string>('not run yet');
  const [leagueCheckOpen, setLeagueCheckOpen] = useState(false);
  // The counts this tab recorded beside each position, so an edited night is
  // corrected once and a lagging snapshot cannot trigger it again.
  const recordedStatsRef = useRef(new Map<string, RecordedStats>());
  // Renames this tab has already withdrawn (`playerId:formerName`) — the results
  // snapshot lags this tab's deletes, see lib/leagueRecorder.ts's renamesDue.
  const withdrawnRenamesRef = useRef(new Set<string>());

  // The league sync runs one at a time. It awaits Firestore writes, and the
  // effect re-fires on every players change, so overlapping runs could record a
  // player twice, or delete a result while that same result's write was still
  // in flight. A run that arrives while one is going waits and tries again.
  const syncRunningRef = useRef(false);
  const [activeTab, setActiveTab] = useState('players');
  /** Move Players, on the Seating tab. Here so the uneven-tables prompt can turn
   *  it on; off again on leaving the tab, or the prompt would stand down for good. */
  const [moveMode, setMoveMode] = useState(false);
  useEffect(() => { if (activeTab !== 'tables') setMoveMode(false); }, [activeTab]);
  /** Lifted only so the seating screen can hold its own prompts back. */
  const [finalTablePromptOpen, setFinalTablePromptOpen] = useState(false);
  /**
   * The rebuy offer outranks both other prompts, and the order is the point.
   *
   * It asks about the bust-out that JUST happened, while the final-table and
   * uneven-tables prompts ask about what that bust-out caused. Answer the first
   * question and the other two may not need asking at all: a rebuy puts the
   * player back, so the field is no longer down to one table, nor uneven.
   *
   * Derived HERE rather than reported up out of the dialog. Reporting it
   * through `onOpenChange` made "an offer is up" true only on the next render,
   * and the final-table prompt's effect ran inside that window and opened over
   * the top of it — two dialogs about one bust-out, which is precisely what the
   * stand-down exists to prevent. Found by driving a real bust-out.
   */
  const rebuyOffer = useRebuyOffer(tournament, readOnlyConsole);
  const rebuyOfferOpen = !!rebuyOffer.player;

  // Save finished tournaments to history. Standalone games are the point of
  // this: results are only written to tournamentResults for league games, so a
  // standalone tournament otherwise left no record once the next one started.
  // The record id is derived from localGameId, so a repeat save overwrites
  // rather than duplicating; the ref just avoids pointless writes.
  const { saveCompletedTournament, history: gameHistory } = useCompletedTournaments();
  const savedHistoryRef = useRef<string | null>(null);
  // This mount reopened a finished game (an undo of its ending), so its next
  // ending is a CORRECTION — History keeps the original date.
  const reopenedRef = useRef(false);
  // The results editor rewrote this game: its next "game over" is recorded
  // again as a correction, even though the document already says completed.
  const correctionRef = useRef(false);
  const applyResultsEdit = (rows: EditRow[]) => {
    correctionRef.current = true;
    tournament.applyResultsEdit(rows);
  };

  useEffect(() => {
    const players = tournament.state.players || [];
    // eliminatePlayer marks every player inactive on completion, including the
    // winner, who is the one given position 1 — lib/gameOver.ts holds that rule
    // for this effect and for the three screens that used to get it wrong.
    if (!gameIsOver(players)) return;

    // Dedupe key. Falls back to the shape of the finished game rather than an
    // empty string: a missing id used to collide with the previous missing id
    // and silently drop every game after the first. The fallback still differs
    // between games (different winner or player count) while staying stable
    // across re-renders of the same finished game, so it cannot cause repeat
    // writes either.
    const details = tournament.state.details;
    const winnerId = winnerOf(players)?.id ?? '';
    const gameKey = String(
      details?.localGameId ?? details?.id ?? `anon:${players.length}:${winnerId}`
    );
    // Merely OPENING a finished game must not record it again — see
    // shouldRecordCompletion. Only a game ending on this mount, or ending again
    // after it was reopened to correct it, is written.
    if (!shouldRecordCompletion(players, storedStatusOf(tournament.state), savedHistoryRef.current === gameKey, correctionRef.current)) return;

    // Signed-out directors have nowhere to save history to; saveCompletedTournament
    // returns null for that case just as it does for a real failure, so guard here
    // rather than reporting a failure that is really "not applicable".
    if (!user?.id) return;

    // Another device is driving this game, so it is that device's job to write
    // the history record. `completedTournaments` is a different collection from
    // the live game, so lib/liveGameWrite.ts's gate does not reach it — and two
    // consoles both finishing the same night would file it twice.
    if (readOnlyConsole) return;

    savedHistoryRef.current = gameKey;

    // Mark the live document finished so it stops being a resume candidate.
    // Recency is a heuristic; a finished flag is a fact. Best effort — history
    // is the thing that matters here, and the recency window covers the rest.
    if (details?.id) {
      (async () => {
        try {
          // Control is NOT released here any more — see completionFields.
          await writeLiveGame(String(details.id), completionFields());
        } catch (err) {
          console.error('Could not mark the tournament finished:', err);
        }
      })();
    }

    // Clear the dedupe key again if the save fails, so the next pass retries.
    // Setting it before the call and never unsetting it meant a failed save was
    // never retried — and the failure toast tells the director to go and check
    // Tournament History, which is exactly what would be missing.
    // A game ending again after it was reopened keeps its place in History —
    // its original end time — and says it was corrected.
    const corrected = reopenedRef.current || correctionRef.current;
    correctionRef.current = false;
    saveCompletedTournament(tournament.state, { corrected })
      .then(saved => {
        if (saved) return;
        savedHistoryRef.current = null;
        toast({
          title: 'Tournament history not saved',
          description: 'This game could not be added to your history. It will be retried.',
          variant: 'destructive',
        });
      })
      .catch(err => {
        console.error('Error saving completed tournament:', err);
        savedHistoryRef.current = null;
      });
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournament.state.players, saveCompletedTournament, user?.id, readOnlyConsole, storedStatusOf(tournament.state)]);

  // ...and the way back out of "finished" (October audit, M12). Undo bust-out is
  // the documented correction for a misrecorded final hand, but the game stayed
  // `completed` — resume and handover skipped it — and History kept the first
  // winner, because the dedupe key above never let the corrected ending be saved.
  // When a finished game is no longer over, clear the status through the door
  // and forget the key, so the next ending re-saves History over the same record.
  const reopeningRef = useRef(false);
  useEffect(() => {
    const players = tournament.state.players || [];
    if (gameIsOver(players)) { reopeningRef.current = false; return; }
    if (readOnlyConsole || !user?.id || reopeningRef.current) return;

    const details = tournament.state.details;
    const storedStatus = storedStatusOf(tournament.state);
    const gameKey = String(details?.localGameId ?? details?.id ?? '');
    const finishedHere = !!gameKey && savedHistoryRef.current === gameKey;
    if (!shouldReopen(players, storedStatus, finishedHere)) return;

    reopeningRef.current = true;
    reopenedRef.current = true;
    savedHistoryRef.current = null;
    if (details?.id) {
      writeLiveGame(String(details.id), { status: null, updatedAt: new Date().toISOString() })
        .catch(err => {
          reopeningRef.current = false;
          console.error('Could not reopen the tournament:', err);
        });
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournament.state.players, user?.id, readOnlyConsole, (tournament.state as any).status]);

  // Whether the league panel below the setup card is shown at all.
  // Reuses _isLeagueMode from above rather than recomputing the same expression.
  //
  // The league used to be a TAB in the setup row, which is the wrong category:
  // every other tab there sets up TONIGHT'S GAME, and that card is headed
  // "Tournament Setup". It also made the row change shape when the mode toggle
  // moved — on a phone TabsList is a four-column grid, so it was League that
  // pushed Settings and Share onto a second row.
  const isLeagueMode = _isLeagueMode;
  const [dbTournamentId, setDbTournamentId] = useState<string | null>(tournamentId || null);
  // What each sync last WROTE, so a re-run with an identical payload costs
  // nothing. Two of these effects used to write unconditionally, and every one
  // of them listed the `user` OBJECT — which useAuth rebuilt on every render, so
  // they re-ran every render, and this page re-renders every second because that
  // is how the clock advances. A live game was writing to Firestore twice a
  // second. The deps are ids now; these refs are the belt to that pair of braces.
  const playersGuard = useState(createWriteGuard)[0];
  const timerGuard = useState(createWriteGuard)[0];
  const settingsGuard = useState(createWriteGuard)[0];
  const answeredGuard = useState(createWriteGuard)[0];
  const nightLogGuard = useState(createWriteGuard)[0];

  // Save the game to the director's account as soon as there IS one.
  //
  // Creating the document used to happen only at "Go Live", which quietly made
  // publishing to players the thing that decided whether a game was saved at
  // all: a director who never showed a QR code had no cloud copy, could not
  // resume on another device, and lost the game on logging out. Saving and
  // publishing are separate concerns and are now separate actions.
  //
  // Guarded like the sync effects: signed in, has players, not already saved,
  // and once only — creatingRef stops a second attempt while the first is in
  // flight, which would otherwise write the document twice.
  const creatingRef = useRef(false);
  // The game on screen NOW, for a save that lands late. On a slow connection the
  // old game was still being saved when Next Game was pressed, and its document
  // was then attached to the new one: the old game came back (23 December).
  const gameOnScreenRef = useRef<string | null>(null);
  gameOnScreenRef.current = gameIdOf(tournament.state.details);
  const consoleGoneRef = useRef(false);
  useEffect(() => { consoleGoneRef.current = false; return () => { consoleGoneRef.current = true; }; }, []);
  const [saveAgain, setSaveAgain] = useState(0);
  useEffect(() => {
    if (authLoading || !user?.id || isAnonymous) return;
    if (dbTournamentId || creatingRef.current) return;
    if (tournament.state.details?.type === 'database') return;
    if ((tournament.state.players?.length ?? 0) === 0) return;

    creatingRef.current = true;
    const saving = gameIdOf(tournament.state.details);
    const movedOn = () => consoleGoneRef.current || gameOnScreenRef.current !== saving;
    (async () => {
      try {
        // Join this night's game rather than minting a rival copy of it.
        //
        // The document id is the localGameId, so a device whose local roster
        // survived a page load — logging out is a full page load — would create
        // a document that ALREADY EXISTS, under the same id, from the state it
        // held before it was ever saved. That overwrote a live game mid-night.
        //
        // Deliberately matched on the id: a live game with a DIFFERENT id is a
        // different game, and adopting it would hijack a director who has
        // genuinely started a second tournament in the same evening. Nothing
        // marks a game finished, so "the account has a live game" alone is not
        // enough to conclude it is this one.
        const localGameId = tournament.state.details?.localGameId;
        if (localGameId) {
          const { collection, query, where, getDocs } = await import('firebase/firestore');
          const { db } = await import('@/lib/firebase');
          const { findCurrentLiveTournament } = await import('@/lib/liveTournament');
          const snap = await getDocs(
            query(collection(db, 'activeTournaments'), where('ownerId', '==', user.id)),
          );
          const live = findCurrentLiveTournament(
            snap.docs.map(d => ({ id: d.id, ...d.data() })),
          );
          if (movedOn()) return;
          if (live && live.id === localGameId) {
            setDbTournamentId(live.id);
            // isPublished is left to the snapshot: this device does not know
            // whether the game it is joining was published, and guessing "yes"
            // would show a QR for a game participants are refused by.
            tournament.updateTournamentDetails({ id: live.id, type: 'database' });
            try { localStorage.setItem('activeDirectorTournamentId', live.id); } catch {}
            return;
          }
        }

        const { createTournamentDocument } = await import('@/lib/tournamentDocument');
        const docId = await createTournamentDocument(tournament.state, user.id, false);
        if (movedOn()) return;
        setDbTournamentId(docId);
        // Saved, not published: Go Live is what reveals the QR.
        tournament.updateTournamentDetails({ id: docId, type: 'database', isPublished: false });
        try { localStorage.setItem('activeDirectorTournamentId', docId); } catch {}
      } catch (err) {
        // Not fatal: the game keeps running locally and is persisted there. Let
        // it try again rather than latching the failure.
        console.error('Could not save the tournament to your account:', err);
      } finally {
        // "In flight", not "has ever created". Latching this on success made it
        // a second, invisible lock on top of dbTournamentId, and the next game
        // of the session could never be saved.
        creatingRef.current = false;
        // The game that replaced it was turned away while this was in flight.
        if (movedOn() && !consoleGoneRef.current) setSaveAgain(n => n + 1);
      }
    })();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [authLoading, user?.id, isAnonymous, dbTournamentId, tournament.state.players?.length, tournament.state.details?.type, league?.name, saveAgain]);

  // Tournament creation is explicit — "Go Live" in QRCodeSection.
  //
  // The sync effects below also wait for tournament.hasLoadedRemoteState. Being
  // guarded on dbTournamentId alone was enough only while the sole way to hold a
  // tournament id was to have gone live on this very device, so local state was
  // necessarily correct. Signing in now resumes a live game on ANY device, and a
  // device that has not read the tournament yet holds an EMPTY players array —
  // which these effects would happily write straight over the real game.
  // Do not remove the latch.

  // How the syncs are faring. `lib/syncHealth.ts` owns the judgement; this holds
  // the streak and does the talking.
  //
  // Both extremes were tried here. Reporting every failure re-fired three
  // identical destructive toasts on every retry. Suppressing `unavailable`
  // outright — an offline blip, self-healing — meant an ad blocker cancelling
  // every write to firestore.googleapis.com was reported nowhere at all, and a
  // whole tournament was never saved without a word on screen.
  // The streak itself lives in lib/syncReporter.ts, at module scope, because it
  // used to live HERE — in a closure — and so useSeasons, useLeagueSettings and
  // the Buy-in tab had no way to reach it and logged to a console nobody has
  // open on a tablet. One database means one streak: two reporters would each
  // raise their own toast for the same outage.
  const syncBlocked = useSyncExternalStore(subscribeSyncHealth, getSyncBlocked, getSyncBlocked);
  // The OTHER place a game can vanish. The preflight checks Firestore and never
  // checked this — see the note in lib/scopedStorage.ts.
  const storageWritable = useSyncExternalStore(subscribeStorageHealth, isStorageWritable, isStorageWritable);
  const [preflightFailed, setPreflightFailed] = useState(false);
  const [recoverable, setRecoverable] = useState<ReturnType<typeof recoverableProgress>>(null);
  const [recoveryDismissed, setRecoveryDismissed] = useState(false);

  const reportSyncFailure = reportWriteFailure;
  const reportSyncSuccess = reportWriteSuccess;

  // The document the syncs read and write. Derived, not held: the QR code used
  // to work this out separately from the sync effects and the two disagreed —
  // see lib/liveTournament.ts. One answer, so they cannot.
  const activeTournamentId = useMemo(
    () => consoleTournamentId({
      urlId: tournamentId,
      detailsType: tournament.state.details?.type,
      detailsId: tournament.state.details?.id,
      heldId: dbTournamentId,
    }),
    [tournamentId, tournament.state.details?.type, tournament.state.details?.id, dbTournamentId],
  );

  // ── WHICH DEVICE IS DRIVING ─────────────────────────────────────────────
  //
  // Two consoles under one login is a legitimate thing for a club to do — and
  // it is how a director once lost a night's rebuys, because both of them wrote
  // the roster and the one with the stale copy landed last. Firestore cannot
  // tell them apart (they authenticate identically), so the tournament records
  // which DEVICE is driving and lib/directorControl.ts reads the answer.
  // Hand the fact to the door, which is where every write is actually gated.
  // Module scope rather than a prop, for the reason syncReporter holds the sync
  // streak the same way: the writers that most need gating are effects and
  // callbacks with no route to a provider, and that is the shape the removed
  // lock failed on.
  useEffect(() => {
    if (!activeTournamentId) { setLiveGameControl(null); return; }
    setLiveGameControl({
      tournamentId: activeTournamentId,
      holder: tournament.controllingDeviceId,
      myDeviceId,
    });
  }, [activeTournamentId, tournament.controllingDeviceId, myDeviceId]);

  // Hand back the game this console has moved OFF, before claiming the next.
  //
  // The claim below plants this device as the holder of every game it opens, and
  // until now the only things that ever gave one back acted on a SINGLE game —
  // the one held at sign-out, and the one being finished. So opening game A and
  // then moving to game B left A held by this device for good, which is how a
  // night of testing left a pile of old games stuck behind a banner about a game
  // nobody was running. See the hook for the whole argument.
  useReleaseControlOnLeave(activeTournamentId, myDeviceId, !!user?.id && !isAnonymous);

  // Claim a game nobody holds, so an ordinary single-device night never meets
  // any of this. Never a takeover — that is the button below, pressed by the
  // person standing there.
  //
  // Waits on hasLoadedRemoteState, because claiming a game this device has not
  // read would be asserting control over something it knows nothing about.
  //
  // Claims on every TRANSITION into unclaimed (shouldClaimNow), not once per
  // game: it used to be once, so a console whose claim was later cleared sat on
  // an unclaimed game every device could drive — reported as no Take control
  // anywhere and both devices taking input. The ref remembers the last control
  // seen for THIS game, so an unchanged state never writes.
  const lastControlSeenRef = useRef<{ game: string; control: Control } | null>(null);
  useEffect(() => {
    if (!activeTournamentId || !tournament.hasLoadedRemoteState) return;
    const seen = lastControlSeenRef.current;
    const previous = seen && seen.game === activeTournamentId ? seen.control : null;
    lastControlSeenRef.current = { game: activeTournamentId, control };
    if (!shouldClaimNow(previous, control)) return;
    void claimLiveGameControl(activeTournamentId, myDeviceId).catch(err => {
      // Not fatal and not reported to the director: an unclaimed game is one
      // this device may already write to. Forget what was seen so the next
      // change of state tries again.
      lastControlSeenRef.current = null;
      console.error('Could not claim control of the game:', err);
    });
  }, [activeTournamentId, tournament.hasLoadedRemoteState, control, myDeviceId]);

  // `?debug=1` reports who holds the game whenever it changes, so a device
  // that is driving when it should not be can be read off the screen.
  useEffect(() => {
    if (!activeTournamentId) return;
    reportToOverlay(`control: ${control} · this console ${myDeviceId} · holder ${tournament.controllingDeviceId ?? 'none'} · game ${activeTournamentId}`);
  }, [control, myDeviceId, tournament.controllingDeviceId, activeTournamentId]);

  const [takingControl, setTakingControl] = useState(false);
  const takeControl = async () => {
    if (!activeTournamentId) return;
    setTakingControl(true);
    try {
      await claimLiveGameControl(activeTournamentId, myDeviceId, { force: true });
      // No local state to set: the snapshot brings the new holder back and the
      // banner goes on its own. One writer per fact, including this one.
      toast({
        title: 'You have control',
        description: 'This device is now driving the game. The other one has gone read-only.',
      });
    } catch (err) {
      toast({
        title: 'Could not take control',
        description: 'The game could not be reached. Check the connection and try again.',
        variant: 'destructive',
      });
      console.error('Taking control failed:', err);
    } finally {
      setTakingControl(false);
    }
  };

  // ── IS THE ACCOUNT RUNNING A GAME SOMEWHERE ELSE? ───────────────────────
  //
  // The other half of the control lock above. That one keeps two consoles off
  // ONE game; this catches the case it cannot — two devices minting two
  // localGameIds write two DOCUMENTS, and a lock on one says nothing about the
  // other.
  //
  // Asked here rather than in the resume effect because that effect is gated
  // twice and both gates are load-bearing: it returns early on a set pin (so a
  // pin naming last night's finished game stops the lookup), and `?home=1`
  // suppresses it (correctly — New Tournament depends on that). Neither may
  // change, and neither means "do not tell me about the other device".
  //
  // It offers and never jumps: the console stays where it is. Passing
  // `activeTournamentId` is what keeps this and the read-only banner mutually
  // exclusive — a console that IS on the game gets null back.
  const accountLiveGame = useAccountLiveGame(activeTournamentId);
  // One implementation of "open that game", shared with the Next Game guard —
  // two of them is how the QR code and the sync effects ended up with two
  // answers to which game the console was on.
  const openOtherGame = useOpenLiveGame();

  // A console that holds a tournament but has never READ it is not syncing —
  // and says nothing about it, because syncHealth only hears about writes that
  // were attempted and threw. These were blocked instead: the three sync effects
  // wait on hasLoadedRemoteState, so a listener that never attaches silences
  // them with no error anywhere. That is how a roster fighting its own snapshot
  // reached a director rather than a toast.
  //
  // Ten seconds is a slow connection's worth of grace; a real read lands in
  // well under one.
  const [unreadTournament, setUnreadTournament] = useState(false);
  useEffect(() => {
    if (!activeTournamentId || tournament.hasLoadedRemoteState) {
      setUnreadTournament(false);
      return;
    }
    const timer = setTimeout(() => setUnreadTournament(true), 10000);
    return () => clearTimeout(timer);
  }, [activeTournamentId, tournament.hasLoadedRemoteState]);

  // Read for, and proven absent. Separate from `unreadTournament`, which is a
  // TIMEOUT and therefore only ever a suspicion.
  const gameIsMissing = pinIsDead(tournament.remoteLoad, activeTournamentId);

  // What the app bar shows. All of it is derived from state that already
  // exists — the bar states facts, it does not own any.
  //
  // The clock is the hook's OWN formatTime, not a second derivation: a
  // tournament document carries the clock twice and only targetEndTime is
  // trustworthy, so a second reading of it is a second chance to get that
  // wrong. It renders only while the timer card is off screen, so the two are
  // never both visible and cannot be seen to disagree.
  const { ref: timerCardRef, offscreen: timerOffscreen } = useIsOffscreen<HTMLDivElement>();
  const levelLabel = tournament.state.levels?.[tournament.state.currentLevel]?.isBreak
    ? 'Break'
    : `Level ${blindLevelNumber(tournament.state.levels || [], tournament.state.currentLevel)}`;

  // Saved is not live. Auto-save gives every signed-in director's game a
  // document id, so the id alone would light a Broadcasting chip for a game
  // participants are refused by — isPublished is what that means.
  const isLive = !!activeTournamentId && tournament.state.details?.isPublished !== false;

  // LET GO of a document this game no longer belongs to.
  //
  // dbTournamentId is this component's own state, and New Tournament navigates
  // to /?home=1 — the route the console is ALREADY on — so the component is
  // never unmounted and the id survived the reset. From the second game of a
  // session on: the auto-save below returned early (it refuses when an id is
  // held), so the new game was never saved to the account at all; the sync
  // effects were blocked too, because a reset game is local again and they wait
  // on a Firestore read that never comes for a local game; and the QR fell back
  // to the PREVIOUS game's document, showing its stale roster and paused clock
  // under a green Broadcasting badge. Nothing failed, so nothing was reported.
  //
  // Keyed on the state rather than wired into the New Tournament button: holding
  // an id for a game that is not in the database is the inconsistency itself,
  // whatever produced it.
  useEffect(() => {
    if (tournamentId) return; // the director route names its own game
    if (tournament.state.details?.type === 'database') return;
    if (!dbTournamentId && !creatingRef.current) return;

    setDbTournamentId(null);
    creatingRef.current = false;
    // These hold the PREVIOUS game's payloads. Left alone, the new game's first
    // write could be skipped as "unchanged" if it happened to match.
    playersGuard.reset();
    timerGuard.reset();
    settingsGuard.reset();
    answeredGuard.reset();
    nightLogGuard.reset();
    // Null, not '': "nothing has been written for this game" is not the same as
    // "an empty roster was written", and only the first may let a snapshot seed.
    if (dbTournamentId) markRosterWritten(String(dbTournamentId), null);
    setRecoverable(null);
    setRecoveryDismissed(false);
  }, [tournamentId, tournament.state.details?.type, dbTournamentId]);

  // A PIN IS A GUESS UNTIL A READ CONFIRMS IT.
  //
  // `activeDirectorTournamentId` sends the console to /tournament/{id}/director
  // on every visit, and nothing ever checked the game was still there. A pin
  // outlives the game it names — a deleted test game, an account wipe on
  // another device, a document that was never created — and the console then
  // held an id it could never read. Everything downstream stood down without a
  // word: the listener keys on `details.id`, which the failed load never set,
  // so `hasLoadedRemoteState` never closed and the three sync effects never
  // wrote; and `dbTournamentId` is SEEDED from the URL, so the auto-save — the
  // one path that would have created a real document — returned early on the
  // strength of the very id that was broken.
  //
  // A director started a game, added two players, refreshed, and they were
  // gone. The only thing on screen blamed an ad blocker.
  //
  // `pinIsDead` takes only `missing`, never `error` — see lib/liveTournament.ts.
  // /?home=1 is the established "get me out": it clears the pin and suppresses
  // the redirect, so the console lands on a fresh local game that saves
  // normally.
  useEffect(() => {
    if (!pinIsDead(tournament.remoteLoad, activeTournamentId)) return;
    try { localStorage.removeItem('activeDirectorTournamentId'); } catch {}
    // The held id is worthless too, and leaving it would keep the auto-save
    // shut on the very next game.
    setDbTournamentId(null);
    creatingRef.current = false;
    if (tournamentId) window.location.href = '/?home=1';
  }, [tournament.remoteLoad, activeTournamentId, tournamentId]);

  // PREFLIGHT: is this browser able to write to Firestore at all?
  //
  // It has to be a WRITE. The failure this exists for had reads working
  // perfectly — uBlock cancelled `Write/channel` and left `Listen/channel`
  // alone — so the game loaded, looked healthy, and saved nothing all night. A
  // read-only check would have passed and said so.
  //
  // And it needs a timeout: a request cancelled by an extension does not
  // reject, the SDK simply keeps retrying, so the promise never settles. Never
  // settling IS the answer here.
  //
  // Once per mount, behind a ref. One write per session is the whole budget —
  // an effect in this file that ran on every render is what caused the last
  // round of trouble.
  const preflightRef = useRef(false);
  useEffect(() => {
    if (preflightRef.current) return;
    if (authLoading || !user?.id || isAnonymous) return;
    preflightRef.current = true;

    (async () => {
      try {
        const { doc, setDoc } = await import('firebase/firestore');
        const { db } = await import('@/lib/firebase');
        const probe = setDoc(
          doc(db, 'userSettings', user.id),
          { lastSeenAt: new Date().toISOString() },
          { merge: true },
        );
        // A write that lands after the deadline takes the verdict back — see
        // judgePreflight.
        judgePreflight(probe, 8000, ok => {
          if (!ok) console.error('Firestore preflight did not land within 8s');
          setPreflightFailed(!ok);
        });
      } catch (e) {
        console.error('Firestore preflight failed:', e);
        setPreflightFailed(true);
      }
    })();
  }, [authLoading, user?.id, isAnonymous]);

  // The mirrored roster this device holds, when the saved game has none or is
  // BEHIND it (a reload dropped changes that never reached the server) — see
  // recoverableProgress. Offered, never applied on its own.
  useEffect(() => {
    if (!activeTournamentId || !tournament.hasLoadedRemoteState) return;
    if (recoveryDismissed) return;
    setRecoverable(recoverableProgress(activeTournamentId, tournament.state.players.length, storageUid, tournament.state.nightLog));
  }, [activeTournamentId, tournament.hasLoadedRemoteState, tournament.state.players.length, tournament.state.nightLog, recoveryDismissed, storageUid]);

  // Directly sync players to Firestore whenever they change.
  // This is a reliable belt-and-suspenders sync that bypasses the broadcast chain.
  useEffect(() => {
    if (!activeTournamentId || !user || isAnonymous) return;
    if (!tournament.hasLoadedRemoteState) return;
    const sync = async () => {
      // Through rosterPayload, so the write guard and the echo guard in
      // lib/pendingRoster.ts serialise the identical thing. Serialising the
      // roster ALONE here would skip a write that only moved isFinalTable as
      // "unchanged" — and comparing a different shape in the two places would
      // leave the roster permanently pending, which is worse.
      const serialised = rosterPayload({
        players: tournament.state.players,
        isFinalTable: tournament.state.isFinalTable,
      });
      if (!playersGuard.shouldSend(serialised)) return;
      // Never an empty roster from a console that has not yet written a real
      // one for this game — that is "not read yet", and writing it emptied a
      // finished league night (lib/pendingRoster.ts's mayWriteRoster).
      if (!mayWriteRoster(tournament.state.players, playersGuard.written)) return;
      // In flight until it settles — a snapshot meanwhile must not apply an
      // older roster over this one (lib/pendingRoster.ts).
      const gameId = String(activeTournamentId);
      const generation = markRosterIssued(gameId);
      const ticket = playersGuard.begin(serialised);
      let landed = false;
      try {
        const result = await writeLiveGame(activeTournamentId, {
          players: tournament.state.players,
          // The seats a check-in may claim, derived from the roster in this one
          // write so the two can never disagree — see lib/seatClaims.ts.
          playerIds: playerIdsOf(tournament.state.players),
          // A FACT about the game, so it belongs in the record every device
          // reads — not just in the local state of whoever collapsed the table.
          // Without it a second device asks "Final table?" about a final table
          // that is already under way, because the only thing suppressing that
          // question is a flag it was never told about.
          //
          // It rides in THIS effect because goToFinalTable and the return paths
          // (consolidationAfterReturn) both rewrite the seats and the flag in one setState, so this is
          // already the write that carries the redraw. No new effect, no extra
          // traffic.
          isFinalTable: !!tournament.state.isFinalTable,
          // updatedAt makes "which game am I running?" answerable on another
          // device: resume picks the most recently ACTIVE tournament, not the
          // most recently created one.
          updatedAt: new Date().toISOString(),
        });
        // Marked as synced only once it is, and only when it was actually
        // WRITTEN. This used to be set before the await, so a failed write
        // left the roster looking saved and the next identical render skipped
        // the retry. A skipped write is the same hazard wearing a new hat.
        if (result === 'written') {
          ticket.landed();
          // The same fact, where the snapshot handler can reach it. It gates the
          // merge so an in-flight write's echo cannot revert the change that
          // produced it — see lib/pendingRoster.ts.
          markRosterWritten(gameId, serialised, generation);
          landed = true;
          reportSyncSuccess();
        }
      } catch (e) {
        reportSyncFailure('Players', e);
      } finally {
        if (!landed) { ticket.dropped(); markRosterSettled(gameId, generation); }
      }
    };
    sync();
  }, [tournament.state.players, tournament.state.isFinalTable, activeTournamentId, user?.id, isAnonymous, tournament.hasLoadedRemoteState]); // eslint-disable-line react-hooks/exhaustive-deps

  // Which bust-outs have been answered, so the OTHER device does not ask again.
  //
  // Its own effect rather than riding with the players, because DECLINING a rebuy
  // changes the answered set and changes nothing about the roster — folding it
  // into that payload would mean a "No" was never written.
  //
  // No echo guard, and that is a property of the data rather than an oversight:
  // the set only grows, so a stale snapshot can only be a subset and
  // `answeredKeys`' union heals it. Contrast `isFinalTable`, which can go back to
  // false and therefore needed lib/pendingRoster.ts.
  useEffect(() => {
    if (!activeTournamentId || !user || isAnonymous) return;
    if (!tournament.hasLoadedRemoteState) return;
    const sync = async () => {
      const serialised = stableStringify(rebuyOffer.answered);
      if (!answeredGuard.shouldSend(serialised)) return;
      // Nothing to say yet. Writing an empty array on every fresh game would be a
      // write per mount for no information.
      if (rebuyOffer.answered.length === 0) return;
      const ticket = answeredGuard.begin(serialised);
      try {
        const result = await writeLiveGame(activeTournamentId, { rebuysAnswered: rebuyOffer.answered });
        if (result === 'written') ticket.landed(); else ticket.dropped();
      } catch (e) {
        ticket.dropped();
        reportSyncFailure('Rebuy answers', e);
      }
    };
    sync();
  }, [rebuyOffer.answered, activeTournamentId, user?.id, isAnonymous, tournament.hasLoadedRemoteState]); // eslint-disable-line react-hooks/exhaustive-deps

  // The night's Summary (lib/nightLog.ts), shared so a reload, a takeover and
  // History all keep it. Same shape as the answered set above, for the same
  // reason: it only grows, so a stale snapshot is a subset and the snapshot
  // handler's `mergeLog` union heals it — no echo guard needed. Through the one
  // door, so a read-only console never writes it.
  useEffect(() => {
    if (!activeTournamentId || !user || isAnonymous) return;
    if (!tournament.hasLoadedRemoteState) return;
    const log = tournament.state.nightLog ?? [];
    if (log.length === 0) return;
    const fingerprint = logFingerprint(log);
    if (!nightLogGuard.shouldSend(fingerprint)) return;
    const sync = async () => {
      const ticket = nightLogGuard.begin(fingerprint);
      try {
        const result = await writeLiveGame(activeTournamentId, { nightLog: log });
        if (result === 'written') ticket.landed(); else ticket.dropped();
      } catch (e) {
        ticket.dropped();
        reportSyncFailure('Summary', e);
      }
    };
    sync();
  }, [tournament.state.nightLog, activeTournamentId, user?.id, isAnonymous, tournament.hasLoadedRemoteState]); // eslint-disable-line react-hooks/exhaustive-deps

  // The blind structure as a value, not a reference. Every snapshot hands state a
  // NEW levels array, and with `levels` itself in the deps below every snapshot
  // re-ran the clock sync — whose payload carries the ticking `secondsLeft`, so it
  // always differed and always wrote, and that write's own snapshot came back to
  // start it again. Once every write carried a server timestamp (writerStamp in
  // lib/liveGameWrite.ts), each write produced a second snapshot a moment later,
  // after the clock had ticked, and the loop never settled: a write a second, a
  // redraw a second on every device — reported live as lag, flashing, levels
  // jumping and number boxes that would not keep a value.
  const levelsKey = clockSyncKey(tournament.state.levels);

  // Directly sync timer state to Firestore whenever it changes.
  useEffect(() => {
    if (!activeTournamentId || !user || isAnonymous) return;
    if (!tournament.hasLoadedRemoteState) return;
    const payload = {
      currentLevel: tournament.state.currentLevel,
      secondsLeft: tournament.state.secondsLeft,
      isRunning: tournament.state.isRunning,
      targetEndTime: tournament.state.targetEndTime || null,
      smallBlind: tournament.state.levels[tournament.state.currentLevel]?.small || 0,
      bigBlind: tournament.state.levels[tournament.state.currentLevel]?.big || 0,
      ante: tournament.state.levels[tournament.state.currentLevel]?.ante || 0,
      blindLevels: tournament.state.levels,
      notes: tournament.state.notes || '',
    };
    const serialised = stableStringify(payload);
    if (!timerGuard.shouldSend(serialised)) return;

    const sync = async () => {
      const ticket = timerGuard.begin(serialised);
      try {
        const result = await writeLiveGame(activeTournamentId, payload);
        if (result === 'written') {
          ticket.landed();
          reportSyncSuccess();
        } else ticket.dropped();
      } catch (e) {
        ticket.dropped();
        reportSyncFailure('The clock', e);
      }
    };
    sync();
  }, [ // eslint-disable-line react-hooks/exhaustive-deps
    tournament.state.isRunning,       // start / pause
    tournament.state.currentLevel,    // level skip
    tournament.state.targetEndTime,   // set on start, cleared on pause
    levelsKey,                        // the structure's CONTENT — see levelsKey
    tournament.state.notes,
    activeTournamentId,
    user?.id,
    isAnonymous,
    tournament.hasLoadedRemoteState,
  ]);

  // Directly sync prizeStructure and settings to Firestore whenever they change.
  useEffect(() => {
    if (!activeTournamentId || !user || isAnonymous) return;
    if (!tournament.hasLoadedRemoteState) return;
    const payload = {
      prizeStructure: tournament.state.prizeStructure,
      settings: tournament.state.settings,
      // Keep top-level league fields in sync so handover always works
      leagueId: tournament.state.settings?.leagueId || null,
      seasonId: tournament.state.settings?.seasonId || null,
      // The console's own answer, not `settings.isSeasonTournament || false`: a
      // league game whose settings never carried the flag was written as false
      // here, and every player's phone then read it as standalone.
      isSeasonTournament: isLeagueGame(tournament.state),
    };
    const serialised = stableStringify(payload);
    if (!settingsGuard.shouldSend(serialised)) return;

    const sync = async () => {
      const ticket = settingsGuard.begin(serialised);
      try {
        const result = await writeLiveGame(activeTournamentId, payload);
        if (result === 'written') {
          ticket.landed();
          reportSyncSuccess();
        } else ticket.dropped();
      } catch (e) {
        ticket.dropped();
        reportSyncFailure('Settings', e);
      }
    };
    sync();
  }, [tournament.state.prizeStructure, tournament.state.settings, tournament.state.details?.type, activeTournamentId, user?.id, isAnonymous, tournament.hasLoadedRemoteState]); // eslint-disable-line react-hooks/exhaustive-deps

  // Setup Socket.IO connection for real-time updates removed

  // Auto-record eliminated players to league when season mode is enabled
  useEffect(() => {
    let cancelled = false;

    const syncLeagueResults = async () => {
      try {
        const isSeasonTournament = isLeagueGame(tournament?.state);

        if (!isSeasonTournament) {
          recorderStatusRef.current = 'not a league game';
          return;
        }

        // Another device is driving. `tournamentResults` is outside the door
        // too, and this is the single most expensive thing a second console can
        // get wrong: the recorder records EVERY eliminated player not already in
        // its own in-memory claim set, and that set is per tab — so a second
        // console shares none of it and would re-record the whole night into the
        // league. It is the transfer code's failure exactly ("their half of the
        // night was recorded into their own league, silently"), which is why the
        // gate is here and not only on the live document.
        if (readOnlyConsole) {
          recorderStatusRef.current = 'read-only console';
          return;
        }

        // What is already recorded is read from the league's results, so it
        // must not decide anything before they have arrived.
        if (leagueLoading) {
          recorderStatusRef.current = 'waiting for the league to load';
          return;
        }

        // Nor score before the league's own points system has been read: a result
        // keeps the points it is recorded with, and the defaults are not them.
        if (!scoringReady) {
          recorderStatusRef.current = 'waiting for the points system';
          return;
        }

        // Nor before the seasons say which games were removed from them.
        if (seasonsLoading) {
          recorderStatusRef.current = 'waiting for the seasons';
          return;
        }
        if (_recordingHold) {
          recorderStatusRef.current = _recordingHold;
          return;
        }

        // Only ever into the league this GAME belongs to (October audit, H5).
        // Switching the selected league mid-game used to send every later
        // bust-out into the other league. Manage League no longer offers the
        // switch while results are being recorded; this is the rule at the
        // recorder itself, so no other door can walk round it. Results wait,
        // and land once the two agree again.
        //
        // Only for a league the account still has: a game naming one that has
        // since been deleted must not stop recording for good, silently.
        const gameLeagueId = tournament?.state?.settings?.leagueId;
        const gameLeagueExists = !!gameLeagueId
          && (userLeagues ?? []).some((l: any) => String(l.id) === String(gameLeagueId));
        if (gameLeagueExists && league?.id && String(league.id) !== String(gameLeagueId)) {
          recorderStatusRef.current = `a different league is selected (${league.id}, game is in ${gameLeagueId})`;
          return;
        }

        const players = tournament?.state?.players || [];
        const activePlayers = players.filter(p => p.isActive !== false);
        const isFinished = activePlayers.length <= 1 && players.length > 1;
        const gameId = gameIdOf(tournament.state.details) ?? undefined;

        // What is ALREADY recorded for this game comes from the league's own
        // results, with this tab's memory first wherever it has an answer — see
        // lib/leagueRecorder.ts (October audit, H6). It used to be this tab's
        // memory alone, so after a reload or a takeover a re-entry never
        // cleared the old result and the duplicate check then blocked the
        // corrected one: a wrong place, for good.
        const memory = processedEliminationsRef.current;
        const others = othersIn(players);
        const cloud = recordedForGame(leaguePlayers, gameId, others);
        // When this night was played, read before anything below withdraws the
        // results that say so, and remembered for the passes after it has.
        const night = playedAtRef.current?.gameId === gameId ? playedAtRef.current?.at : null;
        const playedAt = playedAtFor({
          results: leagueResults as any[], gameId, nightLog: tournament.state.nightLog, remembered: night, now: Date.now(),
        });
        playedAtRef.current = playedAt && gameId ? { gameId, at: playedAt } : null;
        // A claim the league has not confirmed within the window is not a
        // record (lib/leagueRecorder.ts, unconfirmedClaims): drop it, so the
        // player is recorded again. Reported: the first player out on a patchy
        // hotspot never reached the standings, and nothing said so.
        const claimedAt = claimedAtRef.current;
        for (const id of unconfirmedClaims({ players, memory, claimedAt, cloud, now: Date.now() })) {
          memory.delete(id);
          claimedAt.delete(id);
        }
        // And what each recorded result says about the counts the results
        // editor can change without moving a place — KOs, rebuys, re-entries.
        const statsMemory = recordedStatsRef.current;
        const { back, moved, changed } = removalsDue(players, memory, cloud,
          { memory: statsMemory, cloud: recordedStatsForGame(leaguePlayers, gameId, others) });

        // 0. Renamed in the results editor: the night's result is still filed
        //    under the old name. Withdraw it and forget this tab's claim, so the
        //    player is recorded afresh under the name they have now (step 3).
        for (const { player, formerName } of renamesDue(players, cloud, withdrawnRenamesRef.current, (a, b) => samePerson(leaguePlayers, a, b))) {
          if (!gameId) break;
          try {
            await withDeadline(removeTournamentResultForPlayer(formerName, gameId, others), undefined, 'league removal');
            withdrawnRenamesRef.current.add(renameKey(player.id, formerName));
            memory.set(player.id, 0);
            statsMemory.delete(player.id);
          } catch (renameError) {
            reportWriteFailure(`${player.name}'s corrected name`, renameError);
          }
        }

        // 1. Back in the game (rebuy, re-entry, undo) but still recorded: drop
        //    it. They will be recorded again when they are out for good.
        //
        //    The claim is released only AFTER the removal lands — memory marks it
        //    0, "removed by this tab" — and removeTournamentResultForPlayer now
        //    THROWS on failure (October audit, M3). It used to swallow every
        //    error, so this catch was unreachable and a failed removal was never
        //    retried.
        for (const player of back) {
          if (!gameId) break;
          try {
            await withDeadline(removeTournamentResultForPlayer(player.name, gameId, others), undefined, 'league removal');
            memory.set(player.id, 0);
          } catch (rebuyError) {
            reportWriteFailure(`${player.name}'s rebuy`, rebuyError);
            if (isDeadlineExceeded(rebuyError)) continue;
            toast({
              title: 'League result not cleared',
              description: `${player.name} bought back in, but their old result could not be removed from the league. It will be retried automatically.`,
              variant: 'destructive',
            });
          }
        }

        // 2. Still out, but recorded at a place that has since changed — a
        //    re-entry shifts everyone who busted after the returning player. The
        //    stale result goes first, and only once it HAS gone is the player
        //    re-recorded: recording on top of a failed removal is how a player
        //    ended up with two results for one game, counting twice in points,
        //    games played and money (October audit, M3).
        //    And an edited night (lib/resultsEdit.ts): same place, different
        //    KOs or rebuys. Withdrawn and re-recorded the same way.
        for (const player of [...moved, ...changed]) {
          if (!gameId) break;
          try {
            await withDeadline(removeTournamentResultForPlayer(player.name, gameId, others), undefined, 'league removal');
            memory.set(player.id, 0);
            statsMemory.delete(player.id);
          } catch (shiftError) {
            reportWriteFailure(`${player.name}'s corrected place`, shiftError);
          }
        }

        // Which season tonight's results belong to — the GAME's own, else the
        // one on screen — and if neither is known yet, WAIT (lib/leagueRecorder.ts,
        // seasonForRecording). Game 5 of a league was played on a network where
        // the seasons and the league document had not loaded, and results were
        // written with no season: in the league, counted by no standings table.
        const gameSeasonId = tournament?.state?.settings?.seasonId;
        const recordingSeason = seasonForRecording(gameSeasonId, displaySeasonRef.current?.id);
        if (!recordingSeason) {
          recorderStatusRef.current = 'waiting for a season';
          return;
        }
        recorderStatusRef.current = `ran at ${new Date().toLocaleTimeString()}`;

        // 2b. A result for this game filed under NO season (written before the
        //     wait above existed) is moved into the game's season. Nothing else
        //     on it changes, so nothing is rescored.
        for (const r of misfiledDue(leagueResults, gameId, gameSeasonId)) {
          if (cancelled) return;
          try {
            await withDeadline(refileResult(String(r.id), String(gameSeasonId)), undefined, 'league re-file');
          } catch (refileError) {
            if (!isDeadlineExceeded(refileError)) reportWriteFailure('a league result\'s season', refileError);
          }
        }

        // 2c. The money moved after a result was recorded — a payout changed, or a
        //     missed rebuy added in the results editor. Corrected in place.
        for (const m of moneyDue({
          players, playerDocs: leaguePlayerDocs as any[], results: leagueResults as any[], gameId,
          skip: id => memory.get(id) === 0, sent: moneySentRef.current,
        })) {
          if (cancelled) return;
          moneySentRef.current.set(m.resultId, m.prizeMoney);
          try {
            await withDeadline(setResultMoney(m.resultId, m.prizeMoney), undefined, 'league money');
          } catch (moneyError) {
            if (isDeadlineExceeded(moneyError)) continue; // may still land; the snapshot decides
            moneySentRef.current.delete(m.resultId);
            reportWriteFailure(`${m.player.name}'s winnings`, moneyError);
          }
        }

        // 3. Record anyone finished who is not recorded at that place. When the
        //    tournament is over that includes the winner.
        const toRecord = recordsDue(players, memory, cloud, isFinished);

        for (const player of toRecord) {
          if (cancelled) return;
          if (!player.name || !player.position || !players.length) continue;

          // Attribute results to the season the UI is showing.
          //
          // This read currentSeasonRef (the hook's resolved season) while every
          // header labels the game from _displaySeason, which prefers the
          // tournament's stored settings.seasonId. Starting a game for Season 2
          // via the Next Game dialog therefore filed its results under Season 1
          // while the screen said Season 2.
          //
          // The game's own stored season now comes first, and a season that is
          // not real yet ('default-season', or nothing loaded) makes the whole
          // pass wait above rather than write a result no season counts.
          const seasonId = recordingSeason;

          // Claim the slot BEFORE awaiting. The effect re-runs on every players
          // change, so without a synchronous claim a second run could start
          // recording the same player while the first is still in flight.
          //
          // A tombstone (0) means this tab removed the old result itself, so the
          // results snapshot — which lags that deletion — must not be allowed to
          // veto the write as a duplicate.
          const previousClaim = memory.get(player.id);
          const replacing = previousClaim === 0;
          memory.set(player.id, player.position);
          claimedAt.set(player.id, Date.now());
          statsMemory.set(player.id, statsOfPlayer(player));

          try {
            // Awaited deliberately. This used to be fire-and-forget inside a
            // forEach, with the player marked processed regardless — so a
            // permission or network failure lost that result silently and it
            // was never retried. The claim above is released again on failure.
            // Bounded (lib/deadline.ts): on a blocked network the write never
            // settles, and this loop runs one pass at a time — so one stuck
            // write used to stop every later bust-out being recorded for the
            // rest of the session. It may still land; if it does, the snapshot
            // shows it and the next pass sees it recorded.
            const outcome = await withDeadline(recordResultByName(
              player.name,
              player.position,
              players.length,
              player.knockouts || 0,
              player.prizeMoney || 0,
              // `??`: a free game records 0, not 10 (October audit, M5).
              tournament.state.prizeStructure?.buyIn ?? 10,
              gameId,
              seasonId,
              // On the correction path the old result has just been deleted, and
              // recordResultByName's own duplicate check reads a snapshot that
              // lags that deletion — it would skip the write and leave the player
              // with no result at all.
              replacing,
              // What the player put in again, and what their bounties were
              // worth. These have always been on the player object right here
              // and were simply dropped, which is why the league table's
              // Rebuys, Re-entries, Add-ons and Bounty columns read 0 for every
              // player in every league.
              //
              // The Bounty column stayed at 0 after that fix, for a second
              // reason: `player.bountyWinnings` is only ever written in the
              // PROGRESSIVE branch, so an ordinary bounty game recorded nothing
              // while showing the money on the night. `recordedStatsFor` derives
              // it through the same `bountyTakeFor` the results table and both
              // Payouts panels read — and lives in lib/ because a call site
              // inside this effect has no test by construction.
              {
                ...recordedStatsFor(player, tournament.state.prizeStructure),
                // `z` in a points formula: the pool the screen shows, from the
                // same lib/prizePool.ts — the same figure resultRows scores with.
                prizePool: prizePoolFor(players, tournament.state.prizeStructure).net,
                others,
                playedAt,
              },
            ), undefined, 'league result');
            // Only a result this call WROTE keeps the claim. 'already' found a
            // copy — possibly one held locally and never saved — and wrote
            // nothing; keeping the claim then is how memory came to say
            // "recorded" all night for a result the league never got. Released,
            // the next pass decides from the league itself.
            if (outcome !== 'written') {
              if (previousClaim === undefined) memory.delete(player.id);
              else memory.set(player.id, previousClaim);
              claimedAt.delete(player.id);
            }
          } catch (playerError) {
            console.error('Error recording individual player to league:', player.name, playerError);
            // Released, so the next pass retries it — see claimAfterFailure for
            // why "to what it was" is wrong for a write that is merely late.
            const claim = claimAfterFailure(previousClaim, isDeadlineExceeded(playerError));
            if (claim === undefined) memory.delete(player.id);
            else memory.set(player.id, claim);
            claimedAt.delete(player.id);
            // Not landed yet is not failed: the waiting line on the League
            // panel says so, rather than a red toast every eight seconds.
            if (isDeadlineExceeded(playerError)) continue;
            toast({
              title: 'League result not saved',
              description: `${player.name}'s result could not be saved to the league. It will be retried automatically.`,
              variant: 'destructive',
            });
            // Claim released, so the next pass retries it.
          }
        }

        // Look again later without waiting for the roster to change — a
        // finished game has nothing left to change it. Only while something is
        // still unsettled: a claim the league has not confirmed yet, or a
        // finished player not recorded.
        const settledCloud = recordedForGame(leaguePlayers, gameId, others);
        const unsettled = recordsDue(players, memory, settledCloud, isFinished).length > 0
          || players.some(p => (memory.get(p.id) ?? 0) > 0 && !settledCloud.has(nameKey(p.name)));
        if (unsettled && !cancelled) {
          if (followUpTimer) clearTimeout(followUpTimer);
          followUpTimer = setTimeout(() => { void runExclusively(); }, LEAGUE_FOLLOW_UP_MS);
        }
      } catch (effectError) {
        console.error('Critical error in league recording effect:', effectError);
        toast({ title: 'League recording error', description: 'Some results may not have been saved to the league. Please check Tournament History.', variant: 'destructive' });
      }
    };

    // Retry from THIS closure rather than chaining a re-run off the finishing
    // one: the finishing run belongs to an older effect whose `cancelled` is
    // already set, so its re-run would be dropped on the floor.
    let retryTimer: ReturnType<typeof setTimeout> | undefined;
    let followUpTimer: ReturnType<typeof setTimeout> | undefined;

    const runExclusively = async () => {
      if (cancelled) return;
      if (syncRunningRef.current) {
        retryTimer = setTimeout(() => { void runExclusively(); }, 250);
        return;
      }
      syncRunningRef.current = true;
      try {
        await syncLeagueResults();
      } finally {
        syncRunningRef.current = false;
      }
    };

    void runExclusively();
    return () => {
      cancelled = true;
      if (retryTimer) clearTimeout(retryTimer);
      if (followUpTimer) clearTimeout(followUpTimer);
    };
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tournament?.state?.players, tournament?.state?.details?.type, tournament?.state?.details?.id, tournament?.state?.prizeStructure?.buyIn, recordResultByName, removeTournamentResultForPlayer, readOnlyConsole, leaguePlayers, leagueLoading, league?.id, tournament?.state?.settings?.leagueId, userLeagues, tournament?.state?.settings?.seasonId, leagueResults, refileResult, setResultMoney, scoringReady, seasonsLoading, _recordingHold]);

  // How many of tonight's results the league does not hold yet (see the line
  // above the League panel). Worked out in render — this page renders every
  // second, which is often enough to notice a write that has not landed.
  const leagueResultsWaiting = (() => {
    if (readOnlyConsole || _recordingHold || !isLeagueGame(tournament.state)) return 0;
    const players = tournament.state.players || [];
    const gameId = gameIdOf(tournament.state.details) ?? null;
    const cloud = recordedForGame(leaguePlayers, gameId, othersIn(players));
    // The same rule the recorder acts on: a claim the league has not confirmed
    // in time does not count as recorded, so the line shows instead of staying
    // silent over a result the league never got.
    const memory = new Map(processedEliminationsRef.current);
    for (const id of unconfirmedClaims({ players, memory, claimedAt: claimedAtRef.current, cloud, now: Date.now() })) memory.delete(id);
    return pendingLeagueResults({
      players,
      memory,
      cloud,
      gameIsFinished: players.filter(p => p.isActive !== false).length <= 1 && players.length > 1,
      results: leagueResults,
      gameId,
    });
  })();

  // This game's league results filed under more than one season — the night
  // the game's season was overwritten mid-game (lib/seasonProgress.ts,
  // gameSeasonFor). Which season is right cannot be told from the data, so
  // the director picks; see the line above the League panel.
  const gameSeasonSplit = (readOnlyConsole || _recordingHold || !isLeagueGame(tournament.state))
    ? { seasons: [], isSplit: false }
    : seasonSplitOfGame(leagueResults, gameIdOf(tournament.state.details) ?? null, tournament.state.settings?.seasonId);
  const [movingSeason, setMovingSeason] = useState(false);
  const seasonNameOf = (id: string) => (seasons as any[]).find((x: any) => String(x.id) === String(id))?.name ?? 'another season';
  const moveGameToSeason = async (seasonId: string) => {
    const gameId = gameIdOf(tournament.state.details) ?? null;
    setMovingSeason(true);
    try {
      for (const r of resultsToMoveInto(leagueResults, gameId, seasonId)) {
        await withDeadline(refileResult(String(r.id), seasonId), undefined, 'league re-file');
      }
      if (String(tournament.state.settings?.seasonId) !== String(seasonId)) {
        const target = (seasons as any[]).find((x: any) => String(x.id) === String(seasonId));
        tournament.updateSettings({
          seasonId: String(seasonId),
          ...(target ? { seasonName: target.name, numberOfGames: target.numberOfGames } : {}),
        });
      }
      toast({ title: 'League results moved', description: `This game now counts in ${seasonNameOf(seasonId)}.` });
    } catch (moveError) {
      reportWriteFailure('moving this game\'s league results', moveError);
      toast({ title: 'Could not move the results', description: 'Check the connection and try again.', variant: 'destructive' });
    } finally {
      setMovingSeason(false);
    }
  };

  // Reset processed eliminations only when it's a genuine tournament reset (all active, no positions).
  // Guarding on positions prevents mid-game Firestore snapshots during handover from wiping the set.
  useEffect(() => {
    const players = tournament?.state?.players || [];
    const allActive = players.length > 0 && players.every(p => p.isActive !== false);
    const noPositions = !players.some(p => (p.position || 0) > 0);
    if (allActive && noPositions) {
      processedEliminationsRef.current = new Map();
      claimedAtRef.current = new Map();
      recordedStatsRef.current = new Map();
      withdrawnRenamesRef.current = new Set();
    }
  }, [tournament?.state?.players]);

  // Restore league context when a tournament is loaded via director handover.
  // The leagueId is stored in tournament settings and synced to Firestore, so the
  // receiving director's device always gets the right league regardless of localStorage.
  useEffect(() => {
    const leagueId = tournament.state.settings?.leagueId;
    if (leagueId && tournament.state.details?.type === 'database') {
      switchLeague(String(leagueId));
    }
  // And again when the leagues themselves arrive or change, which on a bad
  // connection is after the game: whatever was selected meanwhile was a guess.
  }, [tournament.state.settings?.leagueId, tournament.state.details?.type, switchLeague, (userLeagues ?? []).map((l: any) => l.id).join()]); // eslint-disable-line react-hooks/exhaustive-deps

  // Clear any old test data flag
  useEffect(() => {
    localStorage.removeItem('leagueTestDataAdded');
  }, []);
  const [recentLevelChange, setRecentLevelChange] = useState(false);

  // Track level changes to trigger the flash animation
  useEffect(() => {
    if (tournament.state.isRunning) {
      setRecentLevelChange(true);
      const timeout = setTimeout(() => {
        setRecentLevelChange(false);
      }, 1000);

      return () => clearTimeout(timeout);
    }
  }, [tournament.state.currentLevel]);

  return (
    <div className="min-h-screen bg-background text-foreground font-sans">
      {/* The app bar. It was a wordmark, a tagline and an outline Account
          button, with the VENUE's logo and event name centred underneath in
          smaller type — two brands competing and the wrong one winning.
          See components/ConsoleHeader.tsx.

          The centred branding block went with it rather than being kept
          alongside: the event name at two sizes on one screen is exactly the
          fault the season line had, where the info card's header printed the
          identical sentence the toggle row already said. One place. */}
      <ConsoleHeader
        eventName={displayEventName}
        venueLogoUrl={tournament.state.settings.branding?.isVisible
          ? tournament.state.settings.branding?.logoUrl
          : undefined}
        brandingVisible={tournament.state.settings.branding?.isVisible}
        syncBlocked={syncBlocked || preflightFailed || unreadTournament || gameIsMissing}
        isLive={isLive}
        readOnly={readOnlyConsole}
        clock={timerOffscreen ? tournament.formatTime() : null}
        levelLabel={timerOffscreen ? levelLabel : null}
      />
      <main className="container mx-auto px-4 py-3 sm:py-6 max-w-4xl">
        {/* Header — row 1: logo + user menu | row 2: mode toggle */}
        {showSignedOutBar && (
          <div className="mb-3 rounded-xl border border-blue-500/30 bg-blue-500/10 px-4 py-3 flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <p className="text-sm font-medium text-blue-200">Running on this device only</p>
              <p className="text-xs text-blue-200/70">
                Sign in to share a QR code with players, track a league, and pick this game up on
                another device.
              </p>
            </div>
            <div className="flex items-center gap-1 flex-shrink-0">
              <Button
                size="sm"
                onClick={() => setShowSignInModal(true)}
              >
                Sign in
              </Button>
              <button
                onClick={() => setSignedOutBarDismissed(true)}
                aria-label="Dismiss"
                className="p-2 text-blue-200/60 hover:text-blue-100 transition-colors"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
          </div>
        )}
        <AuthModal isOpen={showSignInModal} onClose={() => setShowSignInModal(false)} />

        {/* Asked from wherever the director is standing.
            This lived inside TablesSection — the Seating tab — and inactive
            tabs are unmounted, so the effect that opens it could only run
            while that one tab was on screen. A director busting players out
            from the Players tab, which is where the roster is, was never asked
            about the final table at all. It renders nothing until the question
            is due.

            NOT MOUNTED ON A READ-ONLY CONSOLE, and that is the sharpest half of
            this. Both open off a predicate over `state.players`, which on a
            device that is not driving arrives BY SNAPSHOT from the one that is —
            so a second console did not merely accept presses, it interrupted
            whoever was holding it with a dialog asking them to decide something
            about a bust-out that happened on somebody else's screen. The
            uneven-tables prompt went the same way for free: it lives inside
            TablesSection, which a read-only console no longer renders. */}
        {!readOnlyConsole && <RebuyOffer tournament={tournament} offer={rebuyOffer} />}
        {/* MOUNTED even while read-only, unlike the rebuy dialog, and that is the
            fix rather than an inconsistency. It renders nothing until the question
            is due, so it is not a control — and it needs to WATCH, because a
            component that starts blind on takeover opens on a condition it has
            never had the chance to answer. While read-only it latches the
            dismissal to what is already true, so taking control is silent and the
            next bust-out asks normally. */}
        <FinalTablePrompt
          tournament={tournament}
          onOpenChange={setFinalTablePromptOpen}
          standDown={rebuyOfferOpen}
          readOnly={readOnlyConsole}
        />
        <TableBalancePrompt
          tournament={tournament}
          standDown={rebuyOfferOpen || finalTablePromptOpen}
          readOnly={readOnlyConsole}
          moveMode={moveMode}
          onManual={() => { setActiveTab('tables'); setMoveMode(true); }}
        />



        {/* Main Timer Card - Always Visible.
            The ref is what tells the app bar when to take the clock over — an
            IntersectionObserver, so the two are never both on screen. */}
        <div className="mb-6" ref={timerCardRef}>
          <TimerCard
            tournament={tournament}
            recentLevelChange={recentLevelChange}
            readOnly={readOnlyConsole}
          />
        </div>

        {/* Tournament Info Card - Always Visible */}
        <div className="mb-6">
          <TournamentInfoCard readOnly={readOnlyConsole} tournament={tournament} league={league} leaguePlayers={leaguePlayers} currentSeason={currentSeason} seasons={seasons} otherLiveGame={accountLiveGame} />
        </div>

        {/* Directly beneath the card that holds the mode slider, so flipping it
            changes something you can see. LeagueSection is a self-contained card
            with its own header, Manage League button and collapse — it was never
            a tab, which is why it rendered as a card inside a card in one.

            Its OWN wrapper, like every other card on this page. Nested inside the
            info card's wrapper it had no gap above it and a doubled one below. */}
        {isLeagueMode && (
          <div className="mb-6">
            {/* Results the league does not hold yet — finished players the
                recorder has not written, or writes the server has not
                acknowledged. Silent before: on game 5 of a league, played on a
                network that blocked the league's reads, the standings simply
                did not move and nothing said why. Amber, not red: the game is
                open and the recorder retries, so nothing is lost yet. */}
            {gameSeasonSplit.isSplit && (
              <div className="mb-2 text-label text-amber-400 space-y-1.5" data-testid="league-season-split">
                <p>
                  This game's league results are filed under more than one season
                  {' '}({gameSeasonSplit.seasons.map(x => `${seasonNameOf(x.seasonId)}: ${x.count}`).join(' · ')}),
                  so some players are missing it from the table. Which season was it played in?
                </p>
                <div className="flex flex-wrap gap-2">
                  {gameSeasonSplit.seasons.map(x => (
                    <Button key={x.seasonId} size="sm" variant="outline" disabled={movingSeason}
                      onClick={() => { void moveGameToSeason(x.seasonId); }}>
                      Move all to {seasonNameOf(x.seasonId)}
                    </Button>
                  ))}
                </div>
              </div>
            )}
            {leagueResultsWaiting > 0 && (
              <p className="mb-2 text-label text-amber-400" data-testid="league-results-waiting">
                League results waiting to save — {leagueResultsWaiting} {leagueResultsWaiting === 1 ? 'player' : 'players'}.
                {' '}They will save once this device can reach the league. Keep this game open.
              </p>
            )}
            {/* Next Game rides in the panel's header. In league mode it is the
                league's business and it is not rendered in the setup card
                below, so it still exists exactly once. */}
            <LeagueSection
              readOnly={readOnlyConsole}
              tournament={tournament}
              viewedSeasonId={viewedPastSeason ? String(viewedPastSeason.id) : null}
              onViewSeason={setViewedSeasonId}
              nextGame={<NextGameControl tournament={tournament} league={league} userLeagues={userLeagues} switchLeague={switchLeague} leaguePlayers={leaguePlayers} currentSeason={currentSeason} seasons={seasons} otherLiveGame={accountLiveGame} />}
            />
            {/* Read-only: what the league holds for this game (LeagueCheckDialog). */}
            {!readOnlyConsole && (
              <div className="mt-1 text-right">
                <button type="button" className="text-caption text-muted-foreground underline underline-offset-2 hover:text-foreground"
                  onClick={() => setLeagueCheckOpen(true)}>
                  Check league results
                </button>
              </div>
            )}
            {leagueCheckOpen && (
              <LeagueCheckDialog
                open
                onClose={() => setLeagueCheckOpen(false)}
                players={tournament.state.players || []}
                playerDocs={leaguePlayerDocs || []}
                results={leagueResults || []}
                gameId={gameIdOf(tournament.state.details) ?? null}
                seasonName={(id) => id ? `${seasonNameOf(id)} (${id})` : 'no season'}
                facts={[
                  { label: 'Build', value: String(__BUILD_ID__) },
                  { label: 'Game', value: (() => {
                    const id = String(gameIdOf(tournament.state.details) ?? '—');
                    const c: any = (tournament.state.details as any)?.createdAt;
                    const ms = typeof c === 'string' || typeof c === 'number' ? new Date(c).getTime() : c?.toMillis?.() ?? (c?.seconds ? c.seconds * 1000 : NaN);
                    const stamp = /^game_(\d{12,})/.exec(id)?.[1];
                    const when = Number.isFinite(ms) ? ms : stamp ? Number(stamp) : NaN;
                    return Number.isFinite(when) ? `${id} — started ${new Date(when).toLocaleString()}` : id;
                  })() },
                  { label: "Game's season", value: String(tournament.state.settings?.seasonId ?? '—') },
                  { label: "League's current season", value: `${activeSeasonId ?? '—'}${currentSeasonConfirmed ? ' (confirmed)' : ' (not confirmed)'}` },
                  { label: 'Season shown', value: String(currentSeason?.id ?? '—') },
                  { label: 'League selected / game', value: `${league?.id ?? '—'} / ${tournament.state.settings?.leagueId ?? '—'}` },
                  { label: 'Recorder', value: recorderStatusRef.current },
                ]}
              />
            )}
          </div>
        )}

        {/* A browser that cannot write to Firestore.
            A CONDITION, not an event, so it sits on the screen rather than
            passing as a toast: the director has to change a setting in another
            program before anything will save. Named plainly, because "the sync
            failed" sends nobody anywhere useful. */}
        {(preflightFailed || syncBlocked || unreadTournament || gameIsMissing) && (
          <div className="mb-6 rounded-xl border border-red-400/30 bg-red-400/[0.08] p-4 flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
            <div className="text-body text-foreground/90">
              {/* A blocker is only ONE of the reasons, and it used to be the
                  only one named. A console pinned to a game that had been
                  deleted showed this same paragraph and told the director to
                  check uBlock — advice that cannot work, for a document that is
                  not there. Each state says what is actually true, and the two
                  that a reload cannot fix carry a way out. */}
              {gameIsMissing && !preflightFailed && !syncBlocked ? (
                <>
                  <div className="font-semibold text-red-400 mb-1">This game no longer exists</div>
                  The saved game this device was opening has been deleted, or was never saved.
                  Nothing here is being stored. Start a new game and it will save normally.
                </>
              ) : unreadTournament && !preflightFailed && !syncBlocked ? (
                <>
                  <div className="font-semibold text-red-400 mb-1">This game is not being saved</div>
                  This device still has not been able to read the saved game, so nothing it does is
                  being stored — and players you remove may come back. Reload the page; if that does
                  not help, check for an ad or tracker blocker.
                </>
              ) : (
                <>
                  <div className="font-semibold text-red-400 mb-1">This game is not being saved</div>
                  An ad or tracker blocker in this browser is stopping StackMate reaching its
                  database. Allow this site in it (in uBlock Origin: click its icon, then the large
                  power button) and reload. The game keeps running on this device meanwhile, but
                  nothing is being stored and it will not survive a refresh.
                </>
              )}
              {(gameIsMissing || unreadTournament) && !preflightFailed && !syncBlocked && (
                <div className="mt-3">
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() => { window.location.href = '/?home=1'; }}
                  >
                    {gameIsMissing ? 'Start a new game' : 'Go home'}
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* The account is running a game, and it is not this one.
            Never both with the banner below: otherLiveGame returns null for the
            console that IS on the game, so the two cannot disagree. */}
        <OtherLiveGameBanner
          game={accountLiveGame}
          leagueName={league?.name}
          onOpen={openOtherGame}
        />

        {/* Another device is driving this game.
            An amber CONDITION rather than a red fault, because nothing is
            broken and no data is at risk — the game is being run properly,
            just not here. It says "nothing you do here is being saved" in as
            many words, which is the load-bearing half: the removed device lock
            went read-only silently, and a console that merely looks normal is
            exactly how it cost a director their rebuys.

            Take control always works. A director whose other device has a flat
            battery, or is at home on the kitchen table, must not be locked out
            of their own tournament — that would be worse than the problem this
            solves. There is no timeout and no automatic steal; one press, by
            the person standing there. */}
        {readOnlyConsole && (
          <div className="mb-6 rounded-xl border border-amber-400/30 bg-amber-400/[0.08] p-4 flex items-start gap-3">
            <MonitorSmartphone className="h-5 w-5 text-amber-400 flex-shrink-0 mt-0.5" />
            <div className="flex-1 text-body text-foreground/90">
              <div className="font-semibold text-amber-400 mb-1">Another device has control</div>
              {controlLockReason(control, tournament.controlClaimedAt)}
              <div className="mt-1 text-muted-foreground">
                Whoever is running it sees everything you do not. Take control here and that device
                becomes read-only instead.
              </div>
              <div className="mt-3">
                <Button size="sm" variant="outline" onClick={takeControl} disabled={takingControl}>
                  {takingControl ? 'Taking control…' : 'Take control'}
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Who holds the game, said on the device that holds it too. There was
            no sign of it at all, so when two devices could both drive one game
            nothing on either screen said so (reported). Quiet: nothing is wrong. */}
        {activeTournamentId && tournament.hasLoadedRemoteState && control === 'mine' && (
          <p className="mb-4 flex items-center gap-1.5 text-caption text-muted-foreground" data-testid="control-holder">
            <MonitorSmartphone className="h-3.5 w-3.5" />
            This device has control. Any other device on this game is read-only.
          </p>
        )}

        {/* This device cannot save either.
            The local mirror is what saved a tournament when an ad blocker
            cancelled every Firestore write — so it failing is not a lesser
            problem than the banner above, it is the other half of the only
            pair that loses a game outright. Said separately because the fix is
            different: the one above is about a blocker, this one is about the
            browser's own storage. */}
        {!storageWritable && (
          <div className="mb-6 rounded-xl border border-red-400/30 bg-red-400/[0.08] p-4 flex items-start gap-3">
            <ShieldAlert className="h-5 w-5 text-red-400 flex-shrink-0 mt-0.5" />
            <div className="text-body text-foreground/90">
              <div className="font-semibold text-red-400 mb-1">
                {syncBlocked
                  ? 'This game exists only in this tab'
                  : 'This device cannot keep a backup'}
              </div>
              {syncBlocked
                ? 'Neither the database nor this browser\u2019s storage can be written to, so nothing about this game is saved anywhere. Do not refresh or close this tab. Write the chip counts down, then sort the blocker out.'
                : 'This browser is refusing to store anything \u2014 private browsing, a full disk, or storage turned off in its settings. The game is still being saved to your account, but this device has no backup if the connection drops.'}
            </div>
          </div>
        )}

        {/* The mirrored roster, offered back.
            Never applied on its own: an automatic restore from localStorage is
            how a live game was overwritten once already. The offer only appears
            where this device's copy is of the same game and the saved game has NO
            players, or is strictly behind it by the night's Summary. */}
        {recoverable && !readOnlyConsole && (
          <div className="mb-6 rounded-xl border border-primary/30 bg-primary/[0.08] p-4 flex items-start gap-3">
            <History className="h-5 w-5 text-primary flex-shrink-0 mt-0.5" />
            <div className="flex-1 text-body text-foreground/90">
              {tournament.state.players.length > 0 ? (() => {
                const n = changesMissing(recoverable, tournament.state.nightLog);
                return (
                  <>
                    <div className="font-semibold text-primary mb-1">
                      This device has {n} change{n === 1 ? '' : 's'} the saved game is missing
                    </div>
                    Saved here{recoverable.updatedAt ? ` at ${new Date(recoverable.updatedAt).toLocaleTimeString()}` : ''} —
                    the connection dropped before they reached your account. Restore them? The Summary
                    lists what they were.
                  </>
                );
              })() : (
                <>
                  <div className="font-semibold text-primary mb-1">
                    This device has {recoverable.players.length} player{recoverable.players.length === 1 ? '' : 's'} the saved game does not
                  </div>
                  Saved here{recoverable.updatedAt ? ` at ${new Date(recoverable.updatedAt).toLocaleTimeString()}` : ''}, and
                  the copy in your account is empty — which happens when a browser extension blocks the
                  database. Restore them?
                </>
              )}
              <div className="mt-3 flex gap-2">
                <Button
                  size="sm"
                  onClick={() => {
                    tournament.restoreLocalProgress(recoverable);
                    setRecoverable(null);
                    setRecoveryDismissed(true);
                    toast({
                      title: tournament.state.players.length > 0 ? 'Changes restored' : 'Players restored',
                      description: 'The clock is paused — press play when you are ready.',
                    });
                  }}
                >
                  {tournament.state.players.length > 0
                    ? 'Restore them'
                    : `Restore ${recoverable.players.length} player${recoverable.players.length === 1 ? '' : 's'}`}
                </Button>
                <Button size="sm" variant="ghost" onClick={() => { setRecoverable(null); setRecoveryDismissed(true); }}>
                  Not now
                </Button>
              </div>
            </div>
          </div>
        )}

        {/* Live banner — shown when players exist but haven't gone live yet */}
        {tournament.state.players.length > 0 && !activeTournamentId && (
          <LiveBanner onGoLive={() => setActiveTab('qr')} />
        )}

        {/* Tabbed Management Sections */}
        <Card className="mb-6 card-glass rounded-xl overflow-hidden">
          <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            {/* Row 1: title + New button */}
            {/* Wraps rather than squeezes: on a phone the title broke over two
                lines and History ran into the card's edge (December audit). */}
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-2 px-4 pt-4 pb-2">
              <div className="flex items-center gap-2">
                <Settings2 className="h-4 w-4 text-muted-foreground" aria-hidden="true" />
                <h2 className="whitespace-nowrap text-sm font-semibold text-foreground uppercase tracking-wide">Tournament Setup</h2>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <NightSummaryDialog log={tournament.state.nightLog} hasPlayers={tournament.state.players.length > 0} />
                {/* Reopen to correct goes through the one way to open a game
                    (useOpenLiveGame). The console then switches to the game's
                    own league by itself — the handover effect above — so the
                    recorder's league guard lets the correction through. */}
                {/* Standalone only: a league game's past nights are the season
                    bar at the top of the Players tab. */}
                {!isLeagueMode && (
                  <TournamentHistoryDialog
                    onReopen={openOtherGame}
                    currentGameInPlay={tournament.state.players.length > 0 && !gameIsOver(tournament.state.players)}
                    resultColumns={tournament.state.settings.resultColumns}
                  />
                )}
                {/* Standalone only — a league game's copy lives in the league
                    panel above. One mount either way. */}
                {!isLeagueMode && !readOnlyConsole && <NextGameControl tournament={tournament} league={league} userLeagues={userLeagues} switchLeague={switchLeague} leaguePlayers={leaguePlayers} currentSeason={currentSeason} seasons={seasons} otherLiveGame={accountLiveGame} />}
              </div>
            </div>
            <div className="relative">
              <TabsList className="border-b border-border/40 rounded-none bg-transparent p-0 h-auto gap-0">
                <TabsTrigger value="players">
                  <Users className="h-4 w-4" />
                  Players
                </TabsTrigger>
                <TabsTrigger value="tables">
                  <LayoutGrid className="h-4 w-4" />
                  Seating
                </TabsTrigger>
                <TabsTrigger value="buyins">
                  <Coins className="h-4 w-4" />
                  Structure
                </TabsTrigger>
                <TabsTrigger value="levels">
                  <Layers className="h-4 w-4" />
                  Levels
                </TabsTrigger>
                <TabsTrigger value="settings">
                  <Settings2 className="h-4 w-4" />
                  Settings
                </TabsTrigger>
                <TabsTrigger value="qr">
                  <span className="relative flex items-center justify-center h-4 w-4 flex-shrink-0">
                    <span className="radar-ring absolute inline-flex h-2.5 w-2.5 rounded-full bg-red-500" style={{ animationDelay: '0s' }} />
                    <span className="radar-ring absolute inline-flex h-2.5 w-2.5 rounded-full bg-red-500" style={{ animationDelay: '0.6s' }} />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-red-500" />
                  </span>
                  Share
                </TabsTrigger>
              </TabsList>
            </div>

            {/* The read-only console gets the VIEWER, not the editor disabled.
                PlayerSectionReadOnly already exists for the participant view and
                the console's `tournament` carries the shape it declares, so the
                roster still reads correctly on a second screen while offering
                no KO, no rebuy, no chip edit and no way to add anybody. */}
            <TabsContent value="players" className="mt-0 p-4 pt-5">
              {/* The season's games, as a bar: a league night's history IS its
                  season, so this replaces History in league mode. Shown on a
                  read-only console too — it only reads, and Reopen navigates. */}
              {isLeagueMode && (
                <SeasonGameBar
                  season={barSeason}
                  leaguePlayers={leaguePlayers}
                  currentGameId={barCurrentGameId}
                  history={gameHistory}
                  currency={currencyOf(tournament.state.settings)}
                  onReopen={openOtherGame}
                  onRemove={readOnlyConsole ? undefined : (gameId, seasonId, ids) =>
                    withDeadline(removeGameFromSeason(gameId, seasonId, ids), undefined, 'removal of the game')}
                  currentGameInPlay={tournament.state.players.length > 0 && !gameIsOver(tournament.state.players)}
                  resultColumns={tournament.state.settings.resultColumns}
                  onSelectedChange={setPastGameOpen}
                />
              )}
              {isLeagueMode && pastGameOpen && (
                <p className="text-caption text-muted-foreground mt-2">
                  Tap tonight's game (in teal) or × to return to tonight's players.
                </p>
              )}
              {/* Rewrite the night — places, hitmen, rebuys, re-entries. Not
                  mounted on a read-only console (the DirectorOnly rule). */}
              {!(isLeagueMode && pastGameOpen) && !readOnlyConsole && tournament.state.players.length > 1 && (
                <div className="flex justify-end mb-3">
                  <ResultsEditor
                    players={tournament.state.players}
                    prizeStructure={tournament.state.prizeStructure}
                    isRunning={tournament.state.isRunning}
                    nameSuggestions={isLeagueMode ? (leaguePlayers || []).map(p => p.name).filter(Boolean) : []}
                    onSave={applyResultsEdit}
                  />
                </div>
              )}
              {!(isLeagueMode && pastGameOpen) && (
                <DirectorOnly
                  readOnly={readOnlyConsole}
                  instead={<>
                    {/* Exporting only reads, so a watching device may do it —
                        nobody should press Take control just to get a picture. */}
                    <FinishedGameExports game={tournament.state} />
                    <PlayerSectionReadOnly tournament={tournament} />
                  </>}
                >
                  <PlayerSection tournament={tournament} failsafeFor={rebuyOffer.failsafeFor} isLeagueMode={isLeagueMode} leaguePlayers={leaguePlayers} />
                </DirectorOnly>
              )}
            </TabsContent>

            {/* The four tabs below exist only to edit, so they carry the bare
                notice. The TRIGGERS stay: a tab row that changes shape between
                the two devices is the bug already fixed once when the League tab
                came and went, and on a phone TabsList is a four-column grid, so
                dropping two would reflow it. */}
            <TabsContent value="buyins" className="mt-0 p-4 pt-5">
              <DirectorOnly readOnly={readOnlyConsole}>
              <BuyInSection
                tournament={tournament}
                templateActions={
                  <TournamentTemplatesDialog
                    currentBlindLevels={tournament.state.levels}
                    currentPrizeStructure={tournament.state.prizeStructure || { buyIn: 0 }}
                    onLoadTemplate={(blindLevels, prizeStructure) => {
                      tournament.setBlindLevels(blindLevels);
                      tournament.updatePrizeStructure(prizeStructure);
                    }}
                  />
                }
              />
              </DirectorOnly>
            </TabsContent>

            <TabsContent value="levels" className="mt-0 p-4 pt-5">
              <DirectorOnly readOnly={readOnlyConsole}>
                <BlindLevelsSection tournament={tournament} />
              </DirectorOnly>
            </TabsContent>

            {/* Same swap, and it takes the uneven-tables prompt with it: that
                dialog lives inside TablesSection, so not rendering the editor
                removes the third bust-out question without a gate anywhere. */}
            <TabsContent value="tables" className="mt-0 p-4 pt-5">
              <DirectorOnly
                readOnly={readOnlyConsole}
                instead={<TablesSectionReadOnly tournament={tournament} />}
              >
                <TablesSection
                  tournament={tournament}
                  moveMode={moveMode}
                  onMoveModeChange={setMoveMode}
                  failsafeFor={rebuyOffer.failsafeFor}
                />
              </DirectorOnly>
            </TabsContent>

            {/* Share is in this list because Go Live PUBLISHES the game, which
                is a change to it like any other. */}
            <TabsContent value="qr" className="mt-0 p-4 pt-5">
              <DirectorOnly readOnly={readOnlyConsole}>
                <QRCodeSection tournament={tournament} dbTournamentId={dbTournamentId} onGoLive={setDbTournamentId} syncBlocked={syncBlocked || preflightFailed || unreadTournament} />
              </DirectorOnly>
            </TabsContent>

            <TabsContent value="settings" className="mt-0 p-4 pt-5">
              <DirectorOnly readOnly={readOnlyConsole}>
                <SettingsSection tournament={tournament} />
              </DirectorOnly>
            </TabsContent>
          </Tabs>
        </Card>

        <footer className="mt-8 text-center text-muted-foreground text-sm py-4">
          <p>StackMateGo &copy; {new Date().getFullYear()}</p>
          {/* Which build is live. Answers "has Railway deployed it yet?" without
              guesswork — see vite.config.ts. */}
          <p className="text-caption mt-1">build {__BUILD_ID__}</p>
        </footer>
      </main>
    </div>
  );
}
