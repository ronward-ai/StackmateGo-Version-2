/**
 * The Learn section's content, as data.
 *
 * Kept free of React and of anything browser-only, so the same objects feed the
 * pages, the tests and scripts/prerender-site.tsx. Text may carry two inline
 * marks and nothing else: **bold** and [a link](/learn/slug). A link to a guide
 * that does not exist is a failing test (learn.test.ts), not a dead page.
 */

export type Topic = 'setup' | 'night' | 'money' | 'league' | 'players' | 'help';

/** What a reader is getting: a walk-through in the app, an idea explained, or a fix. */
export type Kind = 'how-to' | 'explainer' | 'help';

export type Block =
  | { type: 'h2'; text: string }
  | { type: 'p'; text: string }
  | { type: 'list'; items: string[] }
  | { type: 'steps'; items: string[] }
  | { type: 'callout'; tone: 'tip' | 'note' | 'warning'; text: string }
  | { type: 'table'; head: string[]; rows: string[][] }
  /** A screenshot from client/public. `phone` puts it in a phone frame; learn.test.ts checks the file exists. */
  | { type: 'image'; src: string; alt: string; caption?: string; frame?: 'phone' | 'plain' };

export interface Article {
  slug: string;
  title: string;
  /** The search snippet and the og:description. 160 characters at most. */
  description: string;
  /** One or two sentences under the title. */
  lead: string;
  topic: Topic;
  kind: Kind;
  body: Block[];
  related?: string[];
}

export interface LearnPath {
  id: string;
  title: string;
  description: string;
  /** Lucide icon name, resolved in the page so this file stays data. */
  icon: 'flag' | 'trophy' | 'arrow-right-left' | 'smartphone';
  lessons: string[];
}

export const TOPICS: Record<Topic, { title: string; description: string }> = {
  setup: { title: 'Set up a tournament', description: 'Players, seating, blinds, buy-ins and payouts.' },
  night: { title: 'Run the night', description: 'The clock, bust-outs, rebuys, the final table and the finish.' },
  money: { title: 'Money and payouts', description: 'Prize pools, rake, payout structures, bounties and chops.' },
  league: { title: 'Leagues and seasons', description: 'Seasons, points, standings and fixing a night after the fact.' },
  players: { title: 'For players', description: 'Following the game, your seat and the standings on your phone.' },
  help: { title: 'Devices and connection', description: 'Going live, two devices, and keeping a night safe on bad Wi-Fi.' },
};

export const KIND_LABEL: Record<Kind, string> = {
  'how-to': 'How-to',
  explainer: 'Explainer',
  help: 'Help',
};
