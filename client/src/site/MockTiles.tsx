/**
 * Small pieces of the app, drawn in JSX for the landing page's feature cards.
 *
 * A card that shows a slice of the thing it describes says more than an icon
 * above a paragraph, which is the layout that made the old page read as
 * generated. These are illustrations with invented figures, not live data, and
 * they mirror what the real screens show: the clock's level, blinds and ante,
 * a player's table and seat, the Payouts panel's gold/silver/bronze, and the
 * standings' points.
 */

function Tile({ children }: { children: React.ReactNode }) {
  return (
    <div className="rounded-xl border border-white/10 bg-[#0f1113] p-4 shadow-[0_18px_40px_-18px_rgba(0,0,0,0.9)]">
      {children}
    </div>
  );
}

export function ClockTile() {
  return (
    <Tile>
      <div className="flex items-center justify-between text-[12px] text-muted-foreground">
        <span>Level 6</span>
        <span className="inline-flex items-center gap-1.5 text-[hsl(140_65%_55%)]">
          <span className="h-1.5 w-1.5 rounded-full bg-current" /> Running
        </span>
      </div>
      <div className="mt-2 font-mono text-5xl font-bold tracking-tight text-[hsl(180_70%_60%)]">12:48</div>
      <div className="mt-3 flex items-end justify-between">
        <div>
          <div className="text-[12px] text-muted-foreground">Blinds</div>
          <div className="font-mono text-lg font-bold">200 / 400</div>
        </div>
        <div className="text-right">
          <div className="text-[12px] text-muted-foreground">Ante</div>
          <div className="font-mono text-lg font-bold">400</div>
        </div>
      </div>
    </Tile>
  );
}

export function SeatTile() {
  return (
    <Tile>
      <div className="text-[12px] text-muted-foreground">Your seat</div>
      <div className="mt-2 grid grid-cols-2 divide-x divide-white/10">
        <div>
          <div className="text-[12px] text-muted-foreground">Table</div>
          <div className="font-mono text-5xl font-bold">2</div>
        </div>
        <div className="pl-4">
          <div className="text-[12px] text-muted-foreground">Seat</div>
          <div className="font-mono text-5xl font-bold">5</div>
        </div>
      </div>
      <div className="mt-3 text-[12px] text-muted-foreground">Players left 9 of 14</div>
    </Tile>
  );
}

export function PayoutTile() {
  const rows = [
    ['1st', '£84', 'text-yellow-400'],
    ['2nd', '£42', 'text-gray-300'],
    ['3rd', '£14', 'text-amber-600'],
  ];
  return (
    <Tile>
      <div className="text-[12px] text-muted-foreground">Prize pool</div>
      <div className="mt-1 font-mono text-4xl font-bold text-[hsl(140_65%_55%)]">£140</div>
      <div className="mt-3 flex flex-col gap-1.5">
        {rows.map(([place, amount, tone]) => (
          <div key={place} className="flex items-center justify-between text-[14px]">
            <span className={`font-mono font-bold ${tone}`}>{place}</span>
            <span className="font-mono">{amount}</span>
          </div>
        ))}
      </div>
    </Tile>
  );
}

export function StandingsTile() {
  const rows = [
    ['1', 'Marcus', 412],
    ['2', 'Priya', 388],
    ['3', 'Dan', 351],
  ] as const;
  return (
    <Tile>
      <div className="flex items-center justify-between text-[12px] text-muted-foreground">
        <span>Spring season</span>
        <span>Game 6 of 12</span>
      </div>
      <div className="mt-3 flex flex-col gap-2">
        {rows.map(([rank, name, points]) => (
          <div key={name} className="flex items-center gap-3 text-[14px]">
            <span className="w-4 font-mono font-bold text-primary">{rank}</span>
            <span className="flex-1 font-medium">{name}</span>
            <span className="font-mono">{points}</span>
          </div>
        ))}
      </div>
      <div className="mt-3 text-[12px] text-[hsl(140_65%_55%)]">Updated as players bust out</div>
    </Tile>
  );
}
