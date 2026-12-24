import { logOf, type LogEvent } from '@/lib/nightLog';
import { OLD_GAME_MS, gameStartedMs } from '@/lib/localGameId';
import type { Player } from '@/types';
import { readScoped, removeScoped, writeScoped } from './scopedStorage';

/**
 * The live part of a local game — everything the settings/levels/prize-structure
 * keys do not already cover.
 *
 * Players were never persisted, so a refresh has always lost the roster of a game
 * that had not gone live, and logging out (a full page load since d95771a) made
 * that reachable by an ordinary action: six players and two bust-outs, gone.
 *
 * Keyed by localGameId so starting a new game never inherits the last one's
 * roster, and stored per account (lib/scopedStorage.ts) so a second director
 * signing in on the same browser never inherits the first one's. The uid is
 * passed in rather than looked up here, because this module stays free of React
 * and Firebase — the lib/ convention that keeps it testable without mocking.
 */
export const LOCAL_PROGRESS_KEY = 'tournamentLocalProgress';

export interface LocalProgress {
  localGameId: string;
  players: Player[];
  currentLevel: number;
  secondsLeft: number;
  isRunning: boolean;
  targetEndTime?: number;
  isFinalTable?: boolean;
  /** The night's Summary (`lib/nightLog.ts`) — a reload of a local game keeps it. */
  nightLog?: LogEvent[];
  /** Which live game this mirrors, so it can never be offered for another. */
  dbTournamentId?: string;
  /** ISO, so the offer can say how old the copy is. */
  updatedAt?: string;
}

/**
 * Why there is no mirror to offer.
 *
 * `absent` and `corrupt` both used to return null and read identically to the
 * caller — so a mirror that existed but could not be parsed looked exactly like
 * never having had one, which is the single case where a director would want to
 * know. `mismatch` is ordinary: the mirror belongs to a different game.
 */
export type LocalProgressMiss = 'absent' | 'mismatch' | 'corrupt';

export function readLocalProgress(
  localGameId?: string,
  uid: string | null = null,
): { progress: LocalProgress } | { miss: LocalProgressMiss } {
  if (!localGameId) return { miss: 'absent' };

  const raw = readScoped(LOCAL_PROGRESS_KEY, uid);
  if (!raw) return { miss: 'absent' };

  let saved: LocalProgress;
  try {
    saved = JSON.parse(raw) as LocalProgress;
  } catch (err) {
    console.error('The local backup of this game could not be read:', err);
    return { miss: 'corrupt' };
  }

  if (!saved || !Array.isArray(saved.players)) {
    console.error('The local backup of this game is not the right shape.');
    return { miss: 'corrupt' };
  }
  if (saved.localGameId !== localGameId) return { miss: 'mismatch' };
  return { progress: saved };
}

/** The original shape, for callers that only want the roster or nothing. */
export function loadLocalProgress(localGameId?: string, uid: string | null = null): LocalProgress | null {
  const result = readLocalProgress(localGameId, uid);
  return 'progress' in result ? result.progress : null;
}

/**
 * May the HOME route restore this mirror automatically?
 *
 * A game created on this device and saved from the home route has a mirror
 * whose `localGameId` IS its `dbTournamentId` — the document id is the local id —
 * and restoring it on a refresh of `/?home=1` is how that game survives; the
 * auto-save then adopts the same document. That stays.
 *
 * What must never be restored is a mirror whose two ids DISAGREE. That is a live
 * game filed under some other local id — the shape the October audit's C1 left
 * on every device that resumed a game rather than creating it — and restoring it
 * made a brand-new local game out of somebody else's roster, which the auto-save
 * then saved as a duplicate document. Devices that ran the old build still hold
 * such mirrors, which is why this refuses them rather than trusting that none
 * are written any more.
 */
export function restorableAtHome(mirror: LocalProgress | null, now: number = Date.now()): LocalProgress | null {
  if (!mirror) return null;
  // Nor a game nobody has touched for days. A phone still held one from months
  // back, and on a league night it came up in place of a blank game (23 December).
  const touched = gameStartedMs(mirror.localGameId, mirror.updatedAt);
  if (touched !== null && now - touched > OLD_GAME_MS) return null;
  if (mirror.dbTournamentId && mirror.dbTournamentId !== mirror.localGameId) return null;
  return mirror;
}

/** The mirror as stored, whichever game it names — or null. */
export function peekLocalProgress(uid: string | null = null): LocalProgress | null {
  try {
    const raw = readScoped(LOCAL_PROGRESS_KEY, uid);
    if (!raw) return null;
    const saved = JSON.parse(raw) as LocalProgress;
    return saved && Array.isArray(saved.players) ? saved : null;
  } catch {
    return null;
  }
}

