import { useRef, useState } from 'react';
import { cn } from '@/lib/utils';
import { consoleTournamentId } from '@/lib/liveTournament';
import { TournamentQR } from '@/components/ui/tournament-qr';
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Loader2, Radio, Smartphone } from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { useAuth } from '@/hooks/useAuth';
import { useSubscription } from '@/hooks/useSubscription';
import { UpgradeModal } from '@/components/UpgradeModal';
import { createTournamentDocument } from '@/lib/tournamentDocument';
import { writeLiveGame } from '@/lib/liveGameWrite';
import { gameIdOf } from '@/lib/localGameId';
import { friendlyNetworkError } from '@/lib/networkMessage';

interface QRCodeSectionProps {
  tournament: ReturnType<typeof import('@/hooks/useTournament').useTournament>;
  dbTournamentId?: string | null;
  onGoLive?: (id: string) => void;
  /** Writes to Firestore are failing — usually a blocker cancelling them. */
  syncBlocked?: boolean;
}

export default function QRCodeSection({ tournament, dbTournamentId, onGoLive, syncBlocked }: QRCodeSectionProps) {
  const { state, updateTournamentDetails } = tournament;
  const { toast } = useToast();
  const { user, isAnonymous } = useAuth();
  const { ensurePro } = useSubscription();

  const [isCreating, setIsCreating] = useState(false);
  const gameOnScreenRef = useRef<string | null>(null);
  gameOnScreenRef.current = gameIdOf(state.details);
  const [showUpgrade, setShowUpgrade] = useState(false);

  const createTournament = async () => {
    if (!user || isAnonymous) {
      toast({ title: "Login required", description: "You must be logged in to go live.", variant: "destructive" });
      return;
    }
    // Asked, not read: `isPro` starts false until the payments answer arrives,
    // and on a slow network that put the upgrade dialog up with payments off.
    if (!(await ensurePro())) { setShowUpgrade(true); return; }

    setIsCreating(true);
    const publishing = gameIdOf(state.details);
    try {
      if (!user?.id) {
        throw new Error('Not signed in. Please log out and log back in, then try again.');
      }

      // Publish the game that already exists, rather than writing a new one.
      //
      // Since auto-save, a signed-in director's game is in Firestore long before
      // this button is pressed, and creating again would collide on the id —
      // which now adopts the existing document and silently WOULD NOT publish
      // it. Creation is only for a game that genuinely has no document: one
      // started while signed out.
      const existingId = dbTournamentId || (state.details?.type === 'database' ? state.details?.id : null);

      let docId: string;
      if (existingId) {
        // Through the one door, like every other write to a live game — see
        // lib/liveGameWrite.ts. A `skipped` result cannot happen here (the id
        // is truthy inside this branch), but the publish must not be claimed
        // unless the write actually landed.
        const result = await writeLiveGame(existingId, {
          isPublished: true,
          updatedAt: new Date().toISOString(),
        });
        if (result !== 'written') {
          throw new Error('Could not publish the game. Please try again.');
        }
        docId = String(existingId);
      } else {
        // One creation path, shared with the auto-save in PokerTimer — see
        // lib/tournamentDocument.ts.
        docId = await createTournamentDocument(state, user.id, true);
      }

      // Next Game was pressed while this was in flight: that game is not on screen.
      if (gameOnScreenRef.current !== publishing) return;
      updateTournamentDetails({
        id: docId,
        type: 'database',
        isPublished: true,
      });

      // Persist so a page refresh can redirect back to the live director view
      try { localStorage.setItem('activeDirectorTournamentId', docId); } catch {}

      onGoLive?.(docId);
      toast({ title: "You're live!", description: "Share the QR code so players and spectators can join." });
    } catch (error: any) {
      // A blocked network gets a sentence a director can act on, not the raw
      // Firebase code (lib/networkMessage.ts).
      toast({ title: "Could not go live", description: friendlyNetworkError(error), variant: "destructive" });
    } finally {
      setIsCreating(false);
    }
  };

  // Which game this card is about, from the one place that answers it. The QR
  // and the sync effects used to work this out separately, and they disagreed:
  // after New Tournament the console still held the PREVIOUS game's id, the new
  // game's details had none, and `state.details?.id || dbTournamentId` fell back
  // to it — so the QR published a stale document while the console, now running
  // a local game again, wrote to nothing at all.
  const tournamentId = consoleTournamentId({
    detailsType: state.details?.type,
    detailsId: state.details?.id,
    heldId: dbTournamentId,
  });

  // Saved is not live. Auto-save gives every signed-in director's game a
  // document id, so the id alone would show a "Broadcasting" badge and a QR
  // code that participants are refused by — isPublished is what the QR needs.
  // Absent means published, for the documents that predate the field: that is
  // about STORED documents, which is why the id above must come from a game
  // that actually has one.
  const isLive = !!tournamentId && state.details?.isPublished !== false;

  const liveUrl = isLive && tournamentId
    ? `${window.location.protocol}//${window.location.host}/tournament/${tournamentId}/join`
    : null;

  return (
    <>
    <UpgradeModal open={showUpgrade} onClose={() => setShowUpgrade(false)} featureHint="Live QR sharing" />
    {/*
      Neutral, even when live. The card wore the `live` tint AND a green
      Broadcasting badge — two signals for one state — and the tint compounded
      with the panel nested inside it into a muddy brown that the text sat
      badly on. The badge says it on its own.
    */}
    <Card className="card-rails p-4">
      {/* Header */}
      <div className="flex items-center gap-2 mb-5">
        <Radio className={cn("h-5 w-5", isLive ? "text-green-400 animate-pulse" : "text-muted-foreground")} />
        <h2 className="text-xl font-bold text-foreground tracking-tight">StackMate Live</h2>
        {/* The Broadcasting and Not syncing pills used to be built inline here,
            and they have moved to the app bar — `components/ConsoleHeader.tsx`,
            through the one `TournamentStatusChip`. They belong where the
            director looks, and a fact stated in two places is a fact that can
            disagree with itself. The pulsing Radio icon above still says
            whether this card's own subject is happening. */}
      </div>

      <div className="space-y-4">
        {isLive ? (
          <>
            {/* Live View / Check-in QR */}
            <div className="card-glass rounded-xl p-4">
              <div className="flex items-center gap-2 mb-3">
                <Smartphone className="h-4 w-4 text-muted-foreground" />
                <h3 className="font-semibold text-foreground text-sm">Player Check-in &amp; Live View</h3>
              </div>
              <div className="flex flex-col lg:flex-row items-start lg:items-center gap-4">
                <div className="flex-1 space-y-1.5">
                  <p className="text-body text-muted-foreground">
                    Players scan to check in and see their seat assignment. Spectators get a real-time live view — blinds, prize pool, leaderboard, all updating automatically.
                  </p>
                  {liveUrl && (
                    <button
                      onClick={() => { navigator.clipboard.writeText(liveUrl); toast({ title: 'Copied!', description: 'Live link copied to clipboard' }); }}
                      className="text-xs text-primary hover:text-primary/80 underline underline-offset-2 transition-colors"
                    >
                      Copy live link
                    </button>
                  )}
                </div>
                <div className="flex flex-col items-center flex-shrink-0">
                  <div className="border border-white/15 rounded-xl shadow-lg">
                    <TournamentQR tournamentId={String(tournamentId)} size={128} className="rounded-xl p-2" />
                  </div>
                  <p className="text-caption text-muted-foreground mt-2 font-medium">Scan to join live</p>
                </div>
              </div>
            </div>

          </>
        ) : (
          /* Not yet live */
          <div className="card-glass rounded-xl p-6">
            <div className="text-center space-y-4">
              <Radio className="h-10 w-10 text-muted-foreground mx-auto" />
              <div>
                <h3 className="text-lg font-bold text-foreground mb-1">Start Broadcasting</h3>
                <p className="text-body text-muted-foreground">
                  Go live so players can check in on their phones and everyone follows the action in real time — blinds, prize pool, seat assignments and league standings.
                </p>
              </div>
              <Button
                onClick={createTournament}
                disabled={isCreating}
                className="px-6 py-2 text-sm font-semibold w-full sm:w-auto"
              >
                {isCreating ? (
                  <>
                    <Loader2 className="mr-2 h-4 w-4 animate-spin" />
                    Going live…
                  </>
                ) : (
                  <>
                    <Radio className="mr-2 h-4 w-4" />
                    Go Live
                  </>
                )}
              </Button>
              {(!user || isAnonymous) && (
                <p className="text-xs text-amber-400">Log in to enable StackMate Live</p>
              )}
            </div>
          </div>
        )}
      </div>
    </Card>
    </>
  );
}
