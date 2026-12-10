import { Fragment, useState } from "react";
import BlindGeneratorDialog from "@/components/BlindGeneratorDialog";
import { colourUps, colourUpLabel } from "@/lib/chipSet";
import type { BlindLevel } from "@/types";
import { blindLevelNumber } from '@/lib/announcements';
import { commitNumber, isDraftNumber } from '@/lib/numberField';
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { SettingRow, SettingsGroup } from "@/components/ui/setting-row";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { cn } from "@/lib/utils";
import { useToast } from "@/hooks/use-toast";
import { useTournamentTemplates } from "@/hooks/useTournamentTemplates";
import { useAuth } from "@/hooks/useAuth";
import {
  Dialog, DialogContent, DialogDescription,
  DialogFooter, DialogHeader, DialogTitle
} from "@/components/ui/dialog";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription,
  AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
  AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import {
  Select, SelectContent, SelectItem,
  SelectTrigger, SelectValue
} from "@/components/ui/select";
import { ListOrdered, Coffee, Coins, Plus, Clock, Save, BookmarkPlus, Layers, Wand2, X } from "lucide-react";

interface BlindLevelsSectionProps {
  tournament: ReturnType<typeof import('@/hooks/useTournament').useTournament>;
}

const TEMPLATES: Record<string, { label: string; duration: number; blinds: [number,number][] }> = {
  'hyper-turbo': { label: 'Hyper Turbo (5 min)', duration: 300,  blinds: [[10,20],[20,40],[30,60],[50,100],[100,200],[150,300],[200,400],[300,600],[500,1000]] },
  'turbo':       { label: 'Turbo (10 min)',      duration: 600,  blinds: [[10,20],[20,40],[30,60],[50,100],[100,200],[150,300],[200,400],[300,600],[500,1000]] },
  'standard':    { label: 'Standard (15 min)',   duration: 900,  blinds: [[10,20],[20,40],[30,60],[50,100],[100,200],[150,300],[200,400],[300,600],[500,1000]] },
  'deep-stack':  { label: 'Deep Stack (30 min)', duration: 1800, blinds: [[10,20],[20,40],[30,60],[50,100],[100,200],[150,300],[200,400],[300,600],[500,1000]] },
  'slow':        { label: 'Slow (45 min)',        duration: 2700, blinds: [[10,20],[20,40],[30,60],[50,100],[100,200],[150,300],[200,400],[300,600],[500,1000]] },
  'pro':         { label: 'Pro (60 min)',         duration: 3600, blinds: [[10,20],[20,40],[30,60],[50,100],[100,200],[150,300],[200,400],[300,600],[500,1000]] },
};

// Compact editable number cell for the blind levels table
function LevelInput({
  value, onChange, onBlur, disabled, min = 0, label
}: {
  value: number; onChange: (v: number) => void;
  onBlur?: (v: number) => void; disabled?: boolean; min?: number;
  /** What a screen reader announces: the column headers are visual only, so
   *  each field names its own row and column ("Level 3 big blind"). */
  label: string;
}) {
  return (
    <Input
      type="text"
      aria-label={label}
      value={value === 0 && !disabled ? '' : value.toString()}
      onChange={(e) => {
        const v = e.target.value;
        if (isDraftNumber(v)) onChange(v === '' ? 0 : parseInt(v, 10));
      }}
      // Through the same rule as the Tables fields, so the two cannot drift —
      // this input had it right and they had it wrong. Unbounded above, since a
      // blind can be any size; `fallback: min` keeps the 0-means-none sentinel
      // this editor has always used.
      onBlur={(e) => {
        onBlur?.(commitNumber(e.target.value, { min, max: Number.MAX_SAFE_INTEGER, fallback: min }));
      }}
      disabled={disabled}
      inputMode="numeric"
      pattern="[0-9]*"
      className={cn(
        "w-full h-11 sm:h-8 text-sm sm:text-xs text-center px-1",
        "border-border/50 focus:border-primary",
        "[appearance:textfield] [&::-webkit-outer-spin-button]:appearance-none [&::-webkit-inner-spin-button]:appearance-none",
        disabled && "opacity-30 cursor-not-allowed"
      )}
    />
  );
}

