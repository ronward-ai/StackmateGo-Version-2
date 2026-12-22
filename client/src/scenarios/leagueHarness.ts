/**
 * A league that lives in memory, for scenario tests that play whole nights in
 * sequence (October 2026, after a new season's standings listed every past
 * player on 0 games — a bug no single-function test could see, because it only
 * appears once one season has ended and the next has begun).
 *
 * WHAT IS REAL: every DECISION. The night is played through the real
 * `useTournament` hook by the caller; the recorder's choices come from the real
 * `removalsDue` / `recordsDue` / `recordedForGame`; what each player put in and
 * collected from `recordedStatsFor` and `prizePoolFor`; points from the real
 * `pointsFor`; who-is-who from `findPlayerByName` / `alreadyRecorded` /
 * `resultsToWithdraw`; and the standings from `standingsFromDocs` +
 * `seasonRoster` + `compareStandings` — the same functions the screens use.
 *
 * WHAT IS A STAND-IN: Firestore (two arrays here), and the LOOP in
 * `PokerTimer`'s `syncLeagueResults` plus `useLeague`'s two writers, which are
 * mirrored below line for line because they live inside a page effect and a
 * Firebase hook. If either of those changes shape, change this with it.
 */
import { unconfirmedClaims, removalsDue, renamesDue, renameKey, recordsDue, recordedForGame, recordedStatsForGame, statsOfPlayer, type RecordedStats, findPlayerByName, alreadyRecorded, resultsToWithdraw, seasonForRecording, misfiledDue, samePerson, othersIn, moneyDue, playedAtFor, claimAfterFailure, type OtherNames } from '@/lib/leagueRecorder';
import { standingsFromDocs } from '@/lib/leagueStandings';
import { seasonRoster } from '@/lib/playerSeason';
import { compareStandings, bestFinishOf } from '@/lib/standingsOrder';
import { recordedStatsFor, buyInOf, investedIn } from '@/lib/resultStats';
import { prizePoolFor } from '@/lib/prizePool';
import { pointsFor } from '@/lib/points';
import { duplicateResultsOnMerge } from '@/lib/leaguePlayerRename';
import { nameKey } from '@/lib/leagueRecorder';
import type { PointsFormula } from '@/types/leagueSettings';

export interface StoredResult {
  id: string;
  leaguePlayerId: string;
  tournamentId: string;
  seasonId: string | null;
  position: number;
  totalPlayers: number;
  points: number;
  knockouts: number;
  prizeMoney: number;
  buyIn: number;
  rebuys: number;
  reEntries: number;
  addons: number;
  bountyWinnings: number;
  rebuyAmount: number;
  addonAmount: number;
  createdAt: string;
}