/**
 * Would writing this game's mirror throw away ANOTHER game's roster?
 *
 * There is one mirror slot per account on a device. Landing on the home route
 * starts an empty local game, and its first mirror write used to overwrite the
 * live game's copy — which, with Firestore writes blocked by an ad blocker, is
 * the ONLY copy. "Deleting the only copy is worse than keeping a second one."
 *
 * So an EMPTY roster never replaces a different game's non-empty one. As soon as
 * the new game has a player it is a real game and takes the slot; New Tournament
 * clears the slot explicitly, as it always has.
 */
export function wouldClobberMirror(
  existing: LocalProgress | null,
  nextGameId: string,
  nextPlayerCount: number,
  nextLog?: unknown,
): boolean {
  if (!existing) return false;
  // The SAME game, but this tab is behind its own mirror: a reload that read the
  // saved game before its last changes reached the server. Writing now would
  // replace the only copy of those changes with the older one, before the
  // director has been offered it (recoverableProgress). The moment this tab
  // records anything of its own the two have forked and the tab wins again.
  if (existing.localGameId === nextGameId && nextLog !== undefined) {
    return mirrorIsAhead(existing.nightLog, nextLog);
  }
  if (nextPlayerCount > 0) return false;
  return existing.localGameId !== nextGameId && existing.players.length > 0;
}

/**
 * Whether this device's mirror holds changes the saved game is missing — read
 * off the night's Summary log, which only grows and gives every event its own
 * id. AHEAD means the mirror has events the other side lacks AND the other side
 * has none the mirror lacks. If both have events of their own they have forked
 * (another console moved on), and the saved game wins: this never offers to
 * overwrite somebody else's work.
 */
export function mirrorIsAhead(mirrorLog: unknown, remoteLog: unknown): boolean {
  const mine = new Set(logOf(mirrorLog).map(e => e.id));
  const theirs = new Set(logOf(remoteLog).map(e => e.id));
  for (const id of theirs) if (!mine.has(id)) return false;
  return mine.size > theirs.size;
}

/** How many of the mirror's Summary events the saved game is missing. */
export function changesMissing(mirror: LocalProgress, remoteLog: unknown): number {
  const theirs = new Set(logOf(remoteLog).map(e => e.id));
  return logOf(mirror.nightLog).filter(e => !theirs.has(e.id)).length;
}

export function saveLocalProgress(progress: LocalProgress, uid: string | null = null) {
  writeScoped(LOCAL_PROGRESS_KEY, JSON.stringify(progress), uid);
}

/**
 * Forget the local copy when a game genuinely ends or is replaced.
 *
 * It used to be cleared the moment a game became a database tournament, on the
 * reasoning that the blob stands in for a cloud copy and keeping it once there
 * is one makes it a rival source of truth. The hazard is real — a roster from
 * before a game was saved once survived a logout and was resurrected over the
 * real game two hours further on.
 *
 * But it assumed Firestore was REACHABLE. With an ad blocker cancelling every
 * write to firestore.googleapis.com (reads were fine, so the game looked
 * normal), deleting this left the roster living only in the tab's memory, and a
 * refresh brought back the near-empty document written when the game was
 * created. Deleting the only copy is worse than keeping a second one.
 *
 * So the mirror is kept for every game now, and the hazard is closed at the
 * other end instead: it is never restored into a live tournament automatically.
 * See `recoverableProgress`.
 */
export function clearLocalProgress(uid: string | null = null) {
  removeScoped(LOCAL_PROGRESS_KEY, uid);
}

/**
 * The local mirror, but only where offering it back is unambiguously right.
 *
 * Three conditions, all of them load-bearing:
 *   - the mirror names THIS tournament, so a copy of a different game can never
 *     be poured into this one;
 *   - it has players, so there is something to recover;
 *   - the caller has read the remote document and found its roster EMPTY.
 *
 * That last one is the whole safety argument. Where Firestore holds a real
 * roster it wins — unless the mirror is AHEAD of it (`mirrorIsAhead`): a reload
 * on a patchy connection, with the memory cache, drops writes that never left
 * the tab, and the saved game is then the older copy of the same night. Only when the cloud copy has nothing is the device's
 * copy the better of the two — which is exactly the shape a browser with
 * blocked writes leaves behind.
 *
 * And even then it is only OFFERED. Restoring automatically is what lost a game
 * before.
 */
export function recoverableProgress(
  dbTournamentId: string | null | undefined,
  remotePlayerCount: number,
  uid: string | null = null,
  remoteLog?: unknown,
): LocalProgress | null {
  if (!dbTournamentId) return null;
  try {
    const raw = readScoped(LOCAL_PROGRESS_KEY, uid);
    if (!raw) return null;
    const saved = JSON.parse(raw) as LocalProgress;
    if (saved?.dbTournamentId !== dbTournamentId) return null;
    if (!Array.isArray(saved.players) || saved.players.length === 0) return null;
    if (remotePlayerCount > 0 && !mirrorIsAhead(saved.nightLog, remoteLog)) return null;
    return saved;
  } catch {
    return null;
  }
}
