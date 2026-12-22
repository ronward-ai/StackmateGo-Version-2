import type { LogEvent } from '@/lib/nightLog';
export interface BlindLevel {
  small: number;
  big: number;
  ante?: number; // Optional ante amount
  duration: number; // in seconds
  isBreak?: boolean; // Flag to indicate if this is a break
}

export interface Player {
  id: string;
  name: string;
  knockouts: number;
  seated?: boolean;
  position?: number;
  /**
   * REMOVED. Points belong to the league, not to a player in a live game.
   *
   * Two formulas used to write this — `(players - position + 1) * 10` on
   * elimination and `players * 36` for the winner — and neither matched any
   * scheme a league can be set to; `36 * p` is the first-place figure of one
   * preset and nothing else. They were a third and fourth points evaluator
   * beside `calculatePoints` and the settings dialog's validator.
   *
   * Nothing read either. The points chip beside a name comes from
   * `calculatePoints` at the call site (PlayerSection), and the standings come
   * from `recordResultByName`, so both were already right.
   *
   * If a live points figure is ever wanted, derive it through `calculatePoints`
   * at the point of display. Do not store it on the player.
   */
  points?: never;
  eliminatedBy?: string;
  /**
   * Who busted this player each time they came back — the bust a rebuy or
   * re-entry reversed. The knockout stays with the hunter; this keeps the name,
   * so the results editor can show and correct it. `by` is null when unknown.
   */
  earlierBustsBy?: { by?: string | null; then: 'rebuy' | 'reEntry' }[];
  /** Names this player was recorded under before a rename in the results editor (lib/resultsEdit.ts). */
  formerNames?: string[];
  /** League players this person is NOT, though they share an old spelling — said by
   *  the director when the name was added (lib/leagueRecorder.ts, othersIn). */
  distinctFrom?: string[];
  prizeMoney?: number;
  isActive?: boolean;
  seatInfo?: { tableIndex: number; seatIndex: number; totalSeatedPlayers: number };
  tableAssignment?: { tableIndex: number; seatIndex: number };
  rebuys?: number;
  addons?: number;
  reEntries?: number;
  currentBounty?: number;
  bountyWinnings?: number;
  /**
   * Knockouts of players who carried NO bounty — a rebuy or re-entry taken
   * without a fresh one stores `currentBounty: 0`. A standard bounty pays per
   * knockout, and these must not pay (October audit, M6). Absent means none.
   */
  bountylessKnockouts?: number;
  /** How many times this player has been knocked out; never decremented. Keys
   *  the rebuy offer, so a second bust-out is a new question (October audit, M13). */
  bustCount?: number;
  /**
   * The blind level (zero-indexed, breaks skipped) this player busted in — what
   * the rebuy period is judged against, rather than the level the clock has
   * moved on to by the time the director presses Rebuy (reported: a bust in the
   * last hand of the period could not be rebought). Cleared on any return.
   */
  bustLevel?: number;
  chipCount?: number; // Current chip count (for active players)
  /**
   * @deprecated Read only, for tournaments started before check-in moved off
   * the players array. A check-in write here had the exact shape of every
   * other players-array write, so the rule admitting it could not tell "set
   * my claim" from "rename this player" or "eliminate this player" — any QR
   * visitor's anonymous session could reach either. See lib/seatClaims.ts,
   * which is where claims live now: `activeTournaments/{id}.claims`, a
   * top-level map of playerId to device id. Never write this field again;
   * read a seat's claim through `claimedByFor()`, which checks the new map
   * first and falls back to this one.
   */
  claimedBy?: string;
}

export interface TableConfig {
  numberOfTables: number;
  seatsPerTable: number;
  tableNames?: string[]; // Array of custom table names
}

export interface BrandingSettings {
  leagueName: string;
  logoUrl?: string;
  isVisible?: boolean; // Toggle for showing/hiding branding
}

/**
 * How the clock is framed. Four treatments live in index.css; only 'ring'
 * encodes the level progress, so choosing any other brings back the flat
 * progress bar under the clock (TimerCard) — two ways of reading progress is
 * one too many, none is worse.
 */
export type TimerPiping = 'ring' | 'drift' | 'rails' | 'ember';

