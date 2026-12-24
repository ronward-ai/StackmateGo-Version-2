import { useEffect, useMemo, useRef, useState } from 'react';
import { X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { seasonGameSlots, leagueResultsForGame, gameInSeason, type GameSlot } from '@/lib/seasonGames';
import { isGameDocumentKey } from '@/lib/seasonProgress';
import { GameRecord, ReopenConfirm, liveGameIdOf, loadLiveGame } from '@/components/TournamentHistoryDialog';
import type { CompletedTournament } from '@/types';
import { ordinal } from '@/lib/ordinal';
import { Button } from '@/components/ui/button';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { isDeadlineExceeded } from '@/lib/deadline';
import { toast } from '@/hooks/use-toast';

function shortDate(d: Date | null): string {
  return d ? d.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : '';
}

/**
 * The season's games as a segmented bar — the season panel's orange progress
 * bar, cut into one segment per game. Played games are orange and open that
 * night's results, Summary and Reopen underneath; tonight's game is outlined;
 * games still to come are uncoloured and are not controls at all (the
 * DirectorOnly rule: not mounted as a button, rather than disabled).
 *
 * Replaces History in league mode: a league night's history IS its season.
 * Standalone games, which have no season, keep the History button.
 */
export default function SeasonGameBar({
  season,
  leaguePlayers,
  currentGameId,
  history,
  currency,
  onReopen,
  onRemove,
  currentGameInPlay = false,
  loadGame = loadLiveGame,
  resultColumns,
  onSelectedChange,
}: {
  season: { id?: unknown; name?: string; numberOfGames?: number | null } | null | undefined;
  leaguePlayers: any[] | null | undefined;
  currentGameId?: string | null;
  history: CompletedTournament[];
  currency?: string;
  onReopen?: (tournamentId: string) => void;
  /** Take a game out of this season. Passed only on a console that holds control. */
  onRemove?: (gameId: string, seasonId: string, resultIds: string[]) => Promise<void>;
  currentGameInPlay?: boolean;
  loadGame?: (id: string) => Promise<Record<string, any> | null>;
  /** The console's current results columns — a past night draws with them. */
  resultColumns?: string[];
  /**
   * Told whether a past game's panel is open, so the page can step tonight's
   * own table aside: one game's results on screen at a time (reported: game 1
   * opened with game 2 underneath read as two results).
   */
  onSelectedChange?: (open: boolean) => void;
}) {
  const slots = useMemo(
    () => seasonGameSlots({
      seasonId: season?.id,
      numberOfGames: season?.numberOfGames,
      leaguePlayers,
      currentGameId,
    }),
    [season?.id, season?.numberOfGames, leaguePlayers, currentGameId],
  );
  const [selected, setSelected] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [removing, setRemoving] = useState<string | null>(null);
  // On a phone the panel opens below the fold; bring it into view.
  const panelRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!selected) return;
    const el = panelRef.current as (HTMLDivElement & { scrollIntoView?: (o: object) => void }) | null;
    if (el && typeof el.scrollIntoView === 'function') el.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [selected]);

  // Open means a PAST game's panel is showing. Tonight's game never opens one —
  // its results are the console's own table — so pressing it clears this.
  const panelOpen = !!slots.find(s => s.gameId === selected && s.state === 'played' && !s.tonight);
  useEffect(() => { onSelectedChange?.(panelOpen); }, [panelOpen, onSelectedChange]);
  useEffect(() => () => onSelectedChange?.(false), [onSelectedChange]);

  if (slots.length === 0) return null;

  const scheduled = season?.numberOfGames && season.numberOfGames > 0 ? season.numberOfGames : null;
  const slot = slots.find(s => s.gameId === selected && s.state === 'played' && !s.tonight) ?? null;
  // A night recorded before results carried their game's id has no document to
  // open and no History record to match — it shows the league's own rows.
  const slotDoc = slot && isGameDocumentKey(slot.gameId) ? slot.gameId : null;
  const record = slotDoc ? history.find(h => liveGameIdOf(h) === slotDoc) ?? null : null;
  const fallback = slot && !record
    ? leagueResultsForGame(leaguePlayers, slot.gameId!).map(r => ({ key: r.name, ...r }))
    : undefined;
  const current = slots.find(s => s.tonight);
  const removingSlot = slots.find(s => s.gameId === removing);
  const toRemove = removing ? gameInSeason(leaguePlayers, removing, season?.id) : [];
  const remove = async () => {
    if (!removing || !onRemove) return;
    const what = `Game ${removingSlot?.number}`;
    try {
      await onRemove(removing, String(season?.id), toRemove.map(r => r.resultId));
      setSelected(null);
      toast({ title: `${what} removed`, description: 'Its results are out of the league table.' });
    } catch (err) {
      console.error('Could not remove the game from the season:', err);
      toast(isDeadlineExceeded(err)
        ? { title: `${what} is still being removed`, description: 'The connection is slow. Keep this page open until it goes.' }
        : { title: `Could not remove ${what.toLowerCase()}`, description: 'Nothing was changed. Check the connection and try again.', variant: 'destructive' });
    }
  };

  const caption = slot
    ? `Game ${slot.number}${scheduled ? ` of ${scheduled}` : ''}${slot.playedAt ? ` · ${shortDate(slot.playedAt)}` : ''}`
    : current
      ? `Tonight is game ${current.number}${scheduled ? (current.beyond ? ` — beyond the ${scheduled} scheduled` : ` of ${scheduled}`) : ''}`
      : `${slots.filter(s => s.state === 'played').length}${scheduled ? ` of ${scheduled}` : ''} played`;

  /**
   * Each segment is a 28px touch target with the bar drawn inside it — the bar
   * itself was 8px tall and reported as clunky on a phone, which it was: too
   * small to tap. Played and tonight's games carry their number; games still to
   * come are unlabelled and are not controls at all.
   */
  const segment = (s: GameSlot) => {
    const isSelected = s.gameId !== null && s.gameId === selected && !s.tonight;
    // Tonight's game wears the clock's teal, so the number box of the night on
    // the console reads apart from the season's played (orange) games — asked
    // for once one game's results became one table at a time.
    const box = 'h-7 flex-1 min-w-[20px] rounded-md flex items-center justify-center font-mono text-caption transition-colors';
    if (s.state === 'played' && s.tonight) {
      return (
        <button
          key={`${s.number}-${s.gameId}`}
          type="button"
          data-slot="tonight-played"
          aria-label={`Game ${s.number} — tonight`}
          title={`Game ${s.number} — tonight, shown below`}
          // Its results are the console's own table under the bar, so pressing
          // it closes any past game rather than opening a second copy.
          onClick={() => setSelected(null)}
          className={cn(box, 'bg-teal-500/20 ring-1 ring-teal-400 text-teal-300 cursor-pointer hover:bg-teal-500/30')}
        >
          {s.number}
        </button>
      );
    }
    if (s.state === 'played') {
      const label = `Game ${s.number}${s.playedAt ? ` — ${shortDate(s.playedAt)}` : ''}`;
      return (
        <button
          key={`${s.number}-${s.gameId}`}
          type="button"
          aria-label={label}
          aria-pressed={isSelected}
          title={label}
          onClick={() => setSelected(isSelected ? null : s.gameId)}
          className={cn(
            box,
            'bg-primary text-primary-foreground hover:bg-primary/85 cursor-pointer',
            isSelected && 'ring-2 ring-primary ring-offset-2 ring-offset-background',
          )}
        >
          {s.number}
        </button>
      );
    }
    if (s.state === 'current') {
      return (
        <div
          key={`${s.number}-current`}
          data-slot="current"
          title={`Game ${s.number} — tonight`}
          className={cn(box, 'bg-teal-500/20 ring-1 ring-teal-400 text-teal-300')}
        >
          {s.number}
        </div>
      );
    }
    return <div key={`${s.number}-future`} data-slot="future" className={cn(box, 'bg-white/[0.07]')} />;
  };

  return (
    <div className="mb-4">
      <div className="flex justify-between items-baseline text-caption text-muted-foreground mb-1.5">
        <span className="font-mono">{caption}</span>
        {season?.name && <span className="truncate ml-3">{season.name}</span>}
      </div>
      <div className="flex flex-wrap gap-1 items-center py-1" role="group" aria-label="Games this season">
        {slots.map(segment)}
      </div>

      {slot && (
        <div ref={panelRef} className="mt-3 rounded-lg border border-border/40 p-3">
          <div className="flex items-center justify-between">
            <span className="text-label font-medium">
              Game {slot.number}{slot.playedAt ? ` · ${shortDate(slot.playedAt)}` : ''}
            </span>
            <button
              type="button"
              aria-label="Close"
              className="p-1 text-muted-foreground hover:text-foreground"
              onClick={() => setSelected(null)}
            >
              <X className="h-4 w-4" />
            </button>
          </div>
          <GameRecord
            key={slot.gameId!}
            gameId={slotDoc}
            entry={record}
            rows={fallback}
            currency={currency}
            onReopen={onReopen ? id => setConfirming(id) : undefined}
            loadGame={loadGame}
            resultColumns={resultColumns}
          />
          {onRemove && (
            <Button variant="ghost" size="sm" className="px-2 -ml-2 text-destructive hover:text-destructive"
              onClick={() => setRemoving(slot.gameId)}>
              Remove from this season
            </Button>
          )}
        </div>
      )}

      <AlertDialog open={!!removing} onOpenChange={o => { if (!o) setRemoving(null); }}>
        <AlertDialogContent className="max-h-[85vh] overflow-y-auto">
          <AlertDialogHeader>
            <AlertDialogTitle>Remove game {removingSlot?.number} from {season?.name ?? 'this season'}?</AlertDialogTitle>
            <AlertDialogDescription>
              {toRemove.length === 1 ? 'This result comes' : `These ${toRemove.length} results come`} out of the league table
              for good, with the points and money. No other game changes. This cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <ul className="text-label space-y-1" data-testid="results-to-remove">
            {toRemove.map(r => (
              <li key={r.resultId} className="flex justify-between gap-3">
                <span className="truncate">{r.position ? `${ordinal(r.position)} ` : ''}{r.name}</span>
                <span className="font-mono text-muted-foreground">{r.points} pts</span>
              </li>
            ))}
          </ul>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => void remove()}>Remove game {removingSlot?.number}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ReopenConfirm
        name={`game ${slots.find(s => s.gameId === confirming)?.number ?? ''}`.trim()}
        open={!!confirming}
        currentGameInPlay={currentGameInPlay}
        onCancel={() => setConfirming(null)}
        onConfirm={() => {
          if (confirming && onReopen) onReopen(confirming);
          setConfirming(null);
        }}
      />
    </div>
  );
}
