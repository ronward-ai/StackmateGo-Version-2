/**
 * What a sync effect last SENT, so it does not send the same thing twice.
 *
 * Every sync in PokerTimer used to remember only what had been ACKNOWLEDGED.
 * On a slow or dropped connection that is a loop (December audit, D26): the SDK
 * echoes each write back locally at once, the echo hands state new objects, the
 * effect re-runs, and the payload still in flight looks unsent. One bust-out
 * queued 514 writes in three seconds offline, and 37 on a 300ms connection.
 *
 * So the payload in flight counts as sent. It stops counting the moment the
 * write is skipped or fails, which is what keeps the retry CLAUDE.md insists on:
 * a failed write must never look saved.
 */
export interface WriteTicket {
  /** The server has it. */
  landed(): void;
  /** Skipped by the door, or failed: it was never saved. */
  dropped(): void;
}

export interface WriteGuard {
  /** Is `payload` different from the newest thing sent? */
  shouldSend(payload: string): boolean;
  begin(payload: string): WriteTicket;
  /** The last payload the server acknowledged; '' when none has been. */
  readonly written: string;
  /** A different game: forget everything, including writes still in the air. */
  reset(): void;
}

export function createWriteGuard(): WriteGuard {
  let written = '';
  let latest = '';
  let issue = 0;
  let generation = 0;
  return {
    shouldSend: payload => payload !== latest,
    begin(payload) {
      const mine = ++issue;
      const gen = generation;
      latest = payload;
      return {
        landed() { if (gen === generation) written = payload; },
        // Only the newest write may re-open the question: an older one failing
        // while a newer is in flight says nothing about the newer.
        dropped() { if (gen === generation && mine === issue) latest = written; },
      };
    },
    get written() { return written; },
    reset() { written = ''; latest = ''; generation += 1; },
  };
}
