import { useState } from 'react';
import { isLeagueTournament } from '@/lib/tournamentMode';
import { ordinal } from '@/lib/ordinal';
import { currencyOf } from '@/lib/currency';
import { Card, CardContent } from "@/components/ui/card";
import { ChevronDown, ChevronUp, Trophy, Users, Coins, RefreshCw, Zap, LogIn } from 'lucide-react';
import { FieldStrip, DetailGrid, DetailGroup, DetailRow } from '@/components/InfoDetails';
import { cn } from "@/lib/utils";
import { isUnlimited } from '@/lib/entryLimits';
import { gameIsOver, winnerOf } from '@/lib/gameOver';
import { fieldStats, shortChips } from '@/lib/fieldStats';
import { countEntries, payoutTable, prizePoolFor } from '@/lib/prizePool';
import { bountyTakeFor } from '@/lib/resultStats';
import { withNormalisedPayouts } from '@/lib/payoutTemplates';
import { seasonLine } from '@/lib/seasonProgress';


export default function ParticipantTournamentInfoCard({ tournament }: { tournament: any }) {
  const [isExpanded, setIsExpanded] = useState(true);

  const isLeagueMode = isLeagueTournament(tournament);
  const seasonName = tournament.settings?.seasonName as string | undefined;
  const gameNumber = tournament.settings?.gameNumber as number | undefined;
  // No count means no count: `|| 12` printed "Game 4 of 12" for a season that
  // never set one (October audit, M9). gameProgressLabel already handles none.
  const totalGames = (tournament.settings?.numberOfGames as number | undefined) || undefined;

  const sym = currencyOf(tournament.settings);
  // Normalised on read, as the console's two load paths are: a structure saved
  // before the default was corrected keeps its percentages in `structure`, and
  // this panel read `manualPayouts` raw, so those games showed players no
  // payouts at all (October audit, correctness debt — the fix had landed in a
  // dead block in the participant view instead).
  const p = withNormalisedPayouts(tournament.prizeStructure || {}) as any;
  const buyIn = p.buyIn || 0;
  const rebuyAmt = p.rebuyAmount || 0;
  const addonAmt = p.addonAmount || 0;
  const rakeType = p.rakeType || 'percentage';
  const rakePct = p.rakePercentage || 0;

  const players = tournament.players || [];
  const { totalRebuys, totalAddons, totalReEntries } = countEntries(players);

  const { rake, net: pool } = prizePoolFor(players, p);

  const startChips = p.startingChips || 10000;
  // Who is left, the average stack and the pool — one derivation, shared with
  // the clock's strip (lib/fieldStats.ts).
  const field = fieldStats(players, p);
  // The FOURTH copy of a check that could never be true: at the end of a game
  // every player is inactive, the winner included, so counting active players
  // gives zero and this card had never once appeared on a player's phone. Same
  // one line the console's identical card uses — see lib/gameOver.ts.
  const winner = gameIsOver(players) ? winnerOf(players) : null;

  return (
    <Card className="card-glass rounded-xl">
      <CardContent className="p-5">

        {/* Header */}
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <Trophy className="h-4 w-4 text-primary" />
            <span className="text-sm font-semibold text-foreground uppercase tracking-wide">Tournament Info</span>
          </div>
          <button
              type="button"
              onClick={() => setIsExpanded(v => !v)}
              aria-expanded={isExpanded}
              aria-label={isExpanded ? 'Collapse tournament info' : 'Expand tournament info'}
              className="-m-2 flex h-9 w-9 items-center justify-center rounded-md hover:bg-muted/50"
            >
            {isExpanded
              ? <ChevronUp className="h-4 w-4 text-muted-foreground" />
              : <ChevronDown className="h-4 w-4 text-muted-foreground" />}
          </button>
        </div>
        {isLeagueMode && gameNumber != null && (
          <span className="text-xs font-medium text-primary mt-1 block">
            {seasonLine({ seasonName, gameNumber, numberOfGames: totalGames })}
          </span>
        )}

        {isExpanded && (
          <div className="mt-4 space-y-3">

            {/* Winner */}
            {winner && (
              <div className="p-3 rounded-lg bg-gold/10 border border-gold/30 text-center">
                <div className="text-gold font-bold text-lg flex items-center justify-center gap-2">
                  <Trophy className="h-5 w-5" />
                  {winner.name}
                </div>
                <div className="text-xs text-gold mt-0.5">Tournament Winner</div>
              </div>
            )}

            {/* The headline figures, as an inline strip rather than three boxes. */}
            <FieldStrip
              items={[
                { value: field.active, label: field.eliminated > 0 ? `of ${players.length} active` : 'players' },
                pool > 0 && { value: `${sym}${pool.toLocaleString()}`, label: 'prize pool', tone: 'money' },
                field.averageStack > 0 && { value: shortChips(field.averageStack), label: 'avg stack' },
              ]}
            />

            {/* Payouts */}
            {p.manualPayouts && p.manualPayouts.length > 0 && pool > 0 && (
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <Trophy className="h-3.5 w-3.5 text-gold" />
                  <span className="text-xs font-semibold uppercase tracking-wide text-gold">Payouts</span>
                </div>
                <div className="space-y-1.5">
                  {p.manualPayouts.map((po: any, i: number) => {
                    const amount = payoutTable(pool, p.manualPayouts, p.oddUnitsToFirst)[i];
                    const finisher = players.find((pl: any) => pl.position === i + 1);
                    const bountyBonus = (() => {
                      // One derivation, shared with the results table and the
                      // league recorder — see lib/resultStats.ts. This panel and
                      // the row beside it disagreeing about one night is the
                      // fault that file exists to end.
                      return bountyTakeFor(finisher, p).money;
                    })();
                    const total = amount + bountyBonus;
                    return (
                      <div key={i} className={cn(
                        "flex items-center justify-between rounded-lg px-3 py-2",
                        i === 0 ? "bg-gold/10 border border-gold/20"
                        : i === 1 ? "bg-silver/10 border border-silver/20"
                        : "bg-background/20"
                      )}>
                        <div className="flex items-center gap-2 text-sm">
                          <span className={cn("font-semibold w-7",
                            i === 0 ? "text-gold" : i === 1 ? "text-silver" : i === 2 ? "text-bronze" : "text-muted-foreground"
                          )}>
                            {ordinal(i + 1)}
                          </span>
                          {finisher
                            ? <span className="text-foreground font-medium">{finisher.name}</span>
                            : <span className="text-muted-foreground">{po.percentage}%</span>}
                        </div>
                        <div className="text-right">
                          <span className="font-mono font-bold text-money text-sm">{sym}{total.toLocaleString()}</span>
                          {bountyBonus > 0 && (
                            <div className="text-xs text-muted-foreground">{sym}{amount} + {sym}{bountyBonus} bounty</div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            )}

            {/* The night's details, as plain groups (components/InfoDetails), the
                same component the director's card draws. */}
            <DetailGrid>
              <DetailGroup icon={Users} title="Players">
                <DetailRow label="Registered" value={players.length} />
                <DetailRow label="Active" value={field.active} />
                {field.eliminated > 0 && <DetailRow label="Eliminated" value={field.eliminated} />}
              </DetailGroup>

              <DetailGroup icon={Coins} title="Prize Pool">
                <DetailRow label={`Buy-in ×${players.length}`} value={`${sym}${(buyIn * players.length).toLocaleString()}`} />
                {totalRebuys > 0 && <DetailRow label={`Rebuys (${totalRebuys}×)`} value={`${sym}${(rebuyAmt * totalRebuys).toLocaleString()}`} />}
                {/* The pool counts every re-entry at the buy-in; without this line the
                    breakdown did not add up to its own total (October audit, M17). */}
                {totalReEntries > 0 && <DetailRow label={`Re-entries (${totalReEntries}×)`} value={`${sym}${(buyIn * totalReEntries).toLocaleString()}`} />}
                {totalAddons > 0 && <DetailRow label={`Add-ons (${totalAddons}×)`} value={`${sym}${(addonAmt * totalAddons).toLocaleString()}`} />}
                {rake > 0 && <DetailRow label={`House fee${rakeType === 'percentage' ? ` (${rakePct}%)` : ''}`} value={`${sym}${rake.toLocaleString()}`} />}
                <DetailRow label="Total" value={`${sym}${pool.toLocaleString()}`} highlight />
              </DetailGroup>

              <DetailGroup icon={Zap} title="Chips">
                <DetailRow label="Starting Stack" value={startChips.toLocaleString()} />
                {field.averageStack > 0 && <DetailRow label="Average Stack" value={field.averageStack.toLocaleString()} highlight />}
              </DetailGroup>

              {p.allowRebuys && (
                <DetailGroup icon={RefreshCw} title="Rebuys">
                  <DetailRow label="Cost" value={`${sym}${p.rebuyAmount || 0}`} />
                  <DetailRow label="Chips" value={(p.rebuyChips || 10000).toLocaleString()} />
                  <DetailRow label="Used" value={totalRebuys} />
                </DetailGroup>
              )}

              {p.allowReEntry && (
                <DetailGroup icon={LogIn} title="Re-entries">
                  <DetailRow label="Cost" value={`${sym}${p.rebuyAmount || buyIn}`} />
                  {!isUnlimited(p.maxReEntries) && <DetailRow label="Max / player" value={p.maxReEntries} />}
                  <DetailRow label="Used" value={totalReEntries} />
                </DetailGroup>
              )}

              {p.allowAddons && (
                <DetailGroup icon={Coins} title="Add-ons">
                  <DetailRow label="Cost" value={`${sym}${p.addonAmount || 0}`} />
                  <DetailRow label="Chips" value={(p.addonChips || 10000).toLocaleString()} />
                  <DetailRow label="Used" value={totalAddons} />
                </DetailGroup>
              )}

              {p.enableBounties && p.bountyAmount > 0 && (
                <DetailGroup icon={Trophy} title="Bounties">
                  <DetailRow label="Type" value={p.bountyType === 'progressive' ? 'Progressive (PKO)' : 'Standard'} />
                  <DetailRow label="Bounty" value={`${sym}${p.bountyAmount || 0}`} />
                </DetailGroup>
              )}
            </DetailGrid>

          </div>
        )}

      </CardContent>
    </Card>
  );
}