export default function BlindLevelsSection({ tournament }: BlindLevelsSectionProps) {
  const { state, updateBlindLevel, addBlindLevel, removeLevel, addBreak, setBlindLevels, updateSettings } = tournament;
  const { toast } = useToast();
  const { user } = useAuth();
  const { saveTemplate, templates: allTemplates } = useTournamentTemplates();
  const savedBlindTemplates = allTemplates.filter(t => t.templateType === 'blindLevels');
  const isRegisteredUser = !!user && 'email' in user && !!(user as any).email;

  const [breakDialogOpen, setBreakDialogOpen] = useState(false);
  const [saveTemplateOpen, setSaveTemplateOpen] = useState(false);
  const [templateName, setTemplateName] = useState('');
  const [isSavingTemplate, setIsSavingTemplate] = useState(false);
  const [breakDuration, setBreakDuration] = useState(10);
  const [selectedLevel, setSelectedLevel] = useState<string | undefined>();
  const [pendingTemplate, setPendingTemplate] = useState<string | null>(null);

  const [antesVisible, setAntesVisible] = useState(false);
  const hasAntes = state.levels.some(l => !l.isBreak && (l.ante || 0) > 0);
  const showAnteCol = antesVisible || hasAntes;

  const handleClearAntes = () => {
    state.levels.forEach((_, i) => updateBlindLevel(i, { ante: 0 }));
    setAntesVisible(false);
  };

  const applyTemplate = (key: string) => {
    const builtin = TEMPLATES[key];
    if (builtin) {
      setBlindLevels(builtin.blinds.map(([small, big]) => ({ small, big, duration: builtin.duration })));
      return;
    }
    const saved = savedBlindTemplates.find(t => t.id === key);
    if (saved) setBlindLevels(saved.blindLevels);
  };

  // Estimated total tournament time
  const totalMinutes = Math.round(
    state.levels.reduce((sum, l) => sum + (l.duration || 0), 0) / 60
  );

  const nonBreakLevels = state.levels.filter(l => !l.isBreak);

  // Where each small chip stops being needed — derived from the levels and the
  // chip set every render, never stored (lib/chipSet.ts).
  const ups = colourUps(state.levels, state.settings.chipSet);

  // The generator. Applying it before the game is under way just replaces the
  // levels; once it is (the clock has run, or anyone has busted) it asks first,
  // because it changes the terms of a game being played.
  const [generatorOpen, setGeneratorOpen] = useState(false);
  const [pendingGenerated, setPendingGenerated] = useState<BlindLevel[] | null>(null);
  const gameUnderWay = state.isRunning || state.currentLevel > 0 || state.players.some(p => p.isActive === false);
  const applyGenerated = (levels: BlindLevel[]) => {
    setGeneratorOpen(false);
    if (gameUnderWay) { setPendingGenerated(levels); return; }
    setBlindLevels(levels);
    toast({ title: 'Blind structure applied', description: `${levels.filter(l => !l.isBreak).length} levels.` });
  };

  return (
    <div className="space-y-4">
      {/* These options govern how blind levels behave, so they live with the
          levels rather than two tabs away in Settings — this component already
          reads bigBlindAnte and applyDurationToAll but previously could not set
          them. */}
      <SettingsGroup icon={Layers} title="Blind Levels" color="text-orange-400">
        <SettingRow
          id="pauseAfterBreak"
          label="Pause After Break"
          hint="Wait for you to press play when a break ends, instead of starting the next level automatically"
          checked={state.settings.pauseAfterBreak !== false}
          onCheckedChange={(v) => updateSettings({ pauseAfterBreak: v })}
        />
        <SettingRow
          id="applyDurationToAll"
          label="Sync Level Durations"
          hint="Editing one level duration updates all levels"
          checked={state.settings.applyDurationToAll || false}
          onCheckedChange={(v) => updateSettings({ applyDurationToAll: v })}
        />
        <SettingRow
          id="bigBlindAnte"
          label="Big Blind Ante"
          hint="BB posts the ante on behalf of the whole table"
          checked={state.settings.bigBlindAnte || false}
          onCheckedChange={(v) => updateSettings({ bigBlindAnte: v })}
        />
      </SettingsGroup>

      <Card className="card-glass rounded-xl">
        <CardContent className="p-5">

          {/* Header */}
          <div className="flex flex-wrap items-center justify-between gap-y-2 mb-5">
            <div className="flex items-center gap-2">
              <ListOrdered className="h-4 w-4 text-orange-400" />
              <span className="text-sm font-semibold text-foreground uppercase tracking-wide">
                Blind Levels
              </span>
              <Badge variant="outline" className="text-xs border-orange-500/30 text-orange-300">
                {nonBreakLevels.length} levels
              </Badge>
            </div>
            <div className="flex items-center gap-2">
              <Clock className="h-3.5 w-3.5 text-muted-foreground" />
              <span className="text-xs text-muted-foreground hidden sm:inline">~{totalMinutes} min total</span>
              <Button variant="outline" size="sm" className="h-8 gap-1.5 text-xs" onClick={() => setGeneratorOpen(true)}>
                <Wand2 className="h-3.5 w-3.5" />
                Generate
              </Button>
              <Select onValueChange={setPendingTemplate}>
                <SelectTrigger className="h-8 w-36 text-xs">
                  <SelectValue placeholder="Templates" />
                </SelectTrigger>
                <SelectContent>
                  {Object.entries(TEMPLATES).map(([key, t]) => (
                    <SelectItem key={key} value={key} className="text-xs">{t.label}</SelectItem>
                  ))}
                  {savedBlindTemplates.length > 0 && (
                    <>
                      <div className="px-2 py-1.5 text-caption font-semibold text-muted-foreground uppercase tracking-wider border-t border-border/40 mt-1 pt-1">
                        Saved
                      </div>
                      {savedBlindTemplates.map(t => (
                        <SelectItem key={t.id} value={t.id!} className="text-xs">{t.name}</SelectItem>
                      ))}
                    </>
                  )}
                </SelectContent>
              </Select>

              {/* Template confirmation dialog — triggered by dropdown selection */}
              <AlertDialog open={pendingTemplate !== null} onOpenChange={(open) => { if (!open) setPendingTemplate(null); }}>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Replace blind structure?</AlertDialogTitle>
                    <AlertDialogDescription>
                      This will overwrite all current blind levels with the selected template. This cannot be undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel onClick={() => setPendingTemplate(null)}>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={() => { if (pendingTemplate) applyTemplate(pendingTemplate); setPendingTemplate(null); }}>
                      Apply Template
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            </div>
          </div>

          {/* Action buttons */}
          <div className="grid grid-cols-3 gap-2 mb-4">
            <Button variant="outline" size="sm" className="gap-1.5 h-11 sm:h-8 text-xs" onClick={addBlindLevel}>
              <Plus className="h-3.5 w-3.5" />
              Add Level
            </Button>
            <Button variant="outline" size="sm" className="gap-1.5 h-11 sm:h-8 text-xs" onClick={() => setBreakDialogOpen(true)}>
              <Coffee className="h-3.5 w-3.5" />
              Add Break
            </Button>
            {showAnteCol ? (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button variant="outline" size="sm" className="gap-1.5 h-11 sm:h-8 text-xs text-muted-foreground">
                    <Coins className="h-3.5 w-3.5" />
                    No Antes
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Clear all antes?</AlertDialogTitle>
                    <AlertDialogDescription>This will set every level's ante to zero.</AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel>Cancel</AlertDialogCancel>
                    <AlertDialogAction onClick={handleClearAntes}>Clear Antes</AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            ) : (
              <Button variant="outline" size="sm" className="gap-1.5 h-11 sm:h-8 text-xs" onClick={() => setAntesVisible(true)}>
                <Coins className="h-3.5 w-3.5" />
                Add Antes
              </Button>
            )}
          </div>

          {/* Blind levels table */}
          <div className="rounded-lg overflow-x-auto border border-border/30">
            {/* Table header */}
            <div className={cn(
              "grid gap-1 px-2 py-2 bg-muted/40 border-b border-border/30 min-w-[200px]",
              showAnteCol ? "grid-cols-[28px_1fr_1fr_1fr_1fr_28px]" : "grid-cols-[28px_1fr_1fr_1fr_28px]"
            )}>
              {['#', 'SB', 'BB'].map((h) => (
                <div key={h} className="text-xs font-medium text-muted-foreground text-center">{h}</div>
              ))}
              {showAnteCol && (
                <div className="text-xs font-medium text-muted-foreground text-center">
                  {state.settings.bigBlindAnte ? 'BB Ante' : 'Ante'}
                </div>
              )}
              {['Mins', ''].map((h) => (
                <div key={h} className="text-xs font-medium text-muted-foreground text-center">{h}</div>
              ))}
            </div>

            {/* Rows */}
            <div className="divide-y divide-border/20">
              {state.levels.map((level, index) => {
                const isCurrentLevel = index === state.currentLevel;
                const blindLevelNum = blindLevelNumber(state.levels, index);

                if (level.isBreak) {
                  return (
                    <div
                      key={index}
                      className={cn(
                        "grid gap-1 px-2 py-2 items-center min-w-[200px]",
                        showAnteCol ? "grid-cols-[28px_1fr_1fr_1fr_1fr_28px]" : "grid-cols-[28px_1fr_1fr_1fr_28px]",
                        "bg-amber-500/5 border-l-2 border-amber-500/40",
                        isCurrentLevel && "bg-amber-500/15 border-l-2 border-amber-400"
                      )}
                    >
                      <div className="flex justify-center">
                        <Coffee className="h-3.5 w-3.5 text-amber-400" />
                      </div>
                      <div className={cn("text-center", showAnteCol ? "col-span-3" : "col-span-2")}>
                        <span className="text-xs text-amber-400 font-medium">
                          Break {isCurrentLevel && '← Current'}
                        </span>
                        {ups.get(index) && (
                          <span className="block text-caption text-muted-foreground" data-testid="colour-up">
                            {colourUpLabel(ups.get(index)!)}
                          </span>
                        )}
                      </div>
                      <div className="flex justify-center">
                        <LevelInput
                          label="Break length in minutes"
                          value={level.duration / 60}
                          onChange={(v) => updateBlindLevel(index, { duration: v * 60 })}
                          onBlur={(v) => updateBlindLevel(index, { duration: Math.max(1, v) * 60 })}
                          min={1}
                        />
                      </div>
                      <div className="flex justify-center">
                        {state.levels.length > 2 && (
                          <AlertDialog>
                            <AlertDialogTrigger asChild>
                              <Button
                                variant="ghost"
                                size="sm"
                                aria-label="Delete this break"
                                className="h-11 w-full sm:h-8 sm:w-8 p-0 text-muted-foreground hover:text-destructive"
                              >
                                <X className="h-4 w-4" aria-hidden="true" />
                              </Button>
                            </AlertDialogTrigger>
                            <AlertDialogContent>
                              <AlertDialogHeader>
                                <AlertDialogTitle>Remove this break?</AlertDialogTitle>
                                <AlertDialogDescription>This break will be permanently deleted.</AlertDialogDescription>
                              </AlertDialogHeader>
                              <AlertDialogFooter>
                                <AlertDialogCancel>Cancel</AlertDialogCancel>
                                <AlertDialogAction onClick={() => removeLevel(index)}>Remove</AlertDialogAction>
                              </AlertDialogFooter>
                            </AlertDialogContent>
                          </AlertDialog>
                        )}
                      </div>
                    </div>
                  );
                }

                return (
                  <Fragment key={index}>
                  {/* A colour-up that falls between two levels rather than on a
                      break is said on its own line, before the level it is for. */}
                  {ups.get(index) && (
                    <div className="px-3 py-1 text-caption text-amber-300/90 bg-amber-500/5" data-testid="colour-up">
                      {colourUpLabel(ups.get(index)!)} before this level
                    </div>
                  )}
                  <div
                    className={cn(
                      "grid gap-1 px-2 py-2 items-center min-w-[200px]",
                      showAnteCol ? "grid-cols-[28px_1fr_1fr_1fr_1fr_28px]" : "grid-cols-[28px_1fr_1fr_1fr_28px]",
                      "hover:bg-muted/20 transition-colors",
                      isCurrentLevel && "border-l-[3px] border-[#14B8A6] bg-[rgba(20,184,166,0.08)]"
                    )}
                  >
                    {/* Level number */}
                    <div className="flex justify-center">
                      {isCurrentLevel ? (
                        <div className="flex flex-col items-center gap-0.5">
                          <div className="w-5 h-5 rounded-full bg-[rgba(20,184,166,0.25)] flex items-center justify-center">
                            <span className="text-caption font-bold text-clock">{blindLevelNum}</span>
                          </div>
                          <span className="text-caption font-bold text-clock tracking-wider leading-none">NOW</span>
                        </div>
                      ) : (
                        <span className="text-xs text-muted-foreground text-center">{blindLevelNum}</span>
                      )}
                    </div>

                    {/* SB */}
                    <div className="flex justify-center">
                      <LevelInput
                        label={`Level ${blindLevelNum} small blind`}
                        value={level.small}
                        onChange={(v) => updateBlindLevel(index, { small: v })}
                        onBlur={(v) => updateBlindLevel(index, { small: Math.max(1, v) })}
                        min={1}
                      />
                    </div>

                    {/* BB */}
                    <div className="flex justify-center">
                      <LevelInput
                        label={`Level ${blindLevelNum} big blind`}
                        value={level.big}
                        onChange={(v) => updateBlindLevel(index, { big: v })}
                        onBlur={(v) => updateBlindLevel(index, { big: Math.max(2, v) })}
                        min={2}
                      />
                    </div>

                    {/* Ante — only when column is visible */}
                    {showAnteCol && (
                      <div className="flex justify-center">
                        <LevelInput
                        label={`Level ${blindLevelNum} ante`}
                          value={level.ante || 0}
                          onChange={(v) => updateBlindLevel(index, { ante: v })}
                          onBlur={(v) => updateBlindLevel(index, { ante: Math.max(0, v) })}
                          min={0}
                        />
                      </div>
                    )}

                    {/* Duration */}
                    <div className="flex justify-center">
                      <LevelInput
                        label={`Level ${blindLevelNum} minutes`}
                        value={level.duration / 60}
                        onChange={(v) => {
                          const duration = v * 60;
                          if (state.settings.applyDurationToAll) {
                            state.levels.forEach((_, i) => updateBlindLevel(i, { duration }));
                          } else {
                            updateBlindLevel(index, { duration });
                          }
                        }}
                        onBlur={(v) => {
                          const duration = Math.max(1, v) * 60;
                          if (state.settings.applyDurationToAll) {
                            state.levels.forEach((_, i) => updateBlindLevel(i, { duration }));
                          } else {
                            updateBlindLevel(index, { duration });
                          }
                        }}
                        min={1}
                      />
                    </div>

                    {/* Remove */}
                    <div className="flex justify-center">
                      {state.levels.length > 2 && (
                        <AlertDialog>
                          <AlertDialogTrigger asChild>
                            <Button
                              variant="ghost"
                              size="sm"
                              aria-label={`Delete level ${blindLevelNum}`}
                              className="h-11 w-full sm:h-8 sm:w-8 p-0 text-muted-foreground hover:text-destructive"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </Button>
                          </AlertDialogTrigger>
                          <AlertDialogContent>
                            <AlertDialogHeader>
                              <AlertDialogTitle>Remove this level?</AlertDialogTitle>
                              <AlertDialogDescription>Level {blindLevelNum} will be permanently deleted.</AlertDialogDescription>
                            </AlertDialogHeader>
                            <AlertDialogFooter>
                              <AlertDialogCancel>Cancel</AlertDialogCancel>
                              <AlertDialogAction onClick={() => removeLevel(index)}>Remove</AlertDialogAction>
                            </AlertDialogFooter>
                          </AlertDialogContent>
                        </AlertDialog>
                      )}
                    </div>
                  </div>
                  </Fragment>
                );
              })}
            </div>
          </div>

          {state.settings.applyDurationToAll && (
            <p className="text-xs text-amber-400 mt-2 text-center">
              Editing any duration updates all levels
            </p>
          )}

          <div className="mt-4 flex justify-end gap-2">
            {isRegisteredUser && (
              <Button
                size="sm"
                variant="outline"
                className="gap-1.5"
                onClick={() => setSaveTemplateOpen(true)}
              >
                <BookmarkPlus className="h-3.5 w-3.5" />
                Save as Template
              </Button>
            )}
            <Button
              size="sm"
              className="gap-1.5 bg-purple-600 hover:bg-purple-700 text-white"
              onClick={() => {
                setBlindLevels([...state.levels]);
                toast({ title: 'Blind levels saved', description: 'Your structure has been applied.' });
              }}
            >
              <Save className="h-3.5 w-3.5" />
              Save Changes
            </Button>
          </div>

        </CardContent>
      </Card>

      {/* Save as Template Dialog */}
      <Dialog open={saveTemplateOpen} onOpenChange={setSaveTemplateOpen}>
        <DialogContent className="sm:max-w-[380px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <BookmarkPlus className="h-4 w-4 text-purple-400" />
              Save as Template
            </DialogTitle>
          </DialogHeader>
          <div className="py-2">
            <Input
              placeholder="Template name (e.g. Friday Night 15min)"
              value={templateName}
              onChange={e => setTemplateName(e.target.value)}
              onKeyDown={e => e.key === 'Enter' && !isSavingTemplate && templateName.trim() && (async () => {
                setIsSavingTemplate(true);
                try {
                  await saveTemplate({ name: templateName.trim(), blindLevels: state.levels, prizeStructure: tournament.state.prizeStructure || { buyIn: 0 }, templateType: 'blindLevels' });
                  toast({ title: 'Template saved', description: `"${templateName.trim()}" saved to your templates.` });
                  setTemplateName('');
                  setSaveTemplateOpen(false);
                } catch {
                  toast({ title: 'Save failed', description: 'Could not save template. Please try again.', variant: 'destructive' });
                } finally { setIsSavingTemplate(false); }
              })()}
              autoFocus
            />
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setSaveTemplateOpen(false)}>Cancel</Button>
            <Button
              disabled={!templateName.trim() || isSavingTemplate}
              onClick={async () => {
                setIsSavingTemplate(true);
                try {
                  await saveTemplate({ name: templateName.trim(), blindLevels: state.levels, prizeStructure: tournament.state.prizeStructure || { buyIn: 0 }, templateType: 'blindLevels' });
                  toast({ title: 'Template saved', description: `"${templateName.trim()}" saved to your templates.` });
                  setTemplateName('');
                  setSaveTemplateOpen(false);
                } catch {
                  toast({ title: 'Save failed', description: 'Could not save template. Please try again.', variant: 'destructive' });
                } finally { setIsSavingTemplate(false); }
              }}
            >
              {isSavingTemplate ? 'Saving…' : 'Save'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Add Break Dialog */}
      <Dialog open={breakDialogOpen} onOpenChange={setBreakDialogOpen}>
        <DialogContent className="sm:max-w-[400px]">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2">
              <Coffee className="h-4 w-4 text-amber-400" />
              Add Break
            </DialogTitle>
            <DialogDescription>Insert a break after a blind level.</DialogDescription>
          </DialogHeader>

          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between gap-4">
              <Label className="text-sm">Duration</Label>
              <div className="flex items-center gap-2">
                <Input
                  type="text"
                  value={breakDuration.toString()}
                  onChange={(e) => {
                    const v = parseInt(e.target.value);
                    if (!isNaN(v) && v >= 1 && v <= 60) setBreakDuration(v);
                    else if (e.target.value === '') setBreakDuration(10);
                  }}
                  className="w-20 h-9 text-center"
                  inputMode="numeric"
                />
                <span className="text-sm text-muted-foreground">minutes</span>
              </div>
            </div>

            <div className="flex items-center justify-between gap-4">
              <Label className="text-sm">After Level</Label>
              <Select value={selectedLevel} onValueChange={setSelectedLevel}>
                <SelectTrigger className="w-48 h-9">
                  <SelectValue placeholder="Select a level..." />
                </SelectTrigger>
                <SelectContent>
                  {state.levels
                    .filter(l => !l.isBreak)
                    .map((level) => {
                      const idx = state.levels.indexOf(level);
                      const num = blindLevelNumber(state.levels, idx);
                      return (
                        <SelectItem key={idx} value={String(idx)}>
                          Level {num}: {level.small}/{level.big}
                        </SelectItem>
                      );
                    })}
                </SelectContent>
              </Select>
            </div>
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setBreakDialogOpen(false)}>Cancel</Button>
            <Button
              className="btn-add-break"
              onClick={() => {
                if (selectedLevel) {
                  addBreak(breakDuration, parseInt(selectedLevel));
                  setBreakDialogOpen(false);
                  setSelectedLevel(undefined);
                }
              }}
              disabled={!selectedLevel}
            >
              Add Break
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <BlindGeneratorDialog
        open={generatorOpen}
        onOpenChange={setGeneratorOpen}
        startingStack={state.prizeStructure?.startingChips || 10000}
        players={state.players.length || 10}
        chipSet={state.settings.chipSet}
        bigBlindAnte={!!state.settings.bigBlindAnte}
        onApply={applyGenerated}
      />
      <AlertDialog open={pendingGenerated !== null} onOpenChange={(o) => { if (!o) setPendingGenerated(null); }}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Replace the blinds of a game under way?</AlertDialogTitle>
            <AlertDialogDescription>
              This game has already started. The new structure replaces every level, including the one being played.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancel</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (pendingGenerated) setBlindLevels(pendingGenerated); setPendingGenerated(null); }}>
              Replace blinds
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
