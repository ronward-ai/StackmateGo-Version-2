import { stableStringify } from '@/lib/stableJson';
import ChipSetEditor from '@/components/ChipSetEditor';
import React, { useState, useEffect } from 'react';
import { DEFAULT_CURRENCY } from '@/lib/currency';
import { calculatePrizePool, payoutAmount } from '@/lib/prizePool';
import { limitLabel, periodLabel } from '@/lib/entryLimits';
import { ordinal } from '@/lib/ordinal';
import { DEFAULT_PRIZE_STRUCTURE } from '@/lib/prizeStructure';
import { topPercentPayouts } from '@/lib/payoutTemplates';
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Coins, Trophy, RefreshCw, Plus, Zap, CircleDollarSign, Check, AlertTriangle, X } from "lucide-react";
import { cn } from "@/lib/utils";

interface BuyInSectionProps {
  tournament: ReturnType<typeof import('@/hooks/useTournament').useTournament>;
  templateActions?: React.ReactNode;
}

// The label a FieldRow gives the NumberInput inside it. The row drew a
// <Label> with no htmlFor, so a screen reader announced every field as a bare
// "edit text" (December audit). The row mints an id and the input takes it.
const FieldIdContext = React.createContext<string | undefined>(undefined);

// Reusable field row for consistent label + input layout
function FieldRow({ label, children, hint }: { label: string; children: React.ReactNode; hint?: string }) {
  const id = React.useId();
  return (
    <div className="flex items-center justify-between gap-4">
      <div className="flex-1 min-w-0">
        <Label htmlFor={id} className="text-sm font-medium text-foreground">{label}</Label>
        {hint && <p className="text-xs text-muted-foreground mt-0.5">{hint}</p>}
      </div>
      <div className="flex-shrink-0"><FieldIdContext.Provider value={id}>{children}</FieldIdContext.Provider></div>
    </div>
  );
}

// Styled sub-section that reveals when a toggle is enabled
function SubSection({ children, color = 'purple' }: { children: React.ReactNode; color?: string }) {
  const colorMap: Record<string, string> = {
    purple: 'card-glass',
    green: 'card-glass',
    blue: 'card-glass',
    orange: 'card-glass',
  };
  return (
    <div className={cn('rounded-lg p-4 mt-3 space-y-4 fade-in', colorMap[color] || colorMap.purple)}>
      {children}
    </div>
  );
}

// Section header within the form
function SectionHeader({ icon: Icon, title, color }: { icon: any; title: string; color: string }) {
  return (
    <div className="flex items-center gap-2 mb-3">
      <Icon className={cn('h-4 w-4', color)} />
      <span className="text-sm font-semibold text-foreground uppercase tracking-wide">{title}</span>
    </div>
  );
}

// Inline number input with optional prefix/suffix.
// Uses internal string state so the field can be fully cleared on iPad/mobile
// without the value snapping back mid-edit.
function NumberInput({
  id, value, onChange, min = 0, max, step = 1, placeholder = '0', prefix, suffix, className
}: {
  id?: string; value: number; onChange: (v: number) => void;
  min?: number; max?: number; step?: number;
  placeholder?: string; prefix?: string; suffix?: string; className?: string;
}) {
  const rowId = React.useContext(FieldIdContext);
  const [display, setDisplay] = useState(value === 0 ? '' : String(value));

  // Sync display when parent drives a new value (e.g. template loaded)
  const prevValue = React.useRef(value);
  if (prevValue.current !== value) {
    prevValue.current = value;
    setDisplay(value === 0 ? '' : String(value));
  }

  return (
    <div className="flex items-center gap-1.5">
      {prefix && <span className="text-sm font-medium text-muted-foreground w-6 text-right">{prefix}</span>}
      <Input
        id={id ?? rowId}
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        min={min}
        max={max}
        step={step}
        value={display}
        onChange={(e) => {
          const raw = e.target.value.replace(/[^0-9]/g, '');
          setDisplay(raw);
          if (raw === '') { onChange(0); return; }
          const n = parseInt(raw, 10);
          if (!isNaN(n)) onChange(n);
        }}
        onFocus={(e) => e.target.select()}
        placeholder={placeholder}
        className={cn('h-9 w-24 text-right', className)}
      />
      {suffix && <span className="text-sm text-muted-foreground">{suffix}</span>}
    </div>
  );
}

