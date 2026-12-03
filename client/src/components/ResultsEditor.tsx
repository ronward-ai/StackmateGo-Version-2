import { useMemo, useState } from 'react';
import { PencilLine, Plus, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import {
  Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger,
} from '@/components/ui/dialog';
import { ordinal } from '@/lib/ordinal';
import {
  editRowsFrom, validateEdit, editWarnings, knockoutsFrom, bustKindsOffered,
  type EditRow, type EditablePlayer, type BustThen,
} from '@/lib/resultsEdit';

const THEN_LABEL: Record<BustThen, string> = { rebuy: 'Rebuy', reEntry: 'Re-entry', out: 'Out' };
const selectClass = 'h-8 rounded-md border border-border bg-background px-2 text-label';

/**
 * The results editor — `lib/resultsEdit.ts` owns every rule; this only draws
 * the draft. A night is each player's busts: who knocked them out each time
 * and what followed. Knockouts are shown, never typed, because they are
 * counted from the busts. Nothing is touched until Save.
 */
export default function ResultsEditor({
  players,
  prizeStructure,
  isRunning = false,
  nameSuggestions = [],
  onSave,
}: {
  players: EditablePlayer[];
  prizeStructure?: { enableBounties?: boolean; bountyType?: string; allowRebuys?: boolean; allowReEntry?: boolean } | null;
  isRunning?: boolean;
  /**
   * Names the director can pick when correcting one — in a league game, the
   * league's players, so a regular's exact spelling is one tap away. Reported:
   * a regular added misspelt showed up as a stranger in the standings.
   */
  nameSuggestions?: readonly string[];
  onSave: (rows: EditRow[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [rows, setRows] = useState<EditRow[]>([]);

  const errors = useMemo(() => validateEdit(rows), [rows]);
  const warnings = useMemo(() => editWarnings(rows, prizeStructure), [rows, prizeStructure]);
  const kos = useMemo(() => knockoutsFrom(rows), [rows]);
  // Only what this game's structure allows (lib/resultsEdit.ts, bustKindsOffered).
  const offered = bustKindsOffered(prizeStructure);

  const update = (id: string, change: (r: EditRow) => EditRow) =>
    setRows(rs => rs.map(r => (r.id === id ? change(r) : r)));

  const setPlace = (id: string, value: string) => update(id, r => {
    const place = value === '' ? null : Number(value);
    const earlier = r.busts.filter(b => b.then !== 'out');
    const out = r.busts.find(b => b.then === 'out');
    // A finisher other than the winner was knocked out by somebody; nobody else was.
    const busts = place !== null && place !== 1 ? [...earlier, out ?? { by: null, then: 'out' as const }] : earlier;
    return { ...r, place, busts };
  });

  const n = rows.length;

  return (
    <Dialog
      open={open}
      onOpenChange={o => {
        setOpen(o);
        if (o) setRows(editRowsFrom(players));
      }}
    >
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="gap-1.5">
          <PencilLine className="h-3.5 w-3.5" />
          Edit results
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[640px]">
        <DialogHeader>
          <DialogTitle>Edit results</DialogTitle>
          <DialogDescription>
            Set each player's place and every time they were knocked out — who did it, and whether
            they rebought, re-entered or were out. Knockouts are counted from these. A misspelt name
            can be corrected here too; in a league game the result moves with it.
          </DialogDescription>
        </DialogHeader>

        {isRunning && (
          <p className="text-label text-amber-400">
            The clock is running. Saving changes the game as it is being played.
          </p>
        )}

        {nameSuggestions.length > 0 && (
          <datalist id="results-editor-names">
            {nameSuggestions.map(n => <option key={n} value={n} />)}
          </datalist>
        )}

        <div className="max-h-[55vh] overflow-y-auto space-y-2 pr-1">
          {rows.map(r => (
            <div key={r.id} className="rounded-lg border border-border/40 p-3" data-row={r.name}>
              <div className="flex items-center justify-between gap-3">
                <input
                  aria-label={`Name of ${r.name || 'player'}`}
                  className="min-w-0 flex-1 bg-transparent font-medium rounded-md border border-transparent px-1.5 py-1 hover:border-border focus:border-primary focus:outline-none"
                  value={r.name}
                  list={nameSuggestions.length ? 'results-editor-names' : undefined}
                  onChange={e => { const name = e.target.value; update(r.id, row => ({ ...row, name })); }}
                />
                <div className="flex items-center gap-3 flex-shrink-0">
                  <span className="text-caption text-muted-foreground font-mono">{kos.get(r.id) ?? 0} KO</span>
                  <select
                    aria-label={`${r.name}'s place`}
                    className={selectClass}
                    value={r.place ?? ''}
                    onChange={e => setPlace(r.id, e.target.value)}
                  >
                    <option value="">Still in</option>
                    {Array.from({ length: n }, (_, i) => i + 1).map(p => (
                      <option key={p} value={p}>{ordinal(p)}</option>
                    ))}
                  </select>
                </div>
              </div>

              {r.busts.length > 0 && (
                <ol className="mt-2 space-y-1.5">
                  {r.busts.map((b, i) => (
                    <li key={i} className="flex items-center gap-2 text-label">
                      <span className="text-muted-foreground w-24 flex-shrink-0">Busted by</span>
                      <select
                        aria-label={`${r.name} bust ${i + 1} hitman`}
                        className={selectClass}
                        value={b.by ?? ''}
                        onChange={e => update(r.id, row => ({
                          ...row,
                          busts: row.busts.map((x, j) => (j === i ? { ...x, by: e.target.value || null } : x)),
                        }))}
                      >
                        <option value="">Unknown</option>
                        {rows.filter(o => o.id !== r.id).map(o => (
                          <option key={o.id} value={o.id}>{o.name}</option>
                        ))}
                      </select>
                      <span className="text-muted-foreground">then</span>
                      {(() => {
                        // What the structure allows, plus whatever this bust already is — a
                        // night recorded before the structure changed keeps its re-entry.
                        const kinds = b.then === 'out' ? [] : Array.from(new Set([...offered, b.then]));
                        return b.then === 'out' || kinds.length < 2 ? (
                        <span>{THEN_LABEL[b.then]}</span>
                      ) : (
                        <select
                          aria-label={`${r.name} bust ${i + 1} then`}
                          className={selectClass}
                          value={b.then}
                          onChange={e => update(r.id, row => ({
                            ...row,
                            busts: row.busts.map((x, j) => (j === i ? { ...x, then: e.target.value as BustThen } : x)),
                          }))}
                        >
                          {kinds.map(k => <option key={k} value={k}>{THEN_LABEL[k]}</option>)}
                        </select>
                      );
                      })()}
                      {b.then !== 'out' && (
                        <button
                          type="button"
                          aria-label={`Remove ${r.name}'s ${THEN_LABEL[b.then].toLowerCase()}`}
                          className="p-1 text-muted-foreground hover:text-destructive"
                          onClick={() => update(r.id, row => ({ ...row, busts: row.busts.filter((_, j) => j !== i) }))}
                        >
                          <X className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </li>
                  ))}
                </ol>
              )}

              <div className="mt-2 flex gap-2">
                {offered.map(kind => (
                  <Button
                    key={kind}
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="h-7 gap-1 text-caption"
                    onClick={() => update(r.id, row => {
                      // Earlier busts go before the final one.
                      const earlier = row.busts.filter(b => b.then !== 'out');
                      const out = row.busts.filter(b => b.then === 'out');
                      return { ...row, busts: [...earlier, { by: null, then: kind }, ...out] };
                    })}
                  >
                    <Plus className="h-3 w-3" /> {THEN_LABEL[kind]}
                  </Button>
                ))}
              </div>
            </div>
          ))}
        </div>

        {errors.length > 0 && (
          <ul className="text-label text-destructive space-y-0.5" aria-label="Problems">
            {errors.map(e => <li key={e}>{e}</li>)}
          </ul>
        )}
        {warnings.length > 0 && (
          <ul className="text-label text-amber-400 space-y-0.5">
            {warnings.map(w => <li key={w}>{w}</li>)}
          </ul>
        )}

        <DialogFooter>
          <Button variant="outline" onClick={() => setOpen(false)}>Cancel</Button>
          <Button
            disabled={errors.length > 0}
            onClick={() => {
              onSave(rows);
              setOpen(false);
            }}
          >
            Save results
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

