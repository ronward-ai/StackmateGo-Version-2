import type { Article, LearnPath, Topic } from '../types';
import { firstTournament } from './firstTournament';
import { league } from './league';
import { explainers } from './explainers';
import { help, players } from './help';
import { switching } from './switching';

export const ARTICLES: Article[] = [
  ...firstTournament,
  ...league,
  ...switching,
  ...players,
  ...explainers,
  ...help,
];

export const PATHS: LearnPath[] = [
  {
    id: 'first-tournament',
    title: 'Run your first tournament',
    description: 'From an empty table to a winner: players and seats, blinds, buy-ins, going live, the clock, bust-outs, the final table and the results.',
    icon: 'flag',
    lessons: firstTournament.map(a => a.slug),
  },
  {
    id: 'league-season',
    title: 'Run a league season',
    description: 'Turn your regular game into a league: seasons, points, live standings, the next game, and fixing a night after the fact.',
    icon: 'trophy',
    lessons: league.map(a => a.slug),
  },
  {
    id: 'from-tournament-director',
    title: 'Coming from The Tournament Director',
    description: 'Already run games on desktop software? Find where everything lives, rebuild your structure, and see what changes.',
    icon: 'arrow-right-left',
    lessons: [
      'tournament-director-feature-map',
      'what-stackmate-does-differently',
      'build-a-blind-structure',
      'chip-sets-and-colour-ups',
      'choose-a-points-system',
    ],
  },
  {
    id: 'player-guide',
    title: 'For players',
    description: 'For the people at the table: following the game on your phone, checking in, and reading the league standings.',
    icon: 'smartphone',
    lessons: players.map(a => a.slug),
  },
];

const BY_SLUG = new Map(ARTICLES.map(a => [a.slug, a]));

export function articleBySlug(slug: string): Article | undefined {
  return BY_SLUG.get(slug);
}

export function pathById(id: string): LearnPath | undefined {
  return PATHS.find(p => p.id === id);
}

export function articlesInTopic(topic: Topic): Article[] {
  return ARTICLES.filter(a => a.topic === topic);
}

/** The first path a guide belongs to, and its neighbours there, for previous/next. */
export function placeInPath(slug: string): { path: LearnPath; index: number; prev?: Article; next?: Article } | null {
  for (const path of PATHS) {
    const index = path.lessons.indexOf(slug);
    if (index === -1) continue;
    return {
      path,
      index,
      prev: index > 0 ? BY_SLUG.get(path.lessons[index - 1]) : undefined,
      next: index < path.lessons.length - 1 ? BY_SLUG.get(path.lessons[index + 1]) : undefined,
    };
  }
  return null;
}

/** Every public URL the Learn section has, for the prerender and the sitemap. */
export function learnUrls(): string[] {
  return [
    '/learn',
    ...PATHS.map(p => `/learn/path/${p.id}`),
    ...ARTICLES.map(a => `/learn/${a.slug}`),
  ];
}