export default function BuyInSection({ tournament, templateActions }: BuyInSectionProps) {
  const { state, updateSettings, updatePrizeStructure } = tournament;

  const [buyInAmount, setBuyInAmount] = useState(10);
  const [startingChips, setStartingChips] = useState(10000);
  const [rakeType, setRakeType] = useState<'percentage' | 'fixed'>('percentage');
  const [rakePercentage, setRakePercentage] = useState(0);
  const [rakeAmount, setRakeAmount] = useState(0);
  const [currencySymbol, setCurrencySymbol] = useState(DEFAULT_CURRENCY);

  const [enableBounties, setEnableBounties] = useState(false);
  const [bountyAmount, setBountyAmount] = useState(0);
  const [bountyType, setBountyType] = useState<'standard' | 'progressive'>('standard');

  // Every fallback below comes from DEFAULT_PRIZE_STRUCTURE. This panel used to
  // carry its own, and they disagreed with the engine's on rebuys (off vs on),
  // the cap (0 vs 3), the period (3 vs 5) and the payout split (50/30/20 vs
  // 60/30/10) — so a game run from the defaults showed one split here and paid
  // another. See lib/prizeStructure.ts.
  const D = DEFAULT_PRIZE_STRUCTURE;

  const [allowRebuys, setAllowRebuys] = useState(!!D.allowRebuys);
  const [rebuyRake, setRebuyRake] = useState(false);
  const [rebuyRakeAmount, setRebuyRakeAmount] = useState(0);
  const [rebuyBounty, setRebuyBounty] = useState(false);
  const [rebuyAmount, setRebuyAmount] = useState(D.rebuyAmount ?? 10);
  const [rebuyChips, setRebuyChips] = useState(D.rebuyChips ?? 10000);
  const [maxRebuys, setMaxRebuys] = useState(D.maxRebuys ?? 0);
  const [rebuyPeriodLevels, setRebuyPeriodLevels] = useState(D.rebuyPeriodLevels ?? 0);
  const [lateEntryLevels, setLateEntryLevels] = useState(D.lateEntryLevels ?? 0);

  const [allowReEntry, setAllowReEntry] = useState(!!D.allowReEntry);
  const [reEntryRake, setReEntryRake] = useState(true);
  const [reEntryRakeAmount, setReEntryRakeAmount] = useState(0);
  const [reEntryBounty, setReEntryBounty] = useState(true);
  const [maxReEntries, setMaxReEntries] = useState(D.maxReEntries ?? 0);
  const [reEntryPeriodLevels, setReEntryPeriodLevels] = useState(D.reEntryPeriodLevels ?? 0);

  const [allowAddons, setAllowAddons] = useState(!!D.allowAddons);
  const [addonAmount, setAddonAmount] = useState(D.addonAmount || 10);
  const [addonChips, setAddonChips] = useState(D.addonChips ?? 10000);
  const [addonAvailableLevel, setAddonAvailableLevel] = useState(D.addonAvailableLevel ?? 6);

  const [manualPayouts, setManualPayouts] = useState<{ position: number; percentage: number }[]>(
    () => (D.manualPayouts ?? []).map(x => ({ ...x })),
  );

  const [isApplying, setIsApplying] = useState(false);
  const [justApplied, setJustApplied] = useState(false);

  // Sync from tournament state.
  // Compared by CONTENT (stableStringify — a Firestore echo reorders keys) so the effect only re-runs when the actual content changes —
  // the Firestore onSnapshot in useTournament creates a new prizeStructure object
  // reference on every tick even when nothing changed, which would otherwise reset
  // every form field while the user is still editing.
  const prizeStructureKey = stableStringify(state.prizeStructure ?? null);
  useEffect(() => {
    const p = state.prizeStructure;
    if (!p) return;
    // ?? not ||: a free game has a buy-in of 0, and `|| 10` silently made it £10.
    setBuyInAmount(p.buyIn ?? D.buyIn);
    setStartingChips(p.startingChips || (D.startingChips ?? 10000));
    setRakeType(p.rakeType || 'percentage');
    setRakePercentage(p.rakePercentage || 0);
    setRakeAmount(p.rakeAmount || 0);
    setEnableBounties(p.enableBounties || false);
    setBountyAmount(p.bountyAmount || 0);
    setBountyType(p.bountyType || 'standard');
    setAllowRebuys(p.allowRebuys || false);
    setRebuyRake(p.rebuyRake || false);
    setRebuyRakeAmount(p.rebuyRakeAmount ?? 0);
    setRebuyBounty(p.rebuyBounty ?? false);
    setRebuyAmount(p.rebuyAmount ?? (D.rebuyAmount ?? 10));
    setRebuyChips(p.rebuyChips || (D.rebuyChips ?? 10000));
    // ?? throughout: 0 means unlimited and must not be replaced by a default.
    setMaxRebuys(p.maxRebuys ?? (D.maxRebuys ?? 0));
    setRebuyPeriodLevels(p.rebuyPeriodLevels ?? (D.rebuyPeriodLevels ?? 0));
    setLateEntryLevels(p.lateEntryLevels ?? (D.lateEntryLevels ?? 0));
    setAllowReEntry(p.allowReEntry || false);
    setReEntryRake(p.reEntryRake ?? true);
    setReEntryRakeAmount(p.reEntryRakeAmount ?? 0);
    setReEntryBounty(p.reEntryBounty ?? true);
    setMaxReEntries(p.maxReEntries ?? (D.maxReEntries ?? 0));
    setReEntryPeriodLevels(p.reEntryPeriodLevels ?? (D.reEntryPeriodLevels ?? 0));
    setAllowAddons(p.allowAddons || false);
    setAddonAmount(p.addonAmount ?? (D.addonAmount || 10));
    setAddonChips(p.addonChips || (D.addonChips ?? 10000));
    setAddonAvailableLevel(p.addonAvailableLevel ?? (D.addonAvailableLevel ?? 6));
    if (p.manualPayouts?.length) setManualPayouts(p.manualPayouts.map(x => ({ ...x })));
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prizeStructureKey]);

  useEffect(() => {
    if (state.settings.currency) setCurrencySymbol(state.settings.currency);
  }, [state.settings.currency]);

  const totalPercentage = manualPayouts.reduce((s, p) => s + p.percentage, 0);

  // Live prize pool preview
  const totalRebuys = state.players.reduce((s, p) => s + (p.rebuys || 0), 0);
  const totalAddons = state.players.reduce((s, p) => s + (p.addons || 0), 0);
  const totalReEntries = state.players.reduce((s, p) => s + (p.reEntries || 0), 0);

  const perEntryRake = rakeType === 'percentage'
    ? Math.floor(buyInAmount * (rakePercentage / 100))
    : rakeAmount;

  const { gross, rake, net: netPool } = calculatePrizePool({
    buyIn: buyInAmount,
    playerCount: state.players.length,
    totalRebuys, rebuyAmount,
    totalAddons, addonAmount,
    totalReEntries,
    reEntryRake,
    reEntryRakeAmount: reEntryRake ? (reEntryRakeAmount || perEntryRake) : 0,
    rebuyRake,
    rebuyRakeAmount: rebuyRake ? (rebuyRakeAmount || perEntryRake) : 0,
    rakeType, rakePercentage, rakeAmount,
  });

  const applyChanges = () => {
    const newPrizeStructure = {
      buyIn: buyInAmount, startingChips,
      rakeType, rakePercentage, rakeAmount,
      enableBounties, bountyAmount, bountyType,
      lateEntryLevels,
      allowRebuys, rebuyRake, rebuyRakeAmount, rebuyBounty, rebuyAmount, rebuyChips, maxRebuys, rebuyPeriodLevels,
      allowReEntry, reEntryRake, reEntryRakeAmount, reEntryBounty, maxReEntries, reEntryPeriodLevels,
      allowAddons, addonAmount, addonChips, addonAvailableLevel,
      manualPayouts
    };

    setIsApplying(true);
    updatePrizeStructure(newPrizeStructure);
    updateSettings({ currency: currencySymbol });

    // No write of its own (October audit, correctness debt). This wrote the
    // settings and prize structure beside PokerTimer's settings sync, which
    // already writes both whole once they change — guarded on the first read,
    // deduped, and reporting through syncReporter. One writer per fact.

    setIsApplying(false);
    setJustApplied(true);
    setTimeout(() => setJustApplied(false), 2000);
  };

  return (
    <div className="space-y-4">

      {/* ── SECTION 1: Basics ─────────────────────────────── */}
      <Card className="card-glass rounded-xl">
        <CardContent className="p-5 space-y-4">
          <SectionHeader icon={CircleDollarSign} title="Buy-in & Chips" color="text-indigo-400" />

          <FieldRow label="Currency">
            <Select value={currencySymbol} onValueChange={setCurrencySymbol}>
              <SelectTrigger className="h-9 w-36">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="max-h-60">
                {[
                  ['$','USD'],['€','EUR'],['£','GBP'],['¥','JPY'],
                  ['C$','CAD'],['A$','AUD'],['₹','INR'],['R$','BRL'],
                  ['₽','RUB'],['₺','TRY'],['R','ZAR'],['CHF','CHF'],
                  ['kr','SEK'],['zł','PLN'],['₴','UAH'],['₪','ILS'],
                ].map(([sym, code]) => (
                  <SelectItem key={`${sym}-${code}`} value={sym}>{sym} {code}</SelectItem>
                ))}
              </SelectContent>
            </Select>
          </FieldRow>

          <FieldRow label="Buy-in Amount">
            <NumberInput value={buyInAmount} onChange={setBuyInAmount} prefix={currencySymbol} min={0} />
          </FieldRow>

          <FieldRow label="Starting Stack">
            <NumberInput value={startingChips} onChange={setStartingChips} suffix="chips" min={1000} step={1000} />
          </FieldRow>

          {/* Zero is "all game", as with every other window here. There is no
              on/off switch on purpose: adding a player always has to be
              possible, and a closed window WARNS rather than refuses — see
              lateEntryClosedReason. */}
          <FieldRow
            label="Late Entry"
            hint={periodLabel(lateEntryLevels) === 'All game'
              ? 'Players can be added at any point'
              : `Adding a player after this warns first`}
          >
            <NumberInput value={lateEntryLevels} onChange={setLateEntryLevels} suffix="lvls" min={0} placeholder="∞" />
          </FieldRow>

          <FieldRow
            label="Tournament Fee / Rake"
            hint={rakeType === 'percentage' ? 'House fee per player (on top of buy-in)' : 'Fixed house fee per player (on top of buy-in)'}
          >
            <div className="flex items-center gap-2">
              <Select value={rakeType} onValueChange={(v: 'percentage' | 'fixed') => setRakeType(v)}>
                <SelectTrigger className="h-9 w-24">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="percentage">%</SelectItem>
                  <SelectItem value="fixed">Fixed</SelectItem>
                </SelectContent>
              </Select>
              <NumberInput
                value={rakeType === 'percentage' ? rakePercentage : rakeAmount}
                onChange={rakeType === 'percentage' ? setRakePercentage : setRakeAmount}
                prefix={rakeType === 'percentage' ? '%' : currencySymbol}
                max={rakeType === 'percentage' ? 100 : undefined}
              />
            </div>
          </FieldRow>

          {/* Live prize pool preview */}
          {state.players.length > 0 && (
            <div className="pt-2 border-t border-border/30 space-y-1">
              <div className="flex items-center justify-between">
                <span className="text-sm text-muted-foreground">Estimated Prize Pool</span>
                <span className="font-mono font-bold text-lg text-primary">
                  {currencySymbol}{gross.toLocaleString()}
                </span>
              </div>
              {rake > 0 && (
                <div className="flex items-center justify-between">
                  <span className="text-xs text-muted-foreground">House fee</span>
                  <span className="font-mono text-xs text-muted-foreground">
                    {currencySymbol}{rake.toLocaleString()}
                  </span>
                </div>
              )}
            </div>
          )}
        </CardContent>
      </Card>

      {/* The chips themselves. Saved as it changes, like a setting, and read
          against the Starting Stack above as it is typed. */}
      <ChipSetEditor
        chipSet={state.settings.chipSet}
        onChange={(chipSet) => updateSettings({ chipSet })}
        startingStack={startingChips}
        defaultPlayers={state.players.length || 10}
      />

      {/* ── SECTION 2: Bounties ───────────────────────────── */}
      <Card className={cn('rounded-xl transition-all', enableBounties ? 'card-glass' : 'card-glass')}>
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Zap className={cn('h-4 w-4', enableBounties ? 'text-orange-400' : 'text-muted-foreground')} />
              <div>
                <Label htmlFor="enableBounties" className="text-sm font-semibold cursor-pointer">Bounties</Label>
                <p className="text-xs text-muted-foreground">Cash prizes for knockouts</p>
              </div>
            </div>
            <Checkbox
              id="enableBounties"
              checked={enableBounties}
              onCheckedChange={(c) => setEnableBounties(!!c)}
              className="h-5 w-5"
            />
          </div>

          {enableBounties && (
            <SubSection color="orange">
              <FieldRow label="Bounty per Knockout">
                <NumberInput value={bountyAmount} onChange={setBountyAmount} prefix={currencySymbol} />
              </FieldRow>
              <FieldRow label="Bounty Type">
                <Select value={bountyType} onValueChange={(v: 'standard' | 'progressive') => setBountyType(v)}>
                  <SelectTrigger className="h-9 w-44">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="standard">Standard (Fixed)</SelectItem>
                    <SelectItem value="progressive">Progressive (PKO)</SelectItem>
                  </SelectContent>
                </Select>
              </FieldRow>
              {bountyType === 'progressive' && (
                <div className="text-xs text-orange-300/80 bg-orange-500/10 rounded p-2 border border-orange-500/20">
                  PKO: Half the bounty is paid immediately on knockout, half is added to your own bounty.
                </div>
              )}
            </SubSection>
          )}
        </CardContent>
      </Card>

      {/* ── SECTION 3: Rebuys ────────────────────────────── */}
      <Card className={cn('rounded-xl transition-all', allowRebuys ? 'card-glass' : 'card-glass')}>
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <RefreshCw className={cn('h-4 w-4', allowRebuys ? 'text-orange-400' : 'text-muted-foreground')} />
              <div>
                <Label htmlFor="allowRebuys" className="text-sm font-semibold cursor-pointer">Rebuys</Label>
                <p className="text-xs text-muted-foreground">Top up chips after busting</p>
              </div>
            </div>
            <Checkbox
              id="allowRebuys"
              checked={allowRebuys}
              onCheckedChange={(c) => setAllowRebuys(!!c)}
              className="h-5 w-5"
            />
          </div>

          {allowRebuys && (
            <SubSection color="purple">
              <FieldRow label="Rebuy Cost">
                <NumberInput value={rebuyAmount} onChange={setRebuyAmount} prefix={currencySymbol} />
              </FieldRow>
              <FieldRow label="Rebuy Chips">
                <NumberInput value={rebuyChips} onChange={setRebuyChips} suffix="chips" step={1000} />
              </FieldRow>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="rebuyPeriod" className="text-xs text-muted-foreground mb-1 block">Rebuy Period</Label>
                  {/* min 0: zero is how "all game" is said, the same as the cap. */}
                  <NumberInput id="rebuyPeriod" value={rebuyPeriodLevels} onChange={setRebuyPeriodLevels} suffix="lvls" min={0} placeholder="∞" />
                </div>
                <div>
                  <Label htmlFor="maxRebuys" className="text-xs text-muted-foreground mb-1 block">Max Rebuys</Label>
                  <NumberInput id="maxRebuys" value={maxRebuys} onChange={setMaxRebuys} placeholder="∞" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                {periodLabel(rebuyPeriodLevels)} · Max: {limitLabel(maxRebuys)}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="rebuyRake"
                  checked={rebuyRake}
                  onCheckedChange={(c) => {
                    setRebuyRake(!!c);
                    if (c && !rebuyRakeAmount) setRebuyRakeAmount(perEntryRake);
                  }}
                />
                <Label htmlFor="rebuyRake" className="text-sm cursor-pointer flex-1">
                  Charge rake on rebuys
                </Label>
                {rebuyRake && (
                  <NumberInput
                    value={rebuyRakeAmount || perEntryRake}
                    onChange={setRebuyRakeAmount}
                    prefix={currencySymbol}
                    min={0}
                  />
                )}
              </div>
              {enableBounties && (
                <div className="flex items-center gap-2 pt-1">
                  <Checkbox
                    id="rebuyBounty"
                    checked={rebuyBounty}
                    onCheckedChange={(c) => setRebuyBounty(!!c)}
                  />
                  <Label htmlFor="rebuyBounty" className="text-sm cursor-pointer">
                    Rebuy includes fresh bounty ({currencySymbol}{bountyAmount})
                  </Label>
                </div>
              )}
            </SubSection>
          )}
        </CardContent>
      </Card>

      {/* ── SECTION 4: Re-entry ──────────────────────────── */}
      <Card className={cn('rounded-xl transition-all', allowReEntry ? 'card-glass' : 'card-glass')}>
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Plus className={cn('h-4 w-4', allowReEntry ? 'text-orange-400' : 'text-muted-foreground')} />
              <div>
                <Label htmlFor="allowReEntry" className="text-sm font-semibold cursor-pointer">Re-entry</Label>
                <p className="text-xs text-muted-foreground">Full buy-in, fresh starting stack</p>
              </div>
            </div>
            <Checkbox
              id="allowReEntry"
              checked={allowReEntry}
              onCheckedChange={(c) => setAllowReEntry(!!c)}
              className="h-5 w-5"
            />
          </div>

          {allowReEntry && (
            <SubSection color="blue">
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <Label htmlFor="reEntryPeriod" className="text-xs text-muted-foreground mb-1 block">Re-entry Period</Label>
                  <NumberInput id="reEntryPeriod" value={reEntryPeriodLevels} onChange={setReEntryPeriodLevels} suffix="lvls" min={0} placeholder="∞" />
                </div>
                <div>
                  <Label htmlFor="maxReEntries" className="text-xs text-muted-foreground mb-1 block">Max Re-entries</Label>
                  <NumberInput id="maxReEntries" value={maxReEntries} onChange={setMaxReEntries} placeholder="∞" />
                </div>
              </div>
              <p className="text-xs text-muted-foreground">
                Full buy-in cost, fresh starting stack.
              </p>
              <p className="text-xs text-muted-foreground">
                {periodLabel(reEntryPeriodLevels)} · Max: {limitLabel(maxReEntries)}
              </p>
              <div className="flex items-center gap-2 pt-1">
                <Checkbox
                  id="reEntryRake"
                  checked={reEntryRake}
                  onCheckedChange={(c) => {
                    setReEntryRake(!!c);
                    if (c && !reEntryRakeAmount) setReEntryRakeAmount(perEntryRake);
                  }}
                />
                <Label htmlFor="reEntryRake" className="text-sm cursor-pointer flex-1">
                  Charge rake on re-entries
                </Label>
                {reEntryRake && (
                  <NumberInput
                    value={reEntryRakeAmount || perEntryRake}
                    onChange={setReEntryRakeAmount}
                    prefix={currencySymbol}
                    min={0}
                  />
                )}
              </div>
              {enableBounties && (
                <div className="flex items-center gap-2 pt-1">
                  <Checkbox
                    id="reEntryBounty"
                    checked={reEntryBounty}
                    onCheckedChange={(c) => setReEntryBounty(!!c)}
                  />
                  <Label htmlFor="reEntryBounty" className="text-sm cursor-pointer">
                    Re-entry includes fresh bounty ({currencySymbol}{bountyAmount})
                  </Label>
                </div>
              )}
            </SubSection>
          )}
        </CardContent>
      </Card>

      {/* ── SECTION 5: Add-ons ───────────────────────────── */}
      <Card className={cn('rounded-xl transition-all', allowAddons ? 'card-glass' : 'card-glass')}>
        <CardContent className="p-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <Coins className={cn('h-4 w-4', allowAddons ? 'text-orange-400' : 'text-muted-foreground')} />
              <div>
                <Label htmlFor="allowAddons" className="text-sm font-semibold cursor-pointer">Add-ons</Label>
                <p className="text-xs text-muted-foreground">Optional chip purchase at set level</p>
              </div>
            </div>
            <Checkbox
              id="allowAddons"
              checked={allowAddons}
              onCheckedChange={(c) => setAllowAddons(!!c)}
              className="h-5 w-5"
            />
          </div>

          {allowAddons && (
            <SubSection color="green">
              <FieldRow label="Add-on Cost">
                <NumberInput value={addonAmount} onChange={setAddonAmount} prefix={currencySymbol} />
              </FieldRow>
              <FieldRow label="Add-on Chips">
                <NumberInput value={addonChips} onChange={setAddonChips} suffix="chips" step={1000} />
              </FieldRow>
              <FieldRow label="Available from Level" hint="Typically after rebuy period ends">
                <NumberInput value={addonAvailableLevel} onChange={setAddonAvailableLevel} suffix="+" min={1} />
              </FieldRow>
            </SubSection>
          )}
        </CardContent>
      </Card>

      {/* ── SECTION 6: Prize Distribution ───────────────── */}
      <Card className="card-glass rounded-xl">
        <CardContent className="p-5 space-y-4">
          <div className="flex items-center justify-between">
            <SectionHeader icon={Trophy} title="Prize Distribution" color="text-rose-400" />
            <Select onValueChange={(v) => {
              const templates: Record<string, { position: number; percentage: number }[]> = {
                'wta': [{ position: 1, percentage: 100 }],
                'top-2': [{ position: 1, percentage: 65 }, { position: 2, percentage: 35 }],
                'top-3': [{ position: 1, percentage: 50 }, { position: 2, percentage: 30 }, { position: 3, percentage: 20 }],
                'top-4': [{ position: 1, percentage: 40 }, { position: 2, percentage: 30 }, { position: 3, percentage: 20 }, { position: 4, percentage: 10 }],
              };
              if (templates[v]) setManualPayouts(templates[v]);
              else if (v === 'top-10pct') {
                setManualPayouts(topPercentPayouts(state.players.length || 10));
              }
            }}>
              <SelectTrigger className="h-8 w-40 text-xs">
                <SelectValue placeholder="Templates" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="wta">Winner Takes All</SelectItem>
                <SelectItem value="top-2">Top 2 (65/35)</SelectItem>
                <SelectItem value="top-3">Top 3 (50/30/20)</SelectItem>
                <SelectItem value="top-4">Top 4 (40/30/20/10)</SelectItem>
                <SelectItem value="top-10pct">Top 10% of Field</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {totalPercentage !== 100 && (
            <div className="flex items-center gap-2 px-3 py-2 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 text-sm">
              <AlertTriangle className="h-4 w-4 flex-shrink-0" />
              <span>Total: {totalPercentage}% — must equal 100%</span>
            </div>
          )}

          <div className="space-y-2">
            {manualPayouts.map((payout, i) => {
              const label = ordinal(i + 1);
              const amount = netPool > 0 ? payoutAmount(netPool, payout.percentage) : null;
              return (
                <div key={i} className="flex items-center gap-3">
                  {i === 0 ? (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full w-10 text-center  border bg-gold/15 text-gold border-gold/40 shrink-0">{label}</span>
                  ) : i === 1 ? (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full w-10 text-center  border bg-silver/15 text-silver border-silver/40 shrink-0">{label}</span>
                  ) : i === 2 ? (
                    <span className="text-xs font-bold px-2 py-0.5 rounded-full w-10 text-center  border bg-bronze/15 text-bronze border-bronze/40 shrink-0">{label}</span>
                  ) : (
                    <span className="text-sm font-medium w-10 text-muted-foreground shrink-0">{label}</span>
                  )}
                  <div className="flex items-center gap-1.5 flex-1">
                    <Input
                      type="text"
                      inputMode="numeric"
                      pattern="[0-9]*"
                      value={payout.percentage === 0 ? '' : payout.percentage}
                      onChange={(e) => {
                        const raw = e.target.value.replace(/[^0-9]/g, '');
                        // A new row, never the one in place: these objects came
                        // from tournament state, and writing to them changed the
                        // live payouts before Apply (December audit, D5).
                        const percentage = raw === '' ? 0 : (parseInt(raw, 10) || 0);
                        setManualPayouts(manualPayouts.map((row, j) => (j === i ? { ...row, percentage } : row)));
                      }}
                      onFocus={(e) => e.target.select()}
                      aria-label={`${label} place, percentage of the pool`}
                      className="h-9 w-20 text-right"
                    />
                    <span className="text-sm text-muted-foreground">%</span>
                    {amount !== null && amount > 0 && (
                      <span className="text-sm font-mono text-primary ml-2">
                        {currencySymbol}{amount.toLocaleString()}
                      </span>
                    )}
                  </div>
                  {manualPayouts.length > 1 && (
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => setManualPayouts(manualPayouts.filter((_, j) => j !== i).map((p, j) => ({ ...p, position: j + 1 })))}
                      aria-label={`Remove ${label} place`}
                      className="h-8 w-8 p-0 text-muted-foreground hover:text-destructive"
                    >
                      <X className="h-4 w-4" aria-hidden="true" />
                    </Button>
                  )}
                </div>
              );
            })}
          </div>

          <Button
            variant="outline"
            size="sm"
            onClick={() => setManualPayouts([...manualPayouts, { position: manualPayouts.length + 1, percentage: 0 }])}
            className="btn-add-position h-9 text-sm w-full"
          >
            <Plus className="h-3.5 w-3.5 mr-1.5" />
            Add Position
          </Button>
        </CardContent>
      </Card>

      {/* ── Apply Button ─────────────────────────────────── */}
      <Button
        className="h-11 w-full text-sm font-semibold"
        disabled={isApplying || totalPercentage !== 100}
        onClick={applyChanges}
      >
        {isApplying ? (
          <><RefreshCw className="h-4 w-4 mr-2 animate-spin" />Applying...</>
        ) : justApplied ? (
          <><Check className="mr-2 h-4 w-4" />Applied!</>
        ) : (
          'Apply Changes'
        )}
      </Button>

      {totalPercentage !== 100 && (
        <p className="text-xs text-center text-amber-400">Fix prize distribution before applying</p>
      )}

      {templateActions && (
        <div className="flex justify-end gap-2">
          {templateActions}
        </div>
      )}
    </div>
  );
}
