import { stableStringify } from './stableJson';

/**
 * What a snapshot may change on the console that is DRIVING the game, for
 * everything except the roster (lib/snapshotMerge.ts and lib/pendingRoster.ts
 * own that).
 *
 * The snapshot handler took every one of these fields from the document at face
 * value. But a console writes its game in several pieces — roster, clock,
 * settings — and each piece's echo carries the OLD values of the pieces not sent
 * yet. So one press that changed two of them (breaking a table moves players and
 * lowers the table count) had its second half undone by the first half's echo;
 * the undo was then written back, its own echo undid that, and the two fought
 * without end. Found by the December audit's dead-connection scenario: 116 writes
 * for one settings change.
 *
 * Two rules, and a snapshot teaches the driving console something only when both
 * say so:
 *  - a field the document has not CHANGED since the last snapshot is not news;
 *  - a snapshot this console itself wrote (`writtenBy`, stamped by the one door)
 *    can only repeat what it already knows.
 *
 * Not for a console that is watching, or has just taken control: there the
 * document is the game, and the caller passes `previous: null`.
 */
export interface SnapshotNews {
  /** The document as of the snapshot before this one; null = take everything. */
  previous: Record<string, any> | null;
  /** This very console was the last to write it. */
  mine: boolean;
}

const CLOCK = ['currentLevel', 'secondsLeft', 'isRunning', 'targetEndTime'] as const;

const same = (a: unknown, b: unknown) => stableStringify(a ?? null) === stableStringify(b ?? null);

/** Is there anything for this console to learn from these document fields? */
export function isNews(doc: Record<string, any>, keys: readonly string[], { previous, mine }: SnapshotNews): boolean {
  if (!previous) return true;
  if (mine) return false;
  return keys.some(k => !same(previous[k], doc[k]));
}

/** The four clock fields describe one clock, so they are news together or not at all. */
export const clockIsNews = (doc: Record<string, any>, news: SnapshotNews) => isNews(doc, CLOCK, news);

/** The settings, key by key: a new venue name must not bring back an old table count. */
export function mergeSettings<S extends Record<string, any>>(
  local: S, doc: Record<string, any>, news: SnapshotNews,
): S {
  const incoming = doc.settings ?? {};
  const settingsNews = { previous: news.previous && (news.previous.settings ?? {}), mine: news.mine };
  const out: Record<string, any> = { ...local };
  for (const key of Object.keys(incoming)) {
    if (!isNews(incoming, [key], settingsNews)) continue;
    out[key] = key === 'tables' ? { ...local.tables, ...incoming.tables } : incoming[key];
  }
  return out as S;
}