export interface Settings {
  enableSounds: boolean;
  /** Piping around the timer card. Absent means 'ring'. */
  timerPiping?: TimerPiping;
  /**
   * Which columns the tournament results table shows, in order — an ordered list
   * of enabled keys from `lib/resultColumns.ts`. Absent means the default set.
   *
   * It lives on SETTINGS for the reason `timerPiping` does: it is stored with
   * the rest of them, travels to the account through `useDirectorSetupSync`, and
   * reaches the tournament document because `PokerTimer` syncs the whole object
   * — which is how a participant's phone shows the same columns the director
   * chose. It also works for a STANDALONE game, which the league's own column
   * picker cannot: that saves into a `leagueSettings` document keyed on a
   * leagueId, and returns early without one.
   *
   * One array rather than the league's boolean map plus a separate order list,
   * which can disagree with each other. See `lib/resultColumns.ts`.
   */
  resultColumns?: string[];
  /** When a BREAK ends, wait for the director to press play instead of
   *  starting the next level automatically. */
  pauseAfterBreak?: boolean;
  enableVoice?: boolean;
  showNextLevel: boolean;
  /**
   * What the clock shows beneath the blinds. Each is ABSENT-means-shown, so every
   * game stored before these existed keeps the clock as it is. Synced with the
   * rest of settings, so players' phones follow the director's choice.
   */
  clockShowPlayers?: boolean;
  clockShowAverageStack?: boolean;
  clockShowPayouts?: boolean;
  clockShowNextBreak?: boolean;
  /**
   * The director's chips — colour, value, how many owned. Their equipment, so it
   * lives with the settings and travels with them (lib/chipSet.ts). Absent means
   * no chip set: nothing warns or colours up, and the generator assumes 25s.
   */
  chipSet?: import('@/lib/chipSet').Chip[];
  bigBlindAnte?: boolean;
  applyDurationToAll?: boolean;
  /**
   * @deprecated Recent players is no longer a setting — the suggestions appear
   * when they are useful and are absent otherwise.
   * Declared only so stored settings and older tournament documents, which still
   * carry the key, keep loading. Nothing reads it.
   */
  enableRecentPlayers?: boolean;
  tables?: {
    numberOfTables: number;
    seatsPerTable: number;
    tableNames?: string[];
  };
  tableBackgrounds?: string[];
  branding?: {
    /**
     * Name shown on the big screen and in the participant view — the EVENT, not
     * the league. A standalone tournament has one of these and no league at all.
     *
     * Distinct from `leagues/{id}.name`, which is the league entity and appears
     * in the standings title. Both were previously called "league name", so
     * renaming the league appeared to do nothing to the on-screen header.
     */
    eventName?: string;
    /** @deprecated Former name for eventName. Read via eventNameOf() for
     *  existing tournaments; never written to any more. */
    leagueName?: string;
    logoUrl?: string;
    isVisible?: boolean;
  };
  currency?: string; // Currency symbol (£, $, €, etc.)
  isSeasonTournament?: boolean;
  leagueId?: string;
  seasonId?: string;
  seasonName?: string;
  numberOfGames?: number;
  gameNumber?: number;
  notes?: string;
}

export interface PrizeStructure {
  /** The odd pounds left by whole-unit payouts go to 1st (lib/prizePool.ts). Absent on older games. */
  oddUnitsToFirst?: boolean;
  buyIn: number;
  rebuyAmount?: number;
  addonAmount?: number;
  maxRebuys?: number;
  rebuyPeriodLevels?: number;
  allowRebuys?: boolean;
  rebuyRake?: boolean;
  rebuyRakeAmount?: number;
  allowAddons?: boolean;
  rakePercentage?: number;
  rakeAmount?: number;
  rakeType?: 'percentage' | 'fixed';
  /**
   * @deprecated Legacy home for the payout percentages. Nothing reads this —
   * every money figure comes from `manualPayouts`. Read through `payoutsOf()`
   * in lib/payoutTemplates.ts, which honours it for structures saved before the
   * default was corrected, and never write to it.
   */
  structure?: Array<{
    position: number;
    percentage: number;
  }>;
  manualPayouts?: Array<{
    position: number;
    percentage: number;
  }>;
  bountyAmount?: number;
  enableBounties?: boolean;
  bountyType?: 'standard' | 'progressive';
  allowReEntry?: boolean;
  reEntryRake?: boolean;
  reEntryRakeAmount?: number;
  rebuyBounty?: boolean;
  reEntryBounty?: boolean;
  maxReEntries?: number;
  reEntryPeriodLevels?: number;
  startingChips?: number;
  rebuyChips?: number;
  addonChips?: number;
  addonAvailableLevel?: number;
  /** Levels during which a player may still be added. Zero or absent = all game. */
  lateEntryLevels?: number;
}

