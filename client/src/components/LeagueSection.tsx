import { useCallback, useMemo, useState } from 'react';
import { toast } from '@/hooks/use-toast';
import { leagueSwitchLockReason, isLeagueTournament, leagueToReturnTo } from '@/lib/tournamentMode';
import { gameIdOf } from '@/lib/localGameId';
import { Card, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Trophy, ChevronDown, ChevronUp, Settings } from 'lucide-react';
import SeasonDashboard from '@/components/SeasonDashboard';
import { LeagueSettingsDialog } from '@/components/LeagueSettingsDialog';
import { useLeague } from '@/hooks/useLeague';
import { useSeasons } from '@/hooks/useSeasons';
import { SeasonSetupContext } from '@/hooks/useSeasonSetup';
import { gameNumberFor, gameProgressLabel, isSeasonComplete, countGamesPlayed } from '@/lib/seasonProgress';

const LEAGUE_PANEL_KEY = 'leaguePanelExpanded';

interface LeagueSectionProps {
  tournament?: ReturnType<typeof import('@/hooks/useTournament').useTournament>;
  readOnly?: boolean;
  /**
   * The control that starts the next game, passed in rather than built here.
   * It belongs beside the league — moving to the next game of a season is
   * league business, and it used to sit in the Tournament Setup card's header
   * two sections down the page. This panel stays ignorant of what is in it.
   *
   * It goes in the HEADER row, not the body, so that folding the panel away
   * does not take the night's next action with it.
   */
  nextGame?: React.ReactNode;
  /** The past season the standings are showing — see SeasonDashboard. */
  viewedSeasonId?: string | null;
  onViewSeason?: (seasonId: string | null) => void;
}

/**
 * The League tab.
 *
 * The header is read-only context — which league, which season, how far through.
 * Everything that CHANGES the league (switch season, create, end, delete,
 * points, stats, delete league) lives behind Manage League, in the tabbed
 * dialog.
 *
 * This replaced a single dense row holding two borderless dropdowns that
 * rendered as plain text — and that silently became plain `<span>`s when only
 * one league or season existed, so the affordance appeared and disappeared
 * depending on the data — separated by a breadcrumb chevron implying navigation
 * rather than selection, followed by a status pill and three unlabelled icon
 * buttons, one of which opened a menu titled "Season actions" that contained
 * Delete League.
 */
