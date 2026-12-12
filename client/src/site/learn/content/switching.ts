import type { Article } from '../types';

/**
 * One short guide for directors coming from desktop tournament software: what
 * is different, not where everything lives. A whole "Coming from The Tournament
 * Director" path with a feature map was cut (December 2026) because it only
 * repeated the other guides; the first-tournament path already shows where each
 * part lives.
 */
export const switching: Article[] = [
  {
    slug: 'what-stackmate-does-differently',
    title: 'StackMate and desktop tournament software',
    description: 'Used desktop tournament software before? The job is the same. What changes: nothing to install, players on their own phones, a league that keeps itself.',
    lead: 'If you have run games on desktop software, you already know the job: blinds, buy-ins, seating, payouts and points. What changes is where the game lives and who can see it.',
    topic: 'setup',
    kind: 'explainer',
    body: [
      { type: 'list', items: [
        '**Nothing to install.** It runs in the browser on a laptop, tablet or phone.',
        '**The game lives in your account, not on one computer.** Start on a laptop, carry on from a phone. See [saving and going live](/learn/saving-vs-going-live).',
        '**No second screen to cable up.** Players follow the clock, payouts and their own seat on their phones, from a QR code. See [follow the game on your phone](/learn/follow-the-game-on-your-phone).',
        '**The league keeps itself.** Results are recorded at each bust-out, and the standings move during the game.',
        '**Corrections are easy.** Fix places, hits, rebuys and names after the event, and the league follows. See [fix a night](/learn/fix-a-night).',
      ] },
      { type: 'p', text: 'Everything else will feel familiar. To see where each part lives, follow [Run your first tournament](/learn/path/first-tournament).' },
    ],
    related: ['go-live-and-the-qr-code', 'build-a-blind-structure'],
  },
];
