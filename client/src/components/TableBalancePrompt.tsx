import { useEffect, useState } from 'react';
import { MousePointerClick, Scale, Shuffle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle,
} from '@/components/ui/dialog';
import { imbalance, imbalanceKey, shouldAskToBalance } from '@/lib/tableBalance';
import { randomFreeSeat, tablesOf } from '@/lib/seating';

/**
 * "The tables are uneven" — asked from wherever the director is standing.
 *
 * It lived inside `TablesSection`, the SEATING TAB, and inactive tabs are
 * unmounted. So a director knocking players out from the Players tab was never
 * asked, and opening Seating afterwards seeded the imbalance as already
 * dismissed: driven, tables reached 7 v 3 in silence (December audit, D3). It is
 * `FinalTablePrompt`'s old fault, left in its neighbour, and has the same cure.
 *
 * Open is DERIVED, not stored. A flag that both suppresses an effect and is
 * watched by it is what once made "Ignore for now" impossible to press.
 */
interface TableBalancePromptProps {
  tournament: ReturnType<typeof import('@/hooks/useTournament').useTournament>;
  /** The rebuy offer or the final-table prompt is up: one question at a time. */
  standDown?: boolean;
  /** Another device is driving. It keeps watching, so taking control is silent. */
  readOnly?: boolean;
  /** The director is moving players by hand on the Seating tab. */
  moveMode?: boolean;
  /** Manual: go to the Seating tab with Move Players switched on. */
  onManual: () => void;
}

export default function TableBalancePrompt({
  tournament, standDown = false, readOnly = false, moveMode = false, onManual,
}: TableBalancePromptProps) {
  const { state, updatePlayers, shouldPromptForFinalTable, tableBreakDue } = tournament;
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);

  const current = imbalance(state.players);
  const key = imbalanceKey(current);

  // Evened out: whatever was waved away has been answered, so the same gap
  // arising again later is a new question.
  // While read-only, latch to what is already true (see FinalTablePrompt).
  useEffect(() => {
    if (key === null || readOnly) setDismissedKey(key);
  }, [key, readOnly]);

  const asking = !readOnly && shouldAskToBalance({
    current,
    dismissedKey,
    otherPromptOpen: standDown,
    moveMode,
    finalTableDue: shouldPromptForFinalTable(),
    breakDue: tableBreakDue() !== null,
  });
  if (!asking || !current) return null;

  const { numberOfTables, seatsPerTable, tableNames } = tablesOf(state.settings);
  const nameOf = (i: number) => (i < numberOfTables && tableNames?.[i]) || `Table ${i + 1}`;
  const at = (table: number) => state.players.filter(
    p => p.seated && p.isActive !== false && p.tableAssignment?.tableIndex === table,
  );
  const movable = at(current.overloadedTable);
  const dismiss = () => setDismissedKey(key);

  const moveRandom = () => {
    const player = movable[Math.floor(Math.random() * movable.length)];
    const seat = randomFreeSeat(state.players, [current.underloadedTable], seatsPerTable);
    if (!player || !seat) { dismiss(); return; }
    updatePlayers(state.players.map(p => (p.id === player.id ? { ...p, tableAssignment: seat } : p)));
  };

  return (
    <Dialog open onOpenChange={open => { if (!open) dismiss(); }}>
      <DialogContent className="sm:max-w-[440px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Scale className="h-4 w-4 text-amber-400" />
            Table Imbalance
          </DialogTitle>
          <DialogDescription>
            {`${nameOf(current.overloadedTable)} has ${movable.length} players vs ${at(current.underloadedTable).length} at ${nameOf(current.underloadedTable)}`}
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-3 py-2">
          <Button variant="outline" className="w-full justify-start h-auto p-4" onClick={moveRandom}>
            <div className="text-left">
              <div className="font-medium flex items-center gap-2">
                <Shuffle className="h-4 w-4" />
                Random — move a random player
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">Let the app pick who moves</div>
            </div>
          </Button>
          <Button variant="outline" className="w-full justify-start h-auto p-4" onClick={onManual}>
            <div className="text-left">
              <div className="font-medium flex items-center gap-2">
                <MousePointerClick className="h-4 w-4" />
                Manual — choose who moves
              </div>
              <div className="text-xs text-muted-foreground mt-0.5">Opens Seating with Move Players on</div>
            </div>
          </Button>
        </div>
        <Button variant="ghost" className="w-full text-muted-foreground" onClick={dismiss}>
          Ignore for now
        </Button>
      </DialogContent>
    </Dialog>
  );
}
