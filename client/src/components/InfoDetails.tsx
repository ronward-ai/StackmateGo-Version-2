import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import { cn } from '@/lib/utils';

/**
 * The detail lists both Tournament Info cards draw (the director's and the
 * player's phone): a strip of headline figures, and groups of label/value rows.
 *
 * ONE implementation, because there were two hand-kept copies of the same
 * markup, and both drew each group as a tinted, bordered tile inside the card:
 * four boxes in a box, under three more stat boxes (December audit). The
 * groups were then made plain lists in a grid, and that went too far the other
 * way: reported as a wall of text, on a card people glance at mid-hand. So each
 * group sits in a WELL: a flat inset a shade darker than the card, with no
 * border and no hue of its own. That separates the groups at a glance without
 * being a card in a card (a border and a tint per tile was the fault). The
 * heading carries an accent icon and a rule under it, so each well reads as
 * "Players", "Prize Pool" before any figure is read.
 */

export function FieldStrip({ items }: { items: Array<{ value: ReactNode; label: string; tone?: 'money' | 'default' } | false | null | undefined> }) {
  const shown = items.filter(Boolean) as Array<{ value: ReactNode; label: string; tone?: 'money' | 'default' }>;
  return (
    <dl className="flex flex-wrap items-baseline gap-x-6 gap-y-2">
      {shown.map(item => (
        // dt before dd in the DOM, as a definition list requires; the column
        // is reversed so the figure reads first.
        <div key={item.label} className="flex flex-col-reverse">
          <dt className="text-caption text-muted-foreground">{item.label}</dt>
          <dd className={cn('font-mono text-xl font-bold leading-tight', item.tone === 'money' ? 'text-money' : 'text-foreground')}>
            {item.value}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function DetailGrid({ children }: { children: ReactNode }) {
  return <div className="grid grid-cols-1 gap-2.5 pt-1 sm:grid-cols-2">{children}</div>;
}

export function DetailGroup({ icon: Icon, title, children }: { icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section className="rounded-lg bg-background/50 px-3 pb-2 pt-2.5">
      <h4 className="mb-1.5 flex items-center gap-1.5 border-b border-border/50 pb-1.5 text-caption font-semibold uppercase tracking-wide text-foreground">
        <Icon className="h-3.5 w-3.5 text-primary" aria-hidden="true" />
        {title}
      </h4>
      <dl>{children}</dl>
    </section>
  );
}

export function DetailRow({ label, value, highlight }: { label: string; value: string | number; highlight?: boolean }) {
  return (
    <div className={cn('flex items-center justify-between py-0.5 text-label', highlight && 'font-semibold')}>
      <dt className={highlight ? 'text-foreground' : 'text-muted-foreground'}>{label}</dt>
      <dd className={cn('font-mono', highlight ? 'text-primary' : 'text-foreground')}>{value}</dd>
    </div>
  );
}
