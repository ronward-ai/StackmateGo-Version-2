/**
 * Decides whether a tournament should be treated as a league (season) game.
 *
 * Extracted from RealTimeLeagueTable so the precedence is testable, after a bug
 * where spectators saw a league standings table on a tournament the director had
 * explicitly set to Standalone.
 *
 * The precedence that matters:
 *
 *  1. An explicit flag wins, in either direction. `false` means standalone and
 *     must not be overridden.
 *  2. Only when no flag is present at all do we infer from leagueId. That
 *     fallback exists for a real race: a participant can scan the QR before
 *     isSeasonTournament has been written to the Firestore document, and
 *     leagueId is the earlier signal.
 *
 * The original expression was
 *
 *   isSeasonTournament === true || settings.isSeasonTournament === true || !!leagueId
 *
 * which let a stale leagueId beat an explicit `false` — and leagueId was stale
 * precisely because the Standalone toggle cleared the flag without clearing it.
 */
import { gameIsOver } from './gameOver';

export interface TournamentModeInput {
  /** Flag as stored on the tournament document itself. */
  isSeasonTournament?: boolean;
  settings?: {
    isSeasonTournament?: boolean;
    leagueId?: string | null;
  } | null;
}

export function isLeagueTournament(tournament?: TournamentModeInput | null): boolean {
  // The SETTINGS flag is the director's choice — the Standalone toggle and
  // standaloneSettings() write it explicitly — so it decides, either way.
  const explicit = tournament?.settings?.isSeasonTournament;
  if (explicit === true) return true;
  if (explicit === false) return false;

  // The DOCUMENT's top-level flag is only trusted when it says TRUE. The
  // console's settings sync wrote it as `settings.isSeasonTournament || false`,
  // so a league game whose settings never carried the flag (league-ness came from
  // the game type or a linked league) was stored `false` — "unknown", not
  // "standalone" — and every player's phone read the night as standalone: no
  // season line, no "Game X of Y", no live standings. Documents written before
  // the fix still say false; the leagueId below is what reads them correctly.
  if (tournament?.isSeasonTournament === true) return true;

  // No usable flag — fall back to the presence of a linked league.
  return !!tournament?.settings?.leagueId;
}

/**
 * Is the game on the CONSOLE a league game? (October audit, correctness debt.)
 *
 * About ten sites spelled this inline as `details.type === 'season' ||
 * settings.isSeasonTournament === true`, while `isLeagueTournament` — the
 * document-level answer, which also honours `leagueId` — had one caller. One
 * order, everywhere: an explicit flag wins either way (league-ness LIVES in
 * the flag — CLAUDE.md, "`details.type` is overloaded"); with no flag, a local
 * game typed 'season' is a league game; otherwise a linked league decides.
 */
export function isLeagueGame(
  state: { details?: { type?: string } | null; settings?: TournamentModeInput['settings'] } | null | undefined,
): boolean {
  const explicit = state?.settings?.isSeasonTournament;
  if (explicit === true) return true;
  if (explicit === false) return false;
  if (state?.details?.type === 'season') return true;
  return !!state?.settings?.leagueId;
}

/**
 * The settings that make a game standalone.
 *
 * ONE ANSWER TO "make this standalone", because there are now two ways to ask:
 * the mode toggle, and starting a one-off game from the next-game dialog — a
 * weekly league director running a single night at another venue.
 *
 * It clears the whole league context rather than only the flag. Leaving
 * `leagueId` behind is what once made spectators see a league standings table
 * on a tournament that had been switched back to Standalone: `isLeagueTournament`
 * falls back to `leagueId` when no flag is present, and a stale id beat it.
 *
 * Returns a fresh object each call — a shared literal handed to `updateSettings`
 * is a mutable value two call sites would be holding at once.
 */
export function standaloneSettings() {
  return {
    isSeasonTournament: false,
    leagueId: undefined,
    seasonId: undefined,
    seasonName: undefined,
    gameNumber: undefined,
  };
}

/** Only what deciding "has play started" needs. A `Player` satisfies it. */
export interface PlacedPlayer {
  /** A finishing position, set when a player busts. */
  position?: number | null;
  /** Cleared when a player busts — and for the winner too, at the end. */
  isActive?: boolean | null;
}

export type GameType = 'standalone' | 'league';

