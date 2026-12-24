import { fromRestFields } from './firestoreRest';

/**
 * A player's phone following a game, on whatever connection the venue has.
 *
 * It used to read the game once and then rely on the live connection. A read that
 * failed was final ("Could not connect"), and a network that allows ordinary
 * requests but strangles the long-lived live one left the page frozen. Now the live
 * connection is preferred, and until it is up (or whenever it drops) the game is
 * simply asked for again, and again, until it answers.
 */
export const READ_TIMEOUT_MS = 10_000;
/** How often to ask while the live connection is down. */
export const POLL_MS = 10_000;
const RETRY_MS = [1_000, 2_000, 4_000];

export interface PublicGameHandlers {
  onGame: (data: Record<string, any>) => void;
  /** The server says there is no such game. Final. */
  onMissing: () => void;
  /** True when the game on screen is current; false after a read has failed. */
  onReachable: (reachable: boolean) => void;
}

interface SnapshotLike { exists: () => boolean; data: () => any; metadata?: { fromCache?: boolean } }

export function followPublicGame(
  url: string,
  /** Attach the live listener. Returns its unsubscribe. */
  listen: (next: (snap: SnapshotLike) => void, fail: () => void) => () => void,
  { onGame, onMissing, onReachable }: PublicGameHandlers,
): () => void {
  let stopped = false;
  let live = false;
  let failures = 0;
  let reading = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const again = (ms: number) => { clearTimeout(timer); if (!stopped) timer = setTimeout(read, ms); };

  async function read() {
    // One at a time, and not while the live connection is doing the job or the
    // phone is in a pocket: coming back to the page asks at once.
    if (stopped || live || reading) return;
    if (failures === 0 && document.visibilityState === 'hidden') return;
    reading = true;
    const abort = new AbortController();
    const giveUp = setTimeout(() => abort.abort(), READ_TIMEOUT_MS);
    try {
      const res = await fetch(url, { signal: abort.signal, cache: 'no-store' });
      if (stopped) return;
      if (res.status === 404) { stop(); onMissing(); return; }
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = fromRestFields((await res.json()).fields);
      if (stopped) return;
      failures = 0;
      // The live connection came up meanwhile, and what it sent is newer.
      if (!live) { onGame(data); onReachable(true); }
      again(POLL_MS);
    } catch {
      if (stopped) return;
      if (!live) onReachable(false);
      again(RETRY_MS[failures++] ?? POLL_MS);
    } finally {
      clearTimeout(giveUp);
      reading = false;
    }
  }

  const unsubscribe = listen(
    snap => {
      if (stopped) return;
      // From the cache means the live connection is down. What it holds may be
      // older than the last read, so ask instead of believing it.
      if (snap.metadata?.fromCache) { if (live) { live = false; again(0); } return; }
      if (!snap.exists()) return;
      live = true;
      failures = 0;
      onGame(snap.data());
      onReachable(true);
    },
    () => { live = false; again(0); },
  );

  const wake = () => { if (document.visibilityState !== 'hidden') again(0); };
  document.addEventListener('visibilitychange', wake);
  window.addEventListener('online', wake);

  function stop() {
    stopped = true;
    clearTimeout(timer);
    unsubscribe();
    document.removeEventListener('visibilitychange', wake);
    window.removeEventListener('online', wake);
  }

  void read();
  return stop;
}

/** Try until it works, backing off to every 15 seconds. Returns a cancel. */
export function untilItWorks(attempt: () => Promise<unknown>): () => void {
  let cancelled = false;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let wait = 2_000;
  const go = () => {
    attempt().catch(err => {
      if (cancelled) return;
      console.error('Will try again:', err);
      timer = setTimeout(go, wait);
      wait = Math.min(wait * 2, 15_000);
    });
  };
  go();
  return () => { cancelled = true; clearTimeout(timer); };
}
