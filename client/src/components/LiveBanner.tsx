import { Smartphone } from 'lucide-react';
import { Button } from '@/components/ui/button';

interface LiveBannerProps {
  onGoLive: () => void;
}

export function LiveBanner({ onGoLive }: LiveBannerProps) {
  return (
    <div className="card-glass mb-4 rounded-xl p-4 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <span className="relative flex-shrink-0 h-8 w-8 flex items-center justify-center">
          <span className="motion-safe:animate-ping absolute inline-flex h-full w-full rounded-full bg-primary opacity-30" aria-hidden="true" />
          <Smartphone className="relative h-5 w-5 text-primary" aria-hidden="true" />
        </span>
        <div className="min-w-0">
          <p className="text-sm font-semibold text-foreground leading-tight">Let players follow live on their phones</p>
          <p className="text-xs text-muted-foreground leading-tight mt-0.5 hidden sm:block">Real-time blinds, standings &amp; seat assignments — no app needed</p>
        </div>
      </div>
      <Button
        size="sm"
        onClick={onGoLive}
        className="flex-shrink-0 font-semibold px-4"
      >
        Share Live →
      </Button>
    </div>
  );
}
