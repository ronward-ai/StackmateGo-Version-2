import type { Article } from '../types';

/**
 * For directors coming from desktop tournament software. The Tournament Director
 * is named because it is what people search for; nothing here claims anything
 * about how it works beyond the ordinary concepts every director knows.
 */
export const switching: Article[] = [
  {
    slug: 'tournament-director-feature-map',
    title: 'Coming from The Tournament Director',
    description: 'Moving to StackMate from desktop tournament software? Where your blinds, payouts, seating, points and stats live now.',
    lead: 'If you have run games on desktop software for years, you already know everything StackMate does. This is where each thing lives.',
    topic: 'setup',
    kind: 'explainer',
    body: [
      { type: 'table', head: ['You know it as', 'In StackMate'], rows: [
        ['Blind structure', 'The **Levels** tab, with **Generate** to build one from your finish time'],
        ['Buy-ins, rebuys, add-ons, fees', 'The **Structure** tab'],
        ['Chip set and colour-ups', 'The **Chip Set** card on the Structure tab'],
        ['Payouts', 'The Structure tab, and the Payouts panel in Tournament Info'],
        ['Seating and table balancing', 'The **Seating** tab, with prompts to break tables and balance them'],
        ['The clock on a second screen', 'Any device: open the game, or have players scan the QR code'],
        ['League points and stats', '**Manage League**: Seasons, Points and Stats'],
        ['Chop / deal calculator', '**Chop** in the Payouts panel'],
      ] },
      { type: 'p', text: 'The quickest way in is to rebuild your favourite structure with [Generate](/learn/build-a-blind-structure) and then adjust the levels to match what you are used to.' },
    ],
    related: ['what-stackmate-does-differently', 'build-a-blind-structure'],
  },
  {
    slug: 'what-stackmate-does-differently',
    title: 'What StackMate does differently',
    description: 'Cloud based, nothing to install, every player on their own phone, and league results recorded as the night happens. What changes for a director.',
    lead: 'The job is the same. What changes is where the game lives and who can see it.',
    topic: 'setup',
    kind: 'explainer',
    body: [
      { type: 'list', items: [
        '**Nothing to install.** It runs in the browser on a laptop, tablet or phone.',
        '**The game lives in your account.** Start on a laptop, carry on from a phone. See [saving and going live](/learn/saving-vs-going-live).',
        '**Players follow on their own phones.** The clock, payouts and their own seat, from a QR code. See [follow the game on your phone](/learn/follow-the-game-on-your-phone).',
        '**The league keeps itself.** Results are recorded at each bust-out, and the standings move during the game.',
        '**Corrections are easy.** Fix places, hits, rebuys and names after the event, and the league follows. See [fix a night](/learn/fix-a-night).',
      ] },
    ],
    related: ['tournament-director-feature-map', 'go-live-and-the-qr-code'],
  },
];