export function createLeague(formula: PointsFormula = { type: 'linear', baseMultiplier: 10, winnerMultiplier: 1 }) {
  const playerDocs: { id: string; name: string; aliases?: string[] }[] = [];
  const results: StoredResult[] = [];
  let seq = 0;
  /** This tab's memory (PokerTimer's processedEliminationsRef). A new tab, or a reload, starts empty. */
  let memory = new Map<string, number>();
  let claimedAt = new Map<string, number>();
  /** The harness clock (ms), for the claim-confirm window. */
  let now = Date.UTC(2026, 9, 1, 20);
  /** When true, the next write "lands" only locally and is then lost — a bad network. */
  let loseNextWrite = false;
  /** A dead connection: writes are queued and visible locally, and miss their deadline. */
  let stalled = false;
  let statsMemory = new Map<string, RecordedStats>();
  let withdrawnRenames = new Set<string>();
  let moneySent = new Map<string, number>();
  let played: { gameId: string; at: number } | null = null;

  const standings = () => standingsFromDocs(playerDocs, results);
  /** What the recorder's snapshot shows — the live data, or a frozen copy that LAGS it. */
  let frozen: StoredResult[] | null = null;
  const snapshot = () => standingsFromDocs(playerDocs, frozen ?? results);

  /** useLeague.recordResultByName, mirrored. */
  function recordResultByName(
    name: string, position: number, totalPlayers: number, knockouts: number, prizeMoney: number,
    buyIn: number, gameId: string, seasonId: string | null, allowReplace: boolean,
    stats: ReturnType<typeof recordedStatsFor> & { prizePool?: number; others?: OtherNames; playedAt?: number | null },
  ) {
    let target: { id: string } | undefined = findPlayerByName(standings(), name, stats.others) ?? findPlayerByName(playerDocs, name, stats.others);
    if (!target) {
      target = { id: `lp${++seq}` };
      playerDocs.push({ id: target.id, name: name.trim() });
    }
    if (!allowReplace && alreadyRecorded(playerDocs, results, name, gameId, [target.id], stats.others)) return 'already' as const;
    if (loseNextWrite) { loseNextWrite = false; return 'written' as const; } // acknowledged locally, never saved
    const costs = { buyIn, rebuys: stats.rebuys, addons: stats.addons, rebuyAmount: stats.rebuyAmount, addonAmount: stats.addonAmount };
    const points = pointsFor(formula, position, totalPlayers, knockouts, buyInOf(costs), investedIn(costs),
      stats.prizePool ?? buyInOf(costs) * totalPlayers);
    // useLeague writes ONE document per player per game, in the same step taking
    // away any other this person has for it.
    for (const old of resultsToWithdraw(playerDocs, results, name, gameId, stats.others)) results.splice(results.indexOf(old), 1);
    results.push({
      id: `r${++seq}`, leaguePlayerId: String(target.id), tournamentId: gameId, seasonId,
      position, totalPlayers, points, knockouts, prizeMoney, buyIn,
      rebuys: stats.rebuys, reEntries: stats.reEntries, addons: stats.addons,
      bountyWinnings: stats.bountyWinnings, rebuyAmount: stats.rebuyAmount, addonAmount: stats.addonAmount,
      createdAt: new Date(stats.playedAt ?? now + seq).toISOString(),
    });
    return stalled ? 'late' as const : 'written' as const;
  }

  /** useLeague.removeTournamentResultForPlayer, mirrored. */
  function removeResultForPlayer(name: string, gameId: string, others?: OtherNames) {
    for (const doomed of resultsToWithdraw(playerDocs, results, name, gameId, others)) {
      results.splice(results.indexOf(doomed), 1);
    }
  }

  /**
   * One pass of PokerTimer's syncLeagueResults, mirrored. The page runs it on
   * every roster change; scenario tests call it after each step that matters.
   *
   * `seasonId` is the GAME's stored season (`settings.seasonId`), and
   * `displaySeasonId` the one on screen — the page's two sources, in its order.
   */
  function sync(state: { players: any[]; prizeStructure?: any }, gameId: string, seasonId: string | null, displaySeasonId: string | null = null) {
    const players = state.players || [];
    const active = players.filter(p => p.isActive !== false);
    const isFinished = active.length <= 1 && players.length > 1;
    const others = othersIn(players);
    const cloud = recordedForGame(snapshot(), gameId, others);
    const playedAt = playedAtFor({ results: frozen ?? results, gameId, nightLog: null, remembered: played?.gameId === gameId ? played.at : null, now });
    played = playedAt ? { gameId, at: playedAt } : null;
    for (const id of unconfirmedClaims({ players, memory, claimedAt, cloud, now })) { memory.delete(id); claimedAt.delete(id); }
    for (const { player, formerName } of renamesDue(players, cloud, withdrawnRenames, (a, b) => samePerson(standings(), a, b))) {
      removeResultForPlayer(formerName, gameId, others);
      withdrawnRenames.add(renameKey(player.id, formerName));
      memory.set(player.id, 0); statsMemory.delete(player.id);
    }
    const { back, moved, changed } = removalsDue(players, memory, cloud,
      { memory: statsMemory, cloud: recordedStatsForGame(snapshot(), gameId, others) });
    for (const p of [...back, ...moved, ...changed]) {
      removeResultForPlayer(p.name, gameId, others); memory.set(p.id, 0); statsMemory.delete(p.id);
    }
    const recordingSeason = seasonForRecording(seasonId, displaySeasonId);
    if (!recordingSeason) return;
    for (const r of misfiledDue(results, gameId, seasonId)) r.seasonId = String(seasonId);
    for (const m of moneyDue({ players, playerDocs, results: frozen ?? results, gameId, skip: id => memory.get(id) === 0, sent: moneySent })) {
      moneySent.set(m.resultId, m.prizeMoney);
      const r = results.find(x => x.id === m.resultId); if (r) r.prizeMoney = m.prizeMoney;
    }
    for (const p of recordsDue(players, memory, cloud, isFinished)) {
      const previousClaim = memory.get(p.id);
      const replacing = previousClaim === 0;
      memory.set(p.id, p.position);
      claimedAt.set(p.id, now);
      statsMemory.set(p.id, statsOfPlayer(p));
      const outcome = recordResultByName(p.name, p.position, players.length, p.knockouts || 0, p.prizeMoney || 0,
        state.prizeStructure?.buyIn ?? 10, gameId, recordingSeason, replacing,
        { ...recordedStatsFor(p, state.prizeStructure), prizePool: prizePoolFor(players, state.prizeStructure).net, others, playedAt });
      if (outcome === 'late') {
        const claim = claimAfterFailure(previousClaim, true);
        if (claim === undefined) memory.delete(p.id); else memory.set(p.id, claim);
        claimedAt.delete(p.id);
      } else if (outcome !== 'written') { if (replacing) memory.set(p.id, 0); else memory.delete(p.id); claimedAt.delete(p.id); }
    }
  }

  /** useLeague.renameLeaguePlayer, mirrored: the season card's rename, and its merge. */
  function renamePlayer(current: string, next: string) {
    const ids = playerDocs.filter(p => nameKey(p.name) === nameKey(current)).map(p => p.id);
    const targetIds = playerDocs.filter(p => nameKey(p.name) === nameKey(next) && !ids.includes(p.id)).map(p => p.id);
    if (targetIds.length) {
      for (const r of duplicateResultsOnMerge(results, ids, targetIds)) results.splice(results.indexOf(r), 1);
    }
    for (const d of playerDocs) if (ids.includes(d.id)) {
      if (nameKey(d.name) !== nameKey(next)) d.aliases = Array.from(new Set([...(d.aliases ?? []), d.name]));
      d.name = next.trim();
    }
  }

  /** A reload or a second tab: the page's in-memory claims are gone. */
  function forgetTab() { memory = new Map(); claimedAt = new Map(); statsMemory = new Map(); withdrawnRenames = new Set(); moneySent = new Map(); played = null; }
  /** Move the harness clock on. */
  function advance(ms: number) { now += ms; }
  /** The recorder's snapshot stops moving (it lags the writes) until thawed. */
  function freezeSnapshot() { frozen = results.map(r => ({ ...r })); }
  function thawSnapshot() { frozen = null; }
  /** The next result write is lost after being acknowledged locally (a bad network). */
  function loseNext() { loseNextWrite = true; }

  /** Turn the dead connection on or off. */
  function stall(on: boolean) { stalled = on; }

  /** The standings table for a season, in the order the screen draws it. */
  function table(seasonId: string) {
    return seasonRoster(standings(), seasonId)
      .map((p: any) => ({
        name: p.name as string,
        games: p.tournamentResults.length as number,
        points: p.tournamentResults.reduce((s: number, r: any) => s + (r.points || 0), 0) as number,
        bestFinish: bestFinishOf(p.tournamentResults),
      }))
      .sort(compareStandings);
  }

  return { playerDocs, results, standings, sync, forgetTab, table, removeResultForPlayer, recordResultByName, renamePlayer, advance, loseNext, stall, freezeSnapshot, thawSnapshot };
}
