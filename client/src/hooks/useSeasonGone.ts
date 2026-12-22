import { useEffect, useState } from 'react';
import { doc, getDocFromServer } from 'firebase/firestore';
import { db } from '@/lib/firebase';

/**
 * Has this season been deleted? Asked of the SERVER, and false for anything short
 * of a definite "no such document": offline, blocked or still loading is not an
 * answer. A game's season was once replaced by a guess, mid-game, and its night was
 * split across two seasons (lib/seasonProgress.ts, gameSeasonFor).
 */
export async function seasonIsGone(seasonId: string): Promise<boolean> {
  return !(await getDocFromServer(doc(db, 'seasons', seasonId))).exists();
}

/** The same question for the season a game is filed under, once the list lacks it. */
export function useSeasonGone(seasonId: string | null, knownSeasonIds: readonly string[] | null): boolean {
  const [gone, setGone] = useState<string | null>(null);
  const missing = !!seasonId && !!knownSeasonIds && !knownSeasonIds.includes(seasonId);
  useEffect(() => {
    if (!missing || !seasonId) return;
    let cancelled = false;
    seasonIsGone(seasonId)
      .then(is => { if (!cancelled && is) setGone(seasonId); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, [missing, seasonId]);
  return missing && gone === seasonId;
}