/**
 * A finished tournament, kept as history.
 *
 * Standalone games previously left no record at all — results are only written
 * to tournamentResults for league games — so once a new tournament started the
 * old standings were gone. League games are stored here too, so history is one
 * list rather than two.
 */
export interface CompletedTournament {
  id?: string;
  ownerId: string;
  name?: string;
  type: 'standalone' | 'season' | 'database';
  /** Stable per-game id, so re-finishing the same game overwrites rather than duplicates. */
  localGameId?: string;
  /** The live `activeTournaments` document, so History can reopen it. From October 2026. */
  tournamentId?: string;
  seasonId?: string;
  seasonName?: string;
  leagueId?: string;
  endTime: string;
  /** Set when a reopened game finished again; `endTime` keeps the original night. */
  correctedAt?: string;
  /** The night's Summary — `lib/nightLog.ts`. Absent on games played before it existed. */
  summary?: LogEvent[];
  playerCount: number;
  winner?: string;
  buyIn: number;
  currency?: string;
  prizePool: number;
  rake?: number;
  totalRebuys?: number;
  totalAddons?: number;
  totalReEntries?: number;
  results: Array<{
    playerId: string;
    playerName: string;
    position: number;
    prizeMoney: number;
    knockouts?: number;
    rebuys?: number;
    addons?: number;
    /** Saved from October 2026; older records carry only the game total. */
    reEntries?: number;
  }>;
  createdAt?: any;
}

export interface TournamentTemplate {
  id?: string;
  name: string;
  ownerId: string;
  blindLevels: BlindLevel[];
  prizeStructure: PrizeStructure;
  templateType?: 'blindLevels' | 'tournament';
  createdAt?: string;
  updatedAt?: string;
}

export interface TournamentDetails {
  name?: string;
  startTime?: string;
  endTime?: string;
  prizePool?: number;
  type: 'standalone' | 'season' | 'database'; // Tournament classification
  seasonId?: string | number; // ID of the season this tournament belongs to
  seasonName?: string; // Name of the season for display // Which tournament in the season (e.g., Game 5)
  id?: number | string; // Database ID for database tournaments
  localGameId?: string; // Stable per-game ID for result tracking, set before "Go Live"
  tables?: any[];
  status?: string;
  createdAt?: string;
  createdBy?: string;
  ownerId?: string;
  /**
   * Whether players may watch this game.
   *
   * Mirrored from the document so the director's screen can tell a saved game
   * from a published one — since auto-save, having a document id no longer
   * means the QR works. Absent means published: every document written before
   * the field existed came from Go Live.
   */
  isPublished?: boolean;
}

export interface TournamentState {
  levels: BlindLevel[];
  players: Player[];
  currentLevel: number;
  secondsLeft: number;
  targetEndTime?: number;
  isRunning: boolean;
  settings: Settings;
  prizeStructure?: PrizeStructure;
  isFinalTable?: boolean;
  /**
   * What the last consolidation replaced, so it can be undone.
   *
   * Both the SEATS and the table configuration, because a consolidation now
   * lowers `settings.tables.numberOfTables` — putting the chairs back without
   * putting the table back would leave the restored seating pointing at a table
   * the render loop no longer walks. They are one fact and travel as one.
   *
   * Local state only: never written to Firestore and absent from
   * `LocalProgress`, so undo stays on the device that consolidated. It is named
   * in the snapshot handler's `keepLocal` echo guard, which must travel with it.
   */
  preConsolidation?: {
    seats: { playerId: string; seated: boolean; tableIndex?: number; seatIndex?: number }[];
    tables: number;
    names?: string[];
    backgrounds?: string[];
  };

  /**
   * Bust-outs whose rebuy question has been answered, either way, as
   * `playerId:rebuyCount` keys — SHARED through the tournament document so the
   * other device does not ask again.
   *
   * It only ever grows, so a stale snapshot can only be a subset and the union in
   * `lib/rebuyOffer.ts`'s `answeredKeys` heals it. That is why this needs no echo
   * guard where `isFinalTable` did.
   */
  rebuysAnswered?: string[];
  /**
   * The night's Summary — `lib/nightLog.ts`. Grow-only and shared through the
   * tournament document, for the same reason as `rebuysAnswered`: a stale
   * snapshot is a subset and `mergeLog`'s union heals it.
   */
  nightLog?: LogEvent[];
  details?: TournamentDetails;
  notes?: string;
}