export default function LeagueSection({ tournament, readOnly = false, nextGame, viewedSeasonId, onViewSeason }: LeagueSectionProps) {
  // Remembered, because the panel is on the page now rather than behind a tab:
  // a director who wants the timer nearer the top on a phone should be able to
  // fold this once and have it stay folded. Open by default.
  const [isExpanded, setIsExpanded] = useState(() => {
    try {
      return localStorage.getItem(LEAGUE_PANEL_KEY) !== 'collapsed';
    } catch {
      return true;
    }
  });

  const toggleExpanded = () => {
    setIsExpanded(prev => {
      const next = !prev;
      try { localStorage.setItem(LEAGUE_PANEL_KEY, next ? 'expanded' : 'collapsed'); } catch {}
      return next;
    });
  };
  const [showLeagueSettings, setShowLeagueSettings] = useState(false);
  // Opened from Start Next Season: Manage League, on the Seasons tab, with the
  // New Season form already open. See hooks/useSeasonSetup.ts.
  const [setUpNewSeason, setSetUpNewSeason] = useState(false);
  const openSeasonSetup = useCallback(() => {
    setSetUpNewSeason(true);
    setShowLeagueSettings(true);
  }, []);

  const { league, leaguePlayers, userLeagues, switchLeague } = useLeague();
  const { currentSeason, formatSeasonDateRange } = useSeasons({ leagueId: league?.id });

  const gameNumber = useMemo(
    () => gameNumberFor(currentSeason?.id, leaguePlayers, gameIdOf(tournament?.state?.details) ?? undefined),
    [currentSeason?.id, leaguePlayers, tournament?.state?.details?.localGameId, tournament?.state?.details?.id],
  );

  // Tonight's game belongs to one league, and results wait while another is
  // selected. Looking at another league and closing the dialog left it selected;
  // the picker then locked at the first bust-out and nothing was recorded all
  // night (December audit, D9). So closing puts the game's own league back.
  const returnToGamesLeague = () => {
    const own = leagueToReturnTo(tournament?.state, league?.id, userLeagues);
    if (!own) return;
    switchLeague(String(own.id));
    toast({ title: `Back to ${own.name}`, description: "Tonight's game is in that league, so its results go there." });
  };

  /** One line of context under the title: progress, then the date range. */
  const seasonSummary = useMemo(() => {
    if (!currentSeason) return 'No season yet';
    const parts: string[] = [];
    // Clamped, and clamped in ONE place now: an extra game beyond the schedule
    // would otherwise read "Game 14 of 13", which the two info cards did while
    // this panel did not — about the same night. See lib/seasonProgress.ts.
    const progress = gameProgressLabel(gameNumber, currentSeason.numberOfGames);
    if (progress && currentSeason.numberOfGames) parts.push(progress);
    const range = formatSeasonDateRange(currentSeason);
    if (range) parts.push(range);
    if ((currentSeason as any).status === 'completed') parts.push('Ended');
    else if (isSeasonComplete(currentSeason, countGamesPlayed(currentSeason.id, leaguePlayers))) {
      parts.push('Season complete');
    }
    return parts.join(' · ');
  }, [currentSeason, gameNumber, leaguePlayers, formatSeasonDateRange]);

  // NOTE: this component deliberately does NOT write season info into tournament
  // settings. It used to, from currentSeason, while PokerTimer wrote gameNumber
  // from the *displayed* season — two writers of one field, disagreeing whenever
  // a different season had been chosen for the next game. PokerTimer owns the
  // tournament and is now the single writer.

  return (
    <SeasonSetupContext.Provider value={readOnly ? null : openSeasonSetup}>
      <LeagueSettingsDialog
        open={showLeagueSettings}
        onOpenChange={o => { setShowLeagueSettings(o); if (!o) { setSetUpNewSeason(false); returnToGamesLeague(); } }}
        startNewSeason={setUpNewSeason}
        leagueLockReason={leagueSwitchLockReason(
          tournament?.state?.players,
          isLeagueTournament(tournament?.state as any) || tournament?.state?.details?.type === 'season',
          league?.name,
        )}
      />

      <Card className="card-glass rounded-xl">
        <CardContent className="p-5">

          {/* The LEAGUE is the header here; the SEASON is described once, by the
              dashboard below, which is the component that holds its numbers.
              This used to state the season name, its dates and "Game 4 of 13",
              and the dashboard then opened with all three again in a tinted
              panel. Collapsed, the one-line summary stands in for it, so folding
              the panel away does not lose which season is running. */}
          <div className="flex items-start justify-between gap-3">
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 min-w-0">
                <Trophy className="h-3.5 w-3.5 text-primary flex-shrink-0" />
                {/* Say what is true. This used to fall back to 'My League' and
                    'Season 1', so a director who had never made either was shown
                    a league and a season that did not exist — and then, because
                    the dashboard below was guarded on currentSeason, blank space
                    where the instructions should have been. */}
                <h2 className="text-caption uppercase tracking-[0.1em] text-muted-foreground truncate">
                  {league?.name || 'No league yet'}
                </h2>
              </div>
              {!isExpanded && (
                <p className="text-label text-foreground/80 mt-1 ml-[22px] truncate">
                  {currentSeason?.name ? `${currentSeason.name} · ${seasonSummary}` : seasonSummary}
                </p>
              )}
            </div>

            <div className="flex items-center gap-1 flex-shrink-0">
              {!readOnly && nextGame}
              {!readOnly && (
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5"
                  onClick={() => setShowLeagueSettings(true)}
                >
                  <Settings className="h-3.5 w-3.5" />
                  {/* The label goes before the next-game button does on a
                      narrow screen: this row now carries two buttons and a
                      chevron, and Manage League is the one a director opens
                      least often. The icon still says which is which. */}
                  <span className="text-label hidden sm:inline">Manage League</span>
                </Button>
              )}
              <button
                onClick={toggleExpanded}
                className="p-1 text-muted-foreground hover:text-foreground"
                title={isExpanded ? 'Collapse' : 'Expand'}
              >
                {isExpanded ? <ChevronUp className="h-4 w-4" /> : <ChevronDown className="h-4 w-4" />}
              </button>
            </div>
          </div>

          {/* Unguarded on purpose: SeasonDashboard already knows what to show
              when there is no season, and guarding here made that the one screen
              a new director could never reach. */}
          {isExpanded && (
            <div className="mt-4">
            <SeasonDashboard
              season={currentSeason}
              leaguePlayers={leaguePlayers}
              tournament={tournament}
              viewedSeasonId={viewedSeasonId}
              onViewSeason={onViewSeason}
              readOnly={readOnly}
            />
            </div>
          )}
        </CardContent>
      </Card>
    </SeasonSetupContext.Provider>
  );
}