/**
 * Why this game's type cannot be changed to `target` — or null when it can.
 *
 * The Standalone ↔ League slider was live for the whole game, and league result
 * recording gates on nothing but the flag it writes (`PokerTimer`'s
 * `syncLeagueResults`). That effect records every eliminated player not already
 * processed, not just newly eliminated ones — so flipping to League part way
 * through a standalone night wrote the WHOLE game's bust-outs into whichever
 * league happened to be selected, silently, as real results. A director showing
 * a colleague what league mode looks like corrupted a league's standings by
 * doing it.
 *
 * THE FIRST VERSION OF THIS LOCKED BOTH DIRECTIONS FOREVER, on one question:
 * has anybody got a finishing position? True from the first bust-out and true
 * for good — so the slider was still dead on a game that had finished hours
 * ago, and a director whose league night was over could not say "the next one
 * is a casual game" in the one control that means exactly that.
 *
 * One question was covering two, and they have different answers:
 *
 *  - **A finished league game → Standalone.** Its results were written at each
 *    bust-out and are already in the standings; the game is already in History.
 *    Nothing is half-recorded, nothing is abandoned. Switching takes nothing
 *    back — it only says what the NEXT game is.
 *  - **A finished standalone game → League.** `syncLeagueResults` would
 *    back-fill that entire night into whichever league is selected, as real
 *    results with real points. That is the original catastrophe, and no amount
 *    of the game being over makes it safe.
 *
 * So: free before the first bust-out; locked both ways while the game is in
 * play; and once it is over you may stop it being a league game, but you may
 * never turn a finished game into one. **Stopping takes nothing back. Starting
 * invents a night the league never had.**
 *
 * It returns the REASON rather than a boolean because the two blocked cases are
 * different facts and an unexplained dead control is what sent a director to
 * ask what the slider does in the first place.
 */
export function modeLockReason(
  players: PlacedPlayer[] | null | undefined,
  target: GameType,
): string | null {
  if (!players || players.length === 0) return null;

  const anyoneOut = players.some(p => Number(p?.position) > 0);
  if (!anyoneOut) return null;

  if (gameIsOver(players)) {
    if (target === 'standalone') return null;
    return 'This game has finished, so it cannot be made a league game — its results would be recorded into the league.';
  }

  return 'This game has started, so its type is fixed.';
}

/**
 * Why the selected LEAGUE cannot be switched right now, or null if it can
 * (October audit, H5).
 *
 * The recorder writes every bust-out into the league the console has selected.
 * Switching it in Manage League mid-game — to look at another league's seasons
 * during a break, or by pressing New, which switches to the new league — sent
 * every later bust-out into THAT league, scored with its points scheme against
 * its season, while the game itself still named the first one. Switching back
 * moved nothing back. The transfer code's failure by a third door: "their half
 * of the night was recorded into their own league, silently".
 *
 * Locked from the first result to the end of the game — the same window as
 * `modeLockReason`, for the same reason: before a finishing position there is
 * nothing to record, and once the game is over everything is.
 */
export function leagueSwitchLockReason(
  players: PlacedPlayer[] | null | undefined,
  isLeagueGame: boolean,
  leagueName?: string | null,
): string | null {
  if (!isLeagueGame || !players || players.length === 0) return null;
  if (!players.some(p => Number(p?.position) > 0)) return null;
  if (gameIsOver(players)) return null;
  const name = leagueName ? leagueName : 'this league';
  return `Tonight's game is recording results into ${name}, so the league can't be switched until it finishes.`;
}

/**
 * The league to put back when Manage League closes: tonight's game's own, when
 * another is selected (December audit, D9). Null when nothing needs doing — no game
 * under way, not a league game, the right league already, or a league the account
 * no longer has.
 */
export function leagueToReturnTo<L extends { id: string | number; name?: string }>(
  state: { players?: PlacedPlayer[]; settings?: any; details?: any } | null | undefined,
  selectedLeagueId: string | number | null | undefined,
  leagues: readonly L[] | null | undefined,
): L | null {
  const own = state?.settings?.leagueId;
  if (!own || !state?.players?.length || !isLeagueGame(state as any) || gameIsOver(state.players)) return null;
  if (String(own) === String(selectedLeagueId)) return null;
  return (leagues ?? []).find(l => String(l.id) === String(own)) ?? null;
}
