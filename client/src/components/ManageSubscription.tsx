import { useState } from 'react';
import { CreditCard, Loader2 } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { SettingsGroupHeader } from '@/components/ui/setting-row';
import { useSubscription } from '@/hooks/useSubscription';
import { auth } from '@/lib/firebase';

/**
 * Where "Cancel any time" is kept (December audit, D14): Stripe's own page, for
 * cancelling or changing a card. Shown only to somebody who is paying, so it is
 * absent entirely while payments are off.
 */
export default function ManageSubscription() {
  const { isPro, paymentsActive } = useSubscription();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (!isPro || !paymentsActive) return null;

  const open = async () => {
    setBusy(true);
    setError(null);
    try {
      const token = await auth.currentUser?.getIdToken();
      const res = await fetch(`${import.meta.env.VITE_API_BASE_URL || ''}/api/billing-portal`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token ?? ''}` },
      });
      const data = await res.json();
      if (data.url) window.location.href = data.url;
      else setError(data.error || 'Could not open your subscription. Please try again.');
    } catch {
      setError('Could not reach the payment server. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card className="card-glass rounded-xl">
      <CardContent className="p-4 space-y-3">
        <SettingsGroupHeader icon={CreditCard} title="Subscription" color="text-primary" />
        <p className="text-caption text-muted-foreground leading-relaxed">
          You are on Pro. Cancel or change your card on Stripe's secure page. If you cancel, Pro lasts
          until the end of the time you have paid for.
        </p>
        <Button variant="outline" className="w-full h-10" onClick={open} disabled={busy}>
          {busy && <Loader2 className="h-4 w-4 mr-2 animate-spin" />}
          Manage subscription
        </Button>
        {error && <p className="text-caption text-destructive">{error}</p>}
      </CardContent>
    </Card>
  );
}
